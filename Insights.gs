/**
 * Inteligência sobre as abas materializadas (Stats.gs). Somente LEITURA e cálculo; nenhuma regra grava dados aqui.
 * - Price Intelligence: preço de referência (R$/kg, R$/L, R$/un) × medianas 3/6/12 meses e faixa P25/P75 (n ≥ 4).
 * - Orçamento por categoria (coluna CATEGORIAS.orcamento_mensal) e projeção do mês pelo ritmo histórico.
 * - Contexto da compra: ticket e categorias vs. mediana de 12 meses (sem alarmismo: só informa).
 */

var OUTLIER_MIN_SESSIONS_ = 3;
var OUTLIER_THRESHOLD_PCT_ = 50;
var PACING_MIN_MONTHS_ = 2;

function pctChange_(value, base) { return base > 0 ? roundMoney_((value - base) / base * 100) : ''; }

/** Resumo de preço de um produto a partir de PRODUCT_STATS (linha pública). */
function priceIntel_(stats) {
  if (!stats) return null;
  var reference = number_(stats.reference_price, 0), median6 = number_(stats.median_unit_price, 0);
  return {
    unidade: text_(stats.comparison_unit), por_unidade: !!text_(stats.comparison_unit), ultimo_pago: number_(stats.last_price, 0), referencia: reference,
    mediana_3m: number_(stats.median_unit_price_3m, 0) || '', mediana_6m: median6 || '', mediana_12m: number_(stats.median_unit_price_12m, 0) || '',
    p25: number_(stats.p25_unit_price, 0) || '', p75: number_(stats.p75_unit_price, 0) || '', minimo_3m: number_(stats.min_unit_price_3m, 0) || '',
    faixa: text_(stats.price_band) || 'INSUFICIENTE', variacao_pct: stats.price_change_pct === '' ? '' : number_(stats.price_change_pct, 0),
    vs_mediana_pct: pctChange_(reference, median6), observacoes_6m: integer_(stats.observations_6m, 0), compras: integer_(stats.purchase_count, 0), ultima_compra: stats.last_purchase
  };
}

/** Preço por mercado (MARKET_STATS) com amostra explícita; "confiável" só com ≥ 3 observações em 6 meses. */
function marketPricesForProduct_(productId) {
  return marketStatsRows_().filter(function (row) { return String(row.produto_id) === String(productId); }).map(function (row) {
    return {mercado: row.mercado_nome, mercado_key: row.mercado_key, mediana_6m: number_(row.median_price_6m, 0) || '', ultimo: number_(row.last_price, 0), data: row.last_date, observacoes_6m: integer_(row.observations_6m, 0), observacoes: integer_(row.observations_total, 0), confiavel: integer_(row.observations_6m, 0) >= 3};
  }).sort(function (a, b) { return (Number(a.mediana_6m) || Number(a.ultimo)) - (Number(b.mediana_6m) || Number(b.ultimo)); });
}

/** Índice compacto enviado no boot (cacheado junto com bootAnalytics_). */
function productIntelIndex_() {
  return readTable_(TABLES.PRODUCT_STATS, {skipIncomplete: true}).map(function (row) {
    return {produto_id: String(row.produto_id), faixa: text_(row.price_band), referencia: number_(row.reference_price, 0), mediana_6m: number_(row.median_unit_price, 0), unidade: text_(row.comparison_unit), variacao_pct: row.price_change_pct === '' ? '' : number_(row.price_change_pct, 0), obs_6m: integer_(row.observations_6m, 0), consumo_diario: number_(row.estimated_daily_consumption, 0), intervalo_mediano: number_(row.median_interval_days, 0), quantidade_mediana: number_(row.median_quantity, 0), ultima_compra: isoDateTime_(row.last_purchase), compras: integer_(row.purchase_count, 0)};
  });
}

/** Gasto do mês corrente por categoria (CATEGORY_STATS), cacheado junto com bootAnalytics_. */
function categorySpentThisMonth_() {
  var month = monthKey_(now_()), out = {};
  categoryStatsRows_().forEach(function (row) { if (row.month === month) out[String(row.categoria_id)] = roundMoney_((out[String(row.categoria_id)] || 0) + number_(row.total_spent, 0)); });
  return out;
}

function categoryBudgets_(categories, spentByCategory) {
  return categories.filter(function (category) { return truthy_(category.ativo) && number_(category.orcamento_mensal, 0) > 0; }).map(function (category) {
    var budget = number_(category.orcamento_mensal, 0), spent = number_(spentByCategory[String(category.categoria_id)], 0);
    return {categoria_id: String(category.categoria_id), categoria: category.categoria, icone: category.icone, orcamento: budget, gasto: spent, percentual: roundMoney_(spent / budget * 100), saldo: roundMoney_(budget - spent)};
  }).sort(function (a, b) { return b.percentual - a.percentual; });
}

/**
 * Projeção do mês. Com ≥ 2 meses anteriores completos: fatia típica já gasta até o dia de hoje (mediana de
 * acumulado[dia]/total) → projeção = gasto atual / fatia típica. Senão, extrapolação linear (rotulada como simples).
 */
function monthProjection_(spent, monthlyRows, now) {
  var month = monthKey_(now), day = now.getDate(), daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  var previous = monthlyRows.filter(function (row) { return row.month < month && number_(row.total_spent, 0) > 0; }).slice(-6);
  var shares = [], totals = [];
  previous.forEach(function (row) {
    var total = number_(row.total_spent, 0), cumulative = String(row.cumulative_by_day || '').split(';').map(Number);
    if (cumulative.length < day) return;
    shares.push(cumulative[Math.min(day, cumulative.length) - 1] / total); totals.push(total);
  });
  var linear = day ? roundMoney_(spent / day * daysInMonth) : spent;
  if (shares.length >= PACING_MIN_MONTHS_) {
    var typicalShare = percentile_(shares, .5), typicalTotal = percentile_(totals, .5);
    var projected = typicalShare >= 0.05 ? roundMoney_(spent / typicalShare) : roundMoney_(Math.max(spent, typicalTotal));
    return {valor: Math.max(projected, roundMoney_(spent)), metodo: 'HISTORICO', meses_base: shares.length, dia: day, tipico_pct: Math.round(typicalShare * 100), atual_pct: typicalTotal > 0 ? Math.round(spent / typicalTotal * 100) : '', mes_tipico: roundMoney_(typicalTotal), linear: linear};
  }
  return {valor: linear, metodo: 'LINEAR', meses_base: shares.length, dia: day, linear: linear};
}

/**
 * Contexto de uma compra recém-registrada: ticket vs. mediana dos últimos 12 meses e categorias muito acima da
 * mediana por compra. Só informa; nunca bloqueia. Exige ≥ 3 compras anteriores.
 */
function purchaseContext_(sessionId, sessionTotal, purchaseRows, productIndex) {
  var since = now_().getTime() - STATS_WINDOWS_.LONG * DAY_MS_;
  var tickets = readTable_(TABLES.SESSIONS, {skipIncomplete: true}).filter(function (session) {
    var date = safeDate_(session.data_fim || session.data_inicio);
    return upper_(session.status) === SESSION_STATUS.FINISHED && String(session.sessao_compra_id) !== String(sessionId) && date && date.getTime() >= since && number_(session.valor_total, 0) > 0;
  }).map(function (session) { return number_(session.valor_total, 0); });
  if (tickets.length < OUTLIER_MIN_SESSIONS_) return {suficiente: false, compras_base: tickets.length};
  var median = roundMoney_(percentile_(tickets, .5)), change = pctChange_(sessionTotal, median);
  var medians = {}; categoryStatsRows_().forEach(function (row) { if (row.median_session_spent_12m !== '') medians[String(row.categoria_id)] = {valor: number_(row.median_session_spent_12m, 0), nome: row.categoria}; });
  var byCategory = {};
  purchaseRows.forEach(function (row) { var product = productIndex[String(row.produto_id)], id = String(product && product.categoria_id || 'SEM_CATEGORIA'); byCategory[id] = (byCategory[id] || 0) + number_(row.valor_total, 0); });
  var categories = Object.keys(byCategory).map(function (id) {
    var base = medians[id], spent = roundMoney_(byCategory[id]);
    return base && base.valor > 0 ? {categoria_id: id, categoria: base.nome, gasto: spent, mediana: base.valor, variacao_pct: pctChange_(spent, base.valor)} : null;
  }).filter(function (entry) { return entry && entry.gasto >= 20 && entry.variacao_pct >= OUTLIER_THRESHOLD_PCT_; }).sort(function (a, b) { return b.variacao_pct - a.variacao_pct; }).slice(0, 3);
  return {suficiente: true, compras_base: tickets.length, ticket_mediano: median, variacao_pct: change, fora_do_padrao: change !== '' && Math.abs(change) >= OUTLIER_THRESHOLD_PCT_, categorias: categories};
}

/** Contexto é acessório: falha nele nunca derruba a compra. */
function safeContext_(callback) { try { return callback(); } catch (error) { console.warn('Contexto da compra indisponível: ' + error.message); return null; } }

function productIndexById_(products) { var map = {}; (products || readTable_(TABLES.PRODUCTS, {skipIncomplete: true})).forEach(function (product) { map[String(product.produto_id)] = product; }); return map; }

/** Endpoint de mutação: {categoria_id: valor} — 0 ou vazio remove o limite. */
function saveCategoryBudgets_(payload) {
  payload = payload || {};
  var records = readTable_(TABLES.CATEGORIES, {skipIncomplete: true}), changed = [];
  Object.keys(payload).forEach(function (id) {
    var record = records.filter(function (category) { return String(category.categoria_id) === String(id); })[0];
    assert_(record, 'Categoria não encontrada: ' + id);
    var value = payload[id] === '' || payload[id] == null ? 0 : number_(payload[id], NaN);
    assert_(isFinite(value) && value >= 0 && value < 1000000, 'Orçamento inválido para ' + record.categoria + '.');
    value = roundMoney_(value);
    if (number_(record.orcamento_mensal, 0) !== value) { record.orcamento_mensal = value || ''; changed.push(record); }
  });
  if (changed.length) { writeRecords_(TABLES.CATEGORIES, changed); invalidateReferenceCache_(TABLES.CATEGORIES); }
  var spent = categorySpentThisMonth_();
  return {categories: cachedReferenceTable_(TABLES.CATEGORIES).filter(function (c) { return truthy_(c.ativo); }).map(publicObject_), category_budgets: categoryBudgets_(cachedReferenceTable_(TABLES.CATEGORIES), spent)};
}
