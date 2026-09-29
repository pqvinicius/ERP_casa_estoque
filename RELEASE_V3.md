> **Documento histórico (v3.0), superado por `RELATORIO_V3.2.md`.**

# Relatório da evolução v3

## Causas raiz corrigidas

### Mercado

O modal anterior reutilizava um formulário genérico (`name`, `note`, `favorite`) e dependia de uma tradução condicional no frontend. Não existia o campo independente `usar_como_padrao`; a preferência era inferida a partir de `favorito`. O endpoint também descartava o registro salvo e devolvia todo o estado do aplicativo. Essa combinação deixou o contrato frontend/backend ambíguo e sensível a qualquer evolução do modal.

A v3 usa um formulário dedicado e o contrato único:

```javascript
saveMarket({
  mercado_id,
  mercado,
  observacao,
  favorito,
  usar_como_padrao
})
```

O backend valida duplicidade normalizada, grava timestamps, atualiza `MERCADO_PADRAO` somente quando solicitado e devolve apenas o mercado persistido. O modal permanece aberto em caso de erro e mostra a mensagem original do backend.

### Configurações

O fluxo anterior atualizava apenas chaves já existentes, não possuía uma API tipada única e devolvia/re-renderizava o aplicativo inteiro. `MERCADO_PADRAO` também não estava presente no formulário de configurações.

`saveSettings()` agora valida uma lista explícita de chaves e usa `upsertConfigBatch_()`: uma leitura, deduplicação em memória e uma escrita em batch. Chaves ausentes são inseridas e tipos de número, booleano, data e texto são preservados.

## Performance do estoque

Antes, cada clique executava sincronização global da lista, montava analytics e devolvia o payload completo enquanto mantinha `LockService`. O cliente então executava `renderAll()`.

Agora:

1. o JavaScript altera a quantidade imediatamente;
2. cliques feitos dentro de 120 ms são consolidados;
3. somente os controles daquele produto ficam indisponíveis durante a persistência;
4. `adjustStockFast_()` lê o produto e a lista uma vez, escreve somente as células/linha afetadas e registra a movimentação;
5. a resposta contém somente produto, estoque e item de lista afetado;
6. falhas restauram o valor visual confirmado pelo servidor.

Foram removidos do caminho do clique:

- `syncSmartList_()` global;
- `buildAppData_()` e analytics;
- payload completo do aplicativo;
- `renderAll()` no frontend;
- lock durante montagem de resposta e analytics.

O tempo anterior de mais de 10 segundos foi informado no requisito. Não houve runtime Google Apps Script disponível neste ambiente para produzir um número posterior confiável. `measureExecution_()` e `runRegressionTests()` registram a duração real no ambiente implantado; não foi inventado benchmark.

## Cache e consistência

- Cache de cinco minutos somente para `CATEGORIAS`, `MERCADOS` e `CONFIG`.
- Invalidação imediata após escrita.
- Estoque, lista, compras, movimentações, aliases e importações permanecem sempre no Sheets.
- Locks foram reduzidos às seções críticas de escrita.
- Ajuste de estoque e importação possuem rollback de melhor esforço.

## Migração

Execute `migrateToLatestVersion()` uma vez após copiar os arquivos. Ela é idempotente e:

- adiciona `barcode`, `barcode_type`, `marca` e `descricao_embalagem` a `PRODUTOS`;
- adiciona timestamps a `MERCADOS`;
- cria `ALIASES_PRODUTOS` e `IMPORTACOES`;
- cria configurações ausentes, incluindo `APP_VERSION`;
- preserva colunas e linhas existentes;
- reaplica formatos e validações quando o schema muda.

## Barcode

O scanner usa `BarcodeDetector` quando o navegador oferece os formatos necessários. O fallback ZXing Browser 0.2.1 é carregado por CDN somente quando o scanner é aberto e o detector nativo não atende. Há suporte principal para EAN-13, EAN-8, UPC-A, UPC-E e QR Code, câmera traseira, imagem da galeria, vibração e encerramento das trilhas da câmera.

Barcode preenchido é único. Produto encontrado abre ações rápidas; código desconhecido mostra a confirmação **Cadastrar produto** e só então preenche o formulário. A tentativa fica em `REVISAO` até o cadastro ser concluído ou cancelado.

## OCR e matching

Tesseract.js 5 é carregado somente ao escolher a foto. A imagem é redimensionada, convertida para cinza, contrastada e binarizada em Canvas. O worker é reutilizado durante a sessão.

O parser PT-BR extrai dados com heurísticas e mantém `texto_raw`/`raw_text` e confiança. Nenhum item altera o banco antes da revisão. O matching local usa barcode, alias, nome normalizado, tokens e Levenshtein. Associação com baixa confiança nunca é confirmada automaticamente. Foto pela câmera e imagem da galeria são entradas separadas no menu.

## NFC-e

O QR é interpretado localmente para obter URL e chave de acesso. A aplicação não contorna CAPTCHA, autenticação ou mecanismos anti-bot e não depende de scraping estadual. Quando não existem itens estruturados gratuitos, registra a tentativa e oferece OCR ou entrada manual.

## APIs e custos

Nenhuma API paga foi adicionada. São usados somente Google Apps Script/Sheets/Drive, APIs do navegador, ZXing Browser e Tesseract.js. As bibliotecas são open source e lazy-loaded.

## Arquivos principais alterados ou criados

- Backend: `00_Config.gs`, `10_Repository.gs`, `11_Setup.gs`, `20_Products.gs`, `21_StockFast.gs`, `30_ShoppingList.gs`, `50_Analytics.gs`, `60_Imports.gs`, `70_Backup.gs`, `80_Tests.gs`, `90_Utils.gs`, `code.gs`.
- Frontend: `Index.html`, `App.html`, `Camera.html`, `Styles.html`, `Scripts_Core.html`, `Scripts_Render.html`, `Scripts_Actions.html`, `Scripts_Scanner.html`, `Scripts_Ocr.html`.
- Documentação: `README.md`, `RELEASE_V3.md`, `AGENTS.md`.

## Testes

As verificações estáticas executadas neste workspace validaram:

- delimitadores equilibrados;
- ausência de funções duplicadas;
- ausência de chamadas internas sem definição;
- correspondência entre endpoints literais do frontend e funções públicas;
- existência de todos os IDs e parciais referenciados;
- ausência de marcadores TODO/FIXME e texto corrompido detectável.

`runRegressionTests()` cobre 20 cenários críticos em uma planilha temporária isolada e retorna duração por teste. Os 17 casos obrigatórios originais foram mantidos; os casos 18–20 cobrem conclusão de barcode desconhecido, cancelamento de importação pendente e preservação de data local. Ele não foi executado aqui porque este workspace não possui runtime/autorização do Google Apps Script. O teste 16 valida preservação no erro backend; o rollback visual deve ser confirmado no navegador. O teste 17 valida serialização sem perda, mas concorrência realmente paralela exige duas sessões/dispositivos.

Barcode, câmera, OCR e NFC-e dependem de hardware, browser e permissões; devem seguir o checklist manual após o deploy.

## Deploy exato

1. Copie todos os arquivos `.gs` e `.html` para o projeto vinculado à planilha, respeitando maiúsculas e nomes.
2. Confirme que o ponto de entrada é `Index.html` e que todos os includes existem.
3. Atualize `appsscript.json`.
4. Execute `migrateToLatestVersion()` e autorize Sheets/Drive.
5. Execute `healthCheck()` e confirme `ok: true`.
6. Execute `runRegressionTests()` e examine `failed` e `duration_ms`.
7. Em **Implantar → Gerenciar implantações → Editar**, selecione **Nova versão**.
8. Abra a URL publicada em HTTPS e teste câmera, galeria, barcode e OCR no celular.
9. Para backup semanal, execute `createWeeklyBackupTrigger()` manualmente. Não há ativação automática.
