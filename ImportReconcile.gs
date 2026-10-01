/**
 * Reconciliação de importação com uma compra JÁ registrada (modo mercado, compra rápida ou importação anterior).
 * Objetivo: ler o cupom/QR depois da compra sem somar duas vezes ao estoque o que já entrou.
 *  - mesma NFC-e (chave de 44 dígitos) já importada → a compra dela é indicada;
 *  - o frontend sugere a compra mais parecida (data, mercado, total, produtos em comum);
 *  - por item: ALL (somar tudo), DIFF (somar só o que exceder o já registrado) ou SKIP (já registrado, não somar).
 * Itens que ainda não estavam na compra entram no estoque e passam a fazer parte dela.
 */

var RECONCILE_WINDOW_DAYS_ = 45;
var RECONCILE_MAX_SESSIONS_ = 25;
var IMPORT_ITEM_ACTIONS_ = Object.freeze(['ALL', 'DIFF', 'SKIP']);

function normalizeNfceKey_(value) {
  var digits = text_(value).replace(/\D/g, '');
  return /^\d{44}$/.test(digits) ? digits : '';
}

function importedRecordForKey_(key) {
  if (!key) return null;
  return readTable_(TABLES.IMPORTS, {skipIncomplete: true}).filter(function (record) {
    if (upper_(record.status) !== 'IMPORTADO') return false;
    return text_(record.chave_acesso) === key || text_(record.origem).indexOf(key) >= 0 || String(record.texto_raw || '').replace(/\s+/g, '').indexOf(key) >= 0;
  }).pop() || null;
}

/** Compras finalizadas recentes (com itens agregados por produto) e eventual importação anterior da mesma nota. Somente leitura. */
function importMatchContext_(payload) {
  payload = payload || {};
  var key = normalizeNfceKey_(payload.chave), previous = importedRecordForKey_(key), limit = now_().getTime() - RECONCILE_WINDOW_DAYS_ * 86400000;
  var duplicate = previous ? {importacao_id: String(previous.importacao_id), data: isoDateTime_(previous.data_fim || previous.data_inicio), sessao_compra_id: text_(previous.sessao_compra_id)} : null;
  var sessions = readTable_(TABLES.SESSIONS, {skipIncomplete: true}).filter(function (session) {
    if (upper_(session.status) !== SESSION_STATUS.FINISHED) return false;
    if (duplicate && String(session.sessao_compra_id) === duplicate.sessao_compra_id) return true;
    var when = safeDate_(session.data_fim || session.data_inicio);
    return when && when.getTime() >= limit;
  }).sort(function (a, b) { return safeDate_(b.data_inicio) - safeDate_(a.data_inicio); });
  var keep = sessions.slice(0, RECONCILE_MAX_SESSIONS_);
  if (duplicate && !keep.some(function (s) { return String(s.sessao_compra_id) === duplicate.sessao_compra_id; })) keep = keep.concat(sessions.filter(function (s) { return String(s.sessao_compra_id) === duplicate.sessao_compra_id; }));
  var byId = {};
  keep.forEach(function (session) { byId[String(session.sessao_compra_id)] = {}; });
  readTable_(TABLES.PURCHASES, {skipIncomplete: true}).forEach(function (purchase) {
    var bucket = byId[String(purchase.sessao_compra_id)]; if (!bucket) return;
    var id = String(purchase.produto_id), entry = bucket[id] || (bucket[id] = {produto_id: id, quantidade: 0, valor_total: 0});
    entry.quantidade += number_(purchase.quantidade, 0); entry.valor_total = roundMoney_(entry.valor_total + number_(purchase.valor_total, 0));
  });
  return {
    chave: key, duplicate: duplicate,
    sessions: keep.map(function (session) {
      var id = String(session.sessao_compra_id);
      return {sessao_compra_id: id, data: isoDateTime_(session.data_inicio), data_fim: isoDateTime_(session.data_fim), mercado_id: text_(session.mercado_id), mercado_nome: text_(session.mercado_nome), valor_total: roundMoney_(session.valor_total), total_itens: integer_(session.total_itens, 0), items: Object.keys(byId[id]).map(function (pid) { return byId[id][pid]; })};
    })
  };
}

/**
 * Aplica as ações por item contra o que já está registrado na compra (alreadyByProduct: produto_id → quantidade).
 * A quantidade já registrada é consumida na ordem dos itens (dois itens do mesmo produto não "reusam" o mesmo saldo).
 * Retorna {toStock: itens com a quantidade efetiva, skipped: itens sem efeito no estoque}.
 */
function reconcileImportItems_(items, alreadyByProduct) {
  var remaining = {}, toStock = [], skipped = 0;
  Object.keys(alreadyByProduct || {}).forEach(function (key) { remaining[key] = number_(alreadyByProduct[key], 0); });
  items.forEach(function (item) {
    var id = String(item.produto_id), quantity = number_(item.quantidade, 0), already = Math.min(Math.max(0, remaining[id] || 0), quantity);
    remaining[id] = (remaining[id] || 0) - already;
    var effective = item.acao === 'SKIP' ? 0 : item.acao === 'DIFF' ? Math.round((quantity - already) * 1000) / 1000 : quantity;
    if (!(effective > 0)) { skipped++; return; }
    var copy = Object.assign({}, item);
    if (effective !== quantity) { copy.quantidade_estoque = ''; copy.valor_total = roundMoney_(number_(item.valor_total, 0) > 0 ? number_(item.valor_total, 0) * effective / quantity : number_(item.preco_unitario, 0) * effective); copy.quantidade = effective; }
    toStock.push(copy);
  });
  return {toStock: toStock, skipped: skipped};
}

function alreadyRegisteredByProduct_(purchases, sessionId) {
  var out = {};
  purchases.forEach(function (purchase) {
    if (String(purchase.sessao_compra_id) !== String(sessionId)) return;
    var id = String(purchase.produto_id); out[id] = (out[id] || 0) + number_(purchase.quantidade, 0);
  });
  return out;
}
