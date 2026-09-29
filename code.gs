/**
 * Pontos de entrada públicos do Web App.
 * A implementação fica dividida por domínio nos demais arquivos .gs.
 */
function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(APP.NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function getAppData() {
  ensureAppReady_();
  return measureExecution_('getAppData', function () {
    withDocumentLock_(syncSmartList_);
    return buildAppData_();
  });
}

function saveProduct(payload) {
  withDocumentLock_(function () { upsertProduct_(payload); syncSmartList_(); });
  return buildAppData_();
}

function setProductArchived(productId, archived) {
  withDocumentLock_(function () {
    if (!archived) {
      var product = findRecord_(TABLES.PRODUCTS, 'produto_id', productId);
      assert_(product, 'Produto não encontrado.');
      assert_(!readTable_(TABLES.PRODUCTS).some(function (item) {
        return String(item.produto_id) !== String(productId) && truthy_(item.ativo) && normalizeName_(item.produto) === normalizeName_(product.produto);
      }), 'Já existe um produto ativo com esse nome.');
    }
    archiveRecord_(TABLES.PRODUCTS, 'produto_id', productId, !archived);
    if (archived) removePendingForProduct_(productId);
    syncSmartList_();
  });
  return buildAppData_();
}

function adjustStock(productId, delta, setToZero) {
  return measureExecution_('adjustStock', function () {
    return adjustStockFast_(productId, delta, setToZero);
  });
}

function saveListItem(payload) {
  withDocumentLock_(function () { upsertListItem_(payload); });
  return buildAppData_();
}

function removeFromList(listId) {
  withDocumentLock_(function () { setListStatus_(listId, LIST_STATUS.REMOVED); });
  return buildAppData_();
}

function saveCategory(payload) {
  withDocumentLock_(function () { upsertCategory_(payload); });
  return buildAppData_();
}

function reorderCategories(categoryIds) {
  withDocumentLock_(function () { reorderCategories_(categoryIds); });
  return buildAppData_();
}

function setCategoryArchived(categoryId, archived) {
  withDocumentLock_(function () {
    validateCategoryArchive_(categoryId, archived);
    if (!archived) {
      var category = findRecord_(TABLES.CATEGORIES, 'categoria_id', categoryId);
      assert_(category, 'Categoria não encontrada.');
      assert_(!readTable_(TABLES.CATEGORIES).some(function (item) {
        return String(item.categoria_id) !== String(categoryId) && truthy_(item.ativo) && normalizeName_(item.categoria) === normalizeName_(category.categoria);
      }), 'Já existe uma categoria ativa com esse nome.');
    }
    archiveRecord_(TABLES.CATEGORIES, 'categoria_id', categoryId, !archived);
    invalidateReferenceCache_(TABLES.CATEGORIES);
  });
  return buildAppData_();
}

function saveMarket(payload) {
  return measureExecution_('saveMarket', function () {
    return withDocumentLock_(function () { return upsertMarket_(payload); });
  });
}

function setMarketArchived(marketId, archived) {
  withDocumentLock_(function () {
    if (archived) {
      var openSession = readTable_(TABLES.SESSIONS).some(function (session) {
        return String(session.mercado_id) === String(marketId) && upper_(session.status) === SESSION_STATUS.OPEN;
      });
      assert_(!openSession, 'Cancele ou finalize a sessão aberta deste mercado antes de arquivá-lo.');
    }
    if (!archived) {
      var market = findRecord_(TABLES.MARKETS, 'mercado_id', marketId);
      assert_(market, 'Mercado não encontrado.');
      assert_(!readTable_(TABLES.MARKETS).some(function (item) {
        return String(item.mercado_id) !== String(marketId) && truthy_(item.ativo) && normalizeName_(item.mercado) === normalizeName_(market.mercado);
      }), 'Já existe um mercado ativo com esse nome.');
    }
    archiveRecord_(TABLES.MARKETS, 'mercado_id', marketId, !archived);
    if (archived && String(configMap_().MERCADO_PADRAO) === String(marketId)) updateConfig_({MERCADO_PADRAO:''});
    invalidateReferenceCache_(TABLES.MARKETS);
  });
  return buildAppData_();
}

function saveConfig(payload) {
  return saveSettings(payload);
}

function saveSettings(settings) {
  return measureExecution_('saveSettings', function () {
    settings=settings||{};
    if(text_(settings.MERCADO_PADRAO)){
      var marketExists=cachedReferenceTable_(TABLES.MARKETS).some(function(market){return String(market.mercado_id)===String(settings.MERCADO_PADRAO)&&truthy_(market.ativo);});
      assert_(marketExists,'O mercado padrão selecionado não está ativo.');
    }
    return withDocumentLock_(function () { return upsertConfigBatch_(settings, false); });
  });
}

function startPurchaseSession(payload) {
  var session=withDocumentLock_(function () { return startPurchaseSession_(payload); });
  return {session:session,appData:buildAppData_()};
}

function cancelPurchaseSession(sessionId) {
  var started=Date.now();
  return measureExecution_('cancelPurchaseSession',function(){
    return withDocumentLock_(function(){
      try{var result=cancelPurchaseSession_(sessionId);recordAppEvent_('PURCHASE_CANCELLED',true,Date.now()-started);return result;}
      catch(error){recordAppEvent_('PURCHASE_CANCELLED',false,Date.now()-started);throw error;}
    });
  });
}

function resetPreferencesToDefaults() {
  return resetPreferencesToDefaults_();
}

function resetAllDataPreserveCategories(payload) {
  return resetAllDataPreserveCategories_(payload);
}

function finalizePurchase(payload) {
  var result=withDocumentLock_(function () { var saved=finalizePurchase_(payload);syncSmartList_();return saved; },30000);
  result.appData=buildAppData_();return result;
}

function recordQuickPurchase(payload) {
  return measureExecution_('recordQuickPurchase',function(){return withDocumentLock_(function(){return recordQuickPurchase_(payload);},30000);});
}

function getProductDetails(productId) {
  ensureAppReady_();
  return buildProductDetails_(productId);
}

function getPurchaseDetails(sessionId) {
  ensureAppReady_();
  return buildPurchaseDetails_(sessionId);
}

function getArchivedRecords() {
  ensureAppReady_();
  return buildArchivedRecords_();
}

function addProduct(payload) { return saveProduct(payload); }
function archiveProduct(productId) { return setProductArchived(productId, true); }
