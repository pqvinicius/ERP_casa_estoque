/**
 * Fachada fina de endpoints públicos (google.script.run).
 * Regras de negócio ficam nos módulos de domínio. Mutations devolvem DELTAS, nunca getAppData().
 */
function doGet() {
  var denied = spreadsheetAccessError_();
  if (denied) return accessDeniedPage_(denied);
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(APP.NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Parcial ausente não derruba a página: o boot lista o que falta copiar para o projeto. */
function include(filename) {
  try { return HtmlService.createHtmlOutputFromFile(filename).getContent(); }
  catch (error) { return '<script>(window.__missingPartials=window.__missingPartials||[]).push(' + JSON.stringify(String(filename)) + ');</script>'; }
}

/** Executa a mutation dentro do lock com perfil por etapa. */
function mutation_(operation, callback, timeoutMs) {
  var perf = perf_(operation);
  var result = withDocumentLock_(function () { var value = callback(); perf.mark('work'); return value; }, timeoutMs || APP.FAST_LOCK_TIMEOUT_MS, perf);
  if (result && typeof result === 'object' && !Array.isArray(result)) result.perf = perf.done(); else perf.done();
  return result;
}

/* ------------------------------ Boot ------------------------------ */

/** Sincronização após abrir com dados locais (v4): mesmos passos do boot, produtos só alterados. */
function getChangesSince(payload) {
  var perf = perf_('getChangesSince');
  ensureAppReady_(); perf.mark('ensureReady');
  ensureStatsFresh_(); perf.mark('stats');
  syncSmartListDaily_(); perf.mark('dailySync');
  resetRepositoryMemo_();
  var data = changesSince_(payload); perf.mark('build');
  data.integrations = integrationStatus_(); data.env = appEnvironment_(); data.features = publicFeatureFlags_();
  data.perf = perf.done();
  return data;
}

function getAppData() {
  var perf = perf_('getAppData');
  ensureAppReady_(); perf.mark('ensureReady');
  ensureStatsFresh_(); perf.mark('stats');
  syncSmartListDaily_(); perf.mark('dailySync');
  resetRepositoryMemo_();
  var data = buildAppData_(); perf.mark('build');
  data.integrations = integrationStatus_();
  data.env = appEnvironment_(); data.features = publicFeatureFlags_();
  data.perf = perf.done();
  return data;
}

/* ------------------------------ Estoque ------------------------------ */

/** options.origin aceita somente 'DESFAZER' (desfazer = delta inverso, registrado como CORRECAO). */
function adjustStock(productId, delta, setToZero, options) {
  options = options || {};
  var safe = {operation_id: text_(options.operation_id)};
  if (upper_(options.origin) === 'DESFAZER') { safe.origin = 'DESFAZER'; safe.note = 'Desfeito pelo usuário'; }
  return adjustStockFast_(productId, delta, setToZero, safe);
}
function getProduct(productId) { return getProduct_(productId); }
function getStockSnapshot(productId) { return stockSnapshot_(productId); }
function consumeStock(productId, quantity, finished) { return consumeStock_(productId, quantity, finished); }
function discardStock(payload) { return discardStock_(payload); }
function getWasteSummary() { return wasteSummary_(); }

/* ------------------------------ Cestas ------------------------------ */

function getBaskets() { return listBaskets_(); }
function saveBasket(payload) { return mutation_('saveBasket', function () { return saveBasket_(payload); }); }
function archiveBasket(basketId) { return mutation_('archiveBasket', function () { return archiveBasket_(basketId); }); }
function addBasketToList(basketId, options) { return mutation_('addBasketToList', function () { return addBasketToList_(basketId, options); }); }

/* ------------------------------ Produtos ------------------------------ */

function saveProduct(payload) { var result = mutation_('saveProduct', function () { return upsertProduct_(payload); }); markStatsDirty_(); return result; }
function setProductArchived(productId, archived) { return mutation_('setProductArchived', function () { return setProductArchived_(productId, archived); }); }
function addProduct(payload) { return saveProduct(payload); }
function archiveProduct(productId) { return setProductArchived(productId, true); }

/* ------------------------------ Lista ------------------------------ */

function saveListItem(payload) { return mutation_('saveListItem', function () { return upsertListItem_(payload); }); }
function restoreListItem(listId) { return mutation_('restoreListItem', function () { return restoreListItem_(listId); }); }
function removeFromList(listId) { return mutation_('removeFromList', function () { return setListStatus_(listId, LIST_STATUS.REMOVED); }); }

/* ------------------------------ Categorias e mercados ------------------------------ */

function saveCategory(payload) { return mutation_('saveCategory', function () { return upsertCategory_(payload); }); }
function reorderCategories(categoryIds) { return mutation_('reorderCategories', function () { return {categories: reorderCategories_(categoryIds)}; }); }
function setCategoryArchived(categoryId, archived) { return mutation_('setCategoryArchived', function () { return setCategoryArchived_(categoryId, archived); }); }
function saveCategoryBudgets(payload) { return mutation_('saveCategoryBudgets', function () { return saveCategoryBudgets_(payload); }); }
function saveMarket(payload) { return mutation_('saveMarket', function () { return upsertMarket_(payload); }); }
function setMarketArchived(marketId, archived) { return mutation_('setMarketArchived', function () { return setMarketArchived_(marketId, archived); }); }

/* ------------------------------ Configurações e resets ------------------------------ */

function saveSettings(settings) {
  settings = settings || {};
  if (text_(settings.MERCADO_PADRAO)) {
    var marketExists = cachedReferenceTable_(TABLES.MARKETS).some(function (market) { return String(market.mercado_id) === String(settings.MERCADO_PADRAO) && truthy_(market.ativo); });
    assert_(marketExists, 'O mercado padrão selecionado não está ativo.');
  }
  return mutation_('saveSettings', function () { return {config: upsertConfigBatch_(settings, false)}; });
}
function saveConfig(payload) { return saveSettings(payload); }
function resetPreferencesToDefaults() { return resetPreferencesToDefaults_(); }
function resetAllDataPreserveCategories(payload) { return resetAllDataPreserveCategories_(payload); }

/* ------------------------------ Compras ------------------------------ */

function startPurchaseSession(payload) { return mutation_('startPurchaseSession', function () { return {session: startPurchaseSession_(payload)}; }); }

/** Cancela sessão persistida. Sessões apenas locais são canceladas no frontend, sem chamada. */
function cancelPurchaseSession(sessionId) {
  var started = Date.now();
  var result = mutation_('cancelPurchaseSession', function () { return cancelPurchaseSession_(sessionId); });
  recordAppEvent_('PURCHASE_CANCELLED', result.success, Date.now() - started);
  return result;
}

function finalizePurchase(payload) {
  var result = mutation_('finalizePurchase', function () { return finalizePurchase_(payload); }, 30000);
  markStatsDirty_();
  return result;
}

function recordQuickPurchase(payload) {
  var result = mutation_('recordQuickPurchase', function () { return recordQuickPurchase_(payload); }, 30000);
  markStatsDirty_();
  return result;
}

/* ------------------------------ Consultas ------------------------------ */

function getProductDetails(productId) { return buildProductDetails_(productId); }
function compareBasket(payload) { assert_(featureEnabled_('BASKET_COMPARE'), 'A comparação de mercados está desligada em Configurações › Recursos.'); return compareBasket_(payload); }
function getPurchaseDetails(sessionId) { return buildPurchaseDetails_(sessionId); }
function getArchivedRecords() { return buildArchivedRecords_(); }

/* ------------------------------ Barcode ------------------------------ */

function findProductByBarcode(barcode) { return findProductByBarcode_(barcode); }
function saveProductBarcode(productId, barcode, barcodeType) {
  return mutation_('saveProductBarcode', function () {
    var product = findRecord_(TABLES.PRODUCTS, 'produto_id', assertId_(productId, 'Produto')); assert_(product && truthy_(product.ativo), 'Produto ativo não encontrado.');
    return ensureProductBarcode_(String(product.produto_id), barcode, barcodeType);
  });
}
function lookupBarcodeInfo(barcode) { return lookupBarcodeInfo_(barcode); }
function setBarcodeActive(barcodeId, active) { return mutation_('setBarcodeActive', function () { return setBarcodeActive_(barcodeId, active); }); }

/* ------------------------------ Importação ------------------------------ */

function recordBarcodeScan(payload) { return mutation_('recordBarcodeScan', function () { return recordBarcodeScan_(payload); }); }
function completeBarcodeImport(importId, productId) { return mutation_('completeBarcodeImport', function () { return completeBarcodeImport_(importId, productId); }); }
function getImportReferenceData() { return importReferenceData_(); }
function getImportHistory(limit) { return importHistory_(limit); }
function getImportDetails(importId) { return importDetails_(importId); }
function getImportMatchContext(payload) { return importMatchContext_(payload); }
function saveImportDraft(payload) { return mutation_('saveImportDraft', function () { return saveImportDraft_(payload); }); }
function cancelImport(importId) { return mutation_('cancelImport', function () { return cancelImport_(importId); }); }
function confirmImportedPurchase(payload) { return confirmImportedPurchase_(payload); }
function confirmImport(payload) { return confirmImportedPurchase_(payload); }
function parseNfceQr(raw) { return parseNfceQr_(raw); }
function fetchNfcePublic(url) { return fetchNfcePublic_(url); }
function parseNfceText(content) { return parsePastedNfce_(content); }

/* ------------------------------ Fallbacks gratuitos (opcionais) ------------------------------ */

function ocrImageWithDrive(payload) { return ocrImageWithDrive_(payload); }
function extractReceiptWithAi(payload) { return extractReceiptWithAi_(payload); }
function getIntegrationStatus() { return integrationStatus_(); }
function saveIntegrationSettings(payload) { return saveIntegrationSettings_(payload); }

/* ------------------------------ Diagnóstico ------------------------------ */

function rebuildStatsNow() { return rebuildStats(); }

function getDiagnostics() {
  var cache = CacheService.getScriptCache(), keys = {categorias: referenceCacheKey_(TABLES.CATEGORIES), mercados: referenceCacheKey_(TABLES.MARKETS), config: referenceCacheKey_(TABLES.CONFIG)}, status = {};
  var found = {}; try { found = cache.getAll(Object.keys(keys).map(function (key) { return keys[key]; })); } catch (error) {}
  Object.keys(keys).forEach(function (key) { status[key] = found[keys[key]] ? 'em cache' : 'vazio'; });
  status.estatisticas = statsAreFresh_() ? 'atualizadas hoje' : 'pendentes (recalculam na próxima leitura)';
  var config = configMap_();
  return {env: appEnvironment_(), app_version: APP.VERSION, schema_version: APP.SCHEMA_VERSION, config_app_version: serializeValue_(config.APP_VERSION), config_schema_version: serializeValue_(config.SCHEMA_VERSION), cache: status, performance: performanceStats_(), time_zone: APP.TIME_ZONE};
}

/** Mapa explícito usado pelo healthCheck para garantir que todo endpoint chamado pelo frontend existe. */
function publicEndpointMap_() {
  return {
    getAppData: typeof getAppData === 'function', getChangesSince: typeof getChangesSince === 'function', adjustStock: typeof adjustStock === 'function', getStockSnapshot: typeof getStockSnapshot === 'function', consumeStock: typeof consumeStock === 'function', discardStock: typeof discardStock === 'function', getWasteSummary: typeof getWasteSummary === 'function',
    getBaskets: typeof getBaskets === 'function', saveBasket: typeof saveBasket === 'function', archiveBasket: typeof archiveBasket === 'function', addBasketToList: typeof addBasketToList === 'function',
    saveProduct: typeof saveProduct === 'function', getProduct: typeof getProduct === 'function', setProductArchived: typeof setProductArchived === 'function',
    saveListItem: typeof saveListItem === 'function', removeFromList: typeof removeFromList === 'function',
    saveCategory: typeof saveCategory === 'function', reorderCategories: typeof reorderCategories === 'function', setCategoryArchived: typeof setCategoryArchived === 'function',
    saveMarket: typeof saveMarket === 'function', saveCategoryBudgets: typeof saveCategoryBudgets === 'function', setMarketArchived: typeof setMarketArchived === 'function', saveSettings: typeof saveSettings === 'function',
    resetPreferencesToDefaults: typeof resetPreferencesToDefaults === 'function', resetAllDataPreserveCategories: typeof resetAllDataPreserveCategories === 'function',
    startPurchaseSession: typeof startPurchaseSession === 'function', cancelPurchaseSession: typeof cancelPurchaseSession === 'function',
    finalizePurchase: typeof finalizePurchase === 'function', recordQuickPurchase: typeof recordQuickPurchase === 'function',
    getProductDetails: typeof getProductDetails === 'function', compareBasket: typeof compareBasket === 'function', getPurchaseDetails: typeof getPurchaseDetails === 'function', getArchivedRecords: typeof getArchivedRecords === 'function',
    findProductByBarcode: typeof findProductByBarcode === 'function', lookupBarcodeInfo: typeof lookupBarcodeInfo === 'function', saveProductBarcode: typeof saveProductBarcode === 'function', setBarcodeActive: typeof setBarcodeActive === 'function',
    recordBarcodeScan: typeof recordBarcodeScan === 'function', completeBarcodeImport: typeof completeBarcodeImport === 'function',
    getImportReferenceData: typeof getImportReferenceData === 'function', getImportHistory: typeof getImportHistory === 'function', getImportDetails: typeof getImportDetails === 'function', restoreListItem: typeof restoreListItem === 'function', getImportMatchContext: typeof getImportMatchContext === 'function', saveImportDraft: typeof saveImportDraft === 'function', cancelImport: typeof cancelImport === 'function',
    confirmImportedPurchase: typeof confirmImportedPurchase === 'function', parseNfceQr: typeof parseNfceQr === 'function', fetchNfcePublic: typeof fetchNfcePublic === 'function', parseNfceText: typeof parseNfceText === 'function',
    ocrImageWithDrive: typeof ocrImageWithDrive === 'function', extractReceiptWithAi: typeof extractReceiptWithAi === 'function', getIntegrationStatus: typeof getIntegrationStatus === 'function', saveIntegrationSettings: typeof saveIntegrationSettings === 'function',
    getDiagnostics: typeof getDiagnostics === 'function', createBackup: typeof createBackup === 'function', createWeeklyBackupTrigger: typeof createWeeklyBackupTrigger === 'function',
    migrateToLatestVersion: typeof migrateToLatestVersion === 'function', healthCheck: typeof healthCheck === 'function'
  };
}
