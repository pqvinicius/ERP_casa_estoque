# Casa — Estoque e Compras

App **self-hosted** para o estoque de casa: lista inteligente, modo mercado, histórico de compras e importação de compras por **código de barras, foto de cupom (OCR), QR da NFC-e ou lançamento manual**. Roda no **seu computador**, os celulares acessam pela **Tailscale**, e nada depende de servidor de terceiros nem de API paga.

- **Servidor:** Node.js (TypeScript para o servidor; JavaScript para a lógica de domínio), sem dependências de runtime.
- **Banco de dados:** SQLite, um arquivo em `data/casa.sqlite` (cada aba antiga vira uma tabela, com uma view por tabela para consultas em SQL).
- **Celular e computador:** o mesmo app web, aberto no navegador e adicionado à tela inicial.
- **Acesso:** só pela sua rede Tailscale (`tailscale serve`) ou no próprio computador. Ver [`docs/adr/0001`](docs/adr/0001-servidor-local-node-sqlite-tailscale.md).
- **Versão:** `APP_VERSION 5.1.1` · `SCHEMA_VERSION 16`. A versão em Google Apps Script ficou congelada na 4.8 (tag `v4.8-appscript`).
- **Licença:** [MIT](LICENSE) · **Instale a sua cópia:** [Instalação](#3-instalação) · **Contribuir:** [`CONTRIBUTING.md`](CONTRIBUTING.md) · **Segurança:** [`SECURITY.md`](SECURITY.md) · **Glossário:** [`GLOSSARY.md`](GLOSSARY.md).
- **Próximas versões:** [`ROADMAP.md`](ROADMAP.md) · **Histórico:** [`CHANGELOG.md`](CHANGELOG.md).

---

## 1. Arquitetura

```
src/
├── domain/   lógica de negócio (JavaScript): Products, StockFast, Purchases, Imports, ShoppingList, Stats, Insights…
├── web/      o app (HTML/CSS/JS): Index.html compõe os parciais
└── server/   servidor (TypeScript): HTTP, autenticação Tailscale, SQLite e serviços que o domínio usa
dev/          testes e ferramentas de desenvolvimento
docs/adr/     decisões de arquitetura
data/         seus dados (fora do git): casa.sqlite, segredos.sqlite, backups/
```

`src/domain/code.js` é uma fachada fina de endpoints; `src/web/Index.html` é só a composição dos parciais. Regras de negócio ficam no módulo do domínio; o acesso aos dados fica **somente** em `Repository.js`.

### Camadas

```
Frontend (src/web/Scripts_*.html) → fetch POST api/<função> → src/server/http.ts (Morador pela Tailscale, CSRF)
src/server/runtime.ts             → funções públicas do domínio (code.js e módulos)
serviços de domínio               → Repository.js (único ponto que lê e grava as tabelas)
Repository.js                     → "planilha" em memória (src/server/sheets.ts) → SQLite (src/server/store.ts)
```

Regras: o domínio não acessa dados fora do `Repository.js`; tabelas derivadas (`*_STATS`) só são escritas por `Stats.js`; a lógica pura do frontend (`Scripts_ImportCore`, `Scripts_Planning`, `Scripts_SyncCore`, `Scripts_StockUnits`, `Scripts_Locations`, `Scripts_Help`) não toca DOM nem servidor e é testada em Node. O domínio nasceu em Google Apps Script e mantém os nomes daquela API (`SpreadsheetApp`, `UrlFetchApp`…): `src/server/gas-services.ts` os implementa localmente, para a mesma lógica (e os mesmos testes) rodar sem alteração.

### Servidor (`src/server`, TypeScript)

| Arquivo | Responsabilidade |
|---|---|
| `main.ts` | Ponto de entrada (`npm start`): variáveis `CASA_DATA_DIR`, `CASA_PORT`, `CASA_HOST`, `CASA_TZ`, `CASA_LOG` |
| `http.ts` | `GET /` (o app), `GET /healthz`, `POST /api/<função>`; cabeçalhos de segurança; limite de 25 MB por envio |
| `auth.ts` | Morador a partir de `Tailscale-User-Login`; acesso local sem cabeçalho = "Este computador"; Funnel recusado; CSRF (`X-Casa-Request` + mesma origem) |
| `runtime.ts` | Carrega `src/domain`, executa funções públicas, grava o SQLite ao fim de cada chamada, roda no fuso da Casa, gatilhos semanais |
| `sheets.ts` | Motor de "planilha" em memória com a semântica que o domínio espera (conversão de valores, checkbox, TextFinder) |
| `store.ts` | SQLite (`node:sqlite`): grava só linhas alteradas, numa transação; views para SQL; segredos em arquivo separado (fora dos backups) |
| `gas-services.ts` | Cache, propriedades, HTTP síncrono (thread de trabalho), gatilhos, backup = cópia consistente do banco |
| `page.ts` | Monta a página a partir de `src/web/Index.html` |
| `cli.ts` | `npm run casa -- <função>`: roda manutenção (`healthCheck`, `migrateToLatestVersion`, `createBackup`…) |
| `desktop.ts` | Modo aplicativo: pasta de dados por sistema, instância única, abre o navegador, erro legível |
| `system.ts` | Tailscale (detectar, conectar, `tailscale serve`) e iniciar com o computador; rotas `/sys/*`, só no próprio computador |
| `resources.ts` | Domínio e telas lidos do disco (desenvolvimento) ou embutidos no executável (Node SEA) |

### Domínio (`src/domain`, JavaScript)

| Arquivo | Responsabilidade |
|---|---|
| `Config.js` | Versões, schemas, metadados de "linha real" (`TABLE_META`), enums e **fonte única dos defaults** (`getDefaultConfig_()`) |
| `Repository.js` | Camada única de leitura/escrita: `readTable_()`, `isMeaningfulDataRow_()`, memo por execução, escrita pontual por linha, `appendLog_()`, `findRowById_()` (TextFinder), unidade de trabalho com rollback (`createUnitOfWork_()`), CONFIG e CacheService |
| `Utils.js` | Lock de seção crítica (`withDocumentLock_`), conversões, perfil por etapa (`perf_()`), amostras de P50/P95 |
| `Setup.js` | `setupApp()`, bootstrap rápido, `migrateToLatestVersion()`, limpeza de resíduos, `healthCheck()` somente leitura, demo |
| `Products.js` | Produtos, categorias, mercados; decoração de produtos/itens para deltas |
| `StockFast.js` | Caminho crítico do `+`/`−`/`Zerou` e **lista inteligente incremental** (`syncSmartListForProduct_`) |
| `ShoppingList.js` | Lista manual, sincronização global diária (recorrência/previsão) |
| `Purchases.js` | Sessões, **cancelamento**, finalização e compra rápida em batch |
| `Units.js` | Embalagem e preço por unidade (R$/kg, R$/L, R$/un): leitura do tamanho no texto e cálculo |
| `Barcodes.js` | `PRODUTO_BARCODES`: vários códigos por produto, código ativo único, dígito verificador GS1, aprendizado de GTIN na importação |
| `ProductLookup.js` | Dados do produto por código em cascata gratuita: Open Food Facts (família) → Cosmos (token gratuito) → UPCitemdb |
| `Environment.js` | Ambiente DEV/PROD (`APP_ENV`) e feature flags (`featureEnabled_`) |
| `StockUnits.js` | **Unidade de estoque** (v4.4): perfil do produto (UNIDADE/CONTAGEM/ESTIMADA/MEDIDA), conversão compra ↔ estoque, arredondamento, preço por unidade de estoque |
| `Integrations.js` | Fontes opcionais de fallback: segredos em Script Properties, status público e cotas diárias |
| `AiExtract.js` | Leitura de cupom por IA (Gemini, plano gratuito) — opcional, desligada por padrão |
| `Imports.js` | Rascunhos de importação, aliases, `confirmImportedPurchase()` em batch |
| `ImportReconcile.js` | Associar cupom/QR a uma compra **já registrada**: nota já importada (chave de 44 dígitos), compras recentes com itens, tratamento por item (já registrado / só o que falta / tudo / ignorar) |
| `Nfce.js` | Interpretação do QR da NFC-e, consulta pública gratuita (sem contorno de CAPTCHA) e leitura do texto colado da página |
| `Stats.js` | Analytics materializado: reconstrução das abas `*_STATS`, janelas móveis de preço, consumo aparente, leitura barata no boot |
| `Insights.js` | Price Intelligence, preço por mercado com amostra, orçamento por categoria, projeção do mês pelo ritmo histórico, contexto da compra (fora do padrão) |
| `Waste.js` | Consumir / Acabou (CONSUMO) e Descartar (PERDA + DESCARTES), resumo de desperdício |
| `Baskets.js` | Cestas: salvar, arquivar e adicionar à lista (descontando o estoque, com/sem opcionais) |
| `Sync.js` | Local-first: `getChangesSince` (produtos alterados desde o último sync + tabelas pequenas completas) |
| `Analytics.js` | Payload de boot (`buildAppData_`), agregados de gasto em cache, detalhes, P50/P95 |
| `Reset.js` | Redefinir predefinições e redefinir tudo (preservando categorias reais) |
| `Backup.js` | Backup manual e trigger semanal opcional |
| `Tests.js` | `runRegressionTests()` em bancos temporários isolados |
| `code.js` | Endpoints públicos chamados por `google.script.run` |

### Frontend (`src/web`, HTML/CSS/JS)

| Arquivo | Responsabilidade |
|---|---|
| `Index.html` | Shell: inclui os parciais na ordem correta |
| `App.html` / `Camera.html` | Marcação das telas e diálogos (câmera, scanner, OCR, revisão, NFC-e) |
| `Help.html` / `Scripts_Help.html` | **Ajuda contextual**: diálogo único e catálogo `HELP_CONTENT` (29 tópicos) aberto pelos botões `?` (`data-help="chave"`) |
| `Styles.html` | Design system responsivo (mobile com navegação inferior; desktop com barra lateral) |
| `Scripts_Core.html` | Estado, `server()` (fetch `api/<função>`) **com timeout obrigatório**, `Store` (aplicação de deltas e resumo local) |
| `Scripts_Render.html` | Renderização das telas |
| `Scripts_Planning.html` | Lógica pura (testável em Node): plano de consumo, motivos da lista, avisos da Home inteligente |
| `Scripts_Household.html` | Consumir/Acabou/Descartar no produto, local do produto e filtro, cestas, desperdício no Histórico |
| `Scripts_StockUnits.html` | Lógica pura (testável em Node): mesma conversão de `StockUnits.js`, rótulos "28 ovos", "≈ 0,93 bandeja", plural em português |
| `Scripts_Locations.html` | Estoque › **Locais**: agrupamento por local (lógica pura `buildLocationIndex`, testada em Node), grade de locais e detalhe do local |
| `Scripts_SyncCore.html` | Lógica pura do sync (mesclar delta, preservar ajustes pendentes, validar snapshot) |
| `Scripts_LocalStore.html` | IndexedDB: snapshot do estado, banner de sincronização, aplicação dos dados do servidor |
| `Scripts_Insights.html` | Projeção e orçamentos na Home, card de preço do produto, preço por mercado, contexto da compra, orçamento por categoria nas configurações |
| `Scripts_Perf.html` | Baseline de performance (P50/P95 persistidos no aparelho, gate v3.2) |
| `Scripts_Stock.html` | UI otimista + **coalescing** do estoque (`StockSync`), rollback e reconciliação |
| `Scripts_Actions.html` | Eventos e fluxos (produtos, lista, mercado, compras, configurações) |
| `Scripts_System.html` | Redefinições e limpeza do estado local |
| `Scripts_Diagnostics.html` | Configurações › Diagnóstico |
| `Scripts_Integrations.html` | Configurações › Fontes gratuitas de fallback |
| `Scripts_ImportCore.html` | Lógica pura: parser PT-BR, normalização, matching, QR NFC-e (testável em Node) |
| `Scripts_Camera.html` | `diagnoseCameraCapability()` e `ScannerService` (câmera ao vivo + imagem) |
| `Scripts_Scanner.html` | Fluxos de barcode e NFC-e (inclui *Colar texto da nota*) |
| `Scripts_Ocr.html` | Tesseract.js (lazy, Web Worker), pré-processamento em Canvas, progresso e cancelamento; fallback opcional por IA (Gemini) |
| `Scripts_Review.html` | `ImportPipeline` e tela de revisão obrigatória |
| `Scripts_Desktop.html` | Configurações › **Acesso pelo celular**: Tailscale passo a passo, endereço e QR code, iniciar com o computador (só no próprio computador) |
| `Scripts_Init.html` | Boot (uma única chamada `getAppData()`) |

### Fluxo de dados

```
Boot ──► getAppData() (uma vez) ──► State (memória)
Clique/ação ──► atualização otimista local ──► endpoint de mutation ──► DELTA ──► Store aplica ──► re-render parcial
```

Nenhuma mutation chama `getAppData()` nem recarrega o app.

---

## 2. Abas (tabelas) e campos

| Aba | Chave | Campos principais |
|---|---|---|
| `PRODUTOS` | `produto_id` | nome, categoria, estoque atual/mínimo/ideal, flags, preços, recorrência, marca, `unidade_comparacao` (kg/L/un), `conteudo_padrao`, `ultimo_preco_unidade`, `local_estoque`, `versao` (concorrência), unidade de estoque (`tipo_estoque`, `unidade_estoque`, `unidade_compra`, `fator_conversao`, `passo_estoque`, `decimais_estoque`), auditoria (`barcode`/`barcode_type` são legados) |
| `CATEGORIAS` | `categoria_id` | nome, ícone, ordem, ativo, `orcamento_mensal` (opcional) |
| `LISTA_COMPRAS` | `lista_id` | produto, quantidade, origem (motivo dominante), `motivos` (`MANUAL`, `ESTOQUE_BAIXO`, `PREVISAO`, `RECORRENCIA` — vários por item), status, prioridade |
| `COMPRAS` | `compra_id` | uma linha por item comprado, vinculada à sessão; `quantidade` (unidade de compra) e `quantidade_estoque`/`unidade_estoque` (o que entrou no estoque); `conteudo_embalagem`, `unidade_comparacao`, `preco_por_unidade` |
| `SESSOES_COMPRA` | `sessao_compra_id` | mercado, orçamento, total, status (`ABERTA`, `FINALIZADA`, `CANCELADA`) |
| `MOVIMENTACOES` | `movimentacao_id` | trilha de estoque (antes/depois, origem, referência) e `natureza` (`COMPRA`, `CONSUMO`, `PERDA`, `AJUSTE`, `CORRECAO`) |
| `DESCARTES` | `descarte_id` | log de perdas: produto, quantidade, motivo, observação, valor estimado (último preço pago), movimentação |
| `CESTAS` | `cesta_id` | nome, ícone, `itens_json` (`[{produto_id, quantidade, obrigatorio}]` — salvar é atômico), ativo, timestamps |
| `MERCADOS` | `mercado_id` | nome, favorito, ativo, observação, timestamps |
| `CONFIG` | `chave` | preferências + `APP_VERSION` e `SCHEMA_VERSION` |
| `PRODUTO_BARCODES` | `barcode_id` | `produto_id`, `barcode`, `barcode_type`, `ativo`, timestamps |
| `ALIASES_PRODUTOS` | `alias_id` | `produto_id`, `texto_original`, `texto_normalizado`, `origem`, `confidence`, `vezes_utilizado`, timestamps, `mercado_key` (vazio = alias geral; `CNPJ:…`/`MKT:…` = aprendido naquele mercado) |
| `IMPORTACOES` | `importacao_id` | `tipo` (BARCODE/OCR/NFCE/MANUAL), `status`, datas, `estabelecimento`, `cnpj`, `texto_raw`, itens detectados/associados, `sessao_compra_id`, `erro`, `chave_acesso`, `resumo_json` (itens e ações, aliases e códigos aprendidos) |
| `PRODUCT_STATS` ¹ | `produto_id` | compras, quantidade, último/anterior preço, variação %, preço pago (média, mediana, P25/P75, mín/máx — 6 meses), preço de referência por kg/L/un (último, mediana 3/6/12 meses, P25/P75 6 m, mínimo 3 m), observações 6 m, faixa (`BAIXO`/`NORMAL`/`ALTO`/`INSUFICIENTE`), intervalo médio/mediano, quantidade mediana, consumo diário aparente |
| `MONTHLY_STATS` ¹ | `month` | gasto, nº de compras e itens, ticket médio/mediano/máximo, `cumulative_by_day` (gasto acumulado por dia do mês) |
| `CATEGORY_STATS` ¹ | `stat_id` (mês\|categoria) | gasto, itens e compras por mês e categoria; mediana do gasto por compra em 12 meses |
| `MARKET_STATS` ¹ | `stat_id` (mercado\|produto) | observações (total e 6 m), mediana do preço de referência e do **preço pago** em 6 m, último preço e data |

¹ **Tabelas derivadas** (`Stats.js`): reconstruídas por completo a partir de `COMPRAS`/`SESSOES_COMPRA` quando ficam desatualizadas (após compra, importação, edição de produto ou reset; ao virar o dia; ao mudar a versão) — nunca no caminho do `+`/`−`. Não edite à mão; para forçar, rode `rebuildStats()` no editor.

IDs são UUIDs estáveis; número de linha nunca é identificador. **Nenhuma imagem é armazenada** — apenas texto extraído e metadados.

### Definição única de "linha real"

`isMeaningfulDataRow_()` considera registro somente a linha com conteúdo de negócio em alguma coluna do schema. São ignorados: células vazias, só espaços, `FALSE` isolado, colunas booleanas (checkboxes), colunas sem cabeçalho ou fora do schema e datas inválidas. O `healthCheck()` diferencia:

- linha vazia/residual → ignorada (vira **aviso** com instrução de limpeza);
- linha parcialmente preenchida sem ID → **problema** (`PRODUTOS: linha 4 preenchida sem produto_id`).

---

## 3. Instalação

Cada **Casa** roda a própria cópia, num computador da casa (Windows, macOS ou Linux). Os celulares acessam pela **Tailscale**, uma rede privada gratuita entre os seus aparelhos. Escolha um caminho:

### Caminho 1 — Executável, sem terminal (recomendado)

1. Na página **[Releases](../../releases)** deste repositório, baixe o arquivo do seu sistema: `casa-win-x64.exe` (Windows), `casa-darwin-arm64` (Mac M1 ou mais novo), `casa-darwin-x64` (Mac Intel) ou `casa-linux-x64`. Os executáveis são gerados e testados em cada sistema pelo GitHub Actions a cada versão.
2. Guarde o arquivo num lugar fixo (por exemplo, `Documentos\Casa`), fora da pasta Downloads, e abra com dois cliques.
   - **Windows:** "O Windows protegeu o computador" → *Mais informações › Executar assim mesmo* (o arquivo não tem assinatura paga).
   - **macOS:** na primeira vez, botão direito › *Abrir*; se bloquear, *Ajustes do Sistema › Privacidade e Segurança › Abrir mesmo assim*.
3. O navegador abre o app. Em **Configurações › Acesso pelo celular**, siga os passos na tela:
   - instalar a Tailscale e entrar com a sua conta;
   - tocar em **Ativar acesso pelo celular** (o app faz o `tailscale serve` por você);
   - abrir no celular o endereço mostrado (ou ler o QR code) e adicionar à tela inicial;
   - ligar **Iniciar com o computador**.
4. Outras pessoas da Casa: convide-as para a sua rede no painel da Tailscale (*Invite users*). Cada uma aparece no histórico como **Morador**.

Os dados ficam na pasta do usuário: `%APPDATA%\Casa` (Windows), `~/Library/Application Support/Casa` (macOS) ou `~/.local/share/casa` (Linux). A tela de Acesso pelo celular mostra o caminho exato.

### Caminho 2 — Com a ajuda de uma IA

Abra esta pasta (depois do `git clone`) no seu assistente de IA (Claude Code, Codex, Gemini CLI, Cursor…) e peça: *"Leia o INSTALAR-COM-IA.md e me ajude a instalar este app no meu computador e no meu celular."* O roteiro está em [`INSTALAR-COM-IA.md`](INSTALAR-COM-IA.md).

### Caminho 3 — Com Node.js (para quem desenvolve)

Requisitos: **Node.js 22.18+** e git.

```bash
git clone <URL deste repositório> casa && cd casa
npm start                      # abre o app em http://127.0.0.1:8787 (dados em ./data)
tailscale serve --bg 8787      # ou pela tela: Configurações › Acesso pelo celular
```

Para gerar o executável do seu sistema: `npm install && npm run build:exe` (saída em `dist/`).

> ⚠️ Use **`tailscale serve`**, nunca `tailscale funnel`: o Funnel publica na internet, e o app recusa esses acessos.

**Dados de exemplo:** com o app fechado, `npm run casa -- seedDemoData` (só num banco sem produtos).

## 4. Atualizar

1. **Executável:** feche a janela do app, baixe o executável novo nas Releases e substitua o antigo no mesmo lugar. **Node:** pare o servidor (Ctrl+C), `git pull` e `npm start`.
2. A migração de dados, quando existe, roda **sozinha no primeiro acesso**. Leia no [`CHANGELOG.md`](CHANGELOG.md) se a versão pede algo a mais.
3. No app: **Configurações › Diagnóstico › Executar**. Ou, com o servidor parado, `npm run casa -- healthCheck` (deve trazer `"ok": true`).

**Vindo da versão Apps Script (4.8)?** O importador do arquivo `.xlsx` da planilha antiga está no [`ROADMAP.md`](ROADMAP.md) e ainda não existe. Continue usando a 4.8 até ele chegar.

## 5. Backup, dados e ambiente de testes

- **Onde ficam os dados:** na pasta de dados (executável: pasta do usuário, ver acima; Node: `./data`): `casa.sqlite` (tudo da Casa) e `segredos.sqlite` (tokens das Fontes gratuitas, fora dos backups).
- **Backup:** *Configurações › Criar backup agora* (ou *Ativar backup semanal*) grava uma cópia consistente na subpasta `backups/`. Para restaurar: feche o app e troque `casa.sqlite` pela cópia. Guarde cópias **fora** do computador (HD externo, pasta sincronizada).
- **Consultas em SQL:** abra `data/casa.sqlite` em qualquer ferramenta de SQLite (DB Browser for SQLite, DBeaver, `sqlite3`) e consulte as views: `SELECT produto, estoque_atual FROM produtos;`. Não edite as tabelas `sheet:*` à mão com o servidor ligado.
- **Ambiente de testes (DEV):** rode uma segunda cópia com outra pasta e outra porta, `CASA_DATA_DIR=./data-dev CASA_PORT=8788 npm start`, e marque-a com `CASA_DATA_DIR=./data-dev npm run casa -- setEnvironmentDev` (o app mostra o selo **DEV**).

---

## 6. Regras de negócio

- **Lista inteligente 2.0**: um item por produto com **vários motivos** (estoque baixo, pode acabar antes da próxima compra, recorrente, adicionado por você) e quantidade = **máximo** das necessidades e da quantidade manual. O `+`/`−` só adiciona/remove o motivo "estoque baixo" (incremental); a sincronização diária recalcula previsão e recorrência a partir de `PRODUCT_STATS`. Itens manuais nunca saem sozinhos nem têm a quantidade reduzida.
- **Consumo aparente e cobertura** (detalhes do produto e estoque): consumo/dia, cobertura em dias, data provável de falta, risco até a próxima compra e sugestão `⌈consumo × dias até a próxima compra − estoque⌉`. "Próxima compra" = `PROXIMA_COMPRA` se definida; senão o ritmo da casa (mediana entre compras nos últimos 120 dias); senão 7 dias. Sempre com o aviso: *baseado em compras registradas, não em consumo observado*.
- **Home inteligente** ("Precisa de atenção"): no máximo 5 avisos, um por produto, do mais urgente ao menos — pode acabar em ~N dias, pode faltar antes da próxima compra, no mínimo fora da lista, perto do mínimo, orçamento ≥ 75% ou projeção acima, categoria ≥ 90%, última compra bem abaixo/acima da mediana recente. Sem nada urgente, diz isso.
- Produto ativo com `lista_auto` entra na lista quando `estoque_atual <= estoque_minimo` **e** `estoque_atual < estoque_ideal`, com quantidade `max(1, ideal − atual)`; sai quando deixa de estar baixo (itens `MANUAL` nunca saem automaticamente). Com **mínimo = ideal**, estar no mínimo é estar no ideal: estoque OK (só entra na lista abaixo do mínimo).
- A lista é sincronizada **por produto** a cada ajuste; a sincronização global (recorrência/previsão) roda no máximo uma vez por dia e após compras.
- **Próximo do mínimo** (bolinha amarela): estoque **abaixo do ideal** e até `mínimo + max(1, ⌈25% × (ideal − mínimo)⌉)`. Ex.: mín. 2 / ideal 6 → alerta com estoque 3; mín. 2 / ideal 3 → estoque 3 já é OK. Estoque no ideal ou acima nunca gera alerta.
- **Modo mercado › Adicionar produto fora da lista**: busca um produto cadastrado (ou cadastra um novo) e o coloca marcado no carrinho com quantidade/preço; ele vira item MANUAL da lista e entra no estoque ao finalizar a compra (se a compra for cancelada, continua na lista).
- **Filtro por categoria** na Lista (inclusive Sugestões) e no modo mercado, com contagem por categoria; o filtro só muda a exibição (totais e contadores do carrinho consideram todos os itens).
- **Lista › Sugestões**: produtos próximos do mínimo (ou abaixo do mínimo com lista automática desligada) que ainda não estão na lista. Nada entra sozinho; "Adicionar" cria item manual com quantidade `ideal − atual`.
- Previsões ficam desligadas por padrão e exigem ≥ 3 compras.
- Produtos, categorias e mercados com histórico são arquivados, nunca excluídos.
- **Cancelar compra**: sessão só local → cancelamento local (sem chamada). Sessão persistida → `cancelPurchaseSession(sessionId)` altera somente `status = CANCELADA` e `data_fim`; não mexe em estoque, compras, movimentações nem lista. Estados inválidos devolvem `{success:false, code}` e o app sai do modo mercado — nunca fica em loading.
- **Redefinir predefinições** restaura apenas as chaves de preferência (`PREFERENCE_KEYS`) a partir de `getDefaultConfig_()`.
- **Redefinir tudo** exige digitar `REDEFINIR` (validado também no backend) e preserva: schemas, cabeçalhos, **categorias reais**, `APP_VERSION`, `SCHEMA_VERSION`. Apaga dados de todas as demais abas com `clearContent()` em faixa (sem `deleteRow` em loop), reescreve `CONFIG` com defaults, invalida caches, limpa o estado local e valida contagens (categorias > 0, demais = 0, zero órfãos). Qualquer divergência restaura os snapshots. `APP_LOGS` (se existir) é preservada como auditoria.

### Casa: consumo, desperdício, local e cestas (v3.9)

- **Ações com significado** no produto: *Consumir 1* e *Acabou* registram CONSUMO; *Descartar* (quantidade + motivo) registra PERDA e uma linha em `DESCARTES` com valor estimado. O `−` da lista de estoque conta como consumo; o `+` como ajuste; editar o estoque no cadastro, como correção; compras e importações, como compra. Comprado ≠ consumido ≠ descartado.
- **Desperdício**: Histórico mostra o valor do mês e os mais descartados em 90 dias; `MONTHLY_STATS` guarda `waste_value`/`waste_count`; a Home avisa a partir de R$ 20 no mês.
- **Local do produto** (Despensa, Geladeira, Freezer… ou texto livre): exibido no estoque e filtrável ("o que tem no freezer?").
- **Locais da casa** (v4.5, *Estoque › Locais*): grade com cada local, total de itens e quantos estão abaixo/perto do mínimo; ao abrir um local, **Acabando aqui** (mais crítico primeiro) e **Disponível**, com quantidade, unidade de estoque e os mesmos `+`/`−`/*Zerou*. A busca filtra dentro do local. Produtos sem local aparecem em *Sem local*. Cálculo 100% no aparelho (sem chamada extra). Limitação: cada produto tem **um** local; o mesmo produto em dois lugares exigiria estoque por local (não implementado).
- **Cestas** (Lista › *Cestas*): modelos com produtos, quantidade sugerida e obrigatório/opcional. *Adicionar à lista* desconta o que já há em casa (padrão) e pode ignorar opcionais; os itens entram com o motivo "Da cesta" e, como itens manuais, nunca saem sozinhos.

### Local-first (v4.0)

- **Abrir na hora**: o estado do app fica salvo no aparelho (IndexedDB, por endereço do app). Ao abrir, o app pinta com esses dados (*"Dados salvos há N min · atualizando…"*) e chama `getChangesSince`, que devolve só os **produtos alterados** desde o último sync (por `atualizado_em`, com margem de 2 min) + ids arquivados; lista pendente, categorias, mercados, configurações, sessões recentes, códigos e indicadores vêm completos (são pequenos).
- Snapshot de outra versão/schema ou com mais de 7 dias → resposta completa. Sem conexão, o app segue com os dados salvos e avisa.
- Ajustes de estoque ainda não confirmados são preservados ao aplicar os dados do servidor. *Redefinir tudo* apaga o snapshot. Flag `FF_LOCAL_CACHE`.
- Sem snapshot (primeiro acesso), o boot continua sendo a única chamada `getAppData()`.

### Unidade de estoque (v4.4)

Embalagem comprada ≠ unidade de consumo. No cadastro, *Como você controla o estoque?*:

| Tipo | Compra (lista, mercado) | Estoque, mínimo, ideal, consumo, descarte | Conversão | Exemplo |
|---|---|---|---|---|
| `UNIDADE` (padrão) | unidade/embalagem | a mesma | direta, passo 1 | detergente, shampoo |
| `CONTAGEM` | bandeja, pacote, caixa | ovo, rolo, cápsula | **exata**: 1 bandeja = 30 ovos | ovos, papel higiênico |
| `ESTIMADA` | kg (decimal) | unidades inteiras | **aproximada**: 1 kg ≈ 6 maçãs; a contagem real é editável na compra | maçã, cebola, tomate |
| `MEDIDA` | kg ou L (decimal) | kg ou L (2 casas) | direta, botões ± 0,1 | carne, queijo, granel |

- O card mostra o estoque na unidade de estoque e, quando há embalagem, quantas embalagens isso representa ("28 ovos · ≈ 0,93 bandeja").
- A lista converte a falta (em unidade de estoque) para unidade de compra: embalagens arredondam para cima (32 ovos → 2 bandejas); kg/L para cima em décimos.
- `COMPRAS` guarda as duas quantidades. Em `ESTIMADA`, a contagem digitada (mercado, compra rápida ou revisão de importação) prevalece sobre a estimativa; se a reconciliação de importação reduzir a quantidade (*somar só a diferença*), a contagem volta a ser estimada.
- Sem cadastro de comparação, o preço por unidade passa a vir do perfil: R$/ovo em `CONTAGEM`, R$/kg em `ESTIMADA`/`MEDIDA`. A perda de um descarte usa o preço por unidade de estoque (último preço ÷ fator).
- Produtos existentes ficam como `UNIDADE`: comportamento idêntico ao anterior. A conversão é derivada do tipo (não é gravada à parte), o que evita combinações inválidas.

### Concorrência e fila offline (v4.2–4.3)

- **Concorrência otimista** em escritas absolutas do produto: `PRODUTOS.versao` só muda ao editar/arquivar (ajustes de estoque por delta não mudam — são comutativos e nunca conflitam). O formulário envia a versão que abriu; se outro aparelho salvou antes, o app pergunta: *manter as minhas alterações* (sobrescreve) ou *carregar a versão atual*. O campo "Atual" (estoque) só é enviado se você o alterou — editar o nome nunca apaga um `−` feito em outro aparelho.
- **Fila offline** (flag `FF_OUTBOX`): sem conexão, `+`/`−`/*Zerou* ficam na tela e no IndexedDB ("N ajuste(s) aguardando conexão") e são reenviados em ordem quando a conexão volta (evento `online`, a cada 30 s e no próximo boot). Cada ajuste tem `operation_id`; o servidor não aplica o mesmo duas vezes (CacheService 6 h + `MOVIMENTACOES.referencia_id` via TextFinder, durável). Erros de regra (ex.: produto arquivado) descartam o ajuste com aviso e reconciliam.
- Escopo: a fila cobre ajustes de estoque (a ação offline mais comum). Adicionar itens à lista, compras e importações continuam exigindo conexão.

### Desfazer, importações e aprendizado por mercado (v3.10)

- **Desfazer** (flag `FF_UNDO`): após `+`/`−`/*Zerou*, *Consumir/Acabou* e remover item da lista aparece um toast **DESFAZER** por ~6 s. Estoque: envia o delta inverso (registrado como `CORRECAO`, origem `DESFAZER`); lista: reativa o item sem duplicar. Com desfazer ligado, remover da lista não pede confirmação.
- **Histórico de importações** (Histórico › *Importações*): tipo, data, estabelecimento, itens detectados/lançados, já registrados, associações e códigos aprendidos; abrindo: itens com o produto associado e a ação, compra vinculada e texto original. Importações anteriores à 3.10 não têm o resumo detalhado.
- **Revisar apenas pendências**: a revisão mostra "N itens · X alta confiança · Y revisar · Z não identificado(s)" e esconde os itens de alta confiança com um toque.
- **Aprendizado por mercado**: ao confirmar, o alias também é gravado com a chave do mercado (CNPJ do cupom ou mercado cadastrado). No mesmo mercado, a mesma descrição é associada com 100% ("aprendido neste mercado"); em outros, vale o alias geral (99%).

### Inteligência de preço e orçamento (v3.4)

- **Detalhes do produto**: último preço pago, preço normalizado (R$/kg, R$/L, R$/un), medianas de 3, 6 e 12 meses, mínimo recente, faixa histórica (`BAIXO` ≤ P25, `ALTO` ≥ P75, `NORMAL` entre; `INSUFICIENTE` com menos de 4 preços em 6 meses), variação vs. compra anterior e vs. mediana. A janela é móvel para a inflação não fazer todo preço novo parecer alto.
- **Preço por mercado**: mediana de 6 meses e último preço, sempre com o número de observações; o app só aponta o mercado de menor mediana quando ≥ 2 mercados têm ≥ 3 preços em 6 meses.
- **Comparar mercados para esta lista** (aba Lista): estima a lista em cada mercado pela mediana do preço pago em 6 meses, informando a cobertura ("baseada em 14 de 19 produtos") e os produtos sem histórico. O **ranking** usa apenas a *cesta comum* — produtos com preço em todos os mercados comparados (até 4, mínimo 3 produtos); sem isso, o app não diz qual é mais barato.
- **Orçamento por categoria** (*Configurações › Orçamento por categoria*): limite mensal opcional por categoria; a Home mostra uso do mês e destaca a partir de 80% e 100%.
- **Projeção do mês**: com ≥ 2 meses anteriores, usa o ritmo histórico (no dia N você costuma ter gasto X% do mês) — projeção = gasto atual ÷ fatia típica; sem histórico, extrapolação linear rotulada.
- **Compra fora do padrão**: no resumo da compra, ticket vs. mediana de 12 meses e categorias ≥ 50% acima da mediana por compra (com ≥ 3 compras anteriores). Só informa.

### Preço por kg, litro ou unidade

- No cadastro: **Embalagem padrão** + **Comparar preço por** (kg, g, L, ml ou unidade). O app sugere a partir do nome ("Arroz 5kg", "Papel 12 rolos").
- Em cada compra fica gravado o conteúdo daquela embalagem (padrão do produto, alterável na compra rápida e na revisão da importação, detectado no texto do cupom: `5KG`, `500G`, `1L`, `6X1,5L`, `12 ROLOS`, `L12P11`, `C/40`).
- O app mostra R$/kg, R$/L ou R$/un no estoque, na compra rápida, na revisão e nos detalhes do produto. Com unidade definida, a faixa baixo/normal/alto usa o preço por unidade (trocar de 1 kg para 5 kg não distorce o benchmark). Compras antigas sem embalagem registrada são estimadas pela embalagem padrão e marcadas com `*`.

### Ajuda contextual (v4.7)

- Botões **?** ao lado dos conceitos que não são óbvios (tipo de estoque, mínimo/ideal, compra × estoque × preço, lista automática × sugestões, recorrência × previsão, compra rápida × modo mercado, leitura de cupom, vínculo com compra existente, tratamento de cada item, prévia do impacto, preços, comparador, redefinições, consumo, orçamento/projeção, cestas, consumir/descartar, dados locais e fila offline, conflito entre aparelhos, fontes gratuitas, Gemini, locais, desfazer, diagnóstico, recursos, backup, histórico de importações, câmera).
- **Um catálogo** (`HELP_CONTENT` em `Scripts_Help.html`) e **um diálogo** (`Help.html`). Toda entrada segue o mesmo modelo: *O que é · Exemplo · O que o app faz · Atenção* (só quando há risco) · *Ver detalhes técnicos* (recolhido) · *Veja também* (navega entre tópicos, com Voltar).
- O `?` funciona dentro de rótulos, interruptores e diálogos sem alterar o campo (clique capturado) e abre por cima do diálogo atual.
- Para adicionar: crie a entrada no catálogo e use `data-help="chave"` no HTML ou `helpButton('chave')` em templates. O teste de frontend falha se um `?` apontar para chave inexistente ou se uma entrada ficar sem `?` na interface.
- Os textos descrevem a regra **do código**. Ao mudar uma regra, atualize a entrada correspondente.

## 7. Performance e consistência

- **Estoque**: clique reflete na tela imediatamente; cliques no mesmo produto são agrupados por 400 ms e enviados como **um** `adjustStock(id, delta)` com **uma** movimentação consolidada (`+++++` → `+5`; `+−+−` → nenhuma chamada). Cliques durante uma requisição formam o lote seguinte. Falha → volta ao último valor confirmado e reconcilia com `getStockSnapshot()`.
- **Lock** apenas na seção crítica (`tryLock` + revalidação dentro do lock + `flush` antes de liberar).
- **Leituras**: cada aba no máximo uma vez por execução; tabelas de log (`MOVIMENTACOES`, `COMPRAS`, `SESSOES_COMPRA`, `IMPORTACOES`) recebem append sem ler o histórico.
- **Escritas**: somente as linhas alteradas; appends/updates agrupados em unidade de trabalho com rollback.
- **Cache (CacheService)**: somente `CATEGORIAS`, `MERCADOS`, `CONFIG` (5 min) e agregados de gasto (10 min), invalidados nas mutations relacionadas. Estoque, lista, compras e movimentações **nunca** vêm de cache.
- **Estado do frontend**: produtos, categorias, mercados, configurações, lista, índice de barcodes e aliases (carregados sob demanda).
- **Perfil**: `adjustStock` devolve `perf.steps` (`lockWait`, `readProducts`, `writeStock`, `syncSmartList`, `writeMovement`, `unlockFlush`); P50/P95 reais ficam em **Configurações › Diagnóstico**. Com `DEBUG_PERFORMANCE = TRUE` o JSON do perfil vai para o log de execuções.

## 8. Barcode, OCR, NFC-e e importação (100% gratuitos)

- **Câmera**: `getUserMedia()` só após clique. `diagnoseCameraCapability()` classifica `AVAILABLE`, `API_UNAVAILABLE`, `INSECURE_CONTEXT`, `BLOCKED_BY_EMBEDDING`, `USER_DENIED`, `NO_CAMERA`, `CAMERA_BUSY`, `CONSTRAINT_ERROR`, `UNKNOWN`. No iframe do Apps Script a câmera ao vivo costuma ser bloqueada pela Permissions Policy; o app mostra "Câmera ao vivo não está disponível neste contexto" e oferece **Tirar foto** (`<input type="file" accept="image/*" capture="environment">`), **Escolher imagem** ou **Digitar código**.
- **Barcode**: `BarcodeDetector` nativo; fallback **ZXing Browser 0.2.1** (open source, lazy). EAN-13, EAN-8, UPC-A, UPC-E, CODE-128, QR. Busca no índice local; código desconhecido → *Cadastrar produto* com o código preenchido.
- **Dados do produto por código (cascata gratuita, só o código é enviado)**: 1) Open Food Facts / Products / Beauty / Pet Food (sem chave); 2) **Cosmos (Bluesoft)**, a base brasileira de GTIN, se houver token gratuito em *Configurações › Fontes gratuitas* (o app para em 23 consultas/dia; limite gratuito 25) — sugere categoria pelo NCM; 3) **UPCitemdb** trial (sem cadastro, o app para em 90/dia; pode ser desligado). Cache de 6 h; falhas transitórias não entram no cache. Depois que o código é vinculado, a leitura é local.
- **Aprendizado de GTIN**: ao confirmar uma importação, o código de barras de cada item associado (a NFC-e traz o código do item) é gravado em `PRODUTO_BARCODES`. Um código já ativo em outro produto nunca é "roubado" (fica só contado como conflito).
- **OCR**: **Tesseract.js 5** (lazy, Web Worker, idioma `por`), pré-processamento em Canvas (resize, cinza, contraste, limiar de Otsu, rotação, recorte; opção de imagem original), progresso e cancelamento.
- **Leitura por IA (Gemini, opcional, desligada por padrão)**: exige chave gratuita do Google AI Studio (sem billing) em *Configurações › Fontes gratuitas*. Aviso: no plano gratuito o Google pode usar o conteúdo enviado para melhorar seus produtos. O app limita a 40 leituras/dia, saneia a resposta (tipos, tamanhos, GS1) e marca os itens com confiança baixa: a revisão é obrigatória como em qualquer outra fonte. Modelo padrão `gemini-flash-lite-latest` (alterável).
- **Parser PT-BR**: estabelecimento, CNPJ, data, hora, itens (linha única, duas linhas, peso), total; aceita `5,49`, `R$ 5,49`, `1.234,56`.
- **Matching** (sem IA): barcode → alias → nome exato → marca + nome → similaridade (tokens + Jaro-Winkler + Levenshtein). `≥ 0,93` forte (pré-selecionado), `0,80–0,929` sugestão (um toque para aceitar), `< 0,80` sem associação. Nenhum item é gravado sem **Confirmar importação**.
- **NFC-e (diagnóstico)**: se a consulta falhar, a tela mostra o motivo real (permissão, certificado, HTTP, rede) e oferece *Tentar novamente*. No editor, `diagnoseLastNfce()` consulta a última NFC-e lida e registra no log o que o portal devolveu (sem gravar nada).
- **NFC-e**: QR interpretado localmente (URL, chave, UF, CNPJ, modelo). Uma consulta gratuita à página pública (`https://*.gov.br`); se houver CAPTCHA, bloqueio ou falha, **não há contorno** — o app oferece: **Abrir nota no navegador e colar** (a página abre no seu navegador, com a sua conexão; você copia o conteúdo e cola no app, que lê os itens com o mesmo parser por texto/HTML), foto do cupom, galeria ou entrada manual. *Colar texto da NFC-e* também está no menu da câmera.
- **Associar a uma compra já registrada (anti-duplicação)**: na revisão, o bloco *Este cupom é de uma compra que você já registrou?* (Não, compra nova · Sim, vincular) lista as compras finalizadas dos últimos 45 dias. Se a mesma NFC-e (chave de 44 dígitos do QR, da página colada ou do texto do cupom, com DV validado) já foi importada, a compra dela vem selecionada com aviso. Senão, o app sugere a compra mais parecida (produtos em comum, data, mercado, total). Cada item tem *Como tratar este item?*: **Já estava registrado nesta compra** (+0; fica no resumo da importação e ensina o alias), **Somar apenas o que falta** (compra tem 2, cupom mostra 3 → +1), **Adicionar toda a quantidade do cupom** ou **Ignorar este item** (sacola, desconto, leitura errada: não entra na compra, no resumo nem no aprendizado). Os itens somados entram no estoque e passam a compor aquela compra (total e número de itens atualizados, sem criar compra nova). O backend recalcula o que já está registrado e **bloqueia** importar de novo, como compra nova, uma NFC-e já importada; isso só é permitido com confirmação explícita.
- **Impacto antes de confirmar (v4.6)**: cada item mostra um selo — ✓ *Já registrado* (Estoque +0), △ *Diferença*, + *Novo*, ⚠ *Soma de novo*, — *Ignorado* — com a quantidade na unidade de estoque. Acima do botão, *O que vai acontecer* conta as situações e lista o **estoque que será adicionado por produto** (sem somar unidades diferentes); o botão diz quantos produtos mudam (ou "nada muda no estoque"). *Adicionar toda a quantidade* num item que já tinha quantidade registrada pede confirmação, porque duplica estoque. A regra de cálculo (`importItemEffect`) é a mesma de `reconcileImportItems_` no backend.
- **Pipeline**: `BARCODE | OCR | NFCE | MANUAL → ParsedPurchase → Normalize → Match → Review → Confirm → Persist` (`confirmImportedPurchase` grava estoque, compras, movimentações, aliases, sessão e importação em um lock curto e devolve deltas).

## 9. Testes

| Comando | O que valida |
|---|---|
| `npm test` | Tudo abaixo, menos o E2E |
| `node dev/static-check.js` | includes, endpoints chamados × públicos, `data-action` × handlers, IDs, sintaxe, duplicidades, `getAppData` só no boot, ausência de API paga, texto corrompido e **governança da documentação** (versão e contagem real de testes em README, CHANGELOG, ROADMAP e checklist) |
| `node dev/run-gas-tests.js` | 93 casos do domínio (`src/domain/Tests.js`) contra um mock rápido em memória, com contagem de chamadas para o benchmark |
| `node --no-warnings dev/run-server-tests.ts` | a mesma suíte do domínio contra o **servidor real** (SQLite + serviços locais) e 8 casos do servidor HTTP: acesso só por loopback/Tailscale, Funnel recusado, CSRF, funções internas fechadas, Morador vindo da Tailscale, persistência após reiniciar, acesso pelo celular (com uma Tailscale simulada) e atalhos de inicialização |
| `node dev/run-frontend-tests.js` | 41 casos de lógica pura: catálogo de ajuda (estrutura e cobertura de todo `?`), impacto da revisão de importação, locais da casa, unidade de estoque (perfis, conversões, rótulos), fila offline, sync local-first, alias por mercado e resumo da revisão, planejamento (consumo, Home inteligente), parser PT-BR, matching e thresholds, QR/chave NFC-e, GS1, reconciliação com compra registrada |
| `npm run test:e2e` | 54 cenários (3 exigem `ZXING_FILE`) no Chromium (Playwright) contra o **servidor real** (SQLite em memória), com latência simulada de 700 ms, rede caída e falha forçada |
| `npm run build:exe [alvo]` | gera o executável (`dev/build-exe.mjs`); o workflow `release.yml` gera e testa os de Windows, macOS e Linux a cada tag `v5.*` |
| `node dev/benchmark.js <pasta_do_domínio_anterior>` | custo por operação (leituras e gravações na camada de dados) — não mede tempo real |

Suíte do domínio: 93 casos (`runRegressionTests()`; na sua instalação, com o servidor parado: `npm run casa -- runRegressionTests`). Consulte `TEST_CHECKLIST.md` para os testes manuais em dispositivo real.

> **Fonte única de versão e contagens:** `APP.VERSION` (`src/domain/Config.js`) e os próprios arquivos de teste. `node dev/static-check.js` falha se README, CHANGELOG, ROADMAP ou checklist divergirem — atualize a documentação no mesmo commit.

### Feature flags

*Configurações › Recursos* liga/desliga recursos sem reiniciar o servidor (chaves `FF_*` na tabela `CONFIG`, defaults em `FEATURE_FLAGS`/`Config.js`): leitura por IA, inteligência de preço, orçamento por categoria, comparação de mercados, consumo/cobertura, Home inteligente, desfazer, dados locais e fila offline. O backend recusa endpoints de recursos desligados. *Redefinir predefinições* religa os defaults.

### Observabilidade

*Configurações › Diagnóstico* mostra, por aparelho e sem dados pessoais: P50/P95 de boot, `adjustStock`, `saveMarket`, `saveSettings`, `finalizePurchase`, confirmação de importação, consulta de código, consulta de NFC-e e OCR local, e o **desfecho de cada endpoint** (sucesso, timeout, erro, rollback) com taxa de falha. *Copiar relatório* gera o markdown para o gate.

## 10. Troubleshooting

- **O celular não abre o app:** confira se a Tailscale está ligada no celular e no computador, se o app está aberto no computador e se *Configurações › Acesso pelo celular* diz "Pronto".
- **"A porta 8787 já está em uso":** outro programa usa a porta. Feche-o ou use outra (`CASA_PORT`), e publique a mesma porta no `tailscale serve`.
- **Ativar acesso pelo celular dá erro de permissão (Linux):** rode uma vez `sudo tailscale set --operator=$USER`.
- **"Acesso permitido apenas pela Tailscale ou pelo próprio computador":** o servidor só aceita conexões locais. Não exponha a porta 8787 na rede; use `tailscale serve`.
- **"Este app não pode ser publicado na internet (Tailscale Funnel)":** desligue o Funnel (`tailscale funnel reset`) e use `tailscale serve`.
- **Câmera ao vivo indisponível:** ela exige HTTPS. Use o endereço `https://…ts.net`, não o `http://` do computador; ou use *Tirar foto do código*.
- **Tabela ou coluna ausente / "registro sem produto_id":** com o servidor parado, `npm run casa -- migrateToLatestVersion` e depois `npm run casa -- healthCheck`.
- **Mudança não aparece:** pare e inicie o servidor de novo (`npm start`); o app monta a página na inicialização.
- **OCR lento na primeira vez:** o modelo português é baixado sob demanda; depois o worker é reutilizado na sessão.
- **NFC-e sem itens:** o portal do seu estado pode exigir CAPTCHA ou recusar a consulta automática; use *Abrir nota no navegador e colar* ou a foto do cupom.
- **Código sem dados:** cadastre o token gratuito do Cosmos (cosmos.bluesoft.com.br) em *Configurações › Fontes gratuitas*; o uso do dia aparece ao lado.
- **Diagnóstico de lentidão:** *Configurações › Diagnóstico* mostra P50/P95 reais e as etapas do último ajuste. `CASA_LOG=1 npm start` registra cada chamada no terminal.

## 11. Custos

Nenhuma API paga ou serviço com cobrança é utilizado: o servidor roda no seu computador; o app usa APIs do navegador, ZXing e Tesseract.js (open source, carregados sob demanda via jsDelivr), a página pública gratuita da NFC-e e, como fallback opcional, planos gratuitos sem billing: Open Food Facts (e família), Cosmos (25 consultas/dia com token), UPCitemdb trial (100/dia) e Gemini via Google AI Studio (desligado por padrão). A Tailscale é gratuita para uso pessoal. O app para antes dos limites gratuitos; nenhum desses planos pede cartão.
