/**
 * Pipeline de importação (backend). Fontes BARCODE, OCR, NFCE e MANUAL convergem para ParsedPurchase no
 * frontend; aqui só existem rascunho (auditoria), cancelamento e confirmação em batch APÓS a revisão.
 * Nenhuma imagem é recebida ou armazenada: apenas texto extraído e metadados.
 */

var IMPORT_TYPE_ALIASES_ = {CUPOM_OCR: 'OCR', NFCE_QR: 'NFCE'};

function normalizeImportType_(value) {
  var type = upper_(value); type = IMPORT_TYPE_ALIASES_[type] || type;
  assert_(['BARCODE','OCR','NFCE','MANUAL'].indexOf(type) >= 0, 'Tipo de importação inválido.');
  return type;
}

/** Mesmo algoritmo de normalizeProductText() do frontend (Scripts_ImportCore). */
function normalizeProductText_(value) {
  return normalizeName_(value)
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|g|gr|mg|l|lt|ml|un|und|unid|pct|pc|cx|dz)\b/g, ' ')
    .replace(/\b(?:trad|tradicional|produto|item)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function recordBarcodeScan_(payload) {
  payload = payload || {};
  var code = normalizeBarcode_(payload.barcode); assert_(code, 'Código não informado.');
  var associated = text_(payload.produto_id);
  var record = {importacao_id: uid_('IMP'), tipo: 'BARCODE', status: associated ? 'IMPORTADO' : 'REVISAO', data_inicio: now_(), data_fim: associated ? now_() : '', estabelecimento: '', cnpj: '', texto_raw: code, itens_detectados: 1, itens_associados: associated ? 1 : 0, sessao_compra_id: '', erro: '', criado_em: now_(), origem: text_(payload.barcode_type) || 'SCANNER'};
  appendLog_(TABLES.IMPORTS, [record]);
  return publicObject_(record);
}

function saveImportDraft_(payload) {
  payload = payload || {};
  var type = normalizeImportType_(payload.tipo), status = IMPORT_STATUS.indexOf(upper_(payload.status)) >= 0 ? upper_(payload.status) : 'REVISAO';
  var record = {importacao_id: uid_('IMP'), tipo: type, status: status, data_inicio: now_(), data_fim: ['ERRO','CANCELADO'].indexOf(status) >= 0 ? now_() : '', estabelecimento: text_(payload.estabelecimento).slice(0, 200), cnpj: text_(payload.cnpj).slice(0, 20), texto_raw: text_(payload.texto_raw).slice(0, 45000), itens_detectados: Math.max(0, integer_(payload.itens_detectados, 0)), itens_associados: 0, sessao_compra_id: '', erro: text_(payload.erro).slice(0, 1000), criado_em: now_(), origem: text_(payload.origem).slice(0, 500), chave_acesso: normalizeNfceKey_(payload.chave)};
  appendLog_(TABLES.IMPORTS, [record]);
  return publicObject_(record);
}

function cancelImport_(importId) {
  importId = assertId_(importId, 'Importação');
  var current = findRowById_(TABLES.IMPORTS, 'importacao_id', importId); assert_(current, 'Importação não encontrada.');
  if (upper_(current.status) === 'CANCELADO') return publicImport_(current);
  assert_(['REVISAO','PROCESSANDO'].indexOf(upper_(current.status)) >= 0, 'Apenas importações pendentes podem ser canceladas.');
  current.status = 'CANCELADO'; current.data_fim = now_();
  writeSingleRecord_(TABLES.IMPORTS, current);
  return publicImport_(current);
}

function completeBarcodeImport_(importId, productId) {
  importId = assertId_(importId, 'Importação'); productId = assertId_(productId, 'Produto');
  var current = findRowById_(TABLES.IMPORTS, 'importacao_id', importId), product = findRecord_(TABLES.PRODUCTS, 'produto_id', productId);
  assert_(current && normalizeImportType_(current.tipo) === 'BARCODE', 'Leitura de código não encontrada.');
  assert_(product && truthy_(product.ativo), 'Produto associado não encontrado.');
  if (upper_(current.status) === 'IMPORTADO') return publicImport_(current);
  assert_(upper_(current.status) === 'REVISAO', 'Leitura de código não está pendente.');
  current.status = 'IMPORTADO'; current.data_fim = now_(); current.itens_associados = 1; current.erro = '';
  writeSingleRecord_(TABLES.IMPORTS, current);
  return publicImport_(current);
}

function publicAlias_(alias) { return {alias_id: String(alias.alias_id), produto_id: String(alias.produto_id), texto_normalizado: text_(alias.texto_normalizado), vezes_utilizado: integer_(alias.vezes_utilizado, 0), mercado_key: text_(alias.mercado_key)}; }

function publicImport_(record) { var copy = publicObject_(record); delete copy._headers; delete copy.texto_raw; return copy; }

/** Dados para matching local, carregados somente quando uma importação começa (não no startup). */
function importReferenceData_() {
  return {
    products: readTable_(TABLES.PRODUCTS, {skipIncomplete: true}).filter(function (product) { return truthy_(product.ativo); }).map(function (product) { return {produto_id: String(product.produto_id), produto: product.produto, marca: text_(product.marca)}; }),
    barcodes: barcodeIndex_(),
    aliases: readTable_(TABLES.ALIASES, {skipIncomplete: true}).map(publicAlias_)
  };
}

/** Valida e normaliza o payload FORA do lock. */
function validateImportedPurchase_(payload) {
  payload = payload || {};
  assert_(Array.isArray(payload.items), 'Itens da importação inválidos.');
  assert_(payload.items.length <= 300, 'Importação com itens demais (máximo 300).');
  var items = payload.items.filter(function (item) { return !truthy_(item.ignorar); }).map(function (item) {
    var quantity = number_(item.quantity != null ? item.quantity : item.quantidade, 1), unit = number_(item.unit_price != null ? item.unit_price : item.preco_unitario, 0), total = number_(item.total_price != null ? item.total_price : item.valor_total, 0);
    assert_(quantity > 0 && quantity < 10000, 'Quantidade inválida em "' + text_(item.description) + '".');
    assert_(unit >= 0 && total >= 0, 'Preço inválido em "' + text_(item.description) + '".');
    return {produto_id: text_(item.produto_id || item.product_id), quantidade: quantity, preco_unitario: unit, valor_total: total, description: text_(item.description || item.raw_text).slice(0, 300), conteudo_embalagem: number_(item.conteudo_embalagem, 0) || '', unidade_comparacao: text_(item.unidade_comparacao), barcode: normalizeBarcode_(item.barcode), quantidade_estoque: qty_(item.quantidade_estoque, 0) || '', acao: IMPORT_ITEM_ACTIONS_.indexOf(upper_(item.acao)) >= 0 ? upper_(item.acao) : 'ALL', remember_alias: item.remember_alias !== false, confidence: Math.max(0, Math.min(1, number_(item.confidence_match != null ? item.confidence_match : item.confidence, 1))), observacao: 'Importado'};
  });
  assert_(items.length, 'Nenhum item selecionado para importar.');
  items.forEach(function (item) { assert_(item.produto_id, 'Associe um produto a "' + item.description + '" ou marque como ignorado.'); });
  var date = text_(payload.data) ? inputDate_(payload.data) : now_();
  assert_(date, 'Data da compra inválida.');
  return {importId: text_(payload.importacao_id), type: normalizeImportType_(payload.tipo || 'MANUAL'), items: items, date: date, marketId: text_(payload.mercado_id), establishment: text_(payload.estabelecimento).slice(0, 200), cnpj: text_(payload.cnpj).slice(0, 20), total: number_(payload.total, 0), rawText: text_(payload.texto_raw).slice(0, 45000), sessionId: text_(payload.sessao_compra_id), chave: normalizeNfceKey_(payload.chave), allowDuplicate: truthy_(payload.permitir_duplicada)};
}

/** Chave do mercado para aliases por mercado: CNPJ do cupom (preferido) ou mercado cadastrado. Mesma regra de marketKeyOf() no frontend. */
function importMarketKey_(cnpj, marketId) {
  var digits = text_(cnpj).replace(/\D/g, '');
  return digits.length === 14 ? 'CNPJ:' + digits : text_(marketId) ? 'MKT:' + text_(marketId) : '';
}

/**
 * Upsert de alias em memória. Unicidade = (texto normalizado, mercado_key); '' é o alias geral.
 * A confirmação do usuário prevalece. Com mercado conhecido, grava o alias geral E o do mercado
 * (a descrição do cupom é consistente por supermercado: no mesmo mercado a associação vale 100%).
 */
function upsertAliasInMemory_(aliases, uow, productId, original, origin, confidence, marketKey) {
  var general = upsertAliasScoped_(aliases, uow, productId, original, origin, confidence, '');
  if (general && marketKey) upsertAliasScoped_(aliases, uow, productId, original, origin, 1, marketKey);
  return general;
}

function upsertAliasScoped_(aliases, uow, productId, original, origin, confidence, marketKey) {
  var normalized = normalizeProductText_(original); if (!normalized) return null;
  var alias = aliases.filter(function (item) { return text_(item.texto_normalizado) === normalized && text_(item.mercado_key) === marketKey; })[0];
  if (alias) {
    alias.produto_id = productId; alias.vezes_utilizado = integer_(alias.vezes_utilizado, 0) + 1; alias.atualizado_em = now_();
    alias.confidence = 1; if (!text_(alias.texto_original)) alias.texto_original = text_(original);
    if (alias._row) uow.update(TABLES.ALIASES, alias);
    return alias;
  }
  alias = {alias_id: uid_('ALS'), produto_id: productId, texto_original: text_(original), texto_normalizado: normalized, origem: origin, confidence: confidence == null ? 1 : confidence, vezes_utilizado: 1, criado_em: now_(), atualizado_em: now_(), mercado_key: marketKey};
  aliases.push(alias); uow.append(TABLES.ALIASES, [alias]);
  return alias;
}

/**
 * Confirmação após revisão obrigatória: estoque, compras, movimentações, aliases, sessão e importação
 * gravados em batch dentro de UM lock curto. Códigos GTIN dos itens associados são aprendidos (PRODUTO_BARCODES).
 * Com sessao_compra_id, a importação é ASSOCIADA a uma compra já finalizada: só entra no estoque o que ainda não
 * estava registrado nela (ações por item ALL/DIFF/SKIP, ver ImportReconcile.gs) e os itens novos passam a compor essa compra.
 * Retorna somente deltas.
 */
function confirmImportedPurchase_(payload) {
  var perf = perf_('confirmImportedPurchase'), input = validateImportedPurchase_(payload); perf.mark('validate');
  var result = withDocumentLock_(function () {
    var importRecord = input.importId ? findRowById_(TABLES.IMPORTS, 'importacao_id', input.importId) : null;
    if (input.importId) {
      assert_(importRecord, 'Importação não encontrada.');
      assert_(['REVISAO','PROCESSANDO'].indexOf(upper_(importRecord.status)) >= 0, 'Importação não está disponível para confirmação (status ' + importRecord.status + ').');
    }
    var existing = input.sessionId ? findRowById_(TABLES.SESSIONS, 'sessao_compra_id', input.sessionId) : null;
    if (input.sessionId) assert_(existing && upper_(existing.status) === SESSION_STATUS.FINISHED, 'A compra selecionada para associação não está finalizada.');
    if (input.chave && !existing && !input.allowDuplicate) {
      var previous = importedRecordForKey_(input.chave);
      assert_(!previous, 'NFCE_DUPLICADA: esta nota já foi importada em ' + isoDate_(previous && (previous.data_fim || previous.data_inicio)) + '. Associe à compra existente para não duplicar o estoque.');
    }
    var products = readTable_(TABLES.PRODUCTS, {skipIncomplete: true}), aliases = readTable_(TABLES.ALIASES, {skipIncomplete: true}), barcodeRecords = readTable_(TABLES.BARCODES, {skipIncomplete: true}), purchases = readTable_(TABLES.PURCHASES, {skipIncomplete: true});
    var marketId = input.marketId, marketName = input.establishment || 'Importação de cupom';
    if (existing) { marketId = text_(existing.mercado_id); marketName = text_(existing.mercado_nome) || marketName; }
    else if (input.marketId) { var market = cachedReferenceTable_(TABLES.MARKETS).filter(function (m) { return String(m.mercado_id) === input.marketId; })[0]; assert_(market && truthy_(market.ativo), 'Mercado associado não está ativo.'); marketName = market.mercado; }
    perf.mark('read');
    var reconciled = existing ? reconcileImportItems_(input.items, alreadyRegisteredByProduct_(purchases, existing.sessao_compra_id)) : {toStock: input.items, skipped: 0};
    var sessionId = existing ? String(existing.sessao_compra_id) : uid_('SES'), date = existing ? (safeDate_(existing.data_inicio) || input.date) : input.date;
    var prepared = preparePurchaseItems_(reconciled.toStock, {products: products, prices: priceHistoryIndex_(purchases), sessionId: sessionId, marketId: marketId, marketName: marketName, origin: 'IMPORT_' + input.type, date: date});
    var uow = createUnitOfWork_(), learned = 0;
    prepared.touched.forEach(function (entry) { uow.update(TABLES.PRODUCTS, entry.product); });
    uow.append(TABLES.PURCHASES, prepared.purchases); uow.append(TABLES.MOVEMENTS, prepared.movements);
    var aliasMarketKey = importMarketKey_(input.cnpj, existing ? existing.mercado_id : input.marketId), learnedTexts = [];
    input.items.forEach(function (item) { if (item.remember_alias && item.description && upsertAliasInMemory_(aliases, uow, item.produto_id, item.description, input.type, item.confidence, aliasMarketKey)) { learned++; learnedTexts.push(item.description); } });
    var learnedCodes = learnImportBarcodes_(input.items, barcodeRecords, uow);
    var session, originalSession = existing ? Object.assign({}, existing) : null, spendingAdded;
    if (existing) {
      session = existing; spendingAdded = prepared.total;
      if (prepared.purchases.length) { session.valor_total = roundMoney_(number_(session.valor_total, 0) + prepared.total); session.total_itens = integer_(session.total_itens, 0) + prepared.purchases.length; }
    } else {
      spendingAdded = roundMoney_(input.total > 0 ? input.total : prepared.total);
      session = {sessao_compra_id: sessionId, data_inicio: input.date, data_fim: now_(), mercado_id: marketId, mercado_nome: marketName, orcamento: 0, valor_total: spendingAdded, total_itens: prepared.purchases.length, status: SESSION_STATUS.FINISHED};
      uow.append(TABLES.SESSIONS, [session]);
    }
    var newImport = null, originalImport = importRecord ? Object.assign({}, importRecord) : null;
    var summary = importSummaryJson_({mercado_key: aliasMarketKey, compra_existente: !!existing, itens: input.items.map(function (item) { return {d: item.description.slice(0, 80), p: item.produto_id, q: item.quantidade, v: item.valor_total, a: existing ? item.acao : 'ALL'}; }), aliases: learnedTexts.slice(0, 100), barcodes: learnedCodes.barcodes.map(function (code) { return code.barcode; }), ja_registrados: reconciled.skipped});
    var importFields = {status: 'IMPORTADO', data_fim: now_(), sessao_compra_id: sessionId, itens_associados: prepared.purchases.length, erro: '', chave_acesso: input.chave, resumo_json: summary};
    if (importRecord) Object.assign(importRecord, importFields, {estabelecimento: input.establishment || importRecord.estabelecimento, cnpj: input.cnpj || importRecord.cnpj, chave_acesso: input.chave || text_(importRecord.chave_acesso)});
    else { newImport = Object.assign({importacao_id: uid_('IMP'), tipo: input.type, data_inicio: now_(), estabelecimento: input.establishment, cnpj: input.cnpj, texto_raw: input.rawText, itens_detectados: payload.items.length, criado_em: now_(), origem: existing ? 'ASSOCIADA_A_COMPRA' : 'REVISAO_MANUAL'}, importFields); uow.append(TABLES.IMPORTS, [newImport]); }
    perf.mark('prepare');
    try {
      uow.commit();
      if (importRecord) writeSingleRecord_(TABLES.IMPORTS, importRecord);
      if (existing && prepared.purchases.length) writeSingleRecord_(TABLES.SESSIONS, session);
    } catch (error) {
      if (importRecord) try { writeSingleRecord_(TABLES.IMPORTS, Object.assign(importRecord, originalImport)); } catch (rollbackError) { console.error(rollbackError.message); }
      if (existing) try { writeSingleRecord_(TABLES.SESSIONS, Object.assign(existing, originalSession)); } catch (rollbackError) { console.error(rollbackError.message); }
      throw new Error('A importação foi revertida. ' + error.message);
    }
    perf.mark('write');
    var listDeltas = prepared.touched.map(function (entry) { return publicListDelta_(syncSmartListForProduct_(entry.product, entry.before, true), entry.product); });
    perf.mark('syncSmartList');
    var categories = categoryMap_(), publicSession = publicObject_(session); delete publicSession._headers;
    return {
      importacao_id: importRecord ? String(importRecord.importacao_id) : String(newImport.importacao_id), sessao_compra_id: sessionId, compra_existente: !!existing,
      valor_total: roundMoney_(session.valor_total), valor_adicionado: roundMoney_(spendingAdded), total_itens: prepared.purchases.length, itens_ja_registrados: reconciled.skipped,
      mercado: marketName, contexto: prepared.purchases.length ? safeContext_(function () { return purchaseContext_(sessionId, roundMoney_(session.valor_total), purchases.filter(function (p) { return String(p.sessao_compra_id) === sessionId; }).concat(prepared.purchases), productIndexById_(products)); }) : null, aliases_salvos: learned, barcodes_aprendidos: learnedCodes.barcodes.length, barcodes_conflito: learnedCodes.conflicts,
      delta: {barcodes: learnedCodes.barcodes, products: prepared.touched.map(function (entry) { return decorateProduct_(entry.product, categories); }), list: listDeltas, session: publicSession, spending_added: roundMoney_(spendingAdded), aliases: aliases.filter(function (alias) { return alias.produto_id; }).map(publicAlias_)}
    };
  }, 30000, perf);
  markStatsDirty_();
  result.perf = perf.done();
  return result;
}

/** Resumo da importação em JSON válido e limitado (célula do Sheets tem limite de 50 mil caracteres). */
function importSummaryJson_(summary) {
  var json = JSON.stringify(summary);
  while (json.length > 40000 && summary.itens.length > 10) { summary.itens = summary.itens.slice(0, Math.floor(summary.itens.length / 2)); summary.truncado = true; json = JSON.stringify(summary); }
  return json;
}

/** Histórico de importações (sem leituras de BARCODE avulsas): mais recentes primeiro. */
function importHistory_(limit) {
  limit = Math.max(1, Math.min(100, integer_(limit, 30)));
  return readTable_(TABLES.IMPORTS, {skipIncomplete: true}).filter(function (record) { return normalizeImportTypeSafe_(record.tipo) !== 'BARCODE'; })
    .sort(function (a, b) { return (safeDate_(b.data_inicio) || 0) - (safeDate_(a.data_inicio) || 0); }).slice(0, limit).map(function (record) {
      var summary = parseImportSummary_(record.resumo_json);
      return {importacao_id: String(record.importacao_id), tipo: normalizeImportTypeSafe_(record.tipo), status: upper_(record.status), data: isoDateTime_(record.data_fim || record.data_inicio), estabelecimento: text_(record.estabelecimento), itens_detectados: integer_(record.itens_detectados, 0), itens_associados: integer_(record.itens_associados, 0), sessao_compra_id: text_(record.sessao_compra_id), erro: text_(record.erro).slice(0, 200), aliases: summary ? summary.aliases.length : null, barcodes: summary ? summary.barcodes.length : null, ignorados: summary ? Math.max(0, integer_(record.itens_detectados, 0) - summary.itens.length) : null, ja_registrados: summary ? integer_(summary.ja_registrados, 0) : null, compra_existente: summary ? !!summary.compra_existente : false};
    });
}

function importDetails_(importId) {
  var record = findRowById_(TABLES.IMPORTS, 'importacao_id', assertId_(importId, 'Importação')); assert_(record, 'Importação não encontrada.');
  var summary = parseImportSummary_(record.resumo_json), products = productIndexById_(), session = text_(record.sessao_compra_id) ? findRecord_(TABLES.SESSIONS, 'sessao_compra_id', record.sessao_compra_id) : null;
  return {
    importacao: publicImport_(record), texto_original: String(record.texto_raw || '').slice(0, 4000),
    itens: summary ? summary.itens.map(function (item) { return {descricao: item.d, produto: products[item.p] ? products[item.p].produto : 'Produto arquivado', produto_id: item.p, quantidade: item.q, valor: item.v, acao: item.a}; }) : [],
    aliases_criados: summary ? summary.aliases : [], codigos_aprendidos: summary ? summary.barcodes : [], ja_registrados: summary ? integer_(summary.ja_registrados, 0) : 0, compra_existente: summary ? !!summary.compra_existente : false, truncado: summary ? !!summary.truncado : false,
    compra: session ? {sessao_compra_id: String(session.sessao_compra_id), mercado: session.mercado_nome, valor_total: number_(session.valor_total, 0), total_itens: integer_(session.total_itens, 0), data: isoDateTime_(session.data_fim || session.data_inicio)} : null,
    resumo_disponivel: !!summary
  };
}

function parseImportSummary_(json) { try { var value = JSON.parse(text_(json) || 'null'); return value && Array.isArray(value.itens) ? value : null; } catch (error) { return null; } }
function normalizeImportTypeSafe_(value) { try { return normalizeImportType_(value); } catch (error) { return upper_(value); } }
