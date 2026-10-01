/**
 * Cestas / modelos de compra (v3.9): "Compra mensal", "Churrasco", "Pet"…
 * Itens guardados como JSON em CESTAS.itens_json (uma linha por cesta: salvar é atômico, sem linhas órfãs).
 * "Adicionar à lista": por padrão desconta o que já há em casa (quantidade − estoque) e pula opcionais se pedido.
 * Itens adicionados recebem o motivo CESTA (protegido como MANUAL: nunca saem sozinhos).
 */
function parseBasketItems_(json) {
  var items = [];
  try { items = JSON.parse(text_(json) || '[]'); } catch (error) { items = []; }
  return Array.isArray(items) ? items.filter(function (item) { return item && item.produto_id; }).map(function (item) { return {produto_id: String(item.produto_id), quantidade: qty_(item.quantidade, 1) || 1, obrigatorio: item.obrigatorio !== false}; }) : [];
}

function publicBasket_(record) {
  return {cesta_id: String(record.cesta_id), nome: text_(record.nome), icone: text_(record.icone) || 'shopping_basket', itens: parseBasketItems_(record.itens_json), ativo: truthy_(record.ativo)};
}

function listBaskets_() {
  return readTable_(TABLES.BASKETS, {skipIncomplete: true}).filter(function (record) { return truthy_(record.ativo); }).map(publicBasket_).sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });
}

function saveBasket_(payload) {
  payload = payload || {};
  var name = text_(payload.nome); assert_(name, 'Informe o nome da cesta.'); assert_(name.length <= 60, 'Nome muito longo.');
  var products = productIndexById_(), seen = {}, items = (Array.isArray(payload.itens) ? payload.itens : []).map(function (item) {
    var id = text_(item.produto_id); assert_(products[id] && truthy_(products[id].ativo), 'Produto inválido na cesta.');
    assert_(!seen[id], 'O produto ' + products[id].produto + ' aparece duas vezes.'); seen[id] = true;
    var amount = qty_(item.quantidade, 1); assert_(amount > 0 && amount <= 999, 'Quantidade inválida na cesta.');
    return {produto_id: id, quantidade: amount, obrigatorio: item.obrigatorio !== false && item.obrigatorio !== 'false'};
  });
  assert_(items.length, 'Adicione ao menos um produto à cesta.');
  var records = readTable_(TABLES.BASKETS, {skipIncomplete: true}), id = text_(payload.cesta_id);
  assert_(!records.some(function (record) { return truthy_(record.ativo) && String(record.cesta_id) !== id && normalizeName_(record.nome) === normalizeName_(name); }), 'Já existe uma cesta com esse nome.');
  var record;
  if (id) {
    record = records.filter(function (item) { return String(item.cesta_id) === id; })[0]; assert_(record, 'Cesta não encontrada.');
    Object.assign(record, {nome: name, icone: text_(payload.icone) || record.icone, itens_json: JSON.stringify(items), ativo: true, atualizado_em: now_()});
    writeRecords_(TABLES.BASKETS, [record]);
  } else {
    record = {cesta_id: uid_('CST'), nome: name, icone: text_(payload.icone) || 'shopping_basket', itens_json: JSON.stringify(items), ativo: true, criado_em: now_(), atualizado_em: now_()};
    appendObjects_(TABLES.BASKETS, [record]);
  }
  return {basket: publicBasket_(record)};
}

function archiveBasket_(basketId) {
  var record = findRecord_(TABLES.BASKETS, 'cesta_id', assertId_(basketId, 'Cesta')); assert_(record, 'Cesta não encontrada.');
  record.ativo = false; record.atualizado_em = now_(); writeRecords_(TABLES.BASKETS, [record]);
  return {cesta_id: String(record.cesta_id), archived: true};
}

/** Adiciona os itens da cesta à lista. options: {descontar_estoque (padrão true), incluir_opcionais (padrão true)}. */
function addBasketToList_(basketId, options) {
  options = options || {};
  var discount = options.descontar_estoque !== false, optional = options.incluir_opcionais !== false;
  var record = findRecord_(TABLES.BASKETS, 'cesta_id', assertId_(basketId, 'Cesta')); assert_(record && truthy_(record.ativo), 'Cesta não encontrada.');
  var basket = publicBasket_(record), products = productIndexById_(), list = readTable_(TABLES.LIST, {skipIncomplete: true}), categories = categoryMap_();
  var uow = createUnitOfWork_(), touched = [], skipped = [];
  basket.itens.forEach(function (item) {
    var product = products[item.produto_id];
    if (!product || !truthy_(product.ativo)) { skipped.push({produto_id: item.produto_id, motivo: 'arquivado'}); return; }
    if (!item.obrigatorio && !optional) { skipped.push({produto_id: item.produto_id, produto: product.produto, motivo: 'opcional'}); return; }
    // Cesta em unidade de compra (ex.: 2 bandejas); o estoque em casa (ex.: 40 ovos) é descontado já convertido.
    var quantity = discount ? toPurchaseQuantity_(product, toStockQuantity_(product, item.quantidade) - Math.max(0, stockNum_(product.estoque_atual))) : item.quantidade;
    if (quantity <= 0) { skipped.push({produto_id: item.produto_id, produto: product.produto, motivo: 'já tem em casa'}); return; }
    var pending = list.filter(function (entry) { return String(entry.produto_id) === item.produto_id && upper_(entry.status) === LIST_STATUS.PENDING; })[0];
    if (pending) {
      applyListReasons_(pending, listReasons_(pending).concat('CESTA')); pending.quantidade = Math.max(qty_(pending.quantidade, 1), quantity);
      if (listReasons_(pending).indexOf('MANUAL') < 0) pending.observacao = 'Cesta: ' + basket.nome;
      uow.update(TABLES.LIST, pending); touched.push({item: pending, product: product});
    } else {
      var created = applyListReasons_({lista_id: uid_('LST'), produto_id: item.produto_id, quantidade: quantity, status: LIST_STATUS.PENDING, data_adicao: now_(), prioridade: 'NORMAL'}, ['CESTA']);
      created.observacao = 'Cesta: ' + basket.nome; uow.append(TABLES.LIST, [created]); touched.push({item: created, product: product});
    }
  });
  uow.commit();
  return {cesta: basket.nome, adicionados: touched.length, pulados: skipped, list: touched.map(function (entry) { return decorateListItem_(entry.item, entry.product, categories); })};
}
