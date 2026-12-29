# Casa — Estoque e Compras (Google Apps Script + Google Sheets)

Web App mobile-first para estoque doméstico, lista inteligente, modo mercado, histórico de compras e importação de compras por **código de barras, foto de cupom (OCR), QR da NFC-e ou lançamento manual** — tudo gratuito, sem APIs pagas.

- **Banco de dados:** a própria planilha Google Sheets (uma aba por tabela).
- **Backend:** Google Apps Script (V8), arquivos `.gs`.
- **Frontend:** HTML Service (`Index.html` + parciais), servido como Web App.
- **Versão:** `APP_VERSION 4.8.0` · `SCHEMA_VERSION 16`.
- **Licença:** [MIT](LICENSE) · **Instale a sua cópia:** [Self-hosting](#3-self-hosting-instale-a-sua-cópia) · **Contribuir:** [`CONTRIBUTING.md`](CONTRIBUTING.md) · **Segurança:** [`SECURITY.md`](SECURITY.md).
- **Próximas versões:** [`ROADMAP.md`](ROADMAP.md).
- **Histórico de versões:** [`CHANGELOG.md`](CHANGELOG.md) — o que mudou em cada versão, migração e implantação necessárias.

> Este projeto é **Apps Script**: não há build nem servidor próprio. Os arquivos deste repositório são enviados via `clasp` (ou copiados) para o projeto de script vinculado à sua planilha. `dev/` (ferramentas locais em Node), `.github/` e a documentação **não** vão para o Apps Script (`.claspignore`).

---

## 1. Arquitetura

`code.gs` é uma fachada fina de endpoints; `Index.html` é só a composição dos parciais. Regras de negócio ficam no módulo do domínio; acesso ao Sheets fica **somente** em `Repository.gs`.

### Camadas (item 27 do plano)

```
Frontend (Scripts_*.html)  → google.script.run → code.gs (fachada fina)
code.gs                    → serviços de domínio (Products, StockFast, Purchases, Imports, ShoppingList, Stats, Insights, Waste, Baskets, Sync…)
serviços de domínio        → Repository.gs (único ponto que conhece o Google Sheets)
Repository.gs              → SpreadsheetApp (planilha)
```

Regras: domínio não chama `SpreadsheetApp` diretamente; abas derivadas (`*_STATS`) só são escritas por `Stats.gs`; lógica pura do frontend (`Scripts_ImportCore`, `Scripts_Planning`, `Scripts_SyncCore`) não toca DOM nem servidor e é testada em Node. Trocar o Sheets por outro banco significa reimplementar `Repository.gs` (não está planejado).

### Backend (`.gs`)

| Arquivo | Responsabilidade |
|---|---|
| `Config.gs` | Versões, schemas, metadados de "linha real" (`TABLE_META`), enums e **fonte única dos defaults** (`getDefaultConfig_()`) |
| `Repository.gs` | Camada única de leitura/escrita: `readTable_()`, `isMeaningfulDataRow_()`, memo por execução, escrita pontual por linha, `appendLog_()`, `findRowById_()` (TextFinder), unidade de trabalho com rollback (`createUnitOfWork_()`), CONFIG e CacheService |
| `Utils.gs` | Lock de seção crítica (`withDocumentLock_`), conversões, perfil por etapa (`perf_()`), amostras de P50/P95 |
| `Setup.gs` | `setupApp()`, bootstrap rápido, `migrateToLatestVersion()`, limpeza de resíduos, `healthCheck()` somente leitura, demo |
| `Products.gs` | Produtos, categorias, mercados; decoração de produtos/itens para deltas |
| `StockFast.gs` | Caminho crítico do `+`/`−`/`Zerou` e **lista inteligente incremental** (`syncSmartListForProduct_`) |
| `ShoppingList.gs` | Lista manual, sincronização global diária (recorrência/previsão) |
| `Purchases.gs` | Sessões, **cancelamento**, finalização e compra rápida em batch |
| `Units.gs` | Embalagem e preço por unidade (R$/kg, R$/L, R$/un): leitura do tamanho no texto e cálculo |
| `Barcodes.gs` | `PRODUTO_BARCODES`: vários códigos por produto, código ativo único, dígito verificador GS1, aprendizado de GTIN na importação |
| `ProductLookup.gs` | Dados do produto por código em cascata gratuita: Open Food Facts (família) → Cosmos (token gratuito) → UPCitemdb |
| `Access.gs` | Quem pode abrir o app: página explicativa para contas sem acesso à planilha (modo família) |
| `Environment.gs` | Ambiente DEV/PROD (`APP_ENV`) e feature flags (`featureEnabled_`) |
| `StockUnits.gs` | **Unidade de estoque** (v4.4): perfil do produto (UNIDADE/CONTAGEM/ESTIMADA/MEDIDA), conversão compra ↔ estoque, arredondamento, preço por unidade de estoque |
| `Integrations.gs` | Fontes opcionais de fallback: segredos em Script Properties, status público e cotas diárias |
| `DriveOcr.gs` | OCR gratuito do Google Drive (arquivo temporário excluído no mesmo pedido) |
| `AiExtract.gs` | Leitura de cupom por IA (Gemini, plano gratuito) — opcional, desligada por padrão |
| `Imports.gs` | Rascunhos de importação, aliases, `confirmImportedPurchase()` em batch |
| `ImportReconcile.gs` | Associar cupom/QR a uma compra **já registrada**: nota já importada (chave de 44 dígitos), compras recentes com itens, tratamento por item (já registrado / só o que falta / tudo / ignorar) |
| `Nfce.gs` | Interpretação do QR da NFC-e, consulta pública gratuita (sem contorno de CAPTCHA) e leitura do texto colado da página |
| `Stats.gs` | Analytics materializado: reconstrução das abas `*_STATS`, janelas móveis de preço, consumo aparente, leitura barata no boot |
| `Insights.gs` | Price Intelligence, preço por mercado com amostra, orçamento por categoria, projeção do mês pelo ritmo histórico, contexto da compra (fora do padrão) |
| `Waste.gs` | Consumir / Acabou (CONSUMO) e Descartar (PERDA + DESCARTES), resumo de desperdício |
| `Baskets.gs` | Cestas: salvar, arquivar e adicionar à lista (descontando o estoque, com/sem opcionais) |
| `Sync.gs` | Local-first: `getChangesSince` (produtos alterados desde o último sync + tabelas pequenas completas) |
| `Analytics.gs` | Payload de boot (`buildAppData_`), agregados de gasto em cache, detalhes, P50/P95 |
| `Reset.gs` | Redefinir predefinições e redefinir tudo (preservando categorias reais) |
| `Backup.gs` | Backup manual e trigger semanal opcional |
| `Tests.gs` | `runRegressionTests()` em planilhas temporárias isoladas |
| `code.gs` | Endpoints públicos chamados por `google.script.run` |

### Frontend (`.html`)

| Arquivo | Responsabilidade |
|---|---|
| `Index.html` | Shell: inclui os parciais na ordem correta |
| `App.html` / `Camera.html` | Marcação das telas e diálogos (câmera, scanner, OCR, revisão, NFC-e) |
| `Help.html` / `Scripts_Help.html` | **Ajuda contextual**: diálogo único e catálogo `HELP_CONTENT` (29 tópicos) aberto pelos botões `?` (`data-help="chave"`) |
| `Styles.html` | Design system responsivo (mobile com navegação inferior; desktop com barra lateral) |
| `Scripts_Core.html` | Estado, `server()` **com timeout obrigatório**, `Store` (aplicação de deltas e resumo local) |
| `Scripts_Render.html` | Renderização das telas |
| `Scripts_Planning.html` | Lógica pura (testável em Node): plano de consumo, motivos da lista, avisos da Home inteligente |
| `Scripts_Household.html` | Consumir/Acabou/Descartar no produto, local do produto e filtro, cestas, desperdício no Histórico |
| `Scripts_StockUnits.html` | Lógica pura (testável em Node): mesma conversão de `StockUnits.gs`, rótulos "28 ovos", "≈ 0,93 bandeja", plural em português |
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
| `Scripts_Ocr.html` | Tesseract.js (lazy, Web Worker), pré-processamento em Canvas, progresso e cancelamento; fallbacks OCR do Drive e IA |
| `Scripts_Review.html` | `ImportPipeline` e tela de revisão obrigatória |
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

¹ **Abas derivadas** (`Stats.gs`): reconstruídas por completo a partir de `COMPRAS`/`SESSOES_COMPRA` quando ficam desatualizadas (após compra, importação, edição de produto ou reset; ao virar o dia; ao mudar a versão) — nunca no caminho do `+`/`−`. Não edite à mão; para forçar, rode `rebuildStats()` no editor.

IDs são UUIDs estáveis; número de linha nunca é identificador. **Nenhuma imagem é armazenada** — apenas texto extraído e metadados.

### Definição única de "linha real"

`isMeaningfulDataRow_()` considera registro somente a linha com conteúdo de negócio em alguma coluna do schema. São ignorados: células vazias, só espaços, `FALSE` isolado, colunas booleanas (checkboxes), colunas sem cabeçalho ou fora do schema e datas inválidas. O `healthCheck()` diferencia:

- linha vazia/residual → ignorada (vira **aviso** com instrução de limpeza);
- linha parcialmente preenchida sem ID → **problema** (`PRODUTOS: linha 4 preenchida sem produto_id`).

---

## 3. Self-hosting (instale a sua cópia)

Cada pessoa hospeda **a própria cópia**, de graça, na própria conta Google: a planilha é o banco de dados, o Apps Script é o servidor. Não existe servidor central e o projeto não recebe nenhum dado seu.

**Você precisa de:** uma conta Google (gratuita). Para o caminho recomendado, também **Node.js 20+** e o `git`.

### Caminho A — com `clasp` (recomendado, ~10 min)

O [`clasp`](https://github.com/google/clasp) é a ferramenta oficial do Google para enviar código ao Apps Script. Os scripts abaixo usam o `clasp` 3 via `npx` (nada a instalar globalmente).

1. Ative a **API do Google Apps Script** na sua conta: <https://script.google.com/home/usersettings>.
2. Baixe o código e entre na pasta:
   ```bash
   git clone <URL deste repositório> casa && cd casa
   ```
3. Entre com a sua conta Google: `npm run login`.
4. Crie a **sua** planilha + projeto de script vinculado: `npm run create`. Isso grava `.clasp.json` (fica fora do git) e preserva o `appsscript.json` do repositório.
5. Envie o código: `npm run push` (só você acessa) ou `npm run push:familia` (ver *Quem pode abrir o app*). Antes de enviar, ele roda a verificação estática e os testes; se algo falhar, nada é enviado.
6. Abra a planilha criada (o `clasp` mostra o link ao final do passo 4; ela também aparece no seu Google Drive) › **Extensões › Apps Script**. Execute **`setupApp`** e autorize: Planilhas, Drive (backup e OCR do Drive) e **conexão com serviço externo** (NFC-e e consulta de códigos).
7. **Implantar › Nova implantação › Aplicativo da Web**. Confira *Executar como* e *Quem pode acessar* (devem refletir o modo escolhido no passo 5) e copie a URL.
8. Abra a URL no celular e adicione à tela inicial (Android/Chrome: ⋮ › *Adicionar à tela inicial*; iPhone/Safari: Compartilhar › *Adicionar à Tela de Início*).

Opcional: `seedDemoData()` cria dados de exemplo (só numa planilha sem produtos); `healthCheck()` deve devolver `ok: true`.

### Caminho B — sem instalar nada (manual)

1. Crie uma planilha vazia no Google Sheets › **Extensões › Apps Script**.
2. Crie cada arquivo com o **mesmo nome** deste repositório (o editor omite a extensão): todos os `.gs` e `.html` da raiz. `dev/`, `.github/` e os `.md` **não** vão para o Apps Script.
3. Em **Configurações do projeto**, marque "Mostrar arquivo de manifesto `appsscript.json`" e substitua o conteúdo pelo deste repositório.
4. Siga os passos 6 a 8 do caminho A.

São mais de 60 arquivos: o caminho A evita erros de cópia e torna as atualizações um comando.

### Quem pode abrir o app

O controle de acesso é feito pelo próprio Google, na implantação. **O padrão do repositório é o mais seguro.**

| Modo | Implantação | Quem entra | Como ativar |
|---|---|---|---|
| **Somente eu** (padrão) | Executar como: *eu* · Acesso: *somente eu* | Só a sua conta Google | `npm run push` |
| **Família** | Executar como: *usuário que acessa o app* · Acesso: *qualquer pessoa com Conta do Google* | Cada pessoa com a própria conta, **somente se a planilha foi compartilhada com ela como Editor** | `npm run push:familia` (ou grave `familia` no arquivo `.webapp-mode` para virar o seu padrão) |

No **modo família**:
- compartilhe a planilha (Compartilhar › e-mail da pessoa › **Editor**) e envie a URL do app;
- no primeiro acesso, cada pessoa autoriza o app com a própria conta. Como o projeto é seu e não passou pela verificação do Google, aparece o aviso "O Google não verificou este app": é esperado, siga em *Avançado › Acessar*;
- quem abrir a URL sem acesso à planilha vê uma página explicando o que fazer, sem nenhum dado;
- editores da planilha também conseguem abrir o projeto de script e ver os tokens das Fontes gratuitas (ver [`SECURITY.md`](SECURITY.md)).

> ⚠️ **Nunca** publique com *Executar como: eu* + *Qualquer pessoa*: o app roda com as suas permissões para qualquer conta que tenha a URL, e o código não tem como saber quem está acessando.

No caminho manual, o modo família é configurado trocando a seção `webapp` do `appsscript.json` por `{"executeAs": "USER_ACCESSING", "access": "ANYONE"}` antes de implantar.

## 4. Atualizar uma instalação

1. Baixe a versão nova: `git pull` (ou baixe os arquivos de novo no caminho manual). Leia no [`CHANGELOG.md`](CHANGELOG.md) se a versão exige migração.
2. Envie: `npm run push` (ou `npm run push:familia`).
3. **Implantar › Gerenciar implantações › Editar (lápis) › Versão: Nova versão › Implantar.** Salvar ou enviar o código não atualiza uma implantação versionada.
4. A migração de schema roda **automaticamente no primeiro acesso** após a atualização. Para rodar à mão, use `migrateToLatestVersion()` no editor (idempotente; não semeia dados). Confira `ok: true` e `avisos: []`.
5. No app: **Configurações › Diagnóstico › Executar**.

Instalações anteriores à 3.2.0: rode `migrateToLatestVersion()` uma vez (cria `PRODUTO_BARCODES` e colunas novas, remove checkboxes residuais, migra `PRODUTOS.barcode`) e ative **Serviços › Drive API** se o manifesto não foi atualizado.

## 5. Ambientes de teste (DEV) e produção

Para testar versões novas sem tocar nos dados reais, crie uma **segunda** instalação (planilha + projeto) e marque-a como DEV: no editor, execute `setEnvironmentDev` (o app mostra o selo **DEV**). Na real, `setEnvironmentProd`. Com `clasp`, guarde o `.clasp.json` de cada uma como `.clasp.dev.json` e `.clasp.prod.json` e use `dev/clasp-env.sh dev|prod [push|deploy]` (aceita `WEBAPP_MODE=eu|familia`).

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

- **Abrir na hora**: o estado do app fica salvo no aparelho (IndexedDB, por implantação). Ao abrir, o app pinta com esses dados (*"Dados salvos há N min · atualizando…"*) e chama `getChangesSince`, que devolve só os **produtos alterados** desde o último sync (por `atualizado_em`, com margem de 2 min) + ids arquivados; lista pendente, categorias, mercados, configurações, sessões recentes, códigos e indicadores vêm completos (são pequenos).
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
- **OCR do Google Drive (fallback, gratuito)**: botão *OCR do Google Drive* na preparação da foto e na revisão. A foto (JPEG reduzido) vira um Google Docs temporário no Drive de quem implantou o app, o texto é exportado e o arquivo é **excluído permanentemente** no mesmo pedido (inclusive em caso de erro). Nada vai para a planilha além do texto da revisão.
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
| `runRegressionTests()` (editor do Apps Script) | 95 casos em planilhas temporárias: os 23 obrigatórios, resíduos de checkbox, migração, reset, barcode, importação, NFC-e, associação a compra existente, fallbacks (cascata de códigos, cotas, GTIN aprendido, texto colado, OCR do Drive, IA), regras de estoque, feature flags, ambiente, estatísticas materializadas, inteligência de preço, orçamento por categoria, projeção, comparador de cesta, consumo, lista 2.0, naturezas de movimentação, descarte, cestas, desfazer, histórico de importações, alias por mercado, sync incremental, concorrência, idempotência, unidade de estoque e acesso (modo família). Tokens, cotas e `APP_ENV` reais são salvos e restaurados |
| `runPerformanceBenchmark()` (editor do Apps Script) | P50/P95/máx **somente dos endpoints** (estoque, mercado, configurações, cancelamento, healthCheck, boot) em planilha temporária com volume realista |
| `node dev/static-check.js` | includes, endpoints chamados × públicos, `data-action` × handlers, IDs, sintaxe, duplicidades, `getAppData` só no boot, ausência de API paga, texto corrompido e **governança da documentação** (versão e contagem real de testes em README, CHANGELOG, ROADMAP e checklist) |
| `node dev/run-gas-tests.js` | executa `Tests.gs` localmente contra um mock do Apps Script |
| `node dev/run-frontend-tests.js` | 41 casos de lógica pura: catálogo de ajuda (estrutura e cobertura de todo `?`), impacto da revisão de importação, locais da casa, unidade de estoque (perfis, conversões, rótulos), fila offline, sync local-first, alias por mercado e resumo da revisão, planejamento (consumo, Home inteligente), parser PT-BR, matching e thresholds, QR/chave NFC-e, GS1, reconciliação com compra registrada |
| `NODE_PATH=$(npm root -g) node dev/e2e.js` | 53 cenários (3 exigem `ZXING_FILE`) no Chromium (Playwright) com latência RPC simulada de 700 ms |
| `node dev/benchmark.js <versão_anterior>` | custo por operação (chamadas ao Sheets e células) — não mede tempo real |

Consulte `TEST_CHECKLIST.md` para os testes manuais em dispositivo real.

> **Fonte única de versão e contagens:** `APP.VERSION` (Config.gs) e os próprios arquivos de teste. `node dev/static-check.js` falha se README, CHANGELOG, ROADMAP ou checklist divergirem — atualize a documentação no mesmo commit.

### Ambientes DEV e PROD

Use **duas planilhas, dois projetos Apps Script e o mesmo código**:
1. Faça uma cópia da planilha real (*Arquivo › Fazer uma cópia*) — o projeto de script vinculado é copiado junto. Essa cópia é o **DEV**.
2. Em cada projeto, no editor, selecione na lista de funções e execute **`setEnvironmentDev`** (cópia de testes) ou **`setEnvironmentProd`** (planilha real) — o botão *Executar* não passa argumentos, por isso existem essas duas funções. Em DEV o app mostra o selo vermelho **DEV** no topo e o relatório de desempenho é marcado com o ambiente.
3. Com `clasp`: crie `.clasp.dev.json` e `.clasp.prod.json` (`{"scriptId":"…","rootDir":"."}`) e publique com `dev/clasp-env.sh dev` (testes + push) e, depois de validado, `dev/clasp-env.sh prod deploy`.
4. Teste migração, reset, OCR novo e flags **sempre no DEV** antes do PROD.

### Feature flags

*Configurações › Recursos* liga/desliga recursos sem nova implantação (chaves `FF_*` na aba `CONFIG`, defaults em `FEATURE_FLAGS`/Config.gs): OCR do Drive, leitura por IA, inteligência de preço, orçamento por categoria, comparação de mercados, consumo/cobertura, Home inteligente, desfazer, dados locais e fila offline. O backend recusa endpoints de recursos desligados. *Redefinir predefinições* religa os defaults.

### Observabilidade

*Configurações › Diagnóstico* mostra, por aparelho e sem dados pessoais: P50/P95 de boot, `adjustStock`, `saveMarket`, `saveSettings`, `finalizePurchase`, confirmação de importação, consulta de código, consulta de NFC-e e OCR (local e Drive), e o **desfecho de cada endpoint** (sucesso, timeout, erro, rollback) com taxa de falha. *Copiar relatório* gera o markdown para o gate.

## 10. Troubleshooting

- **"registro sem produto_id" em massa / reset revertido**: execute `migrateToLatestVersion()` (remove checkboxes residuais).
- **Aba ou coluna ausente**: `migrateToLatestVersion()` e depois `healthCheck()`.
- **Mudança não aparece no Web App**: crie uma nova versão da implantação.
- **Câmera ao vivo indisponível**: esperado dentro do Apps Script; use *Tirar foto*.
- **OCR lento na primeira vez**: o modelo português é baixado sob demanda; depois o worker é reutilizado na sessão.
- **NFC-e sem itens**: o portal do seu estado pode exigir CAPTCHA ou recusar o servidor do Google; use *Abrir nota no navegador e colar* ou a foto do cupom.
- **OCR do Drive: "Ative o serviço avançado Drive API"**: no editor, **Serviços → + → Drive API** (ou copie o `appsscript.json`), rode `migrateToLatestVersion()` e autorize.
- **Código sem dados**: cadastre o token gratuito do Cosmos (cosmos.bluesoft.com.br) em *Configurações › Fontes gratuitas*; o uso do dia aparece ao lado.
- **Diagnóstico de lentidão**: Configurações › Diagnóstico mostra P50/P95 reais e as etapas do último ajuste.
- **"Você ainda não tem acesso"** (modo família): a planilha não foi compartilhada com a conta que abriu o app, ou a pessoa está logada em outra conta Google. Compartilhe como **Editor** com o e-mail mostrado na página.
- **Família não consegue abrir depois de uma atualização**: o envio foi feito no modo "somente eu". Envie de novo com `npm run push:familia` (ou grave `familia` em `.webapp-mode`) e publique uma nova versão.
- **`npm run push` diz que o appsscript.json não é o do repositório**: o `clasp` trocou o manifesto. Restaure com `git checkout appsscript.json`.
- **`npm run create` falha**: confira `npm run login` e se a API do Apps Script está ativa em <https://script.google.com/home/usersettings>.

## 11. Custos

Nenhuma API paga ou serviço com cobrança é utilizado: somente Apps Script/Sheets/Drive, APIs do navegador, ZXing e Tesseract.js (open source, carregados sob demanda via jsDelivr), a página pública gratuita da NFC-e e, como fallback opcional, planos gratuitos sem billing: Open Food Facts (e família), Cosmos (25 consultas/dia com token), UPCitemdb trial (100/dia) e Gemini via Google AI Studio (desligado por padrão). O app para antes dos limites gratuitos; nenhum desses planos pede cartão.
