/** Produtos, categorias e mercados. Todas as funções *_ de mutação devem rodar dentro de withDocumentLock_. */

function upsertProduct_(payload) {
  payload = payload || {};
  var name = text_(payload.produto);
  assert_(name, 'Informe o nome do produto.');
  var categoryId = assertId_(payload.categoria_id, 'Categoria');
  var category = readTable_(TABLES.CATEGORIES, {skipIncomplete: true}).filter(function (item) { return String(item.categoria_id) === categoryId; })[0];
  assert_(category && truthy_(category.ativo), 'Selecione uma categoria ativa.');
  var stockProvided = payload.estoque_atual !== undefined && payload.estoque_atual !== null && payload.estoque_atual !== '';
  var stockFields = normalizeStockProfile_(payload), profile = stockFields._profile; delete stockFields._profile;
  var stock = roundStock_(profile, payload.estoque_atual);
  var minimum = roundStock_(profile, payload.estoque_minimo);
  var ideal = roundStock_(profile, payload.estoque_ideal);
  assert_(ideal >= minimum, 'O estoque ideal deve ser maior ou igual ao mínimo.');
  var id = text_(payload.produto_id);
  var products = readTable_(TABLES.PRODUCTS, {skipIncomplete: true});
  assert_(!products.some(function (product) {
    return String(product.produto_id) !== id && truthy_(product.ativo) && normalizeName_(product.produto) === normalizeName_(name);
  }), 'Já existe um produto ativo com esse nome.');
  var packageUnit = normalizeProductUnit_(payload.unidade_comparacao, payload.conteudo_padrao);
  if (!packageUnit.unit) { var auto = autoComparisonFromProfile_(profile); if (auto) packageUnit = {unit: auto.unit, amount: auto.amount}; }
  var barcode = normalizeBarcode_(payload.barcode);
  if (barcode) assertBarcodeAvailable_(barcode, id);
  var changes = {
    produto: name, categoria_id: categoryId, estoque_atual: stock, estoque_minimo: minimum, estoque_ideal: ideal,
    favorito: truthy_(payload.favorito), ativo: true,
    lista_auto: payload.lista_auto !== false && ['false','0'].indexOf(String(payload.lista_auto).toLowerCase()) < 0,
    unidade_padrao: text_(payload.unidade_padrao) || 'unidade', observacao: text_(payload.observacao),
    recorrente: truthy_(payload.recorrente), intervalo_dias: truthy_(payload.recorrente) ? Math.max(1, integer_(payload.intervalo_dias, 30)) : '',
    marca: text_(payload.marca), descricao_embalagem: text_(payload.descricao_embalagem),
    unidade_comparacao: packageUnit.unit, conteudo_padrao: packageUnit.amount, local_estoque: text_(payload.local_estoque).slice(0, 40), atualizado_em: now_(),
    tipo_estoque: stockFields.tipo_estoque, unidade_estoque: stockFields.unidade_estoque, unidade_compra: stockFields.unidade_compra, fator_conversao: stockFields.fator_conversao, passo_estoque: stockFields.passo_estoque, decimais_estoque: stockFields.decimais_estoque
  };
  var product, previousStock;
  if (id) {
    product = products.filter(function (item) { return String(item.produto_id) === id; })[0];
    assert_(product, 'Produto não encontrado.');
    assertProductVersion_(product, payload);
    previousStock = stockNum_(product.estoque_atual);
    if (!stockProvided) { stock = previousStock; changes.estoque_atual = previousStock; }
    changes.versao = integer_(product.versao, 0) + 1;
    Object.keys(changes).forEach(function (key) { product[key] = changes[key]; });
    writeRecords_(TABLES.PRODUCTS, [product]);
    if (previousStock !== stock) appendLog_(TABLES.MOVEMENTS, [movementRecord_(id, stock > previousStock ? 'ENTRADA' : 'SAIDA', Math.abs(stock - previousStock), previousStock, stock, 'EDICAO_PRODUTO', '', text_(payload.observacao))]);
  } else {
    id = uid_('PRD'); previousStock = 0;
    product = changes; product.produto_id = id; product.criado_em = now_(); product.versao = 1;
    product.ultima_compra = ''; product.ultimo_preco = ''; product.preco_medio = ''; product.ultimo_preco_unidade = '';
    appendObjects_(TABLES.PRODUCTS, [product]);
    if (stock) appendLog_(TABLES.MOVEMENTS, [movementRecord_(id, 'ENTRADA', stock, 0, stock, 'CADASTRO', '', 'Estoque inicial')]);
  }
  if (barcode) ensureProductBarcode_(id, barcode, payload.barcode_type);
  var listMutation = syncSmartListForProduct_(product, previousStock, true);
  return {product: decorateProduct_(product, categoryMap_()), lista_delta: publicListDelta_(listMutation, product), barcodes: barcodesForProduct_(id)};
}

/**
 * Concorrência otimista (v4.2) para ESCRITAS ABSOLUTAS do produto (editar/arquivar).
 * `versao` só muda nessas escritas — ajustes de estoque por delta são comutativos e não geram conflito.
 * Cliente envia expected_version; divergência → erro com prefixo CONFLITO_VERSAO (sem gravar). force=true sobrescreve.
 */
function assertProductVersion_(product, payload) {
  if (payload.expected_version === undefined || payload.expected_version === null || payload.expected_version === '' || truthy_(payload.force)) return;
  var current = integer_(product.versao, 0), expected = integer_(payload.expected_version, -1);
  if (current !== expected) throw new Error('CONFLITO_VERSAO: ' + product.produto + ' foi alterado em outro aparelho (versão ' + current + ', você editou a ' + expected + ').');
}

function getProduct_(productId) {
  var product = findRecord_(TABLES.PRODUCTS, 'produto_id', assertId_(productId, 'Produto')); assert_(product, 'Produto não encontrado.');
  return decorateProduct_(product, categoryMap_());
}

/** Natureza a partir da origem: compra/importação → COMPRA; edição → CORRECAO; − e Zerou → CONSUMO; descarte → PERDA; resto → AJUSTE. */
function movementNature_(origin, type) {
  origin = upper_(origin);
  if (origin === 'COMPRA' || origin === 'COMPRA_RAPIDA' || origin.indexOf('IMPORT_') === 0) return 'COMPRA';
  if (origin === 'EDICAO_PRODUTO' || origin === 'DESFAZER') return 'CORRECAO';
  if (origin === 'DESCARTE') return 'PERDA';
  if (origin === 'ZEROU' || origin === 'CONSUMO' || (origin === 'AJUSTE_APP' && upper_(type) === 'SAIDA')) return 'CONSUMO';
  return 'AJUSTE';
}

function movementRecord_(productId, type, quantity, before, after, origin, referenceId, note) {
  return {movimentacao_id: uid_('MOV'), data_hora: now_(), produto_id: productId, tipo: type, quantidade: quantity, estoque_antes: before, estoque_depois: after, origem: origin, referencia_id: referenceId || '', observacao: note || '', natureza: movementNature_(origin, type)};
}

function appendMovement_(productId, type, quantity, before, after, origin, referenceId, note) {
  appendLog_(TABLES.MOVEMENTS, [movementRecord_(productId, type, quantity, before, after, origin, referenceId, note)]);
}

function setProductArchived_(productId, archived) {
  productId = assertId_(productId, 'Produto');
  var products = readTable_(TABLES.PRODUCTS, {skipIncomplete: true});
  var product = products.filter(function (item) { return String(item.produto_id) === productId; })[0];
  assert_(product, 'Produto não encontrado.');
  if (!archived) assert_(!products.some(function (item) {
    return String(item.produto_id) !== productId && truthy_(item.ativo) && normalizeName_(item.produto) === normalizeName_(product.produto);
  }), 'Já existe um produto ativo com esse nome.');
  product.ativo = !archived; product.atualizado_em = now_(); product.versao = integer_(product.versao, 0) + 1;
  writeRecords_(TABLES.PRODUCTS, [product]);
  var removed = archived ? removePendingForProduct_(productId) : [];
  var listMutation = archived ? {action: 'NONE', item: null} : syncSmartListForProduct_(product, null, true);
  return {produto_id: productId, ativo: !archived, product: archived ? null : decorateProduct_(product, categoryMap_()), removed_list_ids: removed, lista_delta: publicListDelta_(listMutation, product)};
}

function decorateProduct_(product, categories) {
  var copy = publicObject_(product), cat = categories[String(product.categoria_id)];
  copy.produto_id = String(product.produto_id);
  copy.categoria = cat ? cat.categoria : 'Outros'; copy.categoria_icone = cat && cat.icone ? cat.icone : 'category';
  copy.estoque_atual = stockNum_(product.estoque_atual); copy.estoque_minimo = stockNum_(product.estoque_minimo); copy.estoque_ideal = stockNum_(product.estoque_ideal);
  Object.assign(copy, publicStockProfile_(product));
  copy.ultimo_preco = number_(product.ultimo_preco); copy.preco_medio = number_(product.preco_medio);
  copy.favorito = truthy_(product.favorito); copy.lista_auto = truthy_(product.lista_auto); copy.recorrente = truthy_(product.recorrente); copy.ativo = truthy_(product.ativo);
  copy.stock_status = stockStatus_(copy.estoque_atual, copy.estoque_minimo, copy.estoque_ideal, copy.passo_estoque);
  copy.local_estoque = text_(product.local_estoque); copy.versao = integer_(product.versao, 0);
  copy.unidade_comparacao = text_(product.unidade_comparacao); copy.conteudo_padrao = number_(product.conteudo_padrao, 0) || '';
  copy.ultimo_preco_unidade = number_(product.ultimo_preco_unidade, 0) || '';
  return copy;
}

function decorateListItem_(item, product, categories) {
  var copy = publicObject_(item), cat = product ? categories[String(product.categoria_id)] : null;
  copy.produto = product ? product.produto : 'Produto arquivado'; copy.categoria = cat ? cat.categoria : 'Outros';
  copy.categoria_id = product ? product.categoria_id : ''; copy.ultimo_preco = product ? number_(product.ultimo_preco) : 0;
  copy.quantidade = qty_(item.quantidade, 1) || 1;
  if (product) { var profile = stockProfile_(product); copy.unidade_compra = profile.unidade_compra; copy.quantidade_estoque = toStockQuantity_(product, copy.quantidade); copy.unidade_estoque = profile.unidade_estoque; }
  copy.valor_estimado = roundMoney_(copy.quantidade * copy.ultimo_preco);
  copy.motivos = listReasons_(item);
  return copy;
}

function publicListDelta_(mutation, product) {
  mutation = mutation || {action: 'NONE', item: null};
  return {action: mutation.action, item: mutation.item ? decorateListItem_(mutation.item, product, categoryMap_()) : null, removed_id: mutation.removed_id || ''};
}

function categoryMap_() {
  var map = {}; cachedReferenceTable_(TABLES.CATEGORIES).forEach(function (category) { map[String(category.categoria_id)] = category; }); return map;
}

/* ------------------------------ Categorias ------------------------------ */

function upsertCategory_(payload) {
  payload = payload || {}; var name = text_(payload.categoria); assert_(name, 'Informe o nome da categoria.');
  var id = text_(payload.categoria_id), all = readTable_(TABLES.CATEGORIES, {skipIncomplete: true});
  assert_(!all.some(function (c) { return String(c.categoria_id) !== id && truthy_(c.ativo) && normalizeName_(c.categoria) === normalizeName_(name); }), 'Já existe uma categoria ativa com esse nome.');
  var record;
  if (id) {
    record = all.filter(function (c) { return String(c.categoria_id) === id; })[0]; assert_(record, 'Categoria não encontrada.');
    record.categoria = name; record.icone = text_(payload.icone) || record.icone || 'category'; record.ativo = true;
    writeRecords_(TABLES.CATEGORIES, [record]);
  } else {
    record = {categoria_id: uid_('CAT'), categoria: name, icone: text_(payload.icone) || 'category', ordem: all.length + 1, ativo: true};
    appendObjects_(TABLES.CATEGORIES, [record]);
  }
  invalidateReferenceCache_(TABLES.CATEGORIES);
  return publicObject_(record);
}

function reorderCategories_(categoryIds) {
  assert_(Array.isArray(categoryIds), 'Ordem de categorias inválida.');
  var rank = {}; categoryIds.forEach(function (id, index) { rank[String(id)] = index + 1; });
  var records = readTable_(TABLES.CATEGORIES, {skipIncomplete: true}), changed = [];
  records.forEach(function (category) { var next = rank[String(category.categoria_id)]; if (next && number_(category.ordem) !== next) { category.ordem = next; changed.push(category); } });
  writeRecords_(TABLES.CATEGORIES, changed);
  invalidateReferenceCache_(TABLES.CATEGORIES);
  return records.filter(function (category) { return truthy_(category.ativo); }).sort(function (a, b) { return number_(a.ordem) - number_(b.ordem); }).map(publicObject_);
}

function setCategoryArchived_(categoryId, archived) {
  categoryId = assertId_(categoryId, 'Categoria');
  if (archived) assert_(!readTable_(TABLES.PRODUCTS, {skipIncomplete: true}).some(function (product) { return truthy_(product.ativo) && String(product.categoria_id) === categoryId; }), 'Arquive ou mova os produtos ativos desta categoria primeiro.');
  var all = readTable_(TABLES.CATEGORIES, {skipIncomplete: true}), category = all.filter(function (item) { return String(item.categoria_id) === categoryId; })[0];
  assert_(category, 'Categoria não encontrada.');
  if (!archived) assert_(!all.some(function (item) { return String(item.categoria_id) !== categoryId && truthy_(item.ativo) && normalizeName_(item.categoria) === normalizeName_(category.categoria); }), 'Já existe uma categoria ativa com esse nome.');
  category.ativo = !archived; writeRecords_(TABLES.CATEGORIES, [category]);
  invalidateReferenceCache_(TABLES.CATEGORIES);
  return publicObject_(category);
}

/* ------------------------------ Mercados ------------------------------ */

/** Escreve somente a linha do mercado e, se necessário, a linha MERCADO_PADRAO de CONFIG. */
function upsertMarket_(payload) {
  payload = payload || {}; var name = text_(payload.mercado); assert_(name, 'Informe o nome do mercado.');
  var id = text_(payload.mercado_id), all = readTable_(TABLES.MARKETS, {skipIncomplete: true});
  assert_(!all.some(function (m) { return String(m.mercado_id) !== id && normalizeName_(m.mercado) === normalizeName_(name); }), 'Já existe um mercado com esse nome, inclusive entre os arquivados.');
  var timestamp = now_(), record, original = null, uow = createUnitOfWork_();
  var changes = {mercado: name, ativo: true, favorito: truthy_(payload.favorito), observacao: text_(payload.observacao), atualizado_em: timestamp};
  if (id) {
    record = all.filter(function (m) { return String(m.mercado_id) === id; })[0]; assert_(record, 'Mercado não encontrado.');
    original = Object.assign({}, record);
    Object.keys(changes).forEach(function (key) { record[key] = changes[key]; });
    if (!record.criado_em) record.criado_em = timestamp;
    uow.update(TABLES.MARKETS, record);
  } else {
    id = uid_('MRC'); record = changes; record.mercado_id = id; record.criado_em = timestamp;
    uow.append(TABLES.MARKETS, [record]);
  }
  try { uow.commit(); } catch (error) { throw new Error('O mercado não foi salvo. ' + error.message); }
  invalidateReferenceCache_(TABLES.MARKETS);
  var currentDefault = text_(configMap_().MERCADO_PADRAO), config = null;
  try {
    if (truthy_(payload.usar_como_padrao) && currentDefault !== id) config = upsertConfigBatch_({MERCADO_PADRAO: id}, false);
    else if (!truthy_(payload.usar_como_padrao) && currentDefault === id) config = upsertConfigBatch_({MERCADO_PADRAO: ''}, false);
  } catch (error) {
    try {
      if (original) writeRecords_(TABLES.MARKETS, [original]);
      else sheet_(TABLES.MARKETS).getRange(record._row, 1, 1, tableHeaders_(TABLES.MARKETS).length).clearContent();
      invalidateReferenceCache_(TABLES.MARKETS);
    } catch (rollbackError) { console.error('Rollback de mercado falhou: ' + rollbackError.message); }
    throw new Error('O mercado não foi salvo. ' + error.message);
  }
  var saved = publicObject_(record);
  saved.favorito = truthy_(record.favorito); saved.ativo = true;
  saved.usar_como_padrao = config ? String(config.MERCADO_PADRAO) === id : currentDefault === id;
  return saved;
}

function setMarketArchived_(marketId, archived) {
  marketId = assertId_(marketId, 'Mercado');
  if (archived) assert_(!readTable_(TABLES.SESSIONS, {skipIncomplete: true}).some(function (session) { return String(session.mercado_id) === marketId && upper_(session.status) === SESSION_STATUS.OPEN; }), 'Cancele ou finalize a sessão aberta deste mercado antes de arquivá-lo.');
  var all = readTable_(TABLES.MARKETS, {skipIncomplete: true}), market = all.filter(function (item) { return String(item.mercado_id) === marketId; })[0];
  assert_(market, 'Mercado não encontrado.');
  if (!archived) assert_(!all.some(function (item) { return String(item.mercado_id) !== marketId && truthy_(item.ativo) && normalizeName_(item.mercado) === normalizeName_(market.mercado); }), 'Já existe um mercado ativo com esse nome.');
  market.ativo = !archived; market.atualizado_em = now_(); writeRecords_(TABLES.MARKETS, [market]);
  invalidateReferenceCache_(TABLES.MARKETS);
  var clearedDefault = false;
  if (archived && String(configMap_().MERCADO_PADRAO) === marketId) { upsertConfigBatch_({MERCADO_PADRAO: ''}, false); clearedDefault = true; }
  return {market: publicObject_(market), mercado_padrao_removido: clearedDefault};
}
