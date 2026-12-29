/**
 * Analytics materializado (v3.3). PRODUCT_STATS, MONTHLY_STATS, CATEGORY_STATS e MARKET_STATS são DERIVADAS:
 * reconstruídas por completo a partir de COMPRAS e SESSOES_COMPRA (idempotente) quando ficam desatualizadas —
 * após compra, importação ou reset (markStatsDirty_), ao mudar o dia (janelas móveis) ou a versão do app.
 * Home, detalhes e comparações leem poucas linhas em vez de COMPRAS inteira. Nunca roda no caminho do +/−.
 *
 * Preço de referência de uma compra = R$/kg, R$/L ou R$/un quando o produto tem unidade de comparação;
 * senão, o preço unitário pago. Janelas móveis (3/6/12 meses) evitam que a inflação faça todo preço novo parecer alto.
 */

var STATS_WINDOWS_ = Object.freeze({SHORT: 90, MID: 180, LONG: 365});
var PRICE_BAND_MIN_SAMPLES_ = 4;
var DAY_MS_ = 86400000;

function statsStampKey_() { return 'CASA_STATS_STAMP_' + spreadsheetKey_(); }
function statsStamp_() { return APP.VERSION + '|' + isoDate_(now_()); }
/** Valor gravado = versão|dia|instante da reconstrução (o instante muda a chave do cache de leitura a cada rebuild). */
function currentStatsStamp_() { try { return PropertiesService.getDocumentProperties().getProperty(statsStampKey_()) || ''; } catch (error) { return ''; } }
function statsAreFresh_() { return currentStatsStamp_().indexOf(statsStamp_() + '|') === 0; }
/** Chamado após mutações de compra; a reconstrução acontece na próxima leitura (fora do caminho crítico). */
function markStatsDirty_() { try { PropertiesService.getDocumentProperties().deleteProperty(statsStampKey_()); } catch (error) {} }

/** Garante estatísticas atuais. Se o lock estiver ocupado, segue com as atuais (atraso aceitável, nunca bloqueia). */
function ensureStatsFresh_() {
  if (statsAreFresh_()) return false;
  try { withDocumentLock_(function () { if (!statsAreFresh_()) rebuildStatsUnlocked_(); }, 5000); return true; }
  catch (error) { console.warn('Estatísticas não reconstruídas agora: ' + error.message); return false; }
}

/** Editor/endpoint: reconstrução completa e idempotente. */
function rebuildStats() { return withDocumentLock_(rebuildStatsUnlocked_, 30000); }

function referencePrice_(purchase, product) {
  if (product && text_(product.unidade_comparacao)) { var perUnit = purchaseUnitPrice_(purchase, product); if (perUnit && perUnit.value > 0) return perUnit.value; return 0; }
  return number_(purchase.preco_unitario, 0);
}

function median_(values) { return values.length ? roundMoney_(percentile_(values, .5)) : ''; }
function sinceDays_(rows, days, now) { var limit = now.getTime() - days * DAY_MS_; return rows.filter(function (row) { return row.time >= limit; }); }
function round3_(value) { return Math.round(value * 1000) / 1000; }

function rebuildStatsUnlocked_() {
  var started = Date.now(), now = now_();
  var products = readTable_(TABLES.PRODUCTS, {skipIncomplete: true}), purchases = readTable_(TABLES.PURCHASES, {skipIncomplete: true});
  var sessions = readTable_(TABLES.SESSIONS, {skipIncomplete: true}), categories = cachedReferenceTable_(TABLES.CATEGORIES);
  var productIndex = {}, categoryIndex = {}, sessionIndex = {};
  products.forEach(function (product) { productIndex[String(product.produto_id)] = product; });
  categories.forEach(function (category) { categoryIndex[String(category.categoria_id)] = category; });
  sessions.forEach(function (session) { sessionIndex[String(session.sessao_compra_id)] = session; });
  var valid = purchases.filter(function (purchase) {
    var session = sessionIndex[String(purchase.sessao_compra_id)];
    return safeDate_(purchase.data_compra) && (!session || upper_(session.status) === SESSION_STATUS.FINISHED);
  }).map(function (purchase) {
    var product = productIndex[String(purchase.produto_id)], date = safeDate_(purchase.data_compra);
    // Consumo/estoque em UNIDADE DE ESTOQUE (ovos, rolos, kg); compras antigas sem quantidade_estoque usam a conversão do produto.
    var stockQuantity = qty_(purchase.quantidade_estoque, 0) || (product ? toStockQuantity_(product, purchase.quantidade) : number_(purchase.quantidade, 0));
    return {purchase: purchase, product: product, productId: String(purchase.produto_id), time: date.getTime(), date: date, quantity: stockQuantity, purchasedQuantity: number_(purchase.quantidade, 0), paid: number_(purchase.preco_unitario, 0), total: number_(purchase.valor_total, 0), ref: referencePrice_(purchase, product)};
  }).sort(function (a, b) { return a.time - b.time; });
  var stamp = isoDateTime_(now);
  var productRows = buildProductStats_(valid, productIndex, now, stamp);
  var monthlyRows = buildMonthlyStats_(sessions, stamp, readTable_(TABLES.WASTE, {skipIncomplete: true}));
  var categoryRows = buildCategoryStats_(valid, productIndex, categoryIndex, now, stamp);
  var marketRows = buildMarketStats_(valid, now, stamp);
  replaceTableRows_(TABLES.PRODUCT_STATS, productRows);
  replaceTableRows_(TABLES.MONTHLY_STATS, monthlyRows);
  replaceTableRows_(TABLES.CATEGORY_STATS, categoryRows);
  replaceTableRows_(TABLES.MARKET_STATS, marketRows);
  try { PropertiesService.getDocumentProperties().setProperty(statsStampKey_(), statsStamp_() + '|' + Date.now()); } catch (error) {}
  return {produtos: productRows.length, meses: monthlyRows.length, categorias: categoryRows.length, mercado_produto: marketRows.length, ms: Date.now() - started};
}

function buildProductStats_(valid, productIndex, now, stamp) {
  var byProduct = {};
  valid.forEach(function (row) { (byProduct[row.productId] = byProduct[row.productId] || []).push(row); });
  return Object.keys(byProduct).map(function (productId) {
    var rows = byProduct[productId], product = productIndex[productId] || {}, last = rows[rows.length - 1], previous = rows.length > 1 ? rows[rows.length - 2] : null;
    var unit = text_(product.unidade_comparacao), priced = rows.filter(function (row) { return row.ref > 0; });
    var refs = function (days) { return sinceDays_(priced, days, now).map(function (row) { return row.ref; }); };
    var paid6 = sinceDays_(rows.filter(function (row) { return row.paid > 0; }), STATS_WINDOWS_.MID, now).map(function (row) { return row.paid; });
    var ref3 = refs(STATS_WINDOWS_.SHORT), ref6 = refs(STATS_WINDOWS_.MID), ref12 = refs(STATS_WINDOWS_.LONG);
    var lastRef = priced.length ? priced[priced.length - 1].ref : 0, prevRef = priced.length > 1 ? priced[priced.length - 2].ref : 0;
    var p25 = ref6.length ? roundMoney_(percentile_(ref6, .25)) : '', p75 = ref6.length ? roundMoney_(percentile_(ref6, .75)) : '';
    var band = ref6.length < PRICE_BAND_MIN_SAMPLES_ ? 'INSUFICIENTE' : lastRef <= p25 ? 'BAIXO' : lastRef >= p75 ? 'ALTO' : 'NORMAL';
    var events = purchaseEvents_(rows), intervals = [];
    for (var index = 1; index < events.length; index++) intervals.push((events[index].time - events[index - 1].time) / DAY_MS_);
    return {
      produto_id: productId, purchase_count: events.length, total_quantity: round3_(rows.reduce(function (sum, row) { return sum + row.quantity; }, 0)),
      last_purchase: isoDateTime_(last.date), last_price: roundMoney_(last.paid), previous_price: previous ? roundMoney_(previous.paid) : '',
      price_change_pct: lastRef > 0 && prevRef > 0 ? roundMoney_((lastRef - prevRef) / prevRef * 100) : '',
      avg_price: paid6.length ? roundMoney_(mean_(paid6)) : '', median_price: median_(paid6), p25_price: paid6.length ? roundMoney_(percentile_(paid6, .25)) : '', p75_price: paid6.length ? roundMoney_(percentile_(paid6, .75)) : '',
      min_price: paid6.length ? roundMoney_(Math.min.apply(null, paid6)) : '', max_price: paid6.length ? roundMoney_(Math.max.apply(null, paid6)) : '',
      comparison_unit: unit, last_unit_price: unit && lastRef ? lastRef : '', reference_price: lastRef || '',
      median_unit_price: median_(ref6), median_unit_price_3m: median_(ref3), median_unit_price_12m: median_(ref12),
      p25_unit_price: p25, p75_unit_price: p75, min_unit_price_3m: ref3.length ? roundMoney_(Math.min.apply(null, ref3)) : '',
      observations_6m: ref6.length, price_band: priced.length ? band : 'INSUFICIENTE',
      avg_interval_days: intervals.length ? roundMoney_(mean_(intervals)) : '', median_interval_days: intervals.length ? roundMoney_(percentile_(intervals, .5)) : '',
      median_quantity: round3_(percentile_(events.map(function (event) { return event.quantity; }), .5)),
      estimated_daily_consumption: apparentDailyConsumption_(events, now), updated_at: stamp
    };
  });
}

/** Compras do mesmo produto no mesmo dia viram um evento (duas linhas no cupom não são duas idas ao mercado). */
function purchaseEvents_(rows) {
  var byDay = {}, order = [];
  rows.forEach(function (row) {
    var day = isoDate_(row.date);
    if (!byDay[day]) { byDay[day] = {time: row.time, quantity: 0}; order.push(day); }
    byDay[day].quantity += row.quantity;
  });
  return order.map(function (day) { return byDay[day]; });
}

/**
 * Consumo APARENTE (compra ≠ consumo): quantidade comprada nos últimos 12 meses, EXCETO a última compra
 * (ainda não consumida), dividida pelos dias entre a primeira e a última compra. Exige ≥ 2 compras e ≥ 7 dias.
 */
function apparentDailyConsumption_(events, now) {
  var recent = events.filter(function (event) { return event.time >= now.getTime() - STATS_WINDOWS_.LONG * DAY_MS_; });
  if (recent.length < 2) return '';
  var span = (recent[recent.length - 1].time - recent[0].time) / DAY_MS_;
  if (span < 7) return '';
  var consumed = recent.slice(0, -1).reduce(function (sum, event) { return sum + event.quantity; }, 0);
  return round3_(consumed / span);
}

function buildMonthlyStats_(sessions, stamp, waste) {
  var months = {}, wasteByMonth = {};
  (waste || []).forEach(function (row) { var date = safeDate_(row.data_hora); if (!date) return; var key = monthKey_(date), entry = wasteByMonth[key] || (wasteByMonth[key] = {value: 0, count: 0}); entry.value += number_(row.valor_estimado, 0); entry.count += 1; });
  Object.keys(wasteByMonth).forEach(function (key) { if (!months[key]) months[key] = {tickets: [], items: 0, byDay: []}; });
  sessions.filter(function (session) { return upper_(session.status) === SESSION_STATUS.FINISHED; }).forEach(function (session) {
    var date = safeDate_(session.data_fim || session.data_inicio); if (!date) return;
    var key = monthKey_(date), entry = months[key] || (months[key] = {tickets: [], items: 0, byDay: []});
    var value = number_(session.valor_total, 0), day = date.getDate();
    entry.tickets.push(value); entry.items += integer_(session.total_itens, 0);
    entry.byDay[day] = (entry.byDay[day] || 0) + value;
  });
  return Object.keys(months).sort().map(function (key) {
    var entry = months[key], cumulative = [], running = 0;
    for (var day = 1; day <= 31; day++) { running += entry.byDay[day] || 0; cumulative.push(roundMoney_(running)); }
    var total = entry.tickets.reduce(function (sum, value) { return sum + value; }, 0);
    var waste = wasteByMonth[key] || {value: 0, count: 0};
    return {month: key, total_spent: roundMoney_(total), purchase_count: entry.tickets.length, items_count: entry.items, avg_ticket: entry.tickets.length ? roundMoney_(mean_(entry.tickets)) : 0, median_ticket: median_(entry.tickets), max_ticket: entry.tickets.length ? roundMoney_(Math.max.apply(null, entry.tickets)) : 0, cumulative_by_day: cumulative.join(';'), waste_value: roundMoney_(waste.value), waste_count: waste.count, updated_at: stamp};
  });
}

function buildCategoryStats_(valid, productIndex, categoryIndex, now, stamp) {
  var cells = {}, perSession = {}, since12 = now.getTime() - STATS_WINDOWS_.LONG * DAY_MS_;
  valid.forEach(function (row) {
    var categoryId = String((row.product && row.product.categoria_id) || 'SEM_CATEGORIA'), month = monthKey_(row.date), key = month + '|' + categoryId;
    var cell = cells[key] || (cells[key] = {month: month, categoryId: categoryId, total: 0, items: 0, sessions: {}});
    cell.total += row.total; cell.items += 1; cell.sessions[String(row.purchase.sessao_compra_id)] = true;
    if (row.time >= since12) { var sessionKey = categoryId + '|' + row.purchase.sessao_compra_id; perSession[sessionKey] = (perSession[sessionKey] || 0) + row.total; }
  });
  var medians = {};
  Object.keys(perSession).forEach(function (key) { var categoryId = key.split('|')[0]; (medians[categoryId] = medians[categoryId] || []).push(perSession[key]); });
  return Object.keys(cells).sort().map(function (key) {
    var cell = cells[key], category = categoryIndex[cell.categoryId];
    return {stat_id: key, month: cell.month, categoria_id: cell.categoryId, categoria: category ? category.categoria : 'Outros', total_spent: roundMoney_(cell.total), items_count: cell.items, purchase_count: Object.keys(cell.sessions).length, median_session_spent_12m: median_(medians[cell.categoryId] || []), updated_at: stamp};
  });
}

function marketKey_(marketId, marketName) { return text_(marketId) || ('NOME:' + normalizeName_(marketName || 'sem mercado')); }

function buildMarketStats_(valid, now, stamp) {
  var cells = {};
  valid.forEach(function (row) {
    if (!(row.ref > 0)) return;
    var market = marketKey_(row.purchase.mercado_id, row.purchase.mercado_nome), key = market + '|' + row.productId;
    var cell = cells[key] || (cells[key] = {market: market, name: text_(row.purchase.mercado_nome) || 'Sem mercado', productId: row.productId, unit: text_(row.product && row.product.unidade_comparacao), rows: []});
    cell.rows.push(row); cell.name = text_(row.purchase.mercado_nome) || cell.name;
  });
  return Object.keys(cells).sort().map(function (key) {
    var cell = cells[key], window6 = sinceDays_(cell.rows, STATS_WINDOWS_.MID, now), recent = window6.map(function (row) { return row.ref; }), paid = window6.filter(function (row) { return row.paid > 0; }).map(function (row) { return row.paid; }), last = cell.rows[cell.rows.length - 1];
    return {stat_id: key, mercado_key: cell.market, mercado_nome: cell.name, produto_id: cell.productId, comparison_unit: cell.unit, observations_total: cell.rows.length, observations_6m: recent.length, median_price_6m: median_(recent), median_paid_6m: median_(paid), last_price: roundMoney_(last.ref), last_date: isoDateTime_(last.date), updated_at: stamp};
  });
}

/* ------------------------------ Leitura ------------------------------ */

function productStatsMap_() {
  var map = {}; readTable_(TABLES.PRODUCT_STATS, {skipIncomplete: true}).forEach(function (row) { map[String(row.produto_id)] = publicObject_(row); }); return map;
}
function monthlyStatsRows_() { return readTable_(TABLES.MONTHLY_STATS, {skipIncomplete: true}).map(publicObject_).sort(function (a, b) { return String(a.month).localeCompare(String(b.month)); }); }
function categoryStatsRows_() { return readTable_(TABLES.CATEGORY_STATS, {skipIncomplete: true}).map(publicObject_); }
function marketStatsRows_() { return readTable_(TABLES.MARKET_STATS, {skipIncomplete: true}).map(publicObject_); }

/** Agregados do boot a partir das abas materializadas (sem ler COMPRAS). */
function bootAnalytics_(sessions) {
  var stamp = currentStatsStamp_(), cache = CacheService.getScriptCache(), key = 'BOOTSTATS_' + spreadsheetKey_() + '_' + stamp + '_' + monthKey_(now_());
  if (stamp) { try { var cached = JSON.parse(cache.get(key) || 'null'); if (cached) { cached.by_market = spendingByMarket_(sessions.filter(function (s) { return upper_(s.status) === SESSION_STATUS.FINISHED; })); return cached; } } catch (error) {} }
  var result = computeBootAnalytics_(sessions);
  if (stamp) try { cache.put(key, JSON.stringify(result), 21600); } catch (error) {}
  return result;
}

function computeBootAnalytics_(sessions) {
  var monthly = monthlyStatsRows_(), month = monthKey_(now_()), previousMonth = monthKey_(new Date(now_().getFullYear(), now_().getMonth() - 1, 1));
  var spentOf = function (key) { var row = monthly.filter(function (item) { return item.month === key; })[0]; return row ? number_(row.total_spent, 0) : 0; };
  var totalSpent = monthly.reduce(function (sum, row) { return sum + number_(row.total_spent, 0); }, 0), totalCount = monthly.reduce(function (sum, row) { return sum + integer_(row.purchase_count, 0); }, 0);
  var since = monthKey_(new Date(now_().getFullYear(), now_().getMonth() - 11, 1)), byCategory = {};
  categoryStatsRows_().forEach(function (row) { if (String(row.month) < since) return; byCategory[row.categoria] = roundMoney_((byCategory[row.categoria] || 0) + number_(row.total_spent, 0)); });
  var finished = sessions.filter(function (s) { return upper_(s.status) === SESSION_STATUS.FINISHED; });
  return {
    gasto_mes: roundMoney_(spentOf(month)), gasto_mes_anterior: roundMoney_(spentOf(previousMonth)), ticket_medio: totalCount ? roundMoney_(totalSpent / totalCount) : 0,
    monthly: monthly.slice(-12).map(function (row) { return {month: row.month, value: number_(row.total_spent, 0)}; }),
    by_category: Object.keys(byCategory).map(function (name) { return {label: name, value: byCategory[name]}; }).sort(function (a, b) { return b.value - a.value; }).slice(0, 8),
    by_market: spendingByMarket_(finished), monthly_rows: monthly,
    product_intel: productIntelIndex_(), category_spent: categorySpentThisMonth_()
  };
}
