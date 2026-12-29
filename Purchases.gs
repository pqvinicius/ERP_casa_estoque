function startPurchaseSession_(payload) {
  payload = payload || {};
  var open = readTable_(TABLES.SESSIONS, {skipIncomplete: true}).filter(function (s) { return upper_(s.status) === SESSION_STATUS.OPEN; })[0];
  if (open) return publicObject_(open);
  var marketId = text_(payload.mercado_id), market = marketId ? cachedReferenceTable_(TABLES.MARKETS).filter(function (m) { return String(m.mercado_id) === marketId; })[0] : null;
  assert_(market && truthy_(market.ativo), 'Selecione um mercado ativo.');
  var session = {sessao_compra_id: uid_('SES'), data_inicio: now_(), data_fim: '', mercado_id: marketId, mercado_nome: market.mercado, orcamento: Math.max(0, number_(payload.orcamento, 0)), valor_total: 0, total_itens: 0, status: SESSION_STATUS.OPEN};
  appendObjects_(TABLES.SESSIONS, [session]);
  return publicObject_(session);
}

/**
 * Cancela uma sessão PERSISTIDA. Altera somente status e data_fim da linha da sessão.
 * Não toca estoque, compras, movimentações nem lista.
 * Nunca lança erro para estados de negócio: devolve {success, code} para o frontend sair do modo mercado.
 */
function cancelPurchaseSession_(sessionId) {
  sessionId = assertId_(sessionId, 'Sessão');
  var session = readTable_(TABLES.SESSIONS, {skipIncomplete: true}).filter(function (item) { return String(item.sessao_compra_id) === sessionId; })[0];
  if (!session) return {success: false, code: 'NOT_FOUND', session_id: sessionId, status: '', message: 'Sessão não encontrada; o modo mercado local foi encerrado.'};
  var status = upper_(session.status);
  if (status === SESSION_STATUS.CANCELLED) return {success: true, session_id: sessionId, status: SESSION_STATUS.CANCELLED, already_cancelled: true};
  if (status !== SESSION_STATUS.OPEN) return {success: false, code: 'NOT_OPEN', session_id: sessionId, status: status, message: 'A sessão já está ' + status + ' e não pode ser cancelada.'};
  session.status = SESSION_STATUS.CANCELLED; session.data_fim = now_();
  writeRecords_(TABLES.SESSIONS, [session]);
  return {success: true, session_id: sessionId, status: SESSION_STATUS.CANCELLED, data_fim: isoDateTime_(session.data_fim)};
}

/** Histórico de preço por produto em uma leitura de COMPRAS. */
function priceHistoryIndex_(purchases) {
  var index = {};
  purchases.slice().sort(function (a, b) { return safeDate_(a.data_compra) - safeDate_(b.data_compra); }).forEach(function (purchase) {
    var price = number_(purchase.preco_unitario, 0); if (price <= 0) return;
    (index[String(purchase.produto_id)] = index[String(purchase.produto_id)] || []).push(price);
  });
  return index;
}

/**
 * Aplica itens comprados em memória (produtos, compras, movimentações) e devolve os registros a gravar.
 * Compartilhado por finalizar compra, compra rápida e confirmação de importação.
 */
/** Quantidade comprada > 0 (aceita kg fracionado, ex.: 2,3). */
function positiveQty_(value) { var quantity = qty_(value, 1); assert_(quantity > 0 && quantity < 100000, 'Quantidade inválida.'); return quantity; }

function preparePurchaseItems_(items, context) {
  var products = context.products, prices = context.prices, sessionId = context.sessionId, when = context.date || now_(), timestamp = now_();
  var purchases = [], movements = [], touched = [], total = 0, seen = {};
  items.forEach(function (item) {
    var product = products.filter(function (p) { return String(p.produto_id) === String(item.produto_id) && truthy_(p.ativo); })[0];
    assert_(product, 'Produto ativo não encontrado: ' + item.produto_id);
    var quantity = Math.max(0, qty_(item.quantidade, 1)); assert_(quantity > 0, 'Quantidade inválida para ' + product.produto + '.');
    var profile = stockProfile_(product), override = qty_(item.quantidade_estoque, 0);
    // ESTIMADA (kg → unidades) aceita a contagem real informada na compra; tipos exatos usam sempre a conversão.
    var stockAdded = profile.conversao === 'APROXIMADA' && override > 0 ? roundStock_(profile, override) : toStockQuantity_(product, quantity);
    var unit = Math.max(0, number_(item.preco_unitario, 0)), itemTotal = item.valor_total != null && number_(item.valor_total, 0) > 0 ? roundMoney_(item.valor_total) : roundMoney_(quantity * unit);
    if (!unit && itemTotal) unit = roundMoney_(itemTotal / quantity);
    var history = prices[String(product.produto_id)] || [], previous = history.length ? history[history.length - 1] : number_(product.ultimo_preco, 0);
    var before = Math.max(0, stockNum_(product.estoque_atual)), after = roundStock_(profile, before + stockAdded), purchaseId = uid_('CMP');
    product.estoque_atual = after; product.ultima_compra = when; product.atualizado_em = timestamp;
    if (unit > 0) { history = history.concat(unit); prices[String(product.produto_id)] = history; product.ultimo_preco = unit; product.preco_medio = roundMoney_(mean_(history)); }
    var comparison = text_(product.unidade_comparacao), requestedUnit = text_(item.unidade_comparacao);
    var content = comparison && number_(item.conteudo_embalagem, 0) > 0 && (!requestedUnit || requestedUnit === comparison) ? number_(item.conteudo_embalagem, 0) : number_(product.conteudo_padrao, 0);
    var perUnit = comparison ? unitPrice_(itemTotal, quantity, content) : null;
    if (perUnit != null) product.ultimo_preco_unidade = perUnit;
    purchases.push({quantidade_estoque: stockAdded, unidade_estoque: profile.unidade_estoque, conteudo_embalagem: perUnit != null ? content : '', unidade_comparacao: perUnit != null ? comparison : '', preco_por_unidade: perUnit != null ? perUnit : '',compra_id: purchaseId, sessao_compra_id: sessionId, data_compra: when, mercado_id: context.marketId || '', mercado_nome: context.marketName || '', produto_id: product.produto_id, quantidade: quantity, preco_unitario: unit, valor_total: itemTotal, preco_anterior: previous || '', variacao_preco_pct: unit > 0 && previous > 0 ? roundMoney_((unit - previous) / previous * 100) : '', observacao: text_(item.observacao)});
    movements.push(movementRecord_(product.produto_id, 'ENTRADA', stockAdded, before, after, context.origin, purchaseId, text_(item.observacao)));
    if (!seen[product.produto_id]) { touched.push({product: product, before: before}); seen[product.produto_id] = true; }
    total += itemTotal;
  });
  return {purchases: purchases, movements: movements, touched: touched, total: roundMoney_(total)};
}

function finalizePurchase_(payload) {
  payload = payload || {};
  var sessionId = assertId_(payload.sessao_compra_id, 'Sessão de compra');
  assert_(Array.isArray(payload.items) && payload.items.length, 'Marque ao menos um item comprado.');
  var session = readTable_(TABLES.SESSIONS, {skipIncomplete: true}).filter(function (x) { return String(x.sessao_compra_id) === sessionId; })[0];
  assert_(session && upper_(session.status) === SESSION_STATUS.OPEN, 'A sessão de compra não está aberta.');
  var products = readTable_(TABLES.PRODUCTS, {skipIncomplete: true}), list = readTable_(TABLES.LIST, {skipIncomplete: true});
  var seen = {}, listItems = [];
  payload.items.forEach(function (item) {
    var productId = assertId_(item.produto_id, 'Produto');
    assert_(!seen[productId], 'O mesmo produto foi enviado duas vezes.'); seen[productId] = true;
    var listItem = list.filter(function (l) { return String(l.lista_id) === String(item.lista_id) && String(l.produto_id) === productId && upper_(l.status) === LIST_STATUS.PENDING; })[0];
    assert_(listItem, 'Item pendente não encontrado na lista (produto ' + productId + ').');
    listItems.push(listItem);
  });
  var prepared = preparePurchaseItems_(payload.items.map(function (item) { return {produto_id: item.produto_id, quantidade: positiveQty_(item.quantidade), quantidade_estoque: item.quantidade_estoque, preco_unitario: item.preco_unitario, observacao: item.observacao, conteudo_embalagem: item.conteudo_embalagem, unidade_comparacao: item.unidade_comparacao}; }), {
    products: products, prices: priceHistoryIndex_(readTable_(TABLES.PURCHASES, {skipIncomplete: true})), sessionId: sessionId, marketId: session.mercado_id, marketName: session.mercado_nome, origin: 'COMPRA'
  });
  listItems.forEach(function (item) { item.status = LIST_STATUS.PURCHASED; });
  session.data_fim = now_(); session.valor_total = prepared.total; session.total_itens = prepared.purchases.length; session.status = SESSION_STATUS.FINISHED;
  var uow = createUnitOfWork_();
  prepared.touched.forEach(function (entry) { uow.update(TABLES.PRODUCTS, entry.product); });
  listItems.forEach(function (item) { uow.update(TABLES.LIST, item); });
  uow.update(TABLES.SESSIONS, session);
  uow.append(TABLES.PURCHASES, prepared.purchases); uow.append(TABLES.MOVEMENTS, prepared.movements);
  try { uow.commit(); } catch (error) { throw new Error('A compra não foi concluída; o estado anterior foi restaurado. Detalhe: ' + error.message); }
  var listDeltas = prepared.touched.map(function (entry) { return publicListDelta_(syncSmartListForProduct_(entry.product, entry.before, true), entry.product); });
  var categories = categoryMap_(), byTotal = prepared.purchases.slice().sort(function (a, b) { return b.valor_total - a.valor_total; });
  var productName = function (id) { var p = products.filter(function (x) { return String(x.produto_id) === String(id); })[0]; return p ? p.produto : id; };
  return {
    sessao_compra_id: sessionId, mercado: session.mercado_nome, valor_total: prepared.total, orcamento: number_(session.orcamento), saldo: roundMoney_(number_(session.orcamento) - prepared.total), total_itens: prepared.purchases.length,
    maiores_itens: byTotal.slice(0, 3).map(function (item) { return {produto: productName(item.produto_id), valor: item.valor_total}; }),
    variacoes: prepared.purchases.filter(function (item) { return item.variacao_preco_pct !== ''; }).map(function (item) { return {produto: productName(item.produto_id), variacao: item.variacao_preco_pct}; }),
    contexto: safeContext_(function () { return purchaseContext_(sessionId, prepared.total, prepared.purchases, productIndexById_(products)); }),
    delta: {products: prepared.touched.map(function (entry) { return decorateProduct_(entry.product, categories); }), purchased_list_ids: listItems.map(function (item) { return String(item.lista_id); }), list: listDeltas, session: publicObject_(session)}
  };
}

function recordQuickPurchase_(payload) {
  payload = payload || {};
  var productId = assertId_(payload.produto_id, 'Produto'), listId = text_(payload.lista_id), quantity = positiveQty_(payload.quantidade);
  var products = readTable_(TABLES.PRODUCTS, {skipIncomplete: true}), listItem = null;
  if (listId) {
    listItem = readTable_(TABLES.LIST, {skipIncomplete: true}).filter(function (item) { return String(item.lista_id) === listId && String(item.produto_id) === productId && upper_(item.status) === LIST_STATUS.PENDING; })[0];
    assert_(listItem, 'Item pendente da lista não encontrado.');
  }
  var marketId = text_(payload.mercado_id), marketName = 'Compra rápida';
  if (marketId) { var market = cachedReferenceTable_(TABLES.MARKETS).filter(function (m) { return String(m.mercado_id) === marketId; })[0]; assert_(market && truthy_(market.ativo), 'Mercado selecionado não está ativo.'); marketName = market.mercado; }
  var purchaseDate = inputDate_(payload.data_compra) || now_(), sessionId = uid_('SES');
  var prepared = preparePurchaseItems_([{produto_id: productId, quantidade: quantity, quantidade_estoque: payload.quantidade_estoque, preco_unitario: payload.preco_unitario, observacao: text_(payload.observacao) || 'Compra rápida', conteudo_embalagem: payload.conteudo_embalagem, unidade_comparacao: payload.unidade_comparacao}], {
    products: products, prices: priceHistoryIndex_(readTable_(TABLES.PURCHASES, {skipIncomplete: true})), sessionId: sessionId, marketId: marketId, marketName: marketName, origin: 'COMPRA_RAPIDA', date: purchaseDate
  });
  var session = {sessao_compra_id: sessionId, data_inicio: purchaseDate, data_fim: now_(), mercado_id: marketId, mercado_nome: marketName, orcamento: 0, valor_total: prepared.total, total_itens: 1, status: SESSION_STATUS.FINISHED};
  var uow = createUnitOfWork_(), entry = prepared.touched[0];
  uow.update(TABLES.PRODUCTS, entry.product);
  if (listItem) { listItem.status = LIST_STATUS.PURCHASED; uow.update(TABLES.LIST, listItem); }
  uow.append(TABLES.PURCHASES, prepared.purchases); uow.append(TABLES.MOVEMENTS, prepared.movements); uow.append(TABLES.SESSIONS, [session]);
  try { uow.commit(); } catch (error) { throw new Error('A compra rápida foi revertida. ' + error.message); }
  var listDelta = publicListDelta_(syncSmartListForProduct_(entry.product, entry.before, true), entry.product);
  var product = entry.product;
  return {success: true, produto_id: productId, preco_por_unidade: prepared.purchases[0].preco_por_unidade, unidade_comparacao: prepared.purchases[0].unidade_comparacao, estoque_atual: number_(product.estoque_atual), ultimo_preco: number_(product.ultimo_preco), preco_medio: number_(product.preco_medio), stock_status: productStockStatus_(product), quantidade_estoque: prepared.purchases[0].quantidade_estoque, unidade_estoque: prepared.purchases[0].unidade_estoque, lista_id: listId, lista_status: listItem ? LIST_STATUS.PURCHASED : '', valor_total: prepared.total, updated_at: isoDateTime_(now_()), session: publicObject_(session), lista_delta: listDelta, product: decorateProduct_(product, categoryMap_())};
}
