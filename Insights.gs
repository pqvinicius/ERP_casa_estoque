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

/**
 * Comparador de cesta (v3.5). Estima a lista (ou os itens enviados) em cada mercado com a MEDIANA DO PREÇO PAGO em
 * 6 meses (MARKET_STATS). Só entra o que tem histórico naquele mercado; a cobertura é sempre informada.
 * Ranking justo = "cesta comum": somente produtos com preço em TODOS os mercados comparados (exige ≥ 3 produtos).
 */
var BASKET_MIN_COMMON_ = 3;

function compareBasket_(payload) {
  ensureStatsFresh_();
  payload = payload || {};
  var products = productIndexById_(), items = Array.isArray(payload.items) && payload.items.length ? payload.items : readTable_(TABLES.LIST, {skipIncomplete: true}).filter(function (item) { return upper_(item.status) === LIST_STATUS.PENDING; });
  var wanted = {};
  items.forEach(function (item) { var id = String(item.produto_id || ''); if (id && products[id]) wanted[id] = (wanted[id] || 0) + Math.max(1, number_(item.quantidade != null ? item.quantidade : item.quantity, 1)); });
  var ids = Object.keys(wanted), markets = {};
  marketStatsRows_().forEach(function (row) {
    var id = String(row.produto_id), price = number_(row.median_paid_6m, 0);
    if (!wanted[id] || !(price > 0) || integer_(row.observations_6m, 0) < 1) return;
    var market = markets[row.mercado_key] || (markets[row.mercado_key] = {mercado_key: row.mercado_key, mercado: row.mercado_nome, prices: {}, samples: {}});
    market.prices[id] = price; market.samples[id] = integer_(row.observations_6m, 0);
  });
  var list = Object.keys(markets).map(function (key) {
    var market = markets[key], covered = ids.filter(function (id) { return market.prices[id]; });
    return {mercado_key: key, mercado: market.mercado, cobertos: covered.length, total_itens: ids.length, estimativa: roundMoney_(covered.reduce(function (sum, id) { return sum + market.prices[id] * wanted[id]; }, 0)), observacoes: covered.reduce(function (sum, id) { return sum + market.samples[id]; }, 0), sem_historico: ids.filter(function (id) { return !market.prices[id]; }).map(function (id) { return products[id].produto; }), prices: market.prices};
  }).filter(function (market) { return market.cobertos > 0; }).sort(function (a, b) { return b.cobertos - a.cobertos || a.estimativa - b.estimativa; });
  var compared = list.slice(0, 4), common = ids.filter(function (id) { return compared.length >= 2 && compared.every(function (market) { return market.prices[id]; }); });
  compared.forEach(function (market) { market.cesta_comum = roundMoney_(common.reduce(function (sum, id) { return sum + market.prices[id] * wanted[id]; }, 0)); });
  var fair = common.length >= BASKET_MIN_COMMON_;
  list.forEach(function (market) { delete market.prices; });
  var ranking = fair ? compared.slice().sort(function (a, b) { return a.cesta_comum - b.cesta_comum; }).map(function (market) { return {mercado: market.mercado, cesta_comum: market.cesta_comum}; }) : [];
  return {
    itens: ids.length, mercados: list, cesta_comum: {produtos: common.length, nomes: common.map(function (id) { return products[id].produto; }), suficiente: fair, ranking: ranking, economia: fair && ranking.length > 1 ? roundMoney_(ranking[ranking.length - 1].cesta_comum - ranking[0].cesta_comum) : 0},
    sem_historico_algum: ids.filter(function (id) { return !list.some(function (market) { return market.sem_historico.indexOf(products[id].produto) < 0; }); }).map(function (id) { return products[id].produto; }),
    aviso: 'Estimativa pela mediana do preço pago nos últimos 6 meses em cada mercado. Promoções e embalagens diferentes podem mudar o valor real.'
  };
}

/** Consumo do produto para a tela de detalhes (aparente, com aviso). */
function productConsumption_(product) {
  var stats = productStatsMap_()[String(product.produto_id)], horizon = planningHorizon_(configMap_(), readTable_(TABLES.SESSIONS, {skipIncomplete: true}));
  var plan = stats ? consumptionPlan_(stockNum_(product.estoque_atual), stats.estimated_daily_consumption, horizon.dias) : {disponivel: false};
  plan.horizonte = horizon; plan.compras = stats ? integer_(stats.purchase_count, 0) : 0;
  plan.intervalo_mediano = stats && stats.median_interval_days !== '' ? number_(stats.median_interval_days, 0) : '';
  plan.quantidade_mediana = stats ? number_(stats.median_quantity, 0) : '';
  plan.aviso = 'Baseado em compras registradas, não em consumo observado.';
  var profile = stockProfile_(product); plan.unidade_estoque = profile.unidade_estoque; plan.unidade_compra = profile.unidade_compra;
  plan.comprar = plan.necessidade > 0 ? toPurchaseQuantity_(product, plan.necessidade) : 0;
  return plan;
}
