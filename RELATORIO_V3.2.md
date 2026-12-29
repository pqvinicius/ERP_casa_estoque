# Relatório v3.2.0 (schema 6)

Ordem executada: integridade → reset → cancelamento → performance → câmera → barcode → OCR → NFC-e → aliases/matching → revisão/importação. Cada etapa só avançou com os testes da anterior passando.

## 1. Bugs — causas raiz (reproduzidas antes de corrigir)

### healthCheck: centenas de "PRODUTOS: registro sem produto_id"
`applyValidations_()` chamava `insertCheckboxes()` em `getMaxRows()-1` linhas (~999) das colunas booleanas de `PRODUTOS`, `CATEGORIAS` e `MERCADOS`. Uma checkbox desmarcada **é** um valor (`FALSE`): `getLastRow()`/`getDataRange()` passavam a ir até a linha 1000 e cada linha vazia virava "registro". Reproduzido no mock com o código anterior: **999 × PRODUTOS, 986 × CATEGORIAS, 999 × MERCADOS**. Efeito colateral não relatado: `appendObjects_()` gravava em `getLastRow()+1` (linha 1001 → "out of bounds"), então criar produto/categoria falhava numa planilha com resíduo.

Correção: `isMeaningfulDataRow_()` único (ignora flags/checkboxes, colunas fora do schema, espaços, `FALSE`, datas inválidas); `readTable_()` com limites reais e memo; appends após a última linha **real**; checkboxes não são mais aplicados a linhas vazias; `migrateToLatestVersion()` remove validações de checkbox e limpa as linhas residuais; `healthCheck()` diferencia linha vazia (aviso) de linha parcial sem ID (problema, com número da linha).

### Reset total revertido ("CATEGORIAS: registro sem categoria_id")
Mesma causa: o `healthCheck` pós-reset via ~986 linhas de checkbox em `CATEGORIAS` e revertia. Além disso o reset limpava com `clearContent()`, que em células com checkbox volta a `FALSE` — o resíduo sobrevivia ao próprio reset. Correção: categorias lidas por `readTable_()` (só reais), `clearDataValidations()` + `clearContent()` em faixa (2..maxRows, sem `deleteRow`), reescrita das categorias em um `setValues`, `CONFIG` com defaults preservando versões, validação de contagens e rollback por snapshot.

### Cancelar compra trava
O listener global de `submit` fazia `event.preventDefault()` em **todo** formulário, inclusive o `<form method="dialog">` do diálogo de confirmação. Isso impede o diálogo de fechar: `confirmAction()` nunca resolvia, o botão "Confirmar" não fazia nada e a trava de reentrada (`cancelPurchasePending`) ficava ativa. Reproduzido no Chromium com o código anterior: após "Confirmar", diálogo continua aberto e nenhuma chamada ao servidor. Afetava todas as confirmações (zerar, remover da lista, arquivar, finalizar, redefinir). Fatores agravantes corrigidos: `google.script.run` sem timeout (promessa podia ficar pendente para sempre), sessão já finalizada no servidor lançava erro e deixava o usuário preso no modo mercado, `startPurchaseSession` devolvia o app inteiro.

Correção: só formulários da aplicação são interceptados; `server()` com timeout obrigatório; `cancelPurchaseSession` devolve `{success, code}` estruturado (`NOT_FOUND`/`NOT_OPEN` encerram o modo mercado); sem sessão persistida o cancelamento é 100 % local.

### Câmera "Permissão negada" sem prompt
Todo `NotAllowedError` era traduzido como "Permissão da câmera negada". Dentro do iframe cross-origin do Apps Script, a Permissions Policy bloqueia a câmera e o navegador lança `NotAllowedError` **instantaneamente, sem prompt**. Além disso a câmera era acionada ao abrir o scanner. Correção: `diagnoseCameraCapability()` (secure context, mediaDevices, getUserMedia, Permissions Policy, iframe, estado da permissão, tempo até o erro) com 9 classificações; "negada" só com evidência; câmera ao vivo apenas no botão; fallback universal por foto/galeria/digitação. Bug encontrado no E2E e corrigido: fechar o scanner enquanto o ZXing carregava deixava a trilha da câmera ativa.

## 2. Performance

**Não há benchmark de tempo real neste ambiente** (sem runtime do Apps Script). Os tempos "antes" são os informados no requisito. O "depois" em tempo precisa ser medido no deploy (Configurações › Diagnóstico mostra P50/P95 reais). O que foi medido aqui, com o mesmo cenário (40 produtos, 400 movimentações, 90 compras, planilha com o resíduo de checkbox que o setup antigo criava), é o **custo por operação** em chamadas ao serviço Sheets e células trafegadas (`node dev/benchmark.js`):

| operação | antes (tempo informado) | chamadas antes → depois | células antes → depois | redução de chamadas |
|---|---|---|---|---|
| estoque +1 | ~4 s | 26 → 8 | 1 561 → 960 | −69 % |
| estoque −1 | ~3,9 s | 26 → 8 | 1 561 → 960 | −69 % |
| 5 incrementos | ~12,4 s | 130 → 8 (1 requisição) | 7 805 → 960 | −94 % |
| +/− alternado | ~21 s | 208 → 0 (nenhuma requisição) | 12 488 → 0 | −100 % |
| saveMarket (criar) | ~2,1 s | 19 → 4 | 14 033 → 14 | −79 % |
| saveMarket (favorito) | ~3,7 s | 19 → 4 | 14 033 → 21 | −79 % |
| saveMarket (padrão) | ~4,4 s | 37 → 7 | 14 132 → 67 | −81 % |
| saveSettings | n/d | 12 → 4 | 66 → 39 | −67 % |
| healthCheck | ~8,9 s | 192 → 44 | 78 516 → 6 967 | −77 % |
| getAppData (boot) | n/d | 122 → 23 | 64 602 → 5 363 | −81 % |
| cancelar compra | trava | 13 → 5 | 576 → 297 | −62 % |

Experiência percebida (E2E no Chromium com latência RPC simulada de 700 ms): o `+` altera o número na tela no mesmo frame (< 300 ms, medido); `+++++` gera 1 requisição; `+−+−` gera 0; cliques durante uma requisição em voo não se perdem.

Premissa/limitação: o custo real de cada chamada ao Sheets varia (tipicamente dezenas a centenas de ms); a redução de chamadas é um preditor forte, não uma garantia de P50 < 1 s. Validar no deploy.

## 3. Arquitetura

- **getAppData removidos** de: `saveProduct`, `setProductArchived`, `saveListItem`, `removeFromList`, `saveCategory`, `reorderCategories`, `setCategoryArchived`, `setMarketArchived`, `startPurchaseSession`, `finalizePurchase`, confirmação de importação e boot pós-reset. `getAppData()` só no boot (verificado estaticamente e no E2E).
- **Batches**: `createUnitOfWork_()` (appends por tabela em um `setValues`, updates agrupados por linhas contíguas, rollback de linhas); `appendLog_()` sem ler histórico; `upsertConfigBatch_()` grava só linhas alteradas; reset em faixa.
- **Caches**: CacheService para `CATEGORIAS`/`MERCADOS`/`CONFIG` (chave inclui a planilha) e agregados de gasto; memo por execução no repositório; estado do frontend com índice de barcodes e aliases sob demanda.
- **Mutations incrementais**: `adjustStock`, produtos, lista, mercados, categorias, compras e importações devolvem deltas aplicados por `Store`.
- **Locks reduzidos**: `tryLock` só na seção crítica; o memo é descartado ao obter o lock (revalidação); `flush()` antes de liberar; validações e montagem de resposta fora do lock onde possível.
- **Debounce/coalescing**: `StockSync` (400 ms por produto, lote seguinte durante requisição em voo, flush ao ocultar a página).
- **Helpers centralizados**: `isMeaningfulDataRow_`, `readTable_`, `tableData_`, `writeRecords_`, `appendObjects_`, `appendLog_`, `findRowById_`, `stockStatus_`, `decorateProduct_`, `decorateListItem_`, `preparePurchaseItems_`, `perf_`, `server()`.

## 4. V2.2 — importação gratuita

- **Barcode**: `PRODUTO_BARCODES` (vários por produto, ativo único, GS1 validado); `BarcodeDetector` → ZXing lazy; índice local; desconhecido → cadastro com código preenchido.
- **OCR**: Tesseract.js lazy em Web Worker; Canvas (resize, cinza, auto-níveis, Otsu, rotação, recorte, original); progresso em 5 fases; cancelamento encerra o worker.
- **Parser PT-BR**: estabelecimento, CNPJ, data, hora, itens (1 ou 2 linhas, peso), total; `5,49`, `R$ 5,49`, `1.234,56`; correção O→0.
- **Matching/aliases**: barcode → alias → nome → marca+nome → similaridade (tokens + Jaro-Winkler + Levenshtein); ≥ 0,93 forte, 0,80–0,929 sugestão, < 0,80 nada. Alias salvo na confirmação quando "Lembrar associação" está marcado.
- **NFC-e**: QR local (chave, UF, CNPJ, modelo); uma consulta à página pública `https://*.gov.br` via `UrlFetchApp`; CAPTCHA/bloqueio → sem contorno, fallback foto/manual.
- **Importação**: `ImportPipeline` único; revisão obrigatória (editar, associar, cadastrar novo, ignorar, lembrar); `confirmImportedPurchase` em batch devolvendo deltas; imagem nunca armazenada.

**Nenhuma API paga ou serviço externo com cobrança foi utilizado.**

## 5. Testes

| Suíte | Resultado |
|---|---|
| `dev/static-check.js` | PASSOU |
| `Tests.gs` via `dev/run-gas-tests.js` (mock) — 23 obrigatórios + resíduo/migração/reset + V2.2 backend | 44/44 PASSOU |
| `dev/run-frontend-tests.js` — parser, matching, thresholds, NFC-e, GS1 | 21/21 PASSOU |
| `dev/e2e.js` — Chromium, 26 cenários (estoque, mercado, cancelamento ×3, câmera top-level e iframe cross-origin, foto → ZXing real, NFC-e OK/CAPTCHA, OCR, resets, layouts 360/1280) | 26/26 PASSOU |

Falhas encontradas e corrigidas durante os testes: `preventDefault` em diálogos (cancelamento), trilha de câmera ativa ao fechar durante carregamento, grade do desktop crescendo com os chips (rolagem horizontal), ícones sem fonte quebrando o layout, parser tratando "VALOR A PAGAR" como item, `�` literal em `Nfce.gs`.

Limitações restantes (honestas):
- Os testes backend rodam contra um **mock** do Apps Script; é obrigatório rodar `runRegressionTests()` no editor.
- Tempo real (P50/P95) só pode ser medido no deploy.
- OCR real (Tesseract) e câmera física não foram exercitados aqui (o E2E usa Tesseract simulado e câmera falsa do Chromium); ZXing foi exercitado de verdade.
- A consulta pública de NFC-e depende do layout do portal do estado (suportado o layout SVRS/`txtTit`/`Rqtd`/`RvlUnit`); portais diferentes caem no parser de texto ou no fallback.
- Concorrência entre dois aparelhos é serializada por lock (validado sequencialmente), não com requisições paralelas reais.
- Descontos por item no cupom não são abatidos automaticamente (edite na revisão).

## 6. Deploy

1. Copie todos os arquivos (novos: `Barcodes.gs`, `Nfce.gs`, `Scripts_Stock`, `Scripts_Diagnostics`, `Scripts_ImportCore`, `Scripts_Camera`, `Scripts_Review`).
2. **Migration necessária**: execute `migrateToLatestVersion()` no editor.
3. **Nova permissão**: "Conectar-se a um serviço externo" (`script.external_request`, por causa do `UrlFetchApp` da NFC-e). O Google pedirá nova autorização.
4. `healthCheck()` → `ok: true`; `runRegressionTests()` → `failed: 0`.
5. **Sim, é necessária nova versão da implantação**: Implantar › Gerenciar implantações › Editar › Nova versão.
