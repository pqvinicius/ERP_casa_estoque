/**
 * Caminho crítico dos botões +, − e Zerou.
 * Uma leitura de PRODUTOS, uma escrita da linha do produto, leitura/escrita da lista SOMENTE quando o estoque
 * cruza ou está abaixo do mínimo, e uma única movimentação consolidada (o frontend agrupa cliques).
 * Não chama getAppData(), analytics nem sincronização global.
 */
function adjustStockFast_(productId, delta, setToZero, options) {
  options = options || {};
  productId = assertId_(productId, 'Produto');
  delta = integer_(delta, 0);
  assert_(Math.abs(delta) <= 100000, 'Ajuste de estoque inválido.');
  var perf = perf_('adjustStock'), result = null, operationId = text_(options.operation_id);
  if (operationId) assert_(/^[A-Za-z0-9_-]{8,64}$/.test(operationId), 'operation_id inválido.');
  withDocumentLock_(function () {
    if (operationId) { var replay = replayedOperation_(operationId, productId); if (replay) { result = replay; return; } }
    var products = readTable_(TABLES.PRODUCTS); perf.mark('readProducts');
    var product = products.filter(function (item) { return String(item.produto_id) === productId; })[0]; perf.mark('findProduct');
    assert_(product, 'Produto não encontrado.');
    assert_(truthy_(product.ativo), 'Produto arquivado não pode ter estoque alterado.');
    var before = Math.max(0, integer_(product.estoque_atual, 0)), after = setToZero ? 0 : Math.max(0, before + delta);
    if (after === before) { result = stockMutationResponse_(product, before, {action: 'NONE', item: null}, before); if (operationId) rememberOperation_(operationId, result); return; }
    var original = Object.assign({}, product);
    product.estoque_atual = after; product.atualizado_em = now_();
    writeRecords_(TABLES.PRODUCTS, [product]); perf.mark('writeStock');
    var listMutation = null;
    try {
      listMutation = syncSmartListForProduct_(product, before); perf.mark('syncSmartList');
      var origin = options.origin || (setToZero ? 'ZEROU' : 'AJUSTE_APP'), note = options.note || (Math.abs(delta) > 1 ? 'Ajuste agrupado (' + (delta > 0 ? '+' : '') + delta + ')' : '');
      var movement = movementRecord_(productId, after > before ? 'ENTRADA' : 'SAIDA', Math.abs(after - before), before, after, origin, operationId, note);
      appendLog_(TABLES.MOVEMENTS, [movement]); perf.mark('writeMovement');
      if (options.afterMovement) options.afterMovement(product, before, after, movement);
    } catch (error) {
      try { writeRecords_(TABLES.PRODUCTS, [original]); rollbackListMutation_(listMutation); }
      catch (rollbackError) { console.error('Rollback do ajuste falhou: ' + rollbackError.message); }
      throw new Error('Não foi possível persistir o estoque. ' + error.message);
    }
    result = stockMutationResponse_(product, after, listMutation, before);
    if (operationId) rememberOperation_(operationId, result);
  }, APP.FAST_LOCK_TIMEOUT_MS, perf);
  perf.mark('unlockFlush');
  result.perf = perf.done();
  return result;
}

/**
 * Lista inteligente incremental: avalia SOMENTE o produto alterado.
 * Só lê LISTA_COMPRAS quando o estoque atual ou anterior está no mínimo ou abaixo dele.
 * force=true (edição/arquivamento do produto) sempre avalia o item pendente.
 * Deve ser chamado dentro do lock.
 */
function syncSmartListForProduct_(product, previousStock, force) {
  var config = configMap_();
  if (!truthy_(config.LISTA_AUTOMATICA)) return {action: 'NONE', item: null};
  var stock = integer_(product.estoque_atual, 0), minimum = Math.max(0, integer_(product.estoque_minimo, 0));
  var ideal = Math.max(minimum, integer_(product.estoque_ideal, minimum)), before = previousStock == null ? stock : integer_(previousStock, 0);
  var isLow = truthy_(product.ativo) && truthy_(product.lista_auto) && isLowStock_(stock, minimum, ideal);
  if (!force && !isLow && !isLowStock_(before, minimum, ideal)) return {action: 'NONE', item: null};
  var pending = readTable_(TABLES.LIST, {skipIncomplete: true}).filter(function (item) {
    return String(item.produto_id) === String(product.produto_id) && upper_(item.status) === LIST_STATUS.PENDING;
  })[0] || null;
  var original = pending ? Object.assign({}, pending) : null;
  if (isLow) {
    var need = Math.max(1, ideal - stock);
    if (!pending) {
      pending = applyListReasons_({lista_id: uid_('LST'), produto_id: product.produto_id, quantidade: need, status: LIST_STATUS.PENDING, data_adicao: now_(), prioridade: 'ALTA'}, ['ESTOQUE_BAIXO']);
      appendObjects_(TABLES.LIST, [pending]);
      return {action: 'ADDED', item: pending, rollback: {type: 'append', row: pending._row}};
    }
    var reasons = listReasons_(pending), others = reasons.filter(function (code) { return code !== 'ESTOQUE_BAIXO'; }).length;
    var quantity = others ? Math.max(integer_(pending.quantidade, 1), need) : need;
    if (reasons.indexOf('ESTOQUE_BAIXO') < 0 || integer_(pending.quantidade, 1) !== quantity || text_(pending.motivos) !== listReasons_(pending).join(',')) {
      applyListReasons_(pending, reasons.concat('ESTOQUE_BAIXO')); pending.quantidade = quantity;
      writeRecords_(TABLES.LIST, [pending]);
      return {action: 'UPDATED', item: pending, rollback: {type: 'update', record: original}};
    }
    return {action: 'NONE', item: pending};
  }
  if (pending && listReasons_(pending).indexOf('ESTOQUE_BAIXO') >= 0) {
    var remaining = listReasons_(pending).filter(function (code) { return code !== 'ESTOQUE_BAIXO'; });
    if (!remaining.length) {
      pending.status = LIST_STATUS.REMOVED;
      writeRecords_(TABLES.LIST, [pending]);
      return {action: 'REMOVED', item: null, removed_id: String(pending.lista_id), rollback: {type: 'update', record: original}};
    }
    applyListReasons_(pending, remaining);
    writeRecords_(TABLES.LIST, [pending]);
    return {action: 'UPDATED', item: pending, rollback: {type: 'update', record: original}};
  }
  return {action: 'NONE', item: pending};
}

function rollbackListMutation_(mutation) {
  if (!mutation || !mutation.rollback) return;
  var rollback = mutation.rollback;
  if (rollback.type === 'append') sheet_(TABLES.LIST).getRange(rollback.row, 1, 1, tableHeaders_(TABLES.LIST).length).clearContent();
  if (rollback.type === 'update') writeRecords_(TABLES.LIST, [rollback.record]);
}

/** Resposta mínima: nunca o payload do aplicativo. */
function stockMutationResponse_(product, stock, listMutation, before) {
  listMutation = listMutation || {action: 'NONE', item: null};
  var item = listMutation.item ? publicObject_(listMutation.item) : null;
  return {
    produto_id: String(product.produto_id), estoque_atual: stock, estoque_anterior: before == null ? stock : before, stock_status: stockStatus_(stock, product.estoque_minimo, product.estoque_ideal),
    lista_delta: {action: listMutation.action, item: item, removed_id: listMutation.removed_id || ''},
    version: isoDateTime_(product.atualizado_em), updated_at: isoDateTime_(now_()),
    entrou_lista: listMutation.action === 'ADDED', saiu_lista: listMutation.action === 'REMOVED', list_item: item
  };
}

/** Reconciliação após falha de rede: leitura sem lock do estoque confirmado e do item pendente. */
function stockSnapshot_(productId) {
  productId = assertId_(productId, 'Produto');
  var product = findRecord_(TABLES.PRODUCTS, 'produto_id', productId); assert_(product, 'Produto não encontrado.');
  var pending = readTable_(TABLES.LIST, {skipIncomplete: true}).filter(function (item) { return String(item.produto_id) === productId && upper_(item.status) === LIST_STATUS.PENDING; })[0];
  return {produto_id: productId, estoque_atual: integer_(product.estoque_atual, 0), stock_status: stockStatus_(product.estoque_atual, product.estoque_minimo, product.estoque_ideal), version: isoDateTime_(product.atualizado_em), list_item: pending ? decorateListItem_(pending, product, categoryMap_()) : null};
}

/**
 * Idempotência da fila offline (v4.3): o mesmo operation_id nunca é aplicado duas vezes.
 * 1) CacheService (6 h) devolve a resposta original; 2) de forma durável, MOVIMENTACOES.referencia_id
 *    (TextFinder, sem varrer a aba) indica que já foi aplicado → devolve o estado atual do produto.
 */
function replayedOperation_(operationId, productId) {
  var cached = null;
  try { cached = JSON.parse(CacheService.getScriptCache().get('OP_' + operationId) || 'null'); } catch (error) {}
  if (cached) { cached.duplicate = true; return cached; }
  var movement = findRowById_(TABLES.MOVEMENTS, 'referencia_id', operationId);
  if (!movement) return null;
  var product = findRecord_(TABLES.PRODUCTS, 'produto_id', productId);
  var response = stockMutationResponse_(product, integer_(product.estoque_atual, 0), {action: 'NONE', item: null}, integer_(product.estoque_atual, 0));
  response.duplicate = true;
  return response;
}

function rememberOperation_(operationId, result) {
  try { CacheService.getScriptCache().put('OP_' + operationId, JSON.stringify(result), 21600); } catch (error) {}
}
