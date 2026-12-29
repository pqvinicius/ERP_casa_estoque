# Histórico de versões

Registro permanente do que mudou em cada versão do app **Casa — Estoque e Compras** (Google Apps Script + Google Sheets).
Formato: mais recente no topo. Cada entrada indica versão do app, versão do schema das abas, o que mudou, se exige migração e se exige nova implantação.

> **Regra:** toda alteração que muda comportamento, schema ou instalação deve acrescentar uma entrada aqui no mesmo commit/PR (ver `AGENTS.md`).

| Versão | Schema | Data | Migração | Nova implantação | Detalhes |
|---|---|---|---|---|---|
| 5.1.1 | 16 | 2026-12-29 | Não | Sim (baixar o executável ou `git pull`) | Correções da revisão das telas |
| 5.1.0 | 16 | 2026-12-29 | Não | Baixar o executável | Executável de dois cliques e acesso pelo celular sem terminal; instalação com ajuda de IA |
| 5.0.0 | 16 | 2026-12-29 | Não (dados da 4.8 entram pelo importador da 5.4) | Nova instalação | Servidor local: Node.js + SQLite no computador da Casa, acesso pela Tailscale |
| 4.8.0 | 16 | 2026-12-28 | Não | Sim (atenção ao modo de acesso) | Open source: licença MIT, self-hosting com `clasp`, acesso seguro por padrão e modo família |
| 4.7.0 | 16 | 2026-10-02 | Não | Sim | Ajuda contextual (?) centralizada: 29 tópicos em um catálogo único |
| 4.6.0 | 16 | 2026-10-01 | Não | Sim | Revisão de importação 2.0: tratamento por item em linguagem clara e impacto no estoque antes de confirmar |
| 4.5.0 | 16 | 2026-10-01 | Não | Sim | Estoque › Locais: o que tem e o que está acabando em cada local da casa |
| 4.4.0 | 16 | 2026-10-01 | Automática no 1º acesso | Sim | Unidade de estoque: embalagem de compra ≠ unidade de consumo |
| 4.3.1 | 15 | 2026-10-01 | Não | Sim | Hotfix: `setEnvironmentProd`/`setEnvironmentDev` para executar no editor |
| 4.3.0 | 15 | 2026-10-01 | Automática no 1º acesso | Sim | Concorrência otimista + fila offline idempotente |
| 4.0.0 | 14 | 2026-10-01 | Não | Sim | Local-first: IndexedDB + sync incremental |
| 3.10.0 | 14 | 2026-10-01 | Automática no 1º acesso | Sim | Desfazer, histórico de importações, só pendências, alias por mercado |
| 3.9.0 | 13 | 2026-10-01 | Automática no 1º acesso | Sim | Consumo/descarte com natureza, desperdício, local do produto, cestas |
| 3.6.0 | 12 | 2026-10-01 | Automática no 1º acesso | Sim | Consumo e cobertura, Lista 2.0 (vários motivos), Home inteligente |
| 3.5.0 | 11 | 2026-10-01 | Automática no 1º acesso | Sim | Comparador de cesta entre mercados |
| 3.4.0 | 10 | 2026-10-01 | Automática no 1º acesso (ou `migrateToLatestVersion()`) | Sim | Price Intelligence, orçamento por categoria, projeção do mês, compra fora do padrão |
| 3.3.0 | 9 | 2026-10-01 | Automática no 1º acesso (ou `migrateToLatestVersion()`) | Sim | Analytics materializado (`*_STATS`) |
| 3.2.10 | 8 | 2026-10-01 | Não | Sim | Governança: docs×versão×testes, feature flags, DEV/PROD, desfecho das chamadas |
| 3.2.9 | 8 | 2026-10-01 | Não | Sim | Mínimo = ideal: estoque no mínimo é OK (não vai para a lista nem alerta) |
| 3.2.8 | 8 | 2026-10-01 | Automática no 1º acesso (ou `migrateToLatestVersion()`) | Sim | Associar cupom/QR a compra já registrada (anti-duplicação de estoque) |
| 3.2.7 | 7 | 2026-09-30 | Não (autorizar Drive API) | Sim | Fallbacks gratuitos: colar NFC-e, Cosmos/UPCitemdb, GTIN aprendido, OCR do Drive, IA opcional |
| 3.2.6 | 7 | 2026-09-30 | Não | Sim | Dados do produto por código (bases abertas) · NFC-e MG e diagnóstico |
| 3.2.5 | 7 | 2026-09-30 | Não | Sim | Modo mercado: adicionar fora da lista · filtro por categoria |
| 3.2.4 | 7 | 2026-09-29 | Não | Sim | Lista › aba Sugestões (próximos do mínimo) |
| 3.2.3 | 7 | 2026-09-29 | Não | Sim | Cadastro: obrigatórios marcados e autocomplete anti-duplicação |
| 3.2.2 | 7 | 2026-09-29 | `migrateToLatestVersion()` (recomendado) | Sim | Preço por kg / L / unidade |
| 3.2.1 | 6 | 2026-09-29 | Não (bootstrap automático) | Sim | Hotfix: boot resiliente a parcial ausente |
| 3.2.0 | 6 | 2026-09-29 | `migrateToLatestVersion()` | Sim | `RELATORIO_V3.2.md` |
| 3.0.1 | — | anterior | `migrateToLatestVersion()` | Sim | `HOTFIX_CANCEL_RESET.md` (histórico) |
| 3.0.0 | — | anterior | `migrateToLatestVersion()` | Sim | `RELEASE_V3.md` (histórico) |

---

## [5.1.1] — 2026-12-29 · schema 16

Correções encontradas na revisão das telas.

### Corrigido
- Modo mercado: com o orçamento do mês estourado, o campo "Orçamento desta compra" vinha preenchido com o saldo negativo e o navegador bloqueava "Iniciar compra" sem explicar. Agora o campo fica vazio nesse caso, e a compra inicia sem orçamento (#23).
- Computador: em telas com pouco conteúdo (Locais, Lista, Mercado), o conteúdo aparecia no meio da página, longe do cabeçalho. Agora começa logo abaixo dele, em todas as abas (#24).
- Detalhes de preço: os quadros (Último, Mediana, P25, P75, Mínimo, Máximo) passavam da borda do diálogo no computador, e no celular com valores longos. Agora ficam em 2 colunas dentro do diálogo, com o valor em tamanho que acompanha a tela; a Início continua com 4 cartões por linha no computador (#25).
- Detalhes de preço: um produto sem nenhuma compra mostrava "R$ 0,00" em todos os quadros, como se o preço fosse zero. Agora mostra "—" até haver uma compra com preço (#26).

### Migração
- Não há.

### Implantação
- Baixe o executável nas Releases, ou `git pull` + `npm start`.

## [5.1.0] — 2026-12-29 · schema 16

Instalar e usar sem terminal.

### Adicionado
- **Executável** (Node SEA: o Node e o app num arquivo só) para Windows, macOS (Apple Silicon e Intel) e Linux.
  - `npm run build:exe` gera o executável do sistema atual (ou de outro alvo, com o Node baixado de nodejs.org e o SHA-256 conferido).
  - O workflow `release.yml` gera e **testa cada executável no próprio sistema** (abre, responde `healthz`, página e `healthCheck`) e publica nas Releases a cada tag `v5.*`.
- **Modo aplicativo:**
  - pasta de dados do usuário por sistema (`%APPDATA%\Casa`, `~/Library/Application Support/Casa`, `~/.local/share/casa`);
  - uma instância só (abrir de novo reabre o navegador);
  - o navegador abre sozinho;
  - mensagens de erro que não fecham a janela antes de a pessoa ler;
  - `--background` para iniciar sem abrir o navegador.
- **Configurações › Acesso pelo celular** (só no próprio computador):
  - a Tailscale passo a passo (instalar, entrar, **Ativar acesso pelo celular**, que faz o `tailscale serve`);
  - endereço e QR code;
  - **Iniciar com o computador** (Windows: pasta Inicializar; macOS: LaunchAgent; Linux: autostart);
  - um cartão na Início convida a configurar.
- **`INSTALAR-COM-IA.md`**: roteiro para um assistente de IA instalar o app para quem não usa terminal. O `AGENTS.md` aponta para ele quem estiver ajudando a instalar.
- Tópico de ajuda "Acesso pelo celular".
- **Testes:**
  - servidor HTTP H7–H8, com uma Tailscale simulada (`dev/fake-tailscale.mjs`): só o próprio computador vê e altera; ativar publica a porta; sem login, a mensagem certa; atalhos de inicialização;
  - E2E T54: do cartão na Início até o endereço, sem terminal.

### Alterado
- O HTTP síncrono do domínio passa a usar uma thread de trabalho em vez de um processo filho (necessário no executável e mais rápido).
- O `/healthz` identifica o app (`"app":"casa"`), para a checagem de instância única.

### Migração
- Não há. Quem usa `npm start` continua igual; o executável usa a pasta de dados do usuário. Para levar dados de `./data` para o executável, copie `casa.sqlite` e `segredos.sqlite` para essa pasta.

### Implantação
- Baixe o executável nas Releases, ou `git pull` + `npm start`.

## [5.0.0] — 2026-12-29 · schema 16

O app deixa o Google Apps Script e passa a rodar no computador de cada Casa (ver `docs/adr/0001`). A lógica de negócio e os testes continuam os mesmos.

### Adicionado
- **Servidor local** (`src/server`, TypeScript rodando direto no Node 22, sem dependências):
  - `npm start` serve o app em `127.0.0.1:8787`; os celulares acessam por `tailscale serve`;
  - **SQLite** (`node:sqlite`) em `data/casa.sqlite`: uma tabela por aba e uma view por tabela para consultas em SQL; grava só as linhas alteradas, numa transação por chamada;
  - **Morador** identificado pela Tailscale (`Tailscale-User-Login`); acesso no próprio computador = "Este computador";
  - **Segurança:** Funnel recusado; proteção contra CSRF (`X-Casa-Request` + mesma origem); app não pode ser embutido em outra página; funções internas fechadas;
  - **Segredos** (tokens Cosmos/Gemini) em `data/segredos.sqlite`, fora dos backups;
  - **Backup** vira cópia consistente do banco em `data/backups/`; gatilho semanal executado pelo próprio servidor;
  - **Fuso da Casa** (`CASA_TZ`, padrão America/Sao_Paulo) independente do fuso do computador;
  - `npm run casa -- <função>` substitui o "Executar" do editor do Apps Script (healthCheck, migrateToLatestVersion, createBackup…).
- **Testes:** a suíte do domínio agora roda também contra o servidor real (`dev/run-server-tests.ts`), junto com 6 casos do servidor HTTP. O E2E passou a testar o servidor real, sem o simulador do Apps Script.
- `GLOSSARY.md` (Casa, Morador) e ADRs 0001–0003.

### Alterado
- Estrutura: `src/domain` (antigos `.gs`, agora `.js`), `src/web` (antigos `.html`), `src/server`.
- Frontend: `server()` usa `fetch` (`POST api/<função>`), com o mesmo contrato de timeout, erros e fila offline.
- Textos do app e da ajuda falam do servidor da Casa, não mais da planilha e do Google Drive.

### Removido
- **OCR do Google Drive** (sem equivalente local): continuam o OCR no aparelho e a leitura opcional por IA.
- Página de acesso da conta Google (`Access.gs`), `doGet`/`include` e as ferramentas do `clasp`.

### Corrigido
- Salvar as configurações não redesenhava a Lista: desligar "Comparar mercados" só tinha efeito depois.

### Migração
- Esta é uma **instalação nova**. Os dados da versão Apps Script entram pelo importador de `.xlsx` (versão 5.4, ainda não disponível): até lá, continue usando a 4.8.

### Implantação
- Siga a seção **Instalação** do README (Node 22.18+, `npm start`, `tailscale serve --bg 8787`).

## [4.8.0] — 2026-12-28 · schema 16

Preparação para o projeto ser público e para qualquer pessoa hospedar a própria cópia.

### Segurança (mudança de comportamento)
- **Acesso padrão agora é "somente eu"** (`appsscript.json`: `executeAs USER_DEPLOYING` + `access MYSELF`). Antes era `access ANYONE` com o app rodando como o dono: qualquer conta Google com a URL lia e alterava os dados, e o backend não tinha como identificar quem acessava.
- **Modo família**: `executeAs USER_ACCESSING` + `access ANYONE`. Cada pessoa entra com a própria conta e só acessa se a planilha foi compartilhada com ela como Editor. Ative com `npm run push:familia` ou com o arquivo `.webapp-mode` (fora do git).
- **`Access.gs`**: quem abre o app sem acesso à planilha vê uma página explicando o que fazer, com o e-mail usado. Erros que não são de permissão seguem o fluxo normal e não bloqueiam o dono.

### Adicionado
- `LICENSE` (MIT), `SECURITY.md` (relato privado e modelo de ameaça), `CONTRIBUTING.md`, modelos de issue e de PR, e CI no GitHub Actions (`npm test`).
- **Self-hosting com `clasp` 3** via `npm`, sem instalação global:
  - `npm run login`;
  - `npm run create`: cria a planilha e o script vinculado, preservando o manifesto do repositório;
  - `npm run push` / `npm run push:familia`: roda a verificação e os testes antes de enviar e restaura o manifesto no final.
  - Os scripts são em Node e funcionam em Windows, macOS e Linux.
- `package.json` só com scripts (`npm test`, `npm run test:e2e`).
- README: seções 3 a 5 reescritas (instalação pelos caminhos A e B, quem pode abrir o app, atualização, DEV/PROD) e novos itens de troubleshooting.

### Alterado
- Testes e exemplos não usam mais dados reais: uma chave de NFC-e real, o CNPJ do emitente e nomes de mercados reais foram trocados por valores sintéticos (`11.222.333/0001-81`, mercados "Alfa" e "Beta").
- `dev/clasp-env.sh` usa o mesmo envio seguro (`WEBAPP_MODE=eu|familia`).
- `.gitignore` cobre `.clasp*.json`, `.webapp-mode` e o backup temporário do manifesto.

### Migração
- Não há migração de dados.
- **Atenção a quem já usa com outras pessoas:** antes de publicar a 4.8.0, escolha o modo. No modo família, compartilhe a planilha com cada pessoa como Editor e envie com `npm run push:familia`. Sem isso, só a sua conta abre o app.

### Implantação
- **Novo arquivo:** `Access.gs`.
- **Atualizados:** `appsscript.json`, `code.gs`, `Config.gs` e `Tests.gs`.
- **Nova implantação:** obrigatória. Confira *Executar como* e *Quem pode acessar* no diálogo de implantação.

## [4.7.0] — 2026-10-02 · schema 16

### Adicionado
- **Ajuda contextual**: botões **?** nos pontos da interface que exigem explicação. Um catálogo único (`HELP_CONTENT`, `Scripts_Help.html`) e um diálogo único (`Help.html`).
  - **29 tópicos.** P0: tipo de estoque; atual/mínimo/ideal; compra × estoque × preço; lista × sugestões; motivos da lista; recorrência × previsão; compra rápida × modo mercado; leitura de cupom; vínculo com compra existente; como tratar cada item; prévia do impacto; preços; comparar mercados; redefinições. P1 e P2: os demais.
  - **Modelo fixo:** O que é · Exemplo · O que o app faz · Atenção · detalhes técnicos recolhidos · Veja também (com Voltar).
  - **Funcionamento:** o `?` não altera o campo onde está (rótulos e interruptores) e abre por cima do diálogo atual.
  - **Pontos fixos:** "Por que cada item está na lista?", "Como funciona a leitura de cupom?" e "A câmera não abre?".
  - **Ajuda por recurso:** cada item de *Configurações › Recursos* que tem ajuda própria ganhou o seu `?`.
- **Teste de cobertura:** falha se algum `?` apontar para um tópico inexistente ou se um tópico ficar sem `?` na interface.

### Corrigido
- **Configurações › Previsões** dizia "Exige ao menos três compras", mas a regra real é **2 compras do produto com 7 dias ou mais entre elas**. O texto foi corrigido.
- **Diálogo "Alterado em outro aparelho":** o botão de recusa dizia "Cancelar", mas na prática carrega a versão atual. Agora se chama **Carregar a versão atual** e tem "Entenda as opções". `confirmAction` ganhou `{cancelLabel, help}`.
- **Produto › Lista automática:** o texto do interruptor ("Sugerir quando atingir o mínimo") confundia com Sugestões. Agora: "Entra na lista ao chegar no mínimo".

### Migração
- Não há.

### Implantação
- **Novos arquivos:** `Help.html` e `Scripts_Help.html`.
- **Atualizados:** `Config.gs`, `Index.html`, `App.html`, `Camera.html`, `Styles.html`, `Scripts_Core.html`, `Scripts_Init.html`, `Scripts_Actions.html`, `Scripts_Insights.html`, `Scripts_LocalStore.html`, `Scripts_Locations.html`, `Scripts_Render.html` e `Scripts_Review.html`.
- **Nova implantação:** obrigatória.

## [4.6.0] — 2026-10-01 · schema 16

Melhoria de clareza e segurança na revisão de cupom/QR vinculado a uma compra já registrada. A lógica anti-duplicação do backend (`ImportReconcile.gs`) não mudou.

### Alterado
- **Vínculo com compra existente**: *Este cupom é de uma compra que você já registrou?* com **Não, esta é uma compra nova** / **Sim, vincular a uma compra existente** (a lista de compras aparece só no "Sim"), e a explicação "o app confere item por item…".
- **Tratamento por item** (*Como tratar este item?*), substituindo o seletor de ação e a caixa *Ignorar* separada:
  - **Já estava registrado nesta compra** — não altera o estoque (`SKIP`);
  - **Somar apenas o que falta** — "a compra tem 2, o cupom mostra 3 → adiciona 1" (`DIFF`);
  - **Adicionar toda a quantidade do cupom** — com aviso "pode duplicar" quando já havia quantidade registrada (`ALL`);
  - **Ignorar este item** — sacola, desconto, leitura errada: não entra na compra nem altera o estoque.
- Trocar o produto de um item recalcula só aquele item; antes, recalculava as ações de todos.

### Adicionado
- **Selo de impacto por item**: ✓ Já registrado (Estoque +0) · △ Diferença · + Novo · ⚠ Soma de novo · — Ignorado, com quantidade na unidade de estoque (ex.: "+30 ovos").
- **"O que vai acontecer"** logo acima do botão: contagem por situação e **estoque que será adicionado por produto**. O botão passa a dizer o efeito: "Confirmar e aplicar (N produtos no estoque)" ou "Confirmar (nada muda no estoque)".
- **Confirmação extra** quando algum item "soma de novo" uma quantidade já registrada.
- `importItemEffect` / `importImpactSummary` (lógica pura em `Scripts_ImportCore.html`, testada em Node), espelho de `reconcileImportItems_`.

### Migração
- Não há.

### Implantação
- **Atualizados:** `Config.gs`, `Camera.html`, `Styles.html`, `Scripts_ImportCore.html`, `Scripts_Review.html`.
- **Nova implantação:** obrigatória.

## [4.5.0] — 2026-10-01 · schema 16

### Adicionado
- **Estoque › Locais**: nova aba ao lado de *Produtos*.
  - Grade com cada local da casa (Despensa, Geladeira, Banheiro…), total de itens e selos "N abaixo do mínimo" / "N perto do mínimo" (ou "tudo ok"). Locais com itens acabando aparecem primeiro; *Sem local* fica por último.
  - Ao abrir um local: indicadores (itens, acabando, zerados), **Acabando aqui** (abaixo do mínimo primeiro, depois a menor fração do mínimo) e **Disponível**, com quantidade em unidade de estoque e os mesmos `+`/`−`/*Zerou*.
  - A busca filtra locais (pelo nome ou por produto contido) e, dentro do local, os produtos.
  - A aba mostra quantos locais têm algo acabando.
- **`Scripts_Locations.html`**: `buildLocationIndex` (lógica pura, testada em Node) + renderização.

### Decisões
- Usa `PRODUTOS.local_estoque` e o status já calculado: **nenhuma chamada ao servidor e nenhuma mudança de schema**.
- Cada produto tem um único local. Estoque do mesmo produto dividido em dois locais exigiria quantidade por local (tabela nova e mudança no `+`/`−`); fica fora até haver necessidade real.

### Migração
- Não há. Produtos sem local aparecem em *Sem local*; basta preencher **Local** no cadastro.

### Implantação
- **Novo arquivo:** `Scripts_Locations.html`.
- **Atualizados:** `Config.gs`, `Index.html`, `App.html`, `Styles.html`, `Scripts_Init.html`, `Scripts_Render.html`.
- **Nova implantação:** obrigatória.

## [4.4.0] — 2026-10-01 · schema 16

Corrige a semântica do estoque na origem: a embalagem comprada deixa de ser, obrigatoriamente, a unidade de consumo.

### Adicionado
- **Quatro modos de controle** por produto (`tipo_estoque`), escolhidos no cadastro em *Como você controla o estoque?*:
  - `UNIDADE` (padrão): passo 1, comportamento anterior;
  - `CONTAGEM`: conversão exata (1 bandeja = 30 ovos; 1 pacote = 12 rolos);
  - `ESTIMADA`: compra em kg, estoque em unidades (1 kg ≈ 6 maçãs); a contagem real é editável;
  - `MEDIDA`: kg ou L com decimais (carne, queijo), botões ± 0,1.
- **`StockUnits.gs`** (backend) e **`Scripts_StockUnits.html`** (frontend, lógica pura testada em Node) com a mesma regra de conversão e arredondamento.
- **Estoque, mínimo, ideal, consumo e descarte** ficam em unidade de estoque. **Lista e compras** ficam em unidade de compra: a falta é convertida e arredondada para cima (32 ovos → 2 bandejas; 0,25 kg → 0,3 kg).
- **`COMPRAS.quantidade_estoque` / `unidade_estoque`**: cada compra guarda o que foi comprado e o que entrou no estoque. Estatísticas e consumo aparente usam a quantidade de estoque.
- **Contagem editável** em `ESTIMADA`: "2,3 kg ≈ 14 maçãs" com campo da quantidade real no modo mercado, na compra rápida e na revisão de importação.
- **UI:**
  - card "28 ovos · ≈ 0,93 bandeja", com botões no passo do produto;
  - lista "1 bandeja (30 ovos)";
  - quantidade decimal no mercado para kg/L;
  - *Consumir* usa o passo; descarte decimal em `MEDIDA`;
  - consumo nos detalhes em "ovos/dia" e "Comprar 1 bandeja".
- **Comparação de preço automática pelo perfil**, quando não há embalagem de comparação: R$/ovo, R$/kg ou R$/L.

### Alterado
- `consumptionPlan(_)`: `necessidade` passa a ser o déficit exato em unidade de estoque (3 casas); a conversão para compra é feita depois (`toPurchaseQuantity`).
- A faixa "próximo do mínimo" respeita o passo do produto (relevante em `MEDIDA`).

### Migração
- **Automática no 1º acesso** (ou `migrateToLatestVersion()`):
  - novas colunas em `PRODUTOS`: `tipo_estoque`, `unidade_estoque`, `unidade_compra`, `fator_conversao`, `passo_estoque`, `decimais_estoque`;
  - novas colunas em `COMPRAS`: `quantidade_estoque`, `unidade_estoque`.
- Produtos existentes ficam `UNIDADE`, sem mudança de comportamento. Compras antigas sem `quantidade_estoque` são convertidas pelo perfil atual do produto.

### Implantação
- **Novos arquivos:** `StockUnits.gs` e `Scripts_StockUnits.html`.
- **Atualizados:**
  - backend: `Config.gs`, `Utils.gs`, `Products.gs`, `StockFast.gs`, `Purchases.gs`, `Imports.gs`, `ImportReconcile.gs`, `ShoppingList.gs`, `Waste.gs`, `Baskets.gs`, `Insights.gs`, `Stats.gs`, `Tests.gs`;
  - frontend: `Index.html`, `App.html`, `Styles.html`, `Scripts_Core`, `Scripts_Init`, `Scripts_Render`, `Scripts_Stock`, `Scripts_Actions`, `Scripts_Household`, `Scripts_Review`, `Scripts_Planning`, `Scripts_Insights`.
- **Nova implantação:** obrigatória.

## [4.3.1] — 2026-10-01 · schema 15

### Corrigido
- **Erro "Ambiente inválido. Use DEV ou PROD." ao executar `setEnvironment` pelo botão *Executar* do editor.** O editor não passa argumentos, e a função recebia `undefined`.
  - Novas funções sem argumento, para escolher na lista do editor: **`setEnvironmentProd`** (planilha real) e **`setEnvironmentDev`** (cópia de testes).
  - `setEnvironment()` chamado sem argumento agora explica o que executar.

### Implantação
- **Atualizar:** `Environment.gs` e `Config.gs`; `Tests.gs` é opcional.
- **Implantação:** a nova versão é opcional, porque a mudança só afeta o editor.

## [4.3.0] — 2026-10-01 · schema 15

Os itens 4.2 (concorrência) e 4.3 (fila offline) foram entregues juntos.

### Adicionado
- **Concorrência otimista** em escritas absolutas do produto:
  - `PRODUTOS.versao` sobe em `saveProduct`, arquivar e restaurar; deltas de estoque não mexem nela;
  - o formulário envia `expected_version`; se divergir, a resposta é `CONFLITO_VERSAO` e nada é gravado;
  - no app, a pessoa escolhe *manter as minhas* (`force`) ou *carregar a versão atual* (`getProduct`).
- **Estoque não alterado no formulário não é enviado**: editar outros campos preserva ajustes feitos em outro aparelho.
- **Fila offline** (`Outbox`, store `outbox` no IndexedDB, flag `FF_OUTBOX`):
  - uma falha de **rede** num `+`/`−`/*Zerou* mantém o valor otimista, guarda o ajuste e mostra um aviso;
  - o reenvio acontece em ordem no evento `online`, a cada 30 s e no boot;
  - a sincronização reaplica os ajustes pendentes sobre os dados do servidor (`applyOutboxToProducts`);
  - erros de **regra** descartam o ajuste com aviso.
- **Idempotência no servidor:** `adjustStock(…, {operation_id})` consulta o `CacheService` (6 h) e, de forma durável, `MOVIMENTACOES.referencia_id` via TextFinder. Um `operation_id` repetido devolve `duplicate: true` sem aplicar de novo.
- **E2E:** o simulador ganhou "rede caída" (`__networkDown`).

### Implantação
- **Atualizar:** `Config.gs`, `Products.gs`, `StockFast.gs`, `code.gs`, `Tests.gs`, `App.html`, `Scripts_SyncCore`, `Scripts_LocalStore`, `Scripts_Stock`, `Scripts_Init`, `Scripts_Actions`.
- **Migração:** a coluna `versao` é criada no primeiro acesso; produtos antigos começam na versão 0.
- **Implantação:** criar nova versão.

### Fora do escopo (com motivo)
- **Service Worker / PWA completa (item 26):** o HTML Service roda num iframe sandbox em `*.googleusercontent.com`, onde não é possível registrar Service Worker. IndexedDB e a fila offline entregam o ganho equivalente dentro do Apps Script.
- **Fila offline para lista e compras:** exige ids temporários e deduplicação. Está fora desta versão.

## [4.0.0] — 2026-10-01 · schema 14

Os itens 4.0 (IndexedDB) e 4.1 (sync incremental) foram entregues juntos, porque o primeiro não faz sentido sem o segundo.

### Adicionado
- **IndexedDB** (`Scripts_LocalStore.html`):
  - o snapshot do estado é salvo com debounce após cada atualização de tela e ao ocultar a página;
  - no boot, um snapshot válido (mesma versão e schema, `FF_LOCAL_CACHE` ligado) pinta a tela imediatamente com o aviso "Dados salvos há … · atualizando…";
  - a versão é injetada no `Index.html` (`window.__APP`) para invalidar snapshots antigos;
  - o tempo até a primeira tela vai para o gate (`boot_cached`, meta P95 < 800 ms).
- **Sync incremental** (`Sync.gs`, `getChangesSince`):
  - **o que volta:** os mesmos passos do boot, mas com **produtos alterados** desde o `generated_at` anterior (com margem de 2 min) mais os ids arquivados; as tabelas pequenas vêm completas;
  - **quando volta tudo:** com outra versão ou schema, ou com snapshot de mais de 7 dias, a resposta é completa (`mode: full`);
  - **no frontend:** `mergeSyncPayload` mescla o resultado, e `preserveLocalStock` mantém os ajustes de estoque ainda não confirmados.
- **Sem conexão no boot:** com snapshot, o app continua utilizável e mostra um aviso.
- **Sem snapshot:** o boot segue com uma única chamada `getAppData()`.

### Alterado
- `buildAppData_(options)` aceita `productsSince`. Resumo, favoritos e contagens usam sempre todos os produtos.
- *Redefinir tudo* apaga o snapshot local.
- A checagem estática passou a aceitar scriptlets (`<?!= … ?>`) dentro de `<script>`.

### Implantação
- **Criar:** `Sync.gs`, `Scripts_SyncCore.html`, `Scripts_LocalStore.html`.
- **Atualizar:** `Config.gs`, `Analytics.gs`, `code.gs`, `Tests.gs`, `Index.html`, `App.html`, `Styles.html`, `Scripts_Core`, `Scripts_Init`, `Scripts_Perf`, `Scripts_System`.
- **Implantação:** criar nova versão.

### Limitações
- Alterações feitas em outro aparelho em campos que **não** atualizam `atualizado_em` (categorias, mercados, configurações) chegam porque essas tabelas vêm sempre completas.
- Edições diretas na planilha que não mexam em `atualizado_em` só aparecem num boot completo, quando o snapshot tiver mais de 7 dias ou a versão mudar.

## [3.10.0] — 2026-10-01 · schema 14

### Adicionado
- **Desfazer** (`undoToast`, flag `FF_UNDO`): toast com DESFAZER por cerca de 6 s após `+`/`−`/*Zerou* (StockSync), *Consumir/Acabou* e remoção da lista.
  - **Estoque:** o desfazer envia o delta inverso, `adjustStock(id, −aplicado, false, {origin:'DESFAZER'})`, registrado com natureza `CORRECAO`. O servidor aceita só essa origem vinda do cliente.
  - **Lista:** `restoreListItem` reativa o item sem duplicar.
  - O delta aplicado vem do servidor (`estoque_anterior` na resposta), não do estado local.
  - Com desfazer ligado, remover da lista não pede mais confirmação.
- **Histórico de importações** (`getImportHistory` e `getImportDetails`, Histórico › *Importações*):
  - `IMPORTACOES.resumo_json`, gravado na confirmação, guarda os itens com produto, quantidade, valor e ação, os aliases e códigos aprendidos e os itens já registrados;
  - o resumo é limitado a 40 mil caracteres e continua sendo JSON válido.
- **Revisar apenas pendências**: resumo "alta confiança / revisar / não identificado" (`reviewSummary`) e botão para esconder os itens de alta confiança.
- **Aprendizado por mercado**:
  - `ALIASES_PRODUTOS.mercado_key` guarda `CNPJ:` ou `MKT:` (`importMarketKey_`/`marketKeyOf`);
  - a confirmação grava o alias geral e o do mercado;
  - o matching prioriza o alias do mesmo mercado (confiança 1,0) antes do geral (0,99).

### Implantação
- **Atualizar:** `Config.gs`, `Imports.gs`, `ShoppingList.gs`, `StockFast.gs`, `Products.gs`, `code.gs`, `Tests.gs`, `App.html`, `Camera.html`, `Styles.html`, `Scripts_Core`, `Scripts_Stock`, `Scripts_Actions`, `Scripts_Household`, `Scripts_Render`, `Scripts_Review`, `Scripts_ImportCore`.
- **Migração:** as colunas novas são criadas no primeiro acesso.
- **Implantação:** criar nova versão.

## [3.9.0] — 2026-10-01 · schema 13

Os números 3.7 e 3.8 foram absorvidos pela 3.6.0. A 3.9 foi dividida em duas: esta versão e a 3.10 (desfazer e importações).

### Adicionado
- **Natureza das movimentações** (`MOVIMENTACOES.natureza`, `movementNature_`): COMPRA, CONSUMO, PERDA, AJUSTE e CORRECAO, derivadas da origem em um único lugar.
  - O `−` e o *Zerou* contam como CONSUMO.
  - O `+` conta como AJUSTE.
  - A edição de estoque no cadastro conta como CORRECAO.
  - Compras e importações contam como COMPRA.
- **Consumir 1 / Acabou** (`consumeStock`) e **Descartar** (`discardStock`, `Waste.gs`). O descarte grava PERDA e uma linha em `DESCARTES` (log pequeno; o analytics não lê `MOVIMENTACOES`).
  - O valor estimado é a quantidade × o último preço pago.
  - Descartar sem estoque é recusado.
- **Desperdício**:
  - `getWasteSummary`: mês corrente, mais descartados em 90 dias e totais por motivo.
  - `MONTHLY_STATS` passa a ter `waste_value` e `waste_count`.
  - Card no Histórico e aviso na Home a partir de R$ 20 no mês.
- **Local do produto** (`PRODUTOS.local_estoque`): locais sugeridos ou texto livre, exibidos no estoque e com filtro por local.
- **Cestas** (`CESTAS`, `Baskets.gs`, Lista › *Cestas*):
  - cada cesta tem produtos, quantidade e indicação de obrigatório ou opcional;
  - *Adicionar à lista* desconta o estoque e pode pular os opcionais;
  - os itens entram com o motivo `CESTA`, protegido como `MANUAL` (nunca sai sozinho nem tem a quantidade reduzida);
  - os itens ficam em `itens_json`, então salvar é atômico.

### Implantação
- **Criar:** `Waste.gs`, `Baskets.gs`, `Scripts_Household.html`.
- **Atualizar:** `Config.gs`, `Repository.gs`, `Products.gs`, `StockFast.gs`, `ShoppingList.gs`, `Stats.gs`, `Analytics.gs`, `Reset.gs`, `Setup.gs`, `code.gs`, `Tests.gs`, `Index.html`, `App.html`, `Styles.html`, `Scripts_Init`, `Scripts_Actions`, `Scripts_Render`, `Scripts_Planning`, `Scripts_Insights`.
- **Migração:** abas e colunas são criadas no primeiro acesso.
- **Implantação:** criar nova versão.

### Limitações
- Movimentações anteriores ficam com `natureza` vazia (legado), sem preenchimento retroativo: isso evitaria reescrever a maior aba da planilha.

## [3.6.0] — 2026-10-01 · schema 12

Entrega conjunta dos itens 3.6, 3.7 e 3.8 do roadmap, porque eles dependem do mesmo cálculo de consumo.

### Adicionado
- **Consumo aparente e cobertura** (`consumptionPlan_`/`consumptionPlan`, mesma regra no back e no front):
  - consumo por dia (de `PRODUCT_STATS`), cobertura em dias e data provável de falta;
  - risco de faltar até a próxima compra e sugestão `⌈consumo × horizonte − estoque⌉`;
  - horizonte (`planningHorizon_`): `PROXIMA_COMPRA`, senão a cadência da casa (mediana entre compras em 120 dias), senão 7 dias;
  - aparece nos detalhes do produto (card "Consumo") e no estoque ("~N dias").
- **Lista inteligente 2.0**: coluna `LISTA_COMPRAS.motivos` com vários motivos por item; quantidade = máximo das necessidades e da quantidade manual.
  - O `+`/`−` continua incremental e mexe só em `ESTOQUE_BAIXO`.
  - A sincronização diária usa `PRODUCT_STATS`: não lê mais `COMPRAS` e roda depois da reconstrução das estatísticas.
  - Item manual nunca sai sozinho e nunca tem a quantidade reduzida.
  - A lista mostra os motivos como etiquetas.
- **Home inteligente** ("Precisa de atenção", `homeInsights`): no máximo 5 avisos, um por produto, ordenados por urgência.
  - Tipos de aviso: cobertura de 3 dias ou menos, risco antes da próxima compra, no mínimo fora da lista, perto do mínimo, orçamento ou projeção, categoria a partir de 90%, preço da última compra vs. mediana recente.
  - Flag `FF_HOME_INSIGHTS` (desligada volta aos alertas antigos).
- **E2E (T99):** falha se ocorrer qualquer erro de JavaScript na página durante a suíte.

### Alterado
- `calculateForecast_` e `smartSuggestion_` foram substituídos por `listNeeds_` e `consumptionPlan_`.
- A previsão continua condicionada a *Previsões* (`PREVISAO_ATIVA`).
- `getStockSnapshot` devolve o item da lista já decorado, com motivos.
- A reconciliação remove o item local quando o servidor não tem pendência.

### Implantação
- **Criar:** `Scripts_Planning.html`.
- **Atualizar:** `Config.gs`, `ShoppingList.gs`, `StockFast.gs`, `Products.gs`, `Analytics.gs`, `Insights.gs`, `code.gs`, `Tests.gs`, `Index.html`, `Styles.html`, `Scripts_Init`, `Scripts_Render`, `Scripts_Actions`, `Scripts_Insights`, `Scripts_Stock`.
- **Migração:** a coluna é criada no primeiro acesso. Itens antigos são lidos pela origem até ganharem motivos.
- **Implantação:** criar nova versão.

## [3.5.0] — 2026-10-01 · schema 11

### Adicionado
- **Comparador de cesta**: botão *Comparar mercados para esta lista* na aba Lista (`compareBasket`, flag `FF_BASKET_COMPARE`).
  - **Estimativa por mercado:** quantidade × mediana do **preço pago** nos últimos 6 meses (nova coluna `MARKET_STATS.median_paid_6m`), com cobertura ("baseada em N de M produtos"), número de preços e produtos sem histórico.
  - **Ranking:** usa somente a **cesta comum**, isto é, os produtos com preço em todos os mercados comparados (até os 4 de maior cobertura, mínimo de 3 produtos). Mostra a diferença entre o mais barato e o mais caro.
  - **Sem cesta comum suficiente:** o app não afirma qual mercado é mais barato.
  - **Preços antigos:** preços com mais de 6 meses não entram.
- O preço por mercado nos detalhes do produto, com amostra, já tinha saído na 3.4.

### Implantação
- **Atualizar:** `Config.gs`, `Stats.gs`, `Insights.gs`, `code.gs`, `Tests.gs`, `App.html`, `Styles.html`, `Scripts_Insights`, `Scripts_Render`.
- **Migração:** a coluna é criada no primeiro acesso, e as estatísticas são reconstruídas pela mudança de versão.
- **Implantação:** criar nova versão.

## [3.4.0] — 2026-10-01 · schema 10

### Adicionado
- **Price Intelligence** (`Insights.gs`, `Scripts_Insights.html`): card nos detalhes do produto com:
  - último preço pago e preço normalizado (R$/kg, R$/L ou R$/un);
  - medianas de 3, 6 e 12 meses e mínimo dos últimos 3 meses;
  - faixa histórica (P25/P75 em 6 meses, com pelo menos 4 preços);
  - variação vs. compra anterior e vs. mediana;
  - número de observações.
- **Preço por mercado** (a partir de `MARKET_STATS`): mediana de 6 meses, último preço e amostra. O app só aponta o mercado de menor mediana quando há amostra suficiente; o item 4 do plano foi antecipado.
- **Orçamento por categoria**: coluna `CATEGORIAS.orcamento_mensal` (uma linha por categoria, por isso não virou tabela própria), seção nas Configurações (`saveCategoryBudgets`) e barras na Home, destacadas a partir de 80% e de 100%.
- **Projeção do mês** pelo ritmo histórico (mediana da fatia já gasta até o mesmo dia nos últimos meses, mínimo de 2). Sem histórico, usa extrapolação linear com rótulo. Mostra "no dia N você normalmente já gastou X% do mês".
- **Compra fora do padrão**: o resumo de `finalizePurchase` e da importação traz o ticket comparado à mediana de 12 meses e as categorias pelo menos 50% acima da mediana por compra (exige 3 compras anteriores). Falhas nesse contexto nunca derrubam a compra.
- **Boot**: passa a incluir `projection`, `category_budgets` e `product_intel` (índice compacto, cacheado junto com as estatísticas).

### Implantação
- **Criar:** `Insights.gs` e `Scripts_Insights.html`.
- **Atualizar:** `Config.gs`, `Stats.gs`, `Analytics.gs`, `Purchases.gs`, `Imports.gs`, `code.gs`, `Tests.gs`, `Index.html`, `App.html`, `Styles.html`, `Scripts_Init`, `Scripts_Render`, `Scripts_Actions`, `Scripts_Review`.
- **Migração:** a coluna nova é criada no primeiro acesso.
- **Implantação:** criar nova versão.

### Limitações
- O gasto por categoria da Home é atualizado na próxima abertura do app após uma compra, quando as estatísticas são reconstruídas.
- A faixa compara o **último preço pago** com o histórico. Ela não diz se o preço de hoje na gôndola está bom.

## [3.3.0] — 2026-10-01 · schema 9

### Adicionado
- **Analytics materializado** (`Stats.gs`), com quatro abas derivadas:
  - `PRODUCT_STATS`: preço de referência por kg/L/un (mediana em 3, 6 e 12 meses, P25/P75 em 6 meses, mínimo em 3 meses, faixa com n ≥ 4), preço pago, variação, intervalos, quantidade mediana e consumo diário aparente;
  - `MONTHLY_STATS`: inclui o gasto acumulado por dia do mês, para a projeção do mês;
  - `CATEGORY_STATS`: inclui a mediana do gasto por compra em 12 meses;
  - `MARKET_STATS`: mediana do preço por mercado e produto em 6 meses, com amostra.
- **Reconstrução** completa e idempotente (`rebuildStats()`), disparada:
  - na próxima leitura depois de compra, importação, edição de produto ou reset (`markStatsDirty_`);
  - ao virar o dia (as janelas são móveis);
  - ao mudar a versão.
- **Lock curto**: se estiver ocupado, segue com as estatísticas atuais. Nunca roda no `+`/`−`.
- **Consumo aparente**: quantidade comprada em 12 meses, exceto a última compra (ainda não consumida), dividida pelos dias entre a primeira e a última compra. Exige 2 compras ou mais e pelo menos 7 dias de histórico. Compras do mesmo dia contam como um evento só.

### Alterado
- O boot não lê mais `COMPRAS`. Gasto do mês, mês anterior, ticket, série mensal e gasto por categoria (12 meses) vêm das abas `*_STATS`, com cache de leitura atrelado ao carimbo da última reconstrução.
- **Custo medido no mock (chamadas ao Sheets / células):**
  - boot comum: 8 / 1.799, igual à versão anterior;
  - boot que reconstrói: 44 / 9.345, uma vez por dia ou por compra.
  - O custo do boot agora cresce com o número de **meses**, não de compras.
- Removidos `cachedAnalytics_`, `invalidateAnalyticsCache_`, `monthlySpending_` e `spendingByCategory_` (substituídos).
- Corrigida a chave da sincronização diária na limpeza de caches do reset (inclui a versão desde a 3.2.9).

### Implantação
- **Criar:** `Stats.gs`.
- **Atualizar:** `Config.gs`, `Analytics.gs`, `code.gs`, `Imports.gs`, `Repository.gs`, `Reset.gs`, `Tests.gs`.
- **Migração:** as abas novas são criadas automaticamente no primeiro acesso (ou por `migrateToLatestVersion()`). Depois, criar uma nova versão da implantação.

## [3.2.10] — 2026-10-01 · schema 8

### Adicionado
- **Governança da documentação automatizada**: `dev/static-check.js` lê `APP.VERSION` e conta os testes reais (backend, frontend, E2E) e falha se README, CHANGELOG, ROADMAP ou `TEST_CHECKLIST.md` divergirem. Fonte única: o código.
- **Feature flags** (`FEATURE_FLAGS` em Config.gs → chaves `FF_*` em CONFIG, seção *Configurações › Recursos*): OCR do Drive, IA, inteligência de preço, orçamento por categoria, comparar mercados, consumo, Home inteligente, desfazer, dados locais, fila offline. Backend recusa recursos desligados (`featureEnabled_`). *Redefinir predefinições* restaura os defaults.
- **Ambientes DEV/PROD** (`Environment.gs`): `APP_ENV` em Script Properties, `setEnvironment('DEV'|'PROD')`, selo **DEV** no topo, ambiente no diagnóstico e no relatório; `dev/clasp-env.sh dev|prod [deploy]` publica o mesmo código em cada projeto após os testes.
- **Observabilidade**: desfecho de cada chamada ao servidor (sucesso, timeout, erro, rollback) com taxa de falha por endpoint; tempos de confirmação de importação, consulta de código, NFC-e, OCR local e OCR do Drive no painel e no relatório.

### Alterado
- `ROADMAP.md` reescrito com a sequência 3.2.10 → 4.3 (sem receitas e validade) e as ressalvas técnicas (Service Worker inviável no HTML Service).
- `TEST_CHECKLIST.md` e README alinhados.

### Implantação
- Criar `Environment.gs`. Atualizar `Config.gs`, `code.gs`, `DriveOcr.gs`, `AiExtract.gs`, `Tests.gs`, `App.html`, `Styles.html`, `Scripts_Core`, `Scripts_Perf`, `Scripts_Diagnostics`, `Scripts_Actions`, `Scripts_Render`, `Scripts_Scanner`, `Scripts_Ocr`, `Scripts_Review`, `Scripts_Init`. Flags novas entram em CONFIG automaticamente no primeiro acesso. Rodar `setEnvironment('PROD')` no projeto real. Nova versão da implantação.

## [3.2.9] — 2026-10-01 · schema 8

### Corrigido
- Com **mínimo = ideal** (ex.: mín. 2 / ideal 2), estoque 2 era tratado como "estoque baixo" e o produto entrava na lista com quantidade 1. Agora, no mínimo = no ideal: **estoque OK**. Só entra na lista abaixo do mínimo.
- A faixa "próximo do mínimo" não marca mais produto que já está **no ideal** (ex.: mín. 2 / ideal 3 com estoque 3 aparecia amarelo).
- **Regra única** (`isLowStock_`/`isLowStock` + `stockStatus`): baixo = `estoque <= mínimo` e `estoque < ideal`; alerta = abaixo do ideal e dentro da faixa; no ideal ou acima = OK. Vale para a lista automática (ajuste por produto e sincronização diária), as Sugestões e as cores do estoque.
- **Itens antigos na lista:** a sincronização diária passou a rodar de novo a cada versão, para tirar da lista os itens automáticos que entraram pela regra antiga (itens MANUAIS não são tocados).

### Implantação
- Atualizar `Config.gs`, `Utils.gs`, `StockFast.gs`, `ShoppingList.gs`, `Scripts_Core` e `Tests.gs`. Sem migração. Nova versão da implantação.

## [3.2.8] — 2026-10-01 · schema 8

### Adicionado
- **Associar a leitura de um cupom/QR/texto a uma compra já registrada**, sem duplicar o estoque.
  - **Onde:** bloco *Esta compra já foi registrada no app?* na revisão da importação (`ImportReconcile.gs`, endpoint `getImportMatchContext`).
  - **Quais compras aparecem:** as finalizadas dos últimos 45 dias, com os itens agregados por produto.
  - **Mesma NFC-e:** se ela já foi importada (pela chave de 44 dígitos), a compra dela vem selecionada, com aviso.
  - **Sugestão automática:** fora isso, o app sugere a compra mais parecida (`scoreSessionMatch`: produtos em comum, data, mercado, total).
  - **Ação por item** (`allocateAgainstSession`, com o saldo já registrado consumido na ordem dos itens):
    - *já registrado — não somar* (SKIP);
    - *somar só a diferença* (DIFF);
    - *somar tudo* (ALL).
  - **O que muda ao confirmar:** os itens somados entram no estoque e na compra existente, com `valor_total` e `total_itens` atualizados e sem sessão nova. Aliases e GTIN são aprendidos também nos itens não somados. O gasto do mês aumenta só pelo valor adicionado.
- **Bloqueio no backend:** importar como compra nova uma NFC-e já importada exige confirmação explícita (`permitir_duplicada`). O backend recalcula o que já está registrado e não confia na quantidade enviada pelo cliente.
- **Chave de acesso:** é extraída do QR, da página colada ou do texto do OCR, com DV módulo 11 validado (`extractNfceKey`), e gravada em `IMPORTACOES.chave_acesso`. Importações antigas são reconhecidas pela chave contida em `origem` ou `texto_raw`.

### Schema
- `IMPORTACOES`: nova coluna `chave_acesso` (schema 8).

### Implantação
- Criar `ImportReconcile.gs`.
- Atualizar `Config.gs`, `code.gs`, `Imports.gs`, `Tests.gs`, `Camera.html`, `Styles.html`, `Scripts_ImportCore`, `Scripts_Review`, `Scripts_Scanner`.
- A coluna nova é criada automaticamente no primeiro acesso (mudança de versão) ou por `migrateToLatestVersion()`. Nova versão da implantação.

### Limitações
- **Janela:** só compras finalizadas dos últimos 45 dias aparecem; a compra da nota já importada aparece sempre.
- **Sugestão:** exige ao menos 40% dos produtos do cupom em comum. Com associações fracas no cupom (muitos itens sem produto), a sugestão pode não aparecer; nesse caso, escolha a compra manualmente.
- **Preço:** um item marcado como "já registrado" não altera o preço gravado na compra original.

## [3.2.7] — 2026-09-30 · schema 7

### Adicionado
- **NFC-e: abrir no navegador e colar.** Quando o portal da SEFAZ não responde ao servidor do Google (caso de MG) ou exige CAPTCHA, o app oferece *Abrir nota no navegador e colar*: a página abre no navegador do usuário, com a conexão dele; o usuário copia o conteúdo e cola no diálogo *Colar texto da nota* (também no menu da câmera). `parseNfceText(content)` aceita o texto ou o HTML da página e usa os parsers existentes (SVRS/MG); se o servidor falhar, o parser local de cupom é usado. Nenhuma consulta automatizada adicional, nenhum contorno.
- **Cascata gratuita para dados do produto por código** (`ProductLookup.gs`): Open Food Facts (família) → **Cosmos (Bluesoft)**, com token gratuito, categoria sugerida pelo NCM e parada em 23 consultas/dia → **UPCitemdb** trial, sem cadastro, parada em 90/dia e desligável. A UI mostra a fonte, as fontes tentadas e o motivo quando uma cota se esgota. Falhas transitórias não entram no cache.
- **Aprendizado de GTIN**: `confirmImportedPurchase` grava em `PRODUTO_BARCODES` o código de barras de cada item confirmado (a NFC-e traz o código do item). Não sobrescreve código ativo de outro produto (conta como conflito) e reativa um vínculo inativo em vez de duplicar. A resposta traz `barcodes_aprendidos` e `delta.barcodes`; o índice local é atualizado sem `getAppData`.
- **OCR do Google Drive** (`DriveOcr.gs`) como fallback do Tesseract: botões na preparação da foto e na revisão. O arquivo temporário é excluído permanentemente no mesmo pedido, inclusive em caso de erro. Usa o serviço avançado Drive API quando ativo; sem ele, a API REST do Drive com o token do script.
- **Leitura de cupom por IA (Gemini, plano gratuito sem billing)** (`AiExtract.gs`): opcional e **desligada por padrão**. Exige chave e ativação em *Configurações › Fontes gratuitas*. A resposta usa esquema JSON e é saneada (tipos, faixas, GS1, CNPJ, data); os itens chegam com confiança 0,75 e a revisão é obrigatória. Limite próprio de 40 leituras/dia.
- **Configurações › Fontes gratuitas de fallback** (`Integrations.gs`, `Scripts_Integrations.html`): token do Cosmos, UPCitemdb liga/desliga, chave, modelo e ativação do Gemini, uso do dia de cada fonte. Segredos ficam em Script Properties (nunca na planilha); o frontend recebe só o status. A gravação é atômica: tudo é validado antes de gravar.

### Alterado
- `lookupBarcodeInfo_` e as dicas de categoria saíram de `Barcodes.gs` para `ProductLookup.gs`. O cache passou a usar a chave `BCINFO2_`, porque o resultado agora inclui `tried` e `notes`.
- `getAppData` passa a incluir `integrations`, com status público e sem segredos.
- A revisão mostra a origem real (OCR local, OCR do Drive, IA, texto colado) e o código de barras de cada item.

### Implantação
- Criar `ProductLookup.gs`, `Integrations.gs`, `DriveOcr.gs`, `AiExtract.gs` e `Scripts_Integrations.html`.
- Atualizar `Config.gs`, `code.gs`, `Barcodes.gs`, `Imports.gs`, `Nfce.gs`, `Tests.gs`, `Index.html`, `App.html`, `Camera.html`, `Styles.html`, `Scripts_Init`, `Scripts_Actions`, `Scripts_Render`, `Scripts_Scanner`, `Scripts_Ocr`, `Scripts_Review`, `Scripts_ImportCore` e `appsscript.json` (ativa o serviço avançado Drive API v3).
- Sem migração de schema. Rodar `migrateToLatestVersion()` (ou qualquer função) no editor e **autorizar** os escopos. Nova versão da implantação.
- Opcional: criar conta gratuita em cosmos.bluesoft.com.br e colar o token em *Configurações › Fontes gratuitas*.

### Limitações e riscos
- Cotas gratuitas (Cosmos 25/dia, UPCitemdb 100/dia, Gemini variável) são definidas pelos fornecedores e podem mudar. O app para antes do limite e degrada para a próxima fonte.
- UPCitemdb tem cobertura fraca para produtos brasileiros; o Cosmos é a melhor base BR, mas exige cadastro.
- Gemini no plano gratuito: o Google pode usar o conteúdo enviado para melhorar produtos; a leitura pode errar ou inventar itens (por isso a confiança é baixa e a revisão é obrigatória).
- O OCR do Drive grava a foto por alguns segundos no Drive de quem implantou o app. Se a exclusão falhar, o arquivo vai para a lixeira e o erro fica no log de execuções.
- Com a implantação "Qualquer pessoa", quem tiver o link consegue acionar esses endpoints (inclusive gastar as cotas). Recomendação mantida: restringir o acesso da implantação.
- No Apps Script real, com a Drive API ativa, o teste F5 (OCR do Drive) é pulado, para não criar arquivos reais; ele roda no mock.

## [3.2.6] — 2026-09-30 · schema 7

### Adicionado
- **Código de barras desconhecido puxa os dados do produto**: consulta em paralelo, gratuita e sem chave, às bases abertas Open Food Facts, Open Products Facts, Open Beauty Facts e Open Pet Food Facts (`lookupBarcodeInfo`, cache de 6 h). O diálogo mostra nome, marca, embalagem, categoria sugerida e foto; *Cadastrar produto* já vem preenchido (nome, marca, descrição/embalagem padrão, categoria). Se houver produto parecido já cadastrado, oferece *Vincular o código a ele*. Só o código de barras é enviado.
- NFC-e: `parseNfceText_` lê itens pelo **texto** da página (independe do HTML do estado), cobrindo o layout de MG ("Qtde total de ítens: 1.0000 · Valor total R$") e o SVRS/SP ("Qtde.: · Vl. Unit.: · Vl. Total").
- NFC-e: `diagnoseLastNfce()` para rodar no editor e ver exatamente o que o portal devolveu (HTTP, bytes, itens encontrados, amostra do texto sem a chave).

### Corrigido
- NFC-e "O portal público não respondeu" sem explicação: a tela agora mostra o motivo real (permissão ausente, certificado, HTTP, rede) e oferece *Tentar novamente*.
- NFC-e: portais .gov.br com certificado ICP-Brasil não reconhecido pelo Google falhavam na primeira tentativa; agora há nova tentativa sem validação de certificado (página pública, nada é enviado, resultado sempre revisado) e, em falha de rede, tentativa pelo outro esquema (http/https). QRs `http://` de portais `*.gov.br` passam a ser aceitos.

### Implantação
- Atualizar `Config.gs`, `code.gs`, `Barcodes.gs`, `Nfce.gs`, `Tests.gs`, `Styles.html`, `Scripts_Scanner`, `Scripts_Actions`. Sem migração. Nova versão da implantação.
- A permissão "Conectar-se a um serviço externo" (já exigida pela NFC-e) cobre a consulta às bases abertas.

### Limitações
- Não foi possível testar o portal real da SEFAZ-MG a partir do ambiente de desenvolvimento (rede bloqueada); o parser de MG foi escrito a partir do layout conhecido e validado com exemplo sintético. Se ainda falhar, rodar `diagnoseLastNfce()` e enviar o log.
- Cobertura das bases abertas para produtos brasileiros é boa em alimentos de marca e menor em itens de limpeza/higiene locais; quando não houver dado, o cadastro segue manual.

## [3.2.5] — 2026-09-30 · schema 7

### Adicionado
- **Modo mercado › "Adicionar produto fora da lista"**: busca com sugestões entre os produtos cadastrados (mostra "já na lista"), quantidade e preço; ou "Cadastrar novo" (abre o cadastro com o nome digitado e, ao salvar, o produto vai direto para o carrinho). O item vira MANUAL na lista, entra **marcado** no carrinho e soma ao estoque ao finalizar a compra, pelo mesmo fluxo de `finalizePurchase`.
- **Filtro por categoria** (chips com contagem, como no Estoque) na Lista, na aba Sugestões e no modo mercado. Só aparecem as categorias que têm itens; o filtro volta para "Todas" quando a categoria fica vazia. No mercado, orçamento, total e "x / y itens" continuam considerando todos os itens.

### Corrigido
- Chips de categoria da sessão anterior ficavam visíveis na tela "Nova ida ao mercado".

### Implantação
- Atualizar `Config.gs`, `App.html`, `Styles.html`, `Scripts_Core`, `Scripts_Render`, `Scripts_Actions`. Sem migração. Nova versão da implantação.

### Observação
- Um produto adicionado no mercado e não comprado (compra cancelada) permanece na lista como item manual.

## [3.2.4] — 2026-09-29 · schema 7

### Adicionado
- **Lista › Sugestões**: produtos que estão **próximos do mínimo** (ainda não em estoque baixo) e não estão na lista, ordenados pelo que está mais perto de acabar, com "Faltam N para o mínimo", estoque/mín./ideal e botão para adicionar com a quantidade `ideal − atual` (item MANUAL: não sai sozinho). Também aparecem produtos no/abaixo do mínimo com "Lista automática" desligada. Contadores nas abas Lista e Sugestões.
- Itens da lista mostram "estoque X / mín. Y" ao lado da origem (ex.: ESTOQUE BAIXO).

### Alterado
- Faixa "próximo do mínimo" passou a ser proporcional: `mínimo + max(1, ⌈25% × (ideal − mínimo)⌉)` (antes: sempre mínimo + 1). Mesma regra no backend (`stockStatus_`) e no frontend (`stockStatus`).

### Implantação
- Atualizar `Config.gs`, `Utils.gs`, `Products.gs`, `Purchases.gs`, `StockFast.gs`, `App.html`, `Styles.html`, `Scripts_Core`, `Scripts_Render`, `Scripts_Actions`. Sem migração. Nova versão da implantação.

## [3.2.3] — 2026-09-29 · schema 7

### Adicionado
- Cadastro de produto: **asterisco vermelho** somente nos campos obrigatórios (Produto, Categoria, Atual, Mínimo, Ideal) e legenda "* obrigatório". A marcação é automática a partir do atributo `required`, então vale para todos os formulários. "Embalagem padrão" só fica obrigatória quando uma unidade de comparação é escolhida.
- **Autocomplete no nome do produto**: a partir de 2 letras lista até 6 produtos já cadastrados (começa com, contém ou similar ≥ 0,72, ignorando acentos e tamanho da embalagem). Tocar na sugestão abre o produto existente para edição. Nome idêntico a um produto ativo bloqueia o botão Salvar com aviso. Teclado: ↑/↓/Enter/Esc.

### Implantação
- Atualizar `Config.gs`, `App.html`, `Styles.html`, `Scripts_Render`, `Scripts_Actions`, `Scripts_Init`. Sem migração. Nova versão da implantação.

### Limitação
- O autocomplete considera produtos ativos; um produto arquivado com o mesmo nome continua sendo tratado pelo backend (restaurar em Configurações › Ver itens arquivados).

## [3.2.2] — 2026-09-29 · schema 7

### Adicionado
- **Preço por unidade de comparação** (R$/kg, R$/L, R$/un) para benchmarking entre embalagens diferentes (ex.: papel higiênico 12 rolos → R$/rolo; arroz 5 kg → R$/kg). Opção "mais simples": contagem por unidade/rolo, sem metragem.
- `Units.gs`: `parsePackageSize_` (5KG, 500G, 1L, 350ML, 6X1,5L, 12 ROLOS, L12P11, C/40), conversão g→kg e ml→L, `unitPrice_`.
- `PRODUTOS`: `unidade_comparacao`, `conteudo_padrao`, `ultimo_preco_unidade`. `COMPRAS`: `conteudo_embalagem`, `unidade_comparacao`, `preco_por_unidade`.
- Cadastro: campos "Embalagem padrão" e "Comparar preço por", com sugestão automática pelo nome.
- Compra rápida: embalagem desta compra (pré-preenchida) e R$/unidade ao vivo. Revisão de importação: embalagem detectada no texto do cupom e R$/unidade por item. Modo mercado usa a embalagem padrão.
- Estoque mostra "último R$ x (R$ y/kg)". Detalhes do produto: último, mediana, P25/P75, mín./máx., faixa, variação e mercados **por unidade**; últimas compras com embalagem.

### Alterado
- Faixa baixo/normal/alto e variação vs. compra anterior usam preço por unidade quando o produto tem unidade de comparação.

### Implantação
- Novo arquivo `Units.gs`; atualizar `Config.gs`, `Products.gs`, `Purchases.gs`, `Imports.gs`, `Analytics.gs`, `Setup.gs`, `Tests.gs`, `App.html`, `Scripts_ImportCore`, `Scripts_Render`, `Scripts_Actions`, `Scripts_Review`.
- As colunas novas são criadas automaticamente na primeira abertura. Rodar `migrateToLatestVersion()` também preenche a embalagem de produtos cujo nome já traz o tamanho (ex.: "Arroz 5kg"), sem sobrescrever valores existentes.
- Nova versão da implantação.

### Limitações
- Compras antigas não têm a embalagem registrada: o preço por unidade é estimado pela embalagem padrão atual (marcado com `*`).
- Papel higiênico por rolo não diferencia rolos de 30 m e 60 m (decisão: comparação mais simples).

## [3.2.1] — 2026-09-29 · schema 6

### Corrigido
- **"Não foi possível carregar — Perf is not defined"** após atualizar os arquivos: o `Scripts_Init` novo rodava sem o parcial `Scripts_Perf` (Index.html antigo no projeto ou `Scripts_Perf` vazio). Métricas passaram a ser opcionais: sem `Scripts_Perf` o app abre normalmente, com métricas desativadas e aviso.

### Adicionado
- `include()` não derruba mais a página quando um parcial não existe; o boot verifica os módulos obrigatórios e mostra **"Instalação incompleta"** com o nome exato do arquivo faltante/desatualizado.

### Implantação
- Atualizar `code.gs`, `Config.gs`, `Scripts_Init` e conferir `Index.html` (deve conter `include('Scripts_Perf')`) e `Scripts_Perf`. Nova versão da implantação. Sem migração (o bootstrap atualiza `APP_VERSION` sozinho).

## [3.2.0] — 2026-09-29 · schema 6

### Corrigido (bugs com causa raiz reproduzida)
- **healthCheck com centenas de "registro sem produto_id"**: checkboxes aplicados a ~1000 linhas vazias gravavam `FALSE`, inflando `getLastRow()`. Criada a definição única de linha real (`isMeaningfulDataRow_`) e a leitura central (`readTable_`). Linha vazia é ignorada; linha parcial sem ID é reportada com o número da linha.
- **Criação de produto/categoria falhando** em planilhas com resíduo (append na linha 1001, fora dos limites).
- **Reset total revertido** ("CATEGORIAS: registro sem categoria_id"): o reset agora preserva só categorias reais e limpa por faixa (sem `deleteRow` em loop).
- **Cancelar compra travava**: o `preventDefault()` global impedia o diálogo de confirmação de fechar. Afetava também zerar, remover, arquivar, finalizar e redefinir.
- **Câmera dizia "permissão negada" sem prompt**: o bloqueio do iframe do Apps Script agora é identificado ("Câmera ao vivo não está disponível neste contexto").
- Câmera permanecia ligada ao fechar o scanner durante o carregamento do leitor.
- Rolagem horizontal no desktop (grade crescendo com a fileira de categorias).

### Alterado
- Estoque com UI otimista e agrupamento de cliques (400 ms): `+++++` vira uma requisição `+5` com uma movimentação; `+−+−` não gera requisição.
- Todas as ações devolvem apenas o que mudou (delta); `getAppData()` só é chamado ao abrir o app.
- Lista inteligente atualizada só para o produto alterado; sincronização global uma vez por dia.
- Lock apenas na seção crítica; escrita só das linhas alteradas; tabelas de histórico recebem append sem ler tudo.
- `healthCheck()` passou a ser somente leitura, com contagens por aba e avisos de resíduo.
- "Redefinir predefinições" restaura só as preferências; "Redefinir tudo" exige `REDEFINIR` (validado no backend).
- Cache (CacheService) somente para categorias, mercados, configurações e agregados de gasto.

### Adicionado
- Aba `PRODUTO_BARCODES` (vários códigos por produto, código ativo único, dígito verificador GS1).
- Scanner: BarcodeDetector nativo + ZXing (carregado sob demanda); fallback por foto, galeria ou digitação.
- OCR de cupom com Tesseract.js no próprio aparelho (sob demanda), com pré-processamento, progresso e cancelamento. Nenhuma imagem é armazenada.
- Parser de cupom PT-BR, normalização de texto e associação de produtos (forte ≥ 93%, sugestão 80–92%, nenhuma < 80%).
- Aliases aprendidos na confirmação (`ALIASES_PRODUTOS.confidence`).
- NFC-e: leitura do QR e uma consulta gratuita à página pública da SEFAZ, sem contornar CAPTCHA.
- Pipeline único de importação (código, OCR, NFC-e, manual) com tela de revisão obrigatória e `confirmImportedPurchase()` em lote.
- Configurações › Diagnóstico: câmera, bibliotecas, cache, versões e P50/P95 reais.
- Colunas `IMPORTACOES.estabelecimento/cnpj`, chave `CONFIG.SCHEMA_VERSION`.
- Testes: `runRegressionTests()` (44 casos) e ferramentas locais em `dev/` (verificação estática, mock do Apps Script, lógica pura, E2E no Chromium, benchmark de custo).

### Validação no Apps Script real (2026-09-29)
- `runRegressionTests()` executado na planilha real do usuário: **44/44 passaram** (W 26/26 · A/B/V 5/5 · X 13/13).
- As durações por teste incluem verificações do próprio teste (não medem o endpoint). Para P50/P95 dos endpoints use `runPerformanceBenchmark()`.
- Log do teste compactado (o JSON completo excedia o limite de log e era truncado).

### Gate de performance (instrumentação, sem otimização)
- `Scripts_Perf.html`: amostras persistidas no `localStorage` do aparelho (até 300 por operação; sem escrita extra no servidor), preservadas no "Redefinir tudo".
- Mede: UI otimista (clique → pintura), `adjustStock` (cliente, servidor, etapas e **transporte** = cliente − servidor), `saveMarket`, `saveSettings`, `finalizePurchase`, `getAppData` e boot percebido.
- Configurações › Diagnóstico › **Baseline de performance**: P50/P95 × metas, status OK/ACIMA/INSUFICIENTE (≥ 20 amostras), quebra por etapa, *Copiar relatório* em Markdown.
- `runPerformanceBenchmark()` passa a incluir `finalizePurchase` e `getAppData` em todas as iterações.
- Roadmap v3.3–v4.4 registrado em `ROADMAP.md`.

### Implantação
1. Copiar arquivos (novos: `Barcodes.gs`, `Nfce.gs`, `Scripts_Perf`, `Scripts_Stock`, `Scripts_Diagnostics`, `Scripts_ImportCore`, `Scripts_Camera`, `Scripts_Review`).
2. Executar `migrateToLatestVersion()` (idempotente, sem seed, limpa resíduos de checkbox).
3. Autorizar a nova permissão "Conectar-se a um serviço externo" (consulta NFC-e).
4. `healthCheck()` → `ok: true`; `runRegressionTests()` → `failed: 0`.
5. Nova versão da implantação.

### Pendências conhecidas
- Executar `runPerformanceBenchmark()` e registrar aqui P50/P95 reais (metas: P50 < 1 s, P95 < 2,5 s).
- Validar OCR real e câmera física no celular (ver `TEST_CHECKLIST.md`).
- Portais NFC-e fora do layout padrão SVRS caem no OCR/manual.

---

## [3.0.1] — hotfix (histórico)
Tentativa anterior de corrigir cancelamento e resets. A causa raiz do cancelamento estava incompleta (corrigida em 3.2.0). Ver `HOTFIX_CANCEL_RESET.md`.

## [3.0.0] — (histórico)
Contrato de `saveMarket`, `saveSettings` em batch, ajuste de estoque rápido, aliases, importações, barcode/OCR iniciais. Ver `RELEASE_V3.md`.
