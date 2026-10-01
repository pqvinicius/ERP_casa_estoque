/**
 * Consumo e desperdício (v3.9). Ações com significado em vez de só "+/−":
 * - Consumir N / Acabou → movimentação natureza CONSUMO;
 * - Descartar N (motivo) → natureza PERDA + linha em DESCARTES (log pequeno, sem ler MOVIMENTACOES para analytics).
 * Valor estimado da perda = quantidade × último preço pago.
 */
function consumeStock_(productId, quantity, finished) {
  quantity = qty_(quantity, 0); if (!(quantity > 0)) { var product = findRecord_(TABLES.PRODUCTS, 'produto_id', assertId_(productId, 'Produto')); quantity = product ? stockProfile_(product).passo : 1; }
  var result = adjustStockFast_(productId, -quantity, Boolean(finished), {origin: 'CONSUMO', note: finished ? 'Acabou' : ''});
  return result;
}

function discardStock_(payload) {
  payload = payload || {};
  var productId = assertId_(payload.produto_id, 'Produto'), quantity = qty_(payload.quantidade, 1); assert_(quantity > 0, 'Quantidade inválida.');
  var reason = text_(payload.motivo) || 'Outro'; assert_(reason.length <= 40, 'Motivo muito longo.');
  var waste = null;
  var result = adjustStockFast_(productId, -quantity, false, {origin: 'DESCARTE', note: reason, afterMovement: function (product, before, after, movement) {
    var discarded = stockNum_(before - after); assert_(discarded > 0, 'Não há estoque para descartar.');
    waste = {descarte_id: uid_('DSC'), data_hora: now_(), produto_id: productId, quantidade: discarded, motivo: reason, observacao: text_(payload.observacao).slice(0, 200), valor_estimado: roundMoney_(discarded * stockUnitPrice_(product)), movimentacao_id: movement.movimentacao_id};
    appendLog_(TABLES.WASTE, [waste]);
  }});
  assert_(waste, 'Não há estoque para descartar.');
  markStatsDirty_();
  result.descarte = publicObject_(waste);
  return result;
}

/** Desperdício: mês corrente, últimos 90 dias por produto e por motivo. Lê só DESCARTES. */
function wasteSummary_() {
  var now = now_(), month = monthKey_(now), since = now.getTime() - 90 * DAY_MS_, products = productIndexById_(), byProduct = {}, byReason = {}, monthValue = 0, monthCount = 0;
  readTable_(TABLES.WASTE, {skipIncomplete: true}).forEach(function (row) {
    var date = safeDate_(row.data_hora); if (!date) return;
    var value = number_(row.valor_estimado, 0);
    if (monthKey_(date) === month) { monthValue += value; monthCount += 1; }
    if (date.getTime() < since) return;
    var id = String(row.produto_id), entry = byProduct[id] || (byProduct[id] = {produto_id: id, produto: products[id] ? products[id].produto : 'Produto arquivado', quantidade: 0, valor: 0, vezes: 0});
    entry.quantidade += number_(row.quantidade, 0); entry.valor = roundMoney_(entry.valor + value); entry.vezes += 1;
    byReason[row.motivo || 'Outro'] = roundMoney_((byReason[row.motivo || 'Outro'] || 0) + value);
  });
  return {
    mes: month, valor_mes: roundMoney_(monthValue), descartes_mes: monthCount,
    mais_descartados_90d: Object.keys(byProduct).map(function (id) { return byProduct[id]; }).sort(function (a, b) { return b.vezes - a.vezes || b.valor - a.valor; }).slice(0, 5),
    por_motivo_90d: Object.keys(byReason).map(function (reason) { return {motivo: reason, valor: byReason[reason]}; }).sort(function (a, b) { return b.valor - a.valor; }),
    aviso: 'Valor estimado pelo último preço pago de cada produto.'
  };
}
