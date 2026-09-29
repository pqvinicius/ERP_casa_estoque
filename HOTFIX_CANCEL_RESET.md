> **Documento histórico (v3.0.1), superado por `RELATORIO_V3.2.md`.** A causa raiz descrita abaixo estava incompleta: o travamento real vinha do `preventDefault()` global em `<form method="dialog">` (ver relatório v3.2).

# Hotfix — cancelamento de compra e redefinições

Versão da aplicação: `3.0.1`.

## Causa raiz do cancelamento

O fluxo anterior usava `confirmAction()` sem proteção de reentrada e, depois da confirmação, chamava o helper genérico `mutate()`. Dois cliques podiam registrar listeners no mesmo diálogo e gerar duas chamadas: a primeira cancelava a sessão; a segunda recebia “sessão aberta não encontrada”. Além disso, o endpoint devolvia `buildAppData_()` completo, ativava loading global e misturava uma mutação pequena com analytics e reconstrução total da interface.

O hotfix usa resposta mínima, loading somente no botão, trava de reentrada no cliente e cancelamento idempotente para uma sessão que já esteja `CANCELADA`. Sessões finalizadas ou inexistentes continuam rejeitadas. O cancelamento altera apenas `SESSOES_COMPRA.status` e `data_fim`; lista, estoque, compras e movimentações não são tocados.

## Redefinir predefinições

`getDefaultConfig_()` é a fonte única dos defaults. `resetPreferencesToDefaults()` substitui somente as linhas de `CONFIG`, mantém `APP_VERSION` atual e invalida o cache de configuração. Nenhuma tabela de dados é limpa.

## Redefinir tudo

`resetAllDataPreserveCategories({confirmationText:'REDEFINIR'})` exige confirmação também no backend, obtém lock, valida os schemas e captura snapshots para rollback. Em seguida limpa apenas as linhas de dados, preservando abas, cabeçalhos, formatação e validações.

Preservado exatamente:

- `CATEGORIAS`;
- estrutura e cabeçalhos de todas as abas;
- versão atual em `APP_VERSION`.

Dados apagados:

- `PRODUTOS`, `MERCADOS`, `LISTA_COMPRAS`, `COMPRAS`, `SESSOES_COMPRA`, `MOVIMENTACOES`, `ALIASES_PRODUTOS` e `IMPORTACOES`;
- se existirem: `AGGREGATES`, `PRODUCT_STATS`, `MARKET_STATS`, `CATEGORY_STATS`, `MONTHLY_STATS` e linhas anteriores de `APP_LOGS`.

`CONFIG` é recriada a partir dos defaults atuais. Se `APP_LOGS` existir com cabeçalhos compatíveis, o evento `FULL_RESET` é gravado sem conteúdo dos dados apagados.

## Cliente após reset

O frontend limpa estado JavaScript, carrinho, filtros, seleções, `localStorage`, `sessionStorage`, Cache Storage e bancos IndexedDB enumeráveis. Scanner e worker OCR são encerrados. A resposta mínima do reset reconstrói o estado vazio e navega para Home sem chamar `getAppData()`.

## Publicação

É necessária apenas uma nova versão da implantação existente:

1. sincronize todos os arquivos `.gs`, `.html` e `appsscript.json` do projeto;
2. execute `migrateToLatestVersion()`;
3. execute `healthCheck()` e confirme `ok: true`;
4. execute `runRegressionTests()` e `runHotfixRegressionTests()`;
5. em **Implantar → Gerenciar implantações → Editar**, selecione **Nova versão**;
6. execute os testes manuais de `TEST_CHECKLIST.md` no Web App publicado.
