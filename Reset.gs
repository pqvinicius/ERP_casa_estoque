/**
 * REDEFINIR PREDEFINIÇÕES: restaura somente as chaves de preferência (PREFERENCE_KEYS) aos defaults.
 * Produtos, categorias, mercados, estoque, compras, histórico e chaves de sistema permanecem.
 */
function resetPreferencesToDefaults_() {
  var started = Date.now();
  return withDocumentLock_(function () {
    var defaults = getDefaultConfig_(), payload = {};
    PREFERENCE_KEYS.forEach(function (key) { payload[key] = defaults[key]; });
    var config = upsertConfigBatch_(payload, true);
    recordAppEvent_('PREFERENCES_RESET', true, Date.now() - started);
    return {success: true, config: config, appVersion: APP.VERSION, schemaVersion: APP.SCHEMA_VERSION};
  });
}

/**
 * REDEFINIR TUDO. Preserva: abas, cabeçalhos, categorias REAIS (readTable_), APP_VERSION e SCHEMA_VERSION.
 * Apaga dados de todas as demais abas com clearContent em faixa (sem deleteRow), reescreve CONFIG com defaults,
 * invalida caches e valida o resultado; qualquer divergência restaura os snapshots.
 */
function resetAllDataPreserveCategories_(payload) {
  payload = payload || {};
  assert_(text_(payload.confirmationText) === 'REDEFINIR', 'Confirmação inválida. Digite REDEFINIR.');
  var started = Date.now();
  return withDocumentLock_(function () {
    assertResetStructure_();
    var categories = readTable_(TABLES.CATEGORIES, {skipIncomplete: true}).map(function (record) {
      var clean = {}; SCHEMAS.CATEGORIAS.forEach(function (header) { clean[header] = record[header]; }); return clean;
    });
    var signature = JSON.stringify(categories.map(publicObject_)), names = resettableSheetNames_(), snapshots = {};
    names.concat([TABLES.CATEGORIES]).forEach(function (name) { var snapshot = snapshotSheetData_(name); if (snapshot) snapshots[name] = snapshot; });
    try {
      names.concat([TABLES.CATEGORIES]).forEach(clearSheetData_);
      if (categories.length) writeBlock_(sheet_(TABLES.CATEGORIES), 2, categories.map(function (record) { return rowFromObject_(tableHeaders_(TABLES.CATEGORIES), record); }), tableHeaders_(TABLES.CATEGORIES).length);
      invalidateTableMemo_(TABLES.CATEGORIES);
      appendObjects_(TABLES.CONFIG, defaultConfigRecords_());
      applyValidations_();
      invalidateAllCaches_();
      SpreadsheetApp.flush(); resetRepositoryMemo_();
      assert_(signature === JSON.stringify(readTable_(TABLES.CATEGORIES, {skipIncomplete: true}).map(function (record) {
        var clean = {}; SCHEMAS.CATEGORIAS.forEach(function (header) { clean[header] = record[header]; }); return publicObject_(clean);
      })), 'As categorias reais foram alteradas durante o reset.');
      var health = healthCheckAfterFullReset_(categories.length);
      assert_(health.ok, health.problemas.join('; '));
      recordAppEvent_('FULL_RESET', true, Date.now() - started);
      return {success: true, config: publicConfigMap_(), categories: readTable_(TABLES.CATEGORIES, {skipIncomplete: true}).filter(function (category) { return truthy_(category.ativo); }).sort(function (a, b) { return number_(a.ordem) - number_(b.ordem); }).map(publicObject_), appVersion: APP.VERSION, schemaVersion: APP.SCHEMA_VERSION, health: health, duration_ms: Date.now() - started};
    } catch (error) {
      Object.keys(snapshots).forEach(function (name) { try { restoreSheetSnapshot_(snapshots[name]); } catch (rollbackError) { console.error('Rollback do reset falhou em ' + name + ': ' + rollbackError.message); } });
      invalidateAllCaches_();
      recordAppEvent_('FULL_RESET', false, Date.now() - started);
      throw new Error('O reset total foi revertido. ' + error.message);
    }
  }, 60000);
}

function defaultConfigRecords_() {
  return defaultConfigRows_().map(function (row) { return {chave: row[0], valor: row[1], descricao: row[2]}; });
}

function publicConfigMap_() {
  var result = {}; readTable_(TABLES.CONFIG, {skipIncomplete: true}).forEach(function (row) { var key = text_(row.chave); if (!(key in result)) result[key] = serializeValue_(row.valor); }); return result;
}

function resettableSheetNames_() {
  var names = [TABLES.PRODUCTS, TABLES.MARKETS, TABLES.LIST, TABLES.PURCHASES, TABLES.SESSIONS, TABLES.MOVEMENTS, TABLES.ALIASES, TABLES.IMPORTS, TABLES.BARCODES, TABLES.WASTE, TABLES.BASKETS, TABLES.CONFIG];
  AGGREGATE_SHEETS.forEach(function (name) { if (name !== 'APP_LOGS' && spreadsheet_().getSheetByName(name)) names.push(name); });
  return names;
}

function invalidateAllCaches_() {
  invalidateReferenceCache_();
  try {
    var cache = CacheService.getScriptCache(), key = spreadsheetKey_();
    cache.removeAll(['SMART_SYNC_' + APP.VERSION + '_' + key + '_' + isoDate_(now_())]);
    markStatsDirty_();
  } catch (error) { console.warn('Cache não invalidado: ' + error.message); }
}

function assertResetStructure_() {
  var ss = spreadsheet_();
  Object.keys(SCHEMAS).forEach(function (name) {
    var sh = ss.getSheetByName(name); assert_(sh, 'Aba ausente: ' + name + '. Execute migrateToLatestVersion().');
    var headers = tableHeaders_(name);
    SCHEMAS[name].forEach(function (header) { assert_(headers.indexOf(header) >= 0, name + ': coluna ausente ' + header + '. Execute migrateToLatestVersion().'); });
  });
}

/** Critérios do reset: categorias preservadas, tabelas de dados vazias, CONFIG default, versões atuais, zero órfãos. */
function healthCheckAfterFullReset_(expectedCategories) {
  var general = healthCheck_(), problems = general.problemas.slice(), counts = general.contagens;
  ['produtos','mercados','compras','sessoes','movimentacoes','aliases','importacoes','lista','barcodes'].forEach(function (key) { if (counts[key]) problems.push(key + ' deveria estar vazia, mas contém ' + counts[key] + ' registro(s).'); });
  if (counts.categorias !== expectedCategories) problems.push('A quantidade de categorias foi alterada (' + expectedCategories + ' → ' + counts.categorias + ').');
  if (counts.orfaos) problems.push('Existem ' + counts.orfaos + ' referências órfãs.');
  var actual = publicConfigMap_(), defaults = getDefaultConfig_();
  Object.keys(defaults).forEach(function (key) { if (String(actual[key]) !== String(defaults[key])) problems.push('Configuração divergente após reset: ' + key); });
  return {ok: !problems.length, contagens: counts, categorias: counts.categorias, produtos: counts.produtos, mercados: counts.mercados, compras: counts.compras, sessoes: counts.sessoes, movimentacoes: counts.movimentacoes, aliases: counts.aliases, importacoes: counts.importacoes, lista: counts.lista, orfaos: counts.orfaos, app_version: actual.APP_VERSION, schema_version: actual.SCHEMA_VERSION, problemas: problems, avisos: general.avisos};
}

function recordAppEvent_(operation, success, durationMs) {
  try {
    var sh = spreadsheet_().getSheetByName('APP_LOGS'); if (!sh || sh.getLastRow() < 1 || sh.getLastColumn() < 1) return;
    var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String), record = {timestamp: now_(), data_hora: now_(), operation: operation, operacao: operation, success: Boolean(success), sucesso: Boolean(success), duration_ms: Math.max(0, integer_(durationMs, 0)), duracao_ms: Math.max(0, integer_(durationMs, 0))};
    sh.appendRow(headers.map(function (header) { var key = normalizeName_(header).replace(/\s+/g, '_'); return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : ''; }));
  } catch (error) { console.warn('Auditoria não registrada: ' + error.message); }
}
