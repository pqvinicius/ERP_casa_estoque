/** Instalação: cria/migra abas, semeia categorias somente em planilha nova e devolve o health check. */
function setupApp() {
  withDocumentLock_(function () { ensureAppReadyUnlocked_({seed: true, force: true}); });
  return healthCheck_();
}

function readyPropertyKey_() { return 'CASA_READY_' + spreadsheetKey_(); }
function readyStamp_() { return APP.VERSION + '|' + APP.SCHEMA_VERSION; }

/** Caminho rápido: uma leitura de DocumentProperties quando a versão já foi preparada. */
function ensureAppReady_() {
  var properties = PropertiesService.getDocumentProperties();
  if (properties.getProperty(readyPropertyKey_()) === readyStamp_()) return false;
  withDocumentLock_(function () { ensureAppReadyUnlocked_({seed: true}); });
  return true;
}

function ensureAppReadyUnlocked_(options) {
  options = options || {};
  var ss = spreadsheet_(), changed = false;
  Object.keys(SCHEMAS).forEach(function (tableName) { changed = ensureSheetSchema_(ss, tableName, SCHEMAS[tableName]) || changed; });
  if (changed) resetRepositoryMemo_();
  seedDefaults_(options.seed !== false);
  var properties = PropertiesService.getDocumentProperties();
  if (changed || options.force || properties.getProperty('CASA_SCHEMA_VERSION_' + spreadsheetKey_()) !== APP.SCHEMA_VERSION) {
    Object.keys(SCHEMAS).forEach(cleanupResidualRows_);
    applySheetFormatting_(); applyValidations_();
    properties.setProperty('CASA_SCHEMA_VERSION_' + spreadsheetKey_(), APP.SCHEMA_VERSION);
  }
  var config = configMap_();
  if (String(config.APP_VERSION) !== APP.VERSION || String(config.SCHEMA_VERSION) !== APP.SCHEMA_VERSION) upsertConfigBatch_({APP_VERSION: APP.VERSION, SCHEMA_VERSION: APP.SCHEMA_VERSION}, true);
  properties.setProperty(readyPropertyKey_(), readyStamp_());
}

/**
 * Migração idempotente, sem seed:
 * - cria abas/colunas novas preservando dados;
 * - remove checkboxes/validações que geravam FALSE em linhas vazias (falsos registros);
 * - migra PRODUTOS.barcode para PRODUTO_BARCODES;
 * - completa campos novos de ALIASES_PRODUTOS;
 * - grava APP_VERSION e SCHEMA_VERSION.
 */
function migrateToLatestVersion() {
  var started = Date.now(), report = {};
  withDocumentLock_(function () {
    var ss = spreadsheet_();
    Object.keys(SCHEMAS).forEach(function (tableName) { ensureSheetSchema_(ss, tableName, SCHEMAS[tableName]); });
    resetRepositoryMemo_();
    report.residuos = Object.keys(SCHEMAS).map(cleanupResidualRows_).filter(function (item) { return item.linhas_limpas; });
    seedDefaults_(false);
    report.barcodes_migrados = migrateLegacyBarcodes_();
    report.aliases_atualizados = migrateAliases_();
    report.embalagens_detectadas = migratePackageUnits_();
    applySheetFormatting_(); applyValidations_();
    upsertConfigBatch_({APP_VERSION: APP.VERSION, SCHEMA_VERSION: APP.SCHEMA_VERSION}, true);
    var properties = PropertiesService.getDocumentProperties();
    properties.setProperty('CASA_SCHEMA_VERSION_' + spreadsheetKey_(), APP.SCHEMA_VERSION);
    properties.setProperty(readyPropertyKey_(), readyStamp_());
    invalidateReferenceCache_();
  }, 60000);
  resetRepositoryMemo_();
  var health = healthCheck_();
  health.migracao = report; health.migracao_ms = Date.now() - started;
  return health;
}

function ensureSheetSchema_(ss, tableName, requiredHeaders) {
  var sh = ss.getSheetByName(tableName), changed = false;
  if (!sh) { sh = ss.insertSheet(tableName); changed = true; }
  var width = Math.max(1, sh.getLastColumn());
  var current = sh.getRange(1, 1, 1, width).getValues()[0].map(function (value) { return text_(value); });
  while (current.length && !current[current.length - 1]) current.pop();
  if (!current.length) { sh.getRange(1, 1, 1, requiredHeaders.length).setValues([requiredHeaders]); return true; }
  var missing = requiredHeaders.filter(function (header) { return current.indexOf(header) < 0; });
  if (missing.length) { sh.getRange(1, current.length + 1, 1, missing.length).setValues([missing]); changed = true; }
  return changed;
}

/**
 * Remove a causa dos falsos registros: checkboxes aplicados a getMaxRows() gravavam FALSE em todas as linhas,
 * inflando getLastRow()/getDataRange(). Remove a validação de checkbox, limpa linhas residuais após a última
 * linha real e linhas "sujas" sem conteúdo de negócio no meio da tabela. Dados reais não são alterados.
 */
function cleanupResidualRows_(tableName) {
  var data = tableData_(tableName), sh = data.sheet, headers = data.headers, meta = TABLE_META[tableName] || {}, removed = 0, cleared = 0;
  var maxRows = sh.getMaxRows();
  if (maxRows < 2) return {tabela: tableName, linhas_limpas: 0, checkboxes_removidos: 0};
  (meta.flags || []).forEach(function (flag) {
    var column = headers.indexOf(flag) + 1; if (!column) return;
    sh.getRange(2, column, maxRows - 1, 1).clearDataValidations(); removed++;
  });
  if (data.physicalLastRow > data.lastDataRow) {
    sh.getRange(data.lastDataRow + 1, 1, data.physicalLastRow - data.lastDataRow, Math.max(1, headers.length)).clearContent();
    cleared += data.physicalLastRow - data.lastDataRow;
  }
  data.dirtyBlankRows.filter(function (row) { return row < data.lastDataRow; }).forEach(function (row) {
    sh.getRange(row, 1, 1, Math.max(1, headers.length)).clearContent(); cleared++;
  });
  invalidateTableMemo_(tableName);
  return {tabela: tableName, linhas_limpas: cleared, checkboxes_removidos: removed};
}

function seedDefaults_(allowCategorySeed) {
  var categories = readTable_(TABLES.CATEGORIES), configs = readTable_(TABLES.CONFIG);
  if (allowCategorySeed && !categories.length && !configs.length) {
    appendObjects_(TABLES.CATEGORIES, DEFAULT_CATEGORIES.map(function (row) { return {categoria_id: row[0], categoria: row[1], icone: row[2], ordem: row[3], ativo: row[4]}; }));
    invalidateReferenceCache_(TABLES.CATEGORIES);
  }
  var existing = configs.map(function (row) { return text_(row.chave); });
  var missing = DEFAULT_CONFIG.filter(function (row) { return existing.indexOf(row[0]) < 0; }).map(function (row) { return {chave: row[0], valor: row[1], descricao: row[2]}; });
  if (missing.length) { appendObjects_(TABLES.CONFIG, missing); invalidateReferenceCache_(TABLES.CONFIG); }
}

function migrateLegacyBarcodes_() {
  var existing = {}, created = [];
  readTable_(TABLES.BARCODES, {skipIncomplete: true}).forEach(function (item) { existing[normalizeBarcode_(item.barcode)] = true; });
  readTable_(TABLES.PRODUCTS, {skipIncomplete: true}).forEach(function (product) {
    var code = normalizeBarcode_(product.barcode); if (!code || existing[code]) return;
    existing[code] = true;
    created.push({barcode_id: uid_('BAR'), produto_id: product.produto_id, barcode: code, barcode_type: text_(product.barcode_type) || inferBarcodeType_(code), ativo: true, criado_em: now_(), atualizado_em: now_()});
  });
  appendObjects_(TABLES.BARCODES, created);
  return created.length;
}

/** Preenche unidade/conteúdo padrão SOMENTE de produtos vazios cujo nome/embalagem traz o tamanho (ex.: "Arroz 5kg"). */
function migratePackageUnits_() {
  var changed = [];
  readTable_(TABLES.PRODUCTS, {skipIncomplete: true}).forEach(function (product) {
    if (text_(product.unidade_comparacao)) return;
    var size = parsePackageSize_(product.descricao_embalagem) || parsePackageSize_(product.produto);
    if (!size) return;
    product.unidade_comparacao = size.unit; product.conteudo_padrao = size.amount; changed.push(product);
  });
  writeRecords_(TABLES.PRODUCTS, changed);
  return changed.length;
}

function migrateAliases_() {
  var changed = [];
  readTable_(TABLES.ALIASES, {skipIncomplete: true}).forEach(function (alias) {
    var dirty = false;
    if (alias.confidence === '' || alias.confidence == null) { alias.confidence = 1; dirty = true; }
    if (!text_(alias.texto_normalizado) && text_(alias.texto_original)) { alias.texto_normalizado = normalizeProductText_(alias.texto_original); dirty = true; }
    if (dirty) changed.push(alias);
  });
  writeRecords_(TABLES.ALIASES, changed);
  return changed.length;
}

function applySheetFormatting_() {
  Object.keys(SCHEMAS).forEach(function (tableName) {
    var sh = sheet_(tableName), width = Math.max(1, tableHeaders_(tableName).length);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#0B6E4F').setFontColor('#FFFFFF');
  });
  var dateColumns = {
    PRODUTOS: ['ultima_compra','criado_em','atualizado_em'], LISTA_COMPRAS: ['data_adicao'], COMPRAS: ['data_compra'],
    SESSOES_COMPRA: ['data_inicio','data_fim'], MOVIMENTACOES: ['data_hora'], MERCADOS: ['criado_em','atualizado_em'],
    ALIASES_PRODUTOS: ['criado_em','atualizado_em'], IMPORTACOES: ['data_inicio','data_fim','criado_em'], PRODUTO_BARCODES: ['criado_em','atualizado_em']
  };
  var textColumns = {PRODUTOS: ['barcode'], PRODUTO_BARCODES: ['barcode'], IMPORTACOES: ['texto_raw','cnpj']};
  function format(map, pattern) {
    Object.keys(map).forEach(function (tableName) {
      var headers = tableHeaders_(tableName), sh = sheet_(tableName), rows = Math.max(1, sh.getMaxRows() - 1);
      map[tableName].forEach(function (header) { var col = headers.indexOf(header) + 1; if (col) sh.getRange(2, col, rows, 1).setNumberFormat(pattern); });
    });
  }
  format(dateColumns, 'dd/mm/yyyy hh:mm'); format(textColumns, '@');
}

/** Validações de lista e número. Checkboxes NÃO são aplicados a linhas vazias (causavam falsos registros). */
function applyValidations_() {
  var lists = {
    LISTA_COMPRAS: {origem: Object.keys(LIST_ORIGIN).map(function (key) { return LIST_ORIGIN[key]; }), status: Object.keys(LIST_STATUS).map(function (key) { return LIST_STATUS[key]; }), prioridade: ['BAIXA','NORMAL','ALTA']},
    SESSOES_COMPRA: {status: Object.keys(SESSION_STATUS).map(function (key) { return SESSION_STATUS[key]; })},
    MOVIMENTACOES: {tipo: ['ENTRADA','SAIDA','AJUSTE'], natureza: MOVEMENT_NATURES.slice()},
    IMPORTACOES: {tipo: IMPORT_TYPES.slice(), status: IMPORT_STATUS.slice()}
  };
  Object.keys(lists).forEach(function (tableName) {
    var sh = sheet_(tableName), headers = tableHeaders_(tableName), height = Math.max(1, sh.getMaxRows() - 1);
    Object.keys(lists[tableName]).forEach(function (header) {
      var column = headers.indexOf(header) + 1; if (!column) return;
      sh.getRange(2, column, height, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(lists[tableName][header], true).setAllowInvalid(false).build());
    });
  });
  var nonNegative = {PRODUTOS: ['estoque_atual','estoque_minimo','estoque_ideal','intervalo_dias'], LISTA_COMPRAS: ['quantidade'], COMPRAS: ['quantidade','preco_unitario','valor_total'], SESSOES_COMPRA: ['orcamento','valor_total','total_itens']};
  var numberRule = SpreadsheetApp.newDataValidation().requireNumberGreaterThanOrEqualTo(0).setAllowInvalid(false).build();
  Object.keys(nonNegative).forEach(function (tableName) {
    var sh = sheet_(tableName), headers = tableHeaders_(tableName), height = Math.max(1, sh.getMaxRows() - 1);
    nonNegative[tableName].forEach(function (header) { var column = headers.indexOf(header) + 1; if (column) sh.getRange(2, column, height, 1).setDataValidation(numberRule); });
  });
}

function seedDemoData() {
  var result = withDocumentLock_(function () {
    ensureAppReadyUnlocked_({seed: true});
    assert_(!readTable_(TABLES.PRODUCTS, {skipIncomplete: true}).length, 'A aba PRODUTOS já contém dados. A demonstração não foi aplicada.');
    var now = now_();
    var demo = [
      ['Arroz','CAT005',1,1,3,8.49],['Feijão','CAT005',2,1,3,7.9],['Café','CAT005',1,1,3,18.9],
      ['Leite','CAT003',2,2,6,5.49],['Ovos','CAT003',1,1,2,14.9],['Banana','CAT001',0,1,3,7.5],
      ['Frango','CAT002',1,1,3,18.5],['Detergente','CAT008',2,1,3,2.79],
      ['Papel higiênico','CAT009',1,1,4,22.9],['Shampoo','CAT009',1,1,2,19.9],['Ração','CAT010',1,1,2,74.9]
    ];
    appendObjects_(TABLES.PRODUCTS, demo.map(function (row, index) { return {
      produto_id: uid_('PRD'), produto: row[0], categoria_id: row[1], estoque_atual: row[2], estoque_minimo: row[3],
      estoque_ideal: row[4], favorito: index < 5, ativo: true, lista_auto: true, ultimo_preco: row[5], preco_medio: row[5],
      unidade_padrao: 'unidade', observacao: 'Dado de demonstração', recorrente: row[0] === 'Ração', intervalo_dias: row[0] === 'Ração' ? 15 : '',
      criado_em: now, atualizado_em: now
    }; }));
    appendObjects_(TABLES.MARKETS, [
      {mercado_id: uid_('MRC'), mercado: 'Mercado Central', ativo: true, favorito: true, observacao: 'Dado de demonstração', criado_em: now, atualizado_em: now},
      {mercado_id: uid_('MRC'), mercado: 'Supermercado Bairro', ativo: true, favorito: false, observacao: 'Dado de demonstração', criado_em: now, atualizado_em: now}
    ]);
    invalidateReferenceCache_(TABLES.MARKETS);
    updateConfig_({MODO_DEMO: true});
    syncSmartList_();
    return true;
  });
  return result ? buildAppData_() : null;
}

function clearDemoData() {
  return withDocumentLock_(function () {
    assert_(truthy_(configMap_().MODO_DEMO), 'Proteção ativa: MODO_DEMO não está habilitado. Nada foi apagado.');
    var products = readTable_(TABLES.PRODUCTS, {skipIncomplete: true});
    var ids = products.filter(function (p) { return text_(p.observacao) === 'Dado de demonstração'; }).map(function (p) { return String(p.produto_id); });
    replaceTableRows_(TABLES.PRODUCTS, products.filter(function (p) { return ids.indexOf(String(p.produto_id)) < 0; }));
    [TABLES.LIST, TABLES.PURCHASES, TABLES.MOVEMENTS, TABLES.BARCODES, TABLES.ALIASES].forEach(function (table) {
      replaceTableRows_(table, readTable_(table).filter(function (row) { return ids.indexOf(String(row.produto_id)) < 0; }));
    });
    replaceTableRows_(TABLES.MARKETS, readTable_(TABLES.MARKETS).filter(function (m) { return text_(m.observacao) !== 'Dado de demonstração'; }));
    invalidateReferenceCache_(TABLES.MARKETS);
    updateConfig_({MODO_DEMO: false});
    return {removidos: ids.length, health: healthCheck_()};
  });
}

/** Health check SOMENTE LEITURA: não cria abas, não grava, não obtém lock. */
function healthCheck() {
  resetRepositoryMemo_();
  var health = healthCheck_();
  recordPerfSample_({op: 'healthCheck', total_ms: health.duracao_ms, steps: {}});
  return health;
}

function healthCheck_() {
  var started = Date.now(), ss = spreadsheet_(), problems = [], warnings = [], counts = {}, tables = {}, recordsByTable = {};
  Object.keys(SCHEMAS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) { problems.push('Aba ausente: ' + name); recordsByTable[name] = []; return; }
    var data = tableData_(name), key = (TABLE_META[name] || {}).key, seen = {}, duplicates = {};
    SCHEMAS[name].forEach(function (header) { if (data.headers.indexOf(header) < 0) problems.push(name + ': coluna ausente ' + header); });
    var records = readTable_(name);
    records.forEach(function (record) {
      var id = text_(record[key]);
      if (!id) problems.push(name + ': linha ' + record._row + ' preenchida sem ' + key + '.');
      else if (seen[id]) duplicates[id] = true; else seen[id] = true;
    });
    Object.keys(duplicates).forEach(function (id) { problems.push(name + ': ID duplicado ' + id + '.'); });
    recordsByTable[name] = records.filter(function (record) { return text_(record[key]); });
    tables[name] = {registros: recordsByTable[name].length, linhas_vazias_ignoradas: data.blankRowsInside, linhas_residuais: data.residualRows};
    if (data.residualRows > 0 || data.dirtyBlankRows.length) warnings.push(name + ': ' + (data.residualRows + data.dirtyBlankRows.length) + ' linha(s) vazia(s) com resíduo de formatação/checkbox ignorada(s). Execute migrateToLatestVersion() para limpá-las.');
  });
  var ids = function (table, field) { var map = {}; (recordsByTable[table] || []).forEach(function (row) { map[String(row[field])] = row; }); return map; };
  var productIds = ids(TABLES.PRODUCTS, 'produto_id'), categoryIds = ids(TABLES.CATEGORIES, 'categoria_id'), sessionIds = ids(TABLES.SESSIONS, 'sessao_compra_id');
  var orphans = 0;
  function orphan(message) { orphans++; problems.push(message); }
  (recordsByTable[TABLES.PRODUCTS] || []).forEach(function (p) { if (!categoryIds[String(p.categoria_id)]) orphan('Produto ' + p.produto_id + ' aponta para categoria inexistente.'); });
  [TABLES.LIST, TABLES.PURCHASES, TABLES.MOVEMENTS, TABLES.ALIASES, TABLES.BARCODES].forEach(function (table) {
    (recordsByTable[table] || []).forEach(function (row) { if (!productIds[String(row.produto_id)]) orphan(table + ': referência a produto inexistente ' + row.produto_id + '.'); });
  });
  (recordsByTable[TABLES.PURCHASES] || []).forEach(function (row) { if (text_(row.sessao_compra_id) && !sessionIds[String(row.sessao_compra_id)]) orphan('COMPRAS: referência a sessão inexistente ' + row.sessao_compra_id + '.'); });
  var activeBarcodes = {};
  (recordsByTable[TABLES.BARCODES] || []).forEach(function (row) { if (!truthy_(row.ativo)) return; var code = normalizeBarcode_(row.barcode); if (activeBarcodes[code]) problems.push('PRODUTO_BARCODES: código ativo duplicado ' + code + '.'); activeBarcodes[code] = true; });
  var openSessions = (recordsByTable[TABLES.SESSIONS] || []).filter(function (s) { return upper_(s.status) === SESSION_STATUS.OPEN; }).length;
  if (openSessions > 1) problems.push('Existe mais de uma sessão de compra ABERTA (' + openSessions + ').');
  var configKeys = {}, configValues = {};
  (recordsByTable[TABLES.CONFIG] || []).forEach(function (item) { var key = text_(item.chave); if (configKeys[key]) problems.push('CONFIG possui chave duplicada: ' + key); configKeys[key] = true; configValues[key] = item.valor; });
  Object.keys(getDefaultConfig_()).forEach(function (key) { if (!configKeys[key]) problems.push('CONFIG não possui a chave obrigatória: ' + key); });
  if (String(configValues.APP_VERSION) !== APP.VERSION) problems.push('CONFIG.APP_VERSION (' + configValues.APP_VERSION + ') não corresponde à versão ' + APP.VERSION + '. Execute migrateToLatestVersion().');
  if (String(configValues.SCHEMA_VERSION) !== APP.SCHEMA_VERSION) problems.push('CONFIG.SCHEMA_VERSION (' + configValues.SCHEMA_VERSION + ') não corresponde ao schema ' + APP.SCHEMA_VERSION + '. Execute migrateToLatestVersion().');
  var functions = publicEndpointMap_();
  Object.keys(functions).forEach(function (name) { if (!functions[name]) problems.push('Função pública ausente: ' + name); });
  var count = function (table) { return (recordsByTable[table] || []).length; };
  counts = {categorias: count(TABLES.CATEGORIES), produtos: count(TABLES.PRODUCTS), mercados: count(TABLES.MARKETS), compras: count(TABLES.PURCHASES), sessoes: count(TABLES.SESSIONS), movimentacoes: count(TABLES.MOVEMENTS), aliases: count(TABLES.ALIASES), importacoes: count(TABLES.IMPORTS), lista: count(TABLES.LIST), barcodes: count(TABLES.BARCODES), orfaos: orphans};
  return {
    ok: !problems.length, versao: APP.VERSION, schema_version: APP.SCHEMA_VERSION,
    config_app_version: serializeValue_(configValues.APP_VERSION), config_schema_version: serializeValue_(configValues.SCHEMA_VERSION),
    abas: Object.keys(SCHEMAS).filter(function (name) { return !!ss.getSheetByName(name); }),
    contagens: counts, tabelas: tables,
    produtos: counts.produtos, categorias: counts.categorias,
    itens_pendentes: (recordsByTable[TABLES.LIST] || []).filter(function (i) { return upper_(i.status) === LIST_STATUS.PENDING; }).length,
    sessoes_abertas: openSessions, funcoes: functions, problemas: problems, avisos: warnings, duracao_ms: Date.now() - started
  };
}
