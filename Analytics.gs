/**
 * Payload inicial (somente no boot). Mutations simples NUNCA chamam esta função: devolvem deltas.
 * Cada aba é lida uma vez (memo). COMPRAS só é lida quando o agregado de analytics não está em cache.
 */
function buildAppData_() {
  var categories = cachedReferenceTable_(TABLES.CATEGORIES).slice().sort(function (a, b) { return number_(a.ordem) - number_(b.ordem); });
  var categoryIndex = {}; categories.forEach(function (c) { categoryIndex[String(c.categoria_id)] = c; });
  var activeProducts = readTable_(TABLES.PRODUCTS, {skipIncomplete: true}).filter(function (p) { return truthy_(p.ativo); });
  var productMap = {}; activeProducts.forEach(function (p) { productMap[String(p.produto_id)] = p; });
  var pending = readTable_(TABLES.LIST, {skipIncomplete: true}).filter(function (i) { return upper_(i.status) === LIST_STATUS.PENDING; });
  var sessions = readTable_(TABLES.SESSIONS, {skipIncomplete: true});
  var config = configMap_(), analytics = cachedAnalytics_(sessions, productMap, categoryIndex);
  var budget = Math.max(0, number_(config.ORCAMENTO_MENSAL, 0)), spent = analytics.gasto_mes, percent = budget ? roundMoney_(spent / budget * 100) : 0;
  var byName = function (a, b) { return String(a.categoria).localeCompare(String(b.categoria), 'pt-BR') || String(a.produto).localeCompare(String(b.produto), 'pt-BR'); };
  var products = activeProducts.map(function (p) { return decorateProduct_(p, categoryIndex); }).sort(byName);
  var list = pending.map(function (item) { return decorateListItem_(item, productMap[String(item.produto_id)], categoryIndex); }).sort(byName);
  var low = products.filter(function (p) { return p.stock_status === 'low'; }).length, alerts = [];
  if (low) alerts.push(low + ' ' + (low === 1 ? 'produto está acabando' : 'produtos estão acabando'));
  if (list.length) alerts.push(list.length + ' ' + (list.length === 1 ? 'item aguarda compra' : 'itens aguardam compra'));
  if (analytics.gasto_mes_anterior > 0) { var change = Math.round((spent - analytics.gasto_mes_anterior) / analytics.gasto_mes_anterior * 100); if (change) alerts.push('Você gastou ' + Math.abs(change) + '% ' + (change > 0 ? 'a mais' : 'a menos') + ' que no mês passado'); }
  var publicConfig = {}; Object.keys(config).forEach(function (key) { publicConfig[key] = serializeValue_(config[key]); });
  var open = sessions.filter(function (x) { return upper_(x.status) === SESSION_STATUS.OPEN; })[0];
  return {
    version: APP.VERSION, schema_version: APP.SCHEMA_VERSION, generated_at: isoDateTime_(now_()),
    products: products, categories: categories.filter(function (c) { return truthy_(c.ativo); }).map(publicObject_), list: list,
    markets: cachedReferenceTable_(TABLES.MARKETS).filter(function (m) { return truthy_(m.ativo); }),
    barcodes: barcodeIndex_(),
    sessions: sessions.filter(function (s) { return upper_(s.status) !== SESSION_STATUS.CANCELLED; }).sort(function (a, b) { return safeDate_(b.data_inicio) - safeDate_(a.data_inicio); }).slice(0, 40).map(publicObject_),
    open_session: open ? publicObject_(open) : null, config: publicConfig,
    summary: {produtos_ativos: products.length, categorias_ativas: categories.filter(function (c) { return truthy_(c.ativo); }).length, estoques_baixos: low, itens_lista: list.length, gasto_mes: spent, orcamento_mensal: budget, orcamento_percentual: percent, saldo_orcamento: roundMoney_(budget - spent), estimativa_lista: roundMoney_(list.reduce(function (sum, i) { return sum + number_(i.valor_estimado); }, 0)), ticket_medio: analytics.ticket_medio},
    favorites: products.filter(function (p) { return p.favorito; }).slice(0, 8), alerts: alerts,
    analytics: {monthly: analytics.monthly, by_category: analytics.by_category, by_market: analytics.by_market}
  };
}

/** Agregados de gasto em CacheService (10 min). Invalidado por compras, importações e reset. */
function cachedAnalytics_(sessions, productMap, categoryIndex) {
  var cache = CacheService.getScriptCache(), key = 'ANALYTICS_' + spreadsheetKey_(), month = monthKey_(now_());
  try { var cached = JSON.parse(cache.get(key) || 'null'); if (cached && cached.month === month) return cached; } catch (error) {}
  var finished = sessions.filter(function (s) { return upper_(s.status) === SESSION_STATUS.FINISHED; });
  var previousMonth = monthKey_(new Date(now_().getFullYear(), now_().getMonth() - 1, 1));
  var sumMonth = function (target) { return roundMoney_(finished.filter(function (s) { return monthKey_(s.data_fim || s.data_inicio) === target; }).reduce(function (sum, s) { return sum + number_(s.valor_total); }, 0)); };
  var result = {
    month: month, gasto_mes: sumMonth(month), gasto_mes_anterior: sumMonth(previousMonth),
    ticket_medio: roundMoney_(mean_(finished.map(function (s) { return number_(s.valor_total); }))),
    monthly: monthlySpending_(finished, 12), by_category: spendingByCategory_(readTable_(TABLES.PURCHASES, {skipIncomplete: true}), productMap, categoryIndex), by_market: spendingByMarket_(finished)
  };
  try { cache.put(key, JSON.stringify(result), 600); } catch (error) {}
  return result;
}

function invalidateAnalyticsCache_() { try { CacheService.getScriptCache().remove('ANALYTICS_' + spreadsheetKey_()); } catch (error) {} }

function monthlySpending_(finished, limit) {
  var map = {}; finished.forEach(function (s) { var key = monthKey_(s.data_fim || s.data_inicio); map[key] = roundMoney_((map[key] || 0) + number_(s.valor_total)); });
  return Object.keys(map).sort().slice(-limit).map(function (key) { return {month: key, value: map[key]}; });
}
function spendingByCategory_(purchases, productMap, categoryIndex) {
  var map = {}; purchases.forEach(function (p) { var product = productMap[String(p.produto_id)], cat = product && categoryIndex[String(product.categoria_id)], name = cat ? cat.categoria : 'Outros'; map[name] = roundMoney_((map[name] || 0) + number_(p.valor_total)); });
  return Object.keys(map).map(function (name) { return {label: name, value: map[name]}; }).sort(function (a, b) { return b.value - a.value; }).slice(0, 8);
}
function spendingByMarket_(finished) {
  var map = {}; finished.forEach(function (s) { var name = text_(s.mercado_nome) || 'Sem mercado'; map[name] = roundMoney_((map[name] || 0) + number_(s.valor_total)); });
  return Object.keys(map).map(function (name) { return {label: name, value: map[name]}; }).sort(function (a, b) { return b.value - a.value; });
}

/**
 * Detalhes do produto. Quando o produto tem unidade de comparação (kg, L, un), a faixa de preço
 * (baixo/normal/alto) usa o PREÇO POR UNIDADE — trocar de embalagem não distorce o benchmark.
 */
function buildProductDetails_(productId) {
  var product = findRecord_(TABLES.PRODUCTS, 'produto_id', assertId_(productId, 'Produto')); assert_(product, 'Produto não encontrado.');
  var history = readTable_(TABLES.PURCHASES, {skipIncomplete: true}).filter(function (p) { return String(p.produto_id) === String(productId); }).sort(function (a, b) { return safeDate_(a.data_compra) - safeDate_(b.data_compra); });
  var unit = text_(product.unidade_comparacao), rows = history.map(function (p) {
    var row = publicObject_(p), perUnit = purchaseUnitPrice_(p, product);
    row.preco_por_unidade = perUnit ? perUnit.value : ''; row.unidade_comparacao = perUnit ? perUnit.unit : ''; row.conteudo_embalagem = perUnit ? perUnit.content : ''; row.preco_unidade_estimado = perUnit ? perUnit.estimated : false;
    return row;
  });
  var byUnit = Boolean(unit) && rows.some(function (row) { return number_(row.preco_por_unidade) > 0; });
  var priceOf = function (row) { return byUnit ? number_(row.preco_por_unidade) : number_(row.preco_unitario); };
  var priced = rows.filter(function (row) { return priceOf(row) > 0; }), prices = priced.map(priceOf);
  var byMarket = {}; priced.forEach(function (row) { var name = text_(row.mercado_nome) || 'Sem mercado'; (byMarket[name] = byMarket[name] || []).push(priceOf(row)); });
  var p25 = roundMoney_(percentile_(prices, .25)), p75 = roundMoney_(percentile_(prices, .75)), last = prices.length ? prices[prices.length - 1] : 0;
  var classification = prices.length < 4 ? 'Histórico insuficiente' : last <= p25 ? 'Preço baixo' : last >= p75 ? 'Preço alto' : 'Preço normal';
  return {
    product: publicObject_(product), barcodes: barcodesForProduct_(productId),
    comparacao: {por_unidade: byUnit, unidade: byUnit ? unit : '', conteudo_padrao: number_(product.conteudo_padrao, 0) || '', estimados: rows.filter(function (row) { return row.preco_unidade_estimado; }).length},
    stats: {ultimo: last, anterior: prices.length > 1 ? prices[prices.length - 2] : 0, medio: roundMoney_(mean_(prices)), mediana: roundMoney_(percentile_(prices, .5)), minimo: prices.length ? Math.min.apply(null, prices) : 0, maximo: prices.length ? Math.max.apply(null, prices) : 0, p25: p25, p75: p75, classificacao: classification, observacoes: prices.length, variacao: prices.length > 1 && prices[prices.length - 2] > 0 ? roundMoney_((last - prices[prices.length - 2]) / prices[prices.length - 2] * 100) : ''},
    history: rows,
    markets: Object.keys(byMarket).map(function (name) { var list = byMarket[name]; return {market: name, average: roundMoney_(mean_(list)), last: list[list.length - 1], best: Math.min.apply(null, list), samples: list.length}; }).sort(function (a, b) { return a.last - b.last; }),
    forecast: calculateForecast_(product, history, configMap_().PROXIMA_COMPRA)
  };
}

function buildPurchaseDetails_(sessionId) {
  var session = findRecord_(TABLES.SESSIONS, 'sessao_compra_id', assertId_(sessionId, 'Sessão')); assert_(session, 'Sessão não encontrada.');
  var productMap = {}; readTable_(TABLES.PRODUCTS, {skipIncomplete: true}).forEach(function (p) { productMap[String(p.produto_id)] = p.produto; });
  var items = readTable_(TABLES.PURCHASES, {skipIncomplete: true}).filter(function (p) { return String(p.sessao_compra_id) === String(sessionId); }).map(function (p) { var x = publicObject_(p); x.produto = productMap[String(p.produto_id)] || 'Produto arquivado'; return x; });
  return {session: publicObject_(session), items: items};
}

function buildArchivedRecords_() {
  var inactive = function (table) { return readTable_(table, {skipIncomplete: true}).filter(function (x) { return !truthy_(x.ativo); }).map(publicObject_); };
  return {products: inactive(TABLES.PRODUCTS), categories: inactive(TABLES.CATEGORIES), markets: inactive(TABLES.MARKETS)};
}

/** P50/P95 reais registrados no ambiente implantado (Configurações > Diagnóstico). */
function performanceStats_() {
  var cache = CacheService.getScriptCache(), ops = ['adjustStock','saveMarket','saveSettings','cancelPurchaseSession','healthCheck','getAppData','confirmImportedPurchase','finalizePurchase'], result = {};
  ops.forEach(function (op) {
    var samples = []; try { samples = JSON.parse(cache.get('PERF_' + spreadsheetKey_() + '_' + op) || '[]'); } catch (error) {}
    result[op] = {amostras: samples.length, p50_ms: Math.round(percentile_(samples, .5)), p95_ms: Math.round(percentile_(samples, .95))};
  });
  return result;
}
