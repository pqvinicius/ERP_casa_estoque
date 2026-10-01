function upsertListItem_(payload) {
  payload = payload || {};
  var productId = assertId_(payload.produto_id, 'Produto');
  var product = findRecord_(TABLES.PRODUCTS, 'produto_id', productId);
  assert_(product && truthy_(product.ativo), 'Produto ativo não encontrado.');
  var quantity = Math.max(1, integer_(payload.quantidade, 1));
  var priority = ['BAIXA','NORMAL','ALTA'].indexOf(upper_(payload.prioridade)) >= 0 ? upper_(payload.prioridade) : 'NORMAL';
  var records = readTable_(TABLES.LIST, {skipIncomplete: true}), id = text_(payload.lista_id), record;
  var changes = {quantidade: quantity, prioridade: priority, observacao: text_(payload.observacao), origem: LIST_ORIGIN.MANUAL};
  record = id ? records.filter(function (item) { return String(item.lista_id) === id; })[0]
              : records.filter(function (item) { return String(item.produto_id) === productId && upper_(item.status) === LIST_STATUS.PENDING; })[0];
  if (id) assert_(record, 'Item da lista não encontrado.');
  if (record) { Object.keys(changes).forEach(function (key) { record[key] = changes[key]; }); writeRecords_(TABLES.LIST, [record]); }
  else {
    record = {lista_id: uid_('LST'), produto_id: productId, status: LIST_STATUS.PENDING, data_adicao: now_()};
    Object.keys(changes).forEach(function (key) { record[key] = changes[key]; });
    appendObjects_(TABLES.LIST, [record]);
  }
  return decorateListItem_(record, product, categoryMap_());
}

function setListStatus_(listId, status) {
  assertId_(listId, 'Item da lista');
  assert_([LIST_STATUS.PENDING, LIST_STATUS.PURCHASED, LIST_STATUS.REMOVED].indexOf(status) >= 0, 'Status de lista inválido.');
  var record = updateRecord_(TABLES.LIST, 'lista_id', listId, {status: status});
  return {lista_id: String(record.lista_id), status: status};
}

/** Marca como REMOVIDO os pendentes do produto e devolve os IDs removidos. */
function removePendingForProduct_(productId) {
  var changed = readTable_(TABLES.LIST, {skipIncomplete: true}).filter(function (item) {
    return String(item.produto_id) === String(productId) && upper_(item.status) === LIST_STATUS.PENDING;
  });
  changed.forEach(function (item) { item.status = LIST_STATUS.REMOVED; });
  writeRecords_(TABLES.LIST, changed);
  return changed.map(function (item) { return String(item.lista_id); });
}

/**
 * Sincronização global (recorrência/previsão dependem da data). Executada no máximo uma vez por dia
 * no carregamento e após finalizar compras. Grava somente as linhas alteradas/novas.
 */
function syncSmartList_() {
  var config = configMap_();
  if (!truthy_(config.LISTA_AUTOMATICA)) return {changed: 0};
  var products = readTable_(TABLES.PRODUCTS, {skipIncomplete: true}).filter(function (p) { return truthy_(p.ativo); });
  var list = readTable_(TABLES.LIST, {skipIncomplete: true}), purchases = readTable_(TABLES.PURCHASES, {skipIncomplete: true});
  var pendingByProduct = {}, historyByProduct = {}, updates = [], appends = [];
  list.forEach(function (item) { if (upper_(item.status) === LIST_STATUS.PENDING && !pendingByProduct[String(item.produto_id)]) pendingByProduct[String(item.produto_id)] = item; });
  purchases.forEach(function (purchase) { (historyByProduct[String(purchase.produto_id)] = historyByProduct[String(purchase.produto_id)] || []).push(purchase); });
  products.forEach(function (product) {
    var pending = pendingByProduct[String(product.produto_id)], suggestion = smartSuggestion_(product, historyByProduct[String(product.produto_id)] || [], config);
    if (suggestion) {
      if (!pending) appends.push({lista_id: uid_('LST'), produto_id: product.produto_id, quantidade: suggestion.quantity, origem: suggestion.origin, status: LIST_STATUS.PENDING, data_adicao: now_(), prioridade: suggestion.priority, observacao: suggestion.note});
      else if (upper_(pending.origem) !== LIST_ORIGIN.MANUAL && (number_(pending.quantidade) !== suggestion.quantity || upper_(pending.origem) !== suggestion.origin)) {
        pending.quantidade = suggestion.quantity; pending.origem = suggestion.origin; pending.observacao = suggestion.note; updates.push(pending);
      }
    } else if (pending && upper_(pending.origem) !== LIST_ORIGIN.MANUAL) { pending.status = LIST_STATUS.REMOVED; updates.push(pending); }
  });
  var uow = createUnitOfWork_();
  updates.forEach(function (item) { uow.update(TABLES.LIST, item); });
  uow.append(TABLES.LIST, appends);
  uow.commit();
  return {changed: updates.length + appends.length};
}

/** Executa syncSmartList_ uma vez por dia (chave em CacheService); o caminho de estoque é incremental. */
function syncSmartListDaily_() {
  var cache = CacheService.getScriptCache(), key = 'SMART_SYNC_' + APP.VERSION + '_' + spreadsheetKey_() + '_' + isoDate_(now_());
  try { if (cache.get(key)) return false; } catch (error) {}
  withDocumentLock_(syncSmartList_);
  try { cache.put(key, '1', 21600); } catch (error) {}
  return true;
}

function smartSuggestion_(product, history, config) {
  var stock = Math.max(0, integer_(product.estoque_atual, 0)), minimum = Math.max(0, integer_(product.estoque_minimo, 0)), ideal = Math.max(minimum, integer_(product.estoque_ideal, minimum));
  if (truthy_(product.lista_auto) && isLowStock_(stock, minimum, ideal)) return {quantity: Math.max(1, ideal - stock), origin: LIST_ORIGIN.LOW_STOCK, priority: 'ALTA', note: 'Adicionado automaticamente por estoque baixo'};
  history = (history || []).slice().sort(function (a, b) { return safeDate_(a.data_compra) - safeDate_(b.data_compra); });
  if (truthy_(product.recorrente) && integer_(product.intervalo_dias, 0) > 0 && history.length) {
    var elapsed = daysBetween_(history[history.length - 1].data_compra, now_());
    if (elapsed >= integer_(product.intervalo_dias)) return {quantity: Math.max(1, ideal - stock), origin: LIST_ORIGIN.RECURRENCE, priority: 'NORMAL', note: 'Recorrência de ' + product.intervalo_dias + ' dias'};
  }
  if (truthy_(config.PREVISAO_ATIVA) && history.length >= 3) {
    var forecast = calculateForecast_(product, history, config.PROXIMA_COMPRA);
    if (forecast.suggested > 0) return {quantity: forecast.suggested, origin: LIST_ORIGIN.FORECAST, priority: 'NORMAL', note: 'Sugestão baseada no histórico de consumo'};
  }
  return null;
}

function calculateForecast_(product, history, nextPurchase) {
  var sorted = history.slice().sort(function (a, b) { return safeDate_(a.data_compra) - safeDate_(b.data_compra); });
  if (sorted.length < 3) return {eligible: false, suggested: 0};
  var total = sorted.reduce(function (sum, item) { return sum + Math.max(0, number_(item.quantidade)); }, 0);
  var period = Math.max(1, daysBetween_(sorted[0].data_compra, sorted[sorted.length - 1].data_compra));
  var daily = total / period;
  var next = safeDate_(nextPurchase), days = next ? Math.max(1, daysBetween_(now_(), next)) : Math.max(7, Math.round(period / (sorted.length - 1)));
  var intervals = []; for (var index = 1; index < sorted.length; index++) intervals.push(daysBetween_(sorted[index - 1].data_compra, sorted[index].data_compra));
  return {eligible: true, purchases: sorted.length, warning: 'Compras registradas são uma aproximação, não consumo observado.', average_interval: Math.round(period / (sorted.length - 1)), median_interval: Math.round(percentile_(intervals, .5)), average_quantity: roundMoney_(total / sorted.length), daily_consumption: roundMoney_(daily), approximate_coverage_days: daily > 0 ? Math.round(number_(product.estoque_atual) / daily) : 0, days_to_next_purchase: days, suggested: Math.max(0, Math.ceil(daily * days - number_(product.estoque_atual)))};
}
