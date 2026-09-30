# Histórico de versões

Registro permanente do que mudou em cada versão do app **Casa — Estoque e Compras** (Google Apps Script + Google Sheets).
Formato: mais recente no topo. Cada entrada indica versão do app, versão do schema das abas, o que mudou, se exige migração e se exige nova implantação.

> **Regra:** toda alteração que muda comportamento, schema ou instalação deve acrescentar uma entrada aqui no mesmo commit/PR (ver `AGENTS.md`).

| Versão | Schema | Data | Migração | Nova implantação | Detalhes |
|---|---|---|---|---|---|
| 3.2.6 | 7 | 2026-09-30 | Não | Sim | Dados do produto por código (bases abertas) · NFC-e MG e diagnóstico |
| 3.2.5 | 7 | 2026-09-30 | Não | Sim | Modo mercado: adicionar fora da lista · filtro por categoria |
| 3.2.4 | 7 | 2026-09-29 | Não | Sim | Lista › aba Sugestões (próximos do mínimo) |
| 3.2.3 | 7 | 2026-09-29 | Não | Sim | Cadastro: obrigatórios marcados e autocomplete anti-duplicação |
| 3.2.2 | 7 | 2026-09-29 | `migrateToLatestVersion()` (recomendado) | Sim | Preço por kg / L / unidade |
| 3.2.1 | 6 | 2026-09-29 | Não (bootstrap automático) | Sim | Hotfix: boot resiliente a parcial ausente |
| 3.2.0 | 6 | 2026-09-29 | `migrateToLatestVersion()` | Sim | [PR #1](https://github.com/pqvinicius/ERP_casa_estoque/pull/1) · `RELATORIO_V3.2.md` |
| 3.0.1 | — | anterior | `migrateToLatestVersion()` | Sim | `HOTFIX_CANCEL_RESET.md` (histórico) |
| 3.0.0 | — | anterior | `migrateToLatestVersion()` | Sim | `RELEASE_V3.md` (histórico) |

---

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
