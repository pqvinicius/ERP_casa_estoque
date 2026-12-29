function upsertListItem_(payload) {
  payload = payload || {};
  var productId = assertId_(payload.produto_id, 'Produto');
  var product = findRecord_(TABLES.PRODUCTS, 'produto_id', productId);
  assert_(product && truthy_(product.ativo), 'Produto ativo não encontrado.');
  var quantity = qty_(payload.quantidade, 1); assert_(quantity > 0 && quantity < 100000, 'Quantidade inválida.');
  var priority = ['BAIXA','NORMAL','ALTA'].indexOf(upper_(payload.prioridade)) >= 0 ? upper_(payload.prioridade) : 'NORMAL';
  var records = readTable_(TABLES.LIST, {skipIncomplete: true}), id = text_(payload.lista_id), record;
  var changes = {quantidade: quantity, prioridade: priority, observacao: text_(payload.observacao)};
  record = id ? records.filter(function (item) { return String(item.lista_id) === id; })[0]
              : records.filter(function (item) { return String(item.produto_id) === productId && upper_(item.status) === LIST_STATUS.PENDING; })[0];
  if (id) assert_(record, 'Item da lista não encontrado.');
  if (record) { applyListReasons_(record, ['MANUAL'].concat(listReasons_(record))); Object.keys(changes).forEach(function (key) { record[key] = changes[key]; }); writeRecords_(TABLES.LIST, [record]); }
  else {
    record = {lista_id: uid_('LST'), produto_id: productId, status: LIST_STATUS.PENDING, data_adicao: now_()};
    applyListReasons_(record, ['MANUAL']); Object.keys(changes).forEach(function (key) { record[key] = changes[key]; });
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

/** Desfazer remoção: reativa o item (se já houver outro pendente do mesmo produto, devolve esse e não duplica). */
function restoreListItem_(listId) {
  var records = readTable_(TABLES.LIST, {skipIncomplete: true}), record = records.filter(function (item) { return String(item.lista_id) === String(assertId_(listId, 'Item da lista')); })[0];
  assert_(record, 'Item da lista não encontrado.');
  var product = findRecord_(TABLES.PRODUCTS, 'produto_id', record.produto_id); assert_(product && truthy_(product.ativo), 'Produto arquivado: não é possível restaurar.');
  var other = records.filter(function (item) { return String(item.produto_id) === String(record.produto_id) && upper_(item.status) === LIST_STATUS.PENDING && String(item.lista_id) !== String(record.lista_id); })[0];
  if (other) return decorateListItem_(other, product, categoryMap_());
  if (upper_(record.status) !== LIST_STATUS.PENDING) { record.status = LIST_STATUS.PENDING; writeRecords_(TABLES.LIST, [record]); }
  return decorateListItem_(record, product, categoryMap_());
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
 * Lista inteligente 2.0: um item por produto com MÚLTIPLOS motivos (LISTA_COMPRAS.motivos) e
 * quantidade = máximo das necessidades (estoque baixo, previsão de consumo, recorrência) e da quantidade manual.
 * - Caminho do +/− (StockFast): só adiciona/remove o motivo ESTOQUE_BAIXO (incremental, sem ler estatísticas).
 * - Sincronização diária (aqui): recalcula todos os motivos a partir de PRODUCT_STATS — não lê COMPRAS.
 * Itens com motivo MANUAL nunca são removidos automaticamente e a quantidade manual nunca é reduzida.
 */
var LIST_REASON_ORDER_ = ['MANUAL', 'CESTA', 'ESTOQUE_BAIXO', 'PREVISAO', 'RECORRENCIA'];
/** Motivos de intenção do usuário: o item nunca sai sozinho e a quantidade nunca é reduzida. */
var LIST_PROTECTED_REASONS_ = ['MANUAL', 'CESTA'];
function hasProtectedReason_(reasons) { return reasons.some(function (code) { return LIST_PROTECTED_REASONS_.indexOf(code) >= 0; }); }
var LIST_REASON_TEXT_ = {MANUAL: 'Adicionado por você', CESTA: 'Da cesta', ESTOQUE_BAIXO: 'Estoque baixo', PREVISAO: 'Pode acabar antes da próxima compra', RECORRENCIA: 'Produto recorrente'};

function listReasons_(item) {
  var raw = text_(item && item.motivos), codes = raw ? raw.split(',') : [upper_(item && item.origem)];
  var out = [];
  codes.forEach(function (code) { code = upper_(code); if (LIST_REASON_ORDER_.indexOf(code) >= 0 && out.indexOf(code) < 0) out.push(code); });
  return out.sort(function (a, b) { return LIST_REASON_ORDER_.indexOf(a) - LIST_REASON_ORDER_.indexOf(b); });
}

/** Aplica os motivos ao item: origem = motivo dominante (MANUAL prevalece), prioridade ALTA com estoque baixo. */
function applyListReasons_(item, reasons) {
  reasons = listReasons_({motivos: reasons.join(',')});
  item.motivos = reasons.join(',');
  item.origem = reasons[0] || LIST_ORIGIN.MANUAL;
  if (reasons.indexOf('ESTOQUE_BAIXO') >= 0) item.prioridade = 'ALTA'; else if (!item.prioridade) item.prioridade = 'NORMAL';
  if (!hasProtectedReason_(reasons)) item.observacao = reasons.map(function (code) { return LIST_REASON_TEXT_[code]; }).join(' · ');
  return item;
}

/** Dias até a próxima compra: PROXIMA_COMPRA futura; senão a cadência da casa (mediana entre compras em 120 dias); senão 7. */
function planningHorizon_(config, sessions) {
  var next = safeDate_(config.PROXIMA_COMPRA), now = now_();
  if (next && next.getTime() > now.getTime()) return {dias: Math.max(1, Math.ceil((next.getTime() - now.getTime()) / DAY_MS_)), fonte: 'PROXIMA_COMPRA'};
  var since = now.getTime() - 120 * DAY_MS_, days = {};
  (sessions || []).forEach(function (session) { var date = safeDate_(session.data_fim || session.data_inicio); if (upper_(session.status) === SESSION_STATUS.FINISHED && date && date.getTime() >= since) days[isoDate_(date)] = date.getTime(); });
  var times = Object.keys(days).map(function (key) { return days[key]; }).sort(function (a, b) { return a - b; }), intervals = [];
  for (var index = 1; index < times.length; index++) intervals.push((times[index] - times[index - 1]) / DAY_MS_);
  if (intervals.length >= 2) return {dias: Math.min(45, Math.max(2, Math.round(percentile_(intervals, .5)))), fonte: 'CADENCIA'};
  return {dias: 7, fonte: 'PADRAO'};
}

/**
 * Plano de consumo APARENTE (compras registradas ≠ consumo observado). Mesma regra de consumptionPlan() no frontend.
 * necessidade = ⌈consumo × horizonte − estoque⌉ (quanto comprar para não faltar até a próxima compra).
 */
function consumptionPlan_(stock, dailyConsumption, horizonDays) {
  var daily = number_(dailyConsumption, 0); stock = Math.max(0, stockNum_(stock));
  if (!(daily > 0)) return {disponivel: false};
  var coverage = stock / daily;
  return {disponivel: true, consumo_diario: daily, cobertura_dias: Math.round(coverage * 10) / 10, falta_em: isoDate_(new Date(now_().getTime() + coverage * DAY_MS_)), horizonte_dias: horizonDays, risco: coverage < horizonDays, necessidade: Math.max(0, Math.round((daily * horizonDays - stock) * 1000) / 1000)};
}

/** Necessidades automáticas de um produto (sem MANUAL). stats: linha pública de PRODUCT_STATS (ou null). */
function listNeeds_(product, stats, horizon, config) {
  // Necessidades calculadas em UNIDADE DE ESTOQUE e convertidas para o que se compra (ex.: faltam 24 ovos → 1 bandeja).
  var needs = [], profile = stockProfile_(product), stock = Math.max(0, stockNum_(product.estoque_atual)), minimum = Math.max(0, stockNum_(product.estoque_minimo)), ideal = Math.max(minimum, stockNum_(product.estoque_ideal));
  var toBuy = function (stockNeed) { return toPurchaseQuantity_(product, Math.max(stockNeed, profile.passo)); };
  if (truthy_(product.lista_auto) && isLowStock_(stock, minimum, ideal)) needs.push({code: 'ESTOQUE_BAIXO', quantity: toBuy(ideal - stock)});
  if (stats && truthy_(config.PREVISAO_ATIVA) && featureEnabled_('CONSUMPTION')) {
    var plan = consumptionPlan_(stock, stats.estimated_daily_consumption, horizon.dias);
    if (plan.disponivel && plan.risco && plan.necessidade > 0) needs.push({code: 'PREVISAO', quantity: toBuy(plan.necessidade)});
  }
  if (stats && truthy_(product.recorrente) && integer_(product.intervalo_dias, 0) > 0 && safeDate_(stats.last_purchase) && daysBetween_(stats.last_purchase, now_()) >= integer_(product.intervalo_dias, 0)) needs.push({code: 'RECORRENCIA', quantity: toBuy(ideal - stock)});
  return needs;
}

/** Sincronização global (no máximo 1×/dia e após setup). Grava só as linhas alteradas/novas. */
function syncSmartList_() {
  var config = configMap_();
  if (!truthy_(config.LISTA_AUTOMATICA)) return {changed: 0};
  var products = readTable_(TABLES.PRODUCTS, {skipIncomplete: true}).filter(function (p) { return truthy_(p.ativo); });
  var list = readTable_(TABLES.LIST, {skipIncomplete: true}), stats = productStatsMap_(), horizon = planningHorizon_(config, readTable_(TABLES.SESSIONS, {skipIncomplete: true}));
  var pendingByProduct = {}, updates = [], appends = [];
  list.forEach(function (item) { if (upper_(item.status) === LIST_STATUS.PENDING && !pendingByProduct[String(item.produto_id)]) pendingByProduct[String(item.produto_id)] = item; });
  products.forEach(function (product) {
    var id = String(product.produto_id), pending = pendingByProduct[id], needs = listNeeds_(product, stats[id], horizon, config);
    var autoCodes = needs.map(function (need) { return need.code; }), autoQuantity = needs.reduce(function (max, need) { return Math.max(max, need.quantity); }, 0);
    if (!pending) {
      if (needs.length) appends.push(applyListReasons_({lista_id: uid_('LST'), produto_id: product.produto_id, quantidade: autoQuantity, status: LIST_STATUS.PENDING, data_adicao: now_(), prioridade: 'NORMAL'}, autoCodes));
      return;
    }
    var protectedCodes = listReasons_(pending).filter(function (code) { return LIST_PROTECTED_REASONS_.indexOf(code) >= 0; }), manual = protectedCodes.length > 0;
    if (!needs.length && !manual) { pending.status = LIST_STATUS.REMOVED; updates.push(pending); return; }
    var reasons = protectedCodes.concat(autoCodes), quantity = manual ? Math.max(qty_(pending.quantidade, 1), autoQuantity) : autoQuantity;
    var before = text_(pending.motivos) + '|' + qty_(pending.quantidade, 1) + '|' + upper_(pending.origem);
    applyListReasons_(pending, reasons); pending.quantidade = quantity;
    if (before !== text_(pending.motivos) + '|' + quantity + '|' + upper_(pending.origem)) updates.push(pending);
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
