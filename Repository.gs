/**
 * Camada única de acesso tabular.
 *
 * Regras:
 * - uma aba é lida no máximo uma vez por execução (memo invalidado quando o lock é obtido e após escritas);
 * - "registro" é somente uma linha com conteúdo de negócio (isMeaningfulDataRow_), nunca "qualquer linha até getLastRow()";
 * - escritas usam setValues em linhas específicas ou blocos contíguos; nada de setValue/deleteRow em loop.
 */
var TEST_SPREADSHEET_ID_ = '';
var SS_MEMO_ = null;
var SS_MEMO_KEY_ = null;
var TABLE_MEMO_ = {};
/** Tabelas somente-acréscimo sem checkboxes: append sem ler o histórico. */
var LOG_TABLES_ = ['MOVIMENTACOES','COMPRAS','SESSOES_COMPRA','IMPORTACOES'];

function spreadsheet_() {
  if (SS_MEMO_ && SS_MEMO_KEY_ === TEST_SPREADSHEET_ID_) return SS_MEMO_;
  var ss = TEST_SPREADSHEET_ID_ ? SpreadsheetApp.openById(TEST_SPREADSHEET_ID_) : SpreadsheetApp.getActiveSpreadsheet();
  assert_(ss, 'Este projeto precisa estar vinculado a uma planilha Google Sheets.');
  SS_MEMO_ = ss; SS_MEMO_KEY_ = TEST_SPREADSHEET_ID_; TABLE_MEMO_ = {};
  return ss;
}

function spreadsheetKey_() { return TEST_SPREADSHEET_ID_ || 'MAIN'; }

function resetRepositoryMemo_() { TABLE_MEMO_ = {}; }

function sheet_(tableName) {
  var sh = spreadsheet_().getSheetByName(tableName);
  assert_(sh, 'A aba ' + tableName + ' não existe. Execute migrateToLatestVersion().');
  return sh;
}

/** Valor que não representa conteúdo: vazio, espaços, FALSE isolado, data inválida. */
function isBlankCell_(value) {
  if (value == null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (typeof value === 'boolean') return value === false;
  if (value instanceof Date) return isNaN(value.getTime());
  if (typeof value === 'number') return !isFinite(value);
  return false;
}

/**
 * Definição única de linha real.
 * Ignora colunas sem cabeçalho, colunas fora do schema e colunas booleanas (flags/checkboxes).
 * options: {tableName, flags, schema, meaningfulHeaders}
 */
function isMeaningfulDataRow_(row, headers, options) {
  options = options || {};
  var meta = TABLE_META[options.tableName] || {};
  var flags = options.flags || meta.flags || [];
  var schema = options.meaningfulHeaders || options.schema || SCHEMAS[options.tableName] || null;
  for (var index = 0; index < headers.length; index++) {
    var header = text_(headers[index]);
    if (!header || flags.indexOf(header) >= 0) continue;
    if (schema && schema.indexOf(header) < 0) continue;
    if (!isBlankCell_(row[index])) return true;
  }
  return false;
}

/** Lê a aba uma única vez (getDataRange) e calcula os limites reais. */
function tableData_(tableName) {
  var memo = TABLE_MEMO_[tableName];
  if (memo && memo.ssKey === spreadsheetKey_()) return memo;
  var sh = sheet_(tableName), values = sh.getDataRange().getValues();
  var headers = (values[0] || []).map(function (header) { return text_(header); });
  var rows = [], lastDataRow = 1, blankInside = 0, dirtyBlank = [];
  for (var index = 1; index < values.length; index++) {
    var row = values[index];
    if (isMeaningfulDataRow_(row, headers, {tableName: tableName})) {
      blankInside += Math.max(0, index + 1 - lastDataRow - 1);
      rows.push({row: index + 1, values: row});
      lastDataRow = index + 1;
    } else if (row.some(function (value) { return !isBlankCell_(value) || value === false; })) {
      dirtyBlank.push(index + 1);
    }
  }
  memo = {
    ssKey: spreadsheetKey_(), name: tableName, sheet: sh, headers: headers, rows: rows,
    lastDataRow: lastDataRow, physicalLastRow: Math.max(1, values.length),
    blankRowsInside: blankInside, residualRows: Math.max(0, values.length - lastDataRow), dirtyBlankRows: dirtyBlank
  };
  TABLE_MEMO_[tableName] = memo;
  return memo;
}

function invalidateTableMemo_(tableName) { if (tableName) delete TABLE_MEMO_[tableName]; else TABLE_MEMO_ = {}; }

function objectFromRow_(headers, row, rowNumber) {
  var object = {_row: rowNumber};
  headers.forEach(function (header, index) { if (header) object[header] = row[index]; });
  return object;
}

/**
 * Leitura padrão de tabelas.
 * options.requireKey: lança erro para linha parcialmente preenchida sem chave primária.
 * options.skipIncomplete: descarta linhas sem chave primária (usado pelos fluxos de negócio).
 */
function readTable_(tableName, options) {
  options = options || {};
  var data = tableData_(tableName), key = options.keyField || (TABLE_META[tableName] || {}).key;
  var records = data.rows.map(function (entry) { return objectFromRow_(data.headers, entry.values, entry.row); });
  if (options.requireKey && key) records.forEach(function (item) { assert_(text_(item[key]), tableName + ': registro sem ' + key + ' na linha ' + item._row + '.'); });
  if (options.skipIncomplete && key) records = records.filter(function (item) { return text_(item[key]); });
  return records;
}

function tableHeaders_(tableName) { return tableData_(tableName).headers.slice(); }

function rowFromObject_(headers, object) {
  return headers.map(function (header) { return !header || object[header] == null ? '' : object[header]; });
}

function headerMap_(headers) { var map = {}; headers.forEach(function (header, index) { if (header) map[header] = index + 1; }); return map; }

/** Acrescenta objetos após a última linha REAL, em uma única escrita. */
function appendObjects_(tableName, objects) {
  if (!objects || !objects.length) return [];
  var data = tableData_(tableName), headers = data.headers, sh = data.sheet;
  var rows = objects.map(function (object) { return rowFromObject_(headers, object); });
  var start = data.lastDataRow + 1;
  writeBlock_(sh, start, rows, headers.length);
  rows.forEach(function (row, index) { data.rows.push({row: start + index, values: row}); objects[index]._row = start + index; });
  data.lastDataRow = start + rows.length - 1;
  data.physicalLastRow = Math.max(data.physicalLastRow, data.lastDataRow);
  return objects.map(function (object) { return object._row; });
}

/** setValues com expansão da aba somente quando necessário (sem getMaxRows no caminho comum). */
function writeBlock_(sh, startRow, rows, width) {
  try { sh.getRange(startRow, 1, rows.length, width).setValues(rows); }
  catch (error) {
    if (!/out of bounds|fora dos limites|coordinates|dimens/i.test(String(error.message))) throw error;
    var missing = startRow + rows.length - 1 - sh.getMaxRows();
    if (missing > 0) sh.insertRowsAfter(sh.getMaxRows(), missing + 50);
    sh.getRange(startRow, 1, rows.length, width).setValues(rows);
  }
}

/** Grava registros existentes (com _row) agrupando linhas contíguas. */
function writeRecords_(tableName, records) {
  if (!records || !records.length) return;
  var data = tableData_(tableName), headers = data.headers, sh = data.sheet;
  var sorted = records.slice().sort(function (a, b) { return a._row - b._row; }), block = [];
  function flush() {
    if (!block.length) return;
    sh.getRange(block[0]._row, 1, block.length, headers.length).setValues(block.map(function (record) { return rowFromObject_(headers, record); }));
    block = [];
  }
  sorted.forEach(function (record) {
    assert_(record._row >= 2, tableName + ': registro sem linha física para atualização.');
    if (block.length && record._row !== block[block.length - 1]._row + 1) flush();
    block.push(record);
    var entry = data.rows.filter(function (item) { return item.row === record._row; })[0];
    if (entry) entry.values = rowFromObject_(headers, record);
  });
  flush();
}

/** Substitui todas as linhas de dados (uso restrito a migrações e rotinas administrativas). */
function replaceTableRows_(tableName, records) {
  var data = tableData_(tableName), sh = data.sheet, headers = data.headers;
  var rows = (records || []).map(function (record) { return rowFromObject_(headers, record); });
  if (rows.length) writeBlock_(sh, 2, rows, headers.length);
  var oldLast = Math.max(data.physicalLastRow, data.lastDataRow);
  if (oldLast > rows.length + 1) sh.getRange(rows.length + 2, 1, oldLast - rows.length - 1, headers.length).clearContent();
  invalidateTableMemo_(tableName);
}

function updateRecord_(tableName, idField, idValue, changes) {
  var record = readTable_(tableName).filter(function (item) { return String(item[idField]) === String(idValue); })[0];
  assert_(record, 'Registro não encontrado em ' + tableName + '.');
  Object.keys(changes || {}).forEach(function (key) { record[key] = changes[key]; });
  writeRecords_(tableName, [record]);
  return record;
}

function findRecord_(tableName, idField, idValue) {
  return readTable_(tableName).filter(function (record) { return String(record[idField]) === String(idValue); })[0] || null;
}

function archiveRecord_(tableName, idField, idValue, active) {
  assertId_(idValue);
  return updateRecord_(tableName, idField, idValue, {ativo: Boolean(active)});
}

/**
 * Unidade de trabalho: agrupa appends e updates em memória e grava em batch.
 * Em caso de falha, restaura linhas atualizadas e limpa linhas acrescentadas.
 */
function createUnitOfWork_() {
  var updates = {}, appends = {}, originals = {};
  return {
    update: function (tableName, record) {
      assert_(record && record._row, 'Registro inválido para atualização em ' + tableName + '.');
      var bucket = updates[tableName] || (updates[tableName] = {});
      if (!originals[tableName]) originals[tableName] = {};
      if (!originals[tableName][record._row]) {
        var entry = tableData_(tableName).rows.filter(function (item) { return item.row === record._row; })[0];
        originals[tableName][record._row] = entry ? entry.values.slice() : null;
      }
      bucket[record._row] = record;
    },
    append: function (tableName, objects) {
      if (!objects || !objects.length) return;
      (appends[tableName] = appends[tableName] || []).push.apply(appends[tableName], objects);
    },
    commit: function () {
      var done = [];
      try {
        Object.keys(appends).forEach(function (tableName) {
          var rows = LOG_TABLES_.indexOf(tableName) >= 0 ? appendLog_(tableName, appends[tableName]) : appendObjects_(tableName, appends[tableName]);
          done.push({type: 'append', table: tableName, first: rows[0], count: rows.length});
        });
        Object.keys(updates).forEach(function (tableName) {
          var records = Object.keys(updates[tableName]).map(function (row) { return updates[tableName][row]; });
          done.push({type: 'update', table: tableName});
          writeRecords_(tableName, records);
        });
      } catch (error) {
        done.reverse().forEach(function (step) {
          try {
            var sh = sheet_(step.table), width = tableData_(step.table).headers.length;
            if (step.type === 'append' && step.count) sh.getRange(step.first, 1, step.count, width).clearContent();
            if (step.type === 'update') Object.keys(originals[step.table] || {}).forEach(function (row) {
              var values = originals[step.table][row]; if (values) sh.getRange(Number(row), 1, 1, values.length).setValues([values]);
            });
          } catch (rollbackError) { console.error('Rollback falhou em ' + step.table + ': ' + rollbackError.message); }
        });
        invalidateTableMemo_();
        throw error;
      }
    }
  };
}

/* ---------------------------- CONFIG e cache ---------------------------- */

function configMap_() {
  var map = {};
  cachedReferenceTable_(TABLES.CONFIG).forEach(function (row) { var key = text_(row.chave); if (key && !(key in map)) map[key] = row.valor; });
  return map;
}

function updateConfig_(payload) { return upsertConfigBatch_(payload, true); }

function normalizeConfigValue_(key, value) {
  var type = CONFIG_RULES[key];
  if (type === 'number') return Math.max(0, number_(value, 0));
  if (type === 'boolean') return truthy_(value);
  if (type === 'date') { value = text_(value); assert_(!value || /^\d{4}-\d{2}-\d{2}$/.test(value), 'Data inválida para ' + key + '.'); return value; }
  return text_(value);
}

/** Uma leitura de CONFIG, escrita somente das linhas alteradas e append das chaves ausentes. */
function upsertConfigBatch_(payload, allowSystemKeys) {
  payload = payload || {};
  var keys = Object.keys(payload);
  keys.forEach(function (key) {
    assert_(Object.prototype.hasOwnProperty.call(CONFIG_RULES, key), 'Configuração não permitida: ' + key);
    assert_(allowSystemKeys || PUBLIC_CONFIG_KEYS.indexOf(key) >= 0, 'Configuração protegida: ' + key);
  });
  var records = readTable_(TABLES.CONFIG), byKey = {}, changed = [], missing = [];
  records.forEach(function (record) { var key = text_(record.chave); if (key && !byKey[key]) byKey[key] = record; });
  keys.forEach(function (key) {
    var value = normalizeConfigValue_(key, payload[key]);
    if (byKey[key]) { if (String(serializeValue_(byKey[key].valor)) !== String(value)) { byKey[key].valor = value; changed.push(byKey[key]); } }
    else { byKey[key] = {chave: key, valor: value, descricao: CONFIG_DESCRIPTIONS[key] || ''}; missing.push(byKey[key]); }
  });
  if (changed.length || missing.length) {
    var uow = createUnitOfWork_();
    changed.forEach(function (record) { uow.update(TABLES.CONFIG, record); });
    uow.append(TABLES.CONFIG, missing);
    try { uow.commit(); } catch (error) { throw new Error('As configurações não foram salvas. ' + error.message); }
    invalidateReferenceCache_(TABLES.CONFIG);
  }
  var result = {}; Object.keys(byKey).forEach(function (key) { result[key] = serializeValue_(byKey[key].valor); });
  return result;
}

function referenceCacheKey_(tableName) { return 'REF_' + APP.VERSION + '_' + spreadsheetKey_() + '_' + tableName; }

/** CacheService somente para CATEGORIAS, MERCADOS e CONFIG. Estoque nunca usa cache. */
function cachedReferenceTable_(tableName) {
  var allowed = [TABLES.CATEGORIES, TABLES.MARKETS, TABLES.CONFIG];
  assert_(allowed.indexOf(tableName) >= 0, 'Cache não permitido para ' + tableName + '.');
  var cache = CacheService.getScriptCache(), key = referenceCacheKey_(tableName), cached = null;
  try { cached = cache.get(key); } catch (error) { cached = null; }
  if (cached) { try { return JSON.parse(cached); } catch (error) { cache.remove(key); } }
  var records = readTable_(tableName, {skipIncomplete: true}).map(publicObject_);
  try { cache.put(key, JSON.stringify(records), 300); } catch (error) { console.warn('Cache ignorado: ' + error.message); }
  return records;
}

function invalidateReferenceCache_(tableName) {
  var tables = tableName ? [tableName] : [TABLES.CATEGORIES, TABLES.MARKETS, TABLES.CONFIG];
  try { CacheService.getScriptCache().removeAll(tables.map(referenceCacheKey_).concat(tableName ? [] : ['ANALYTICS_' + spreadsheetKey_()])); }
  catch (error) { console.warn('Invalidação de cache falhou: ' + error.message); }
}

/* ---------------------------- snapshots / limpeza ---------------------------- */

function snapshotSheetData_(sheetName) {
  var sh = spreadsheet_().getSheetByName(sheetName); if (!sh) return null;
  var values = SCHEMAS[sheetName] ? [tableData_(sheetName).headers].concat(tableData_(sheetName).rows.map(function (entry) { return entry.values; })) : sh.getDataRange().getValues();
  return {name: sheetName, width: values[0] ? values[0].length : 1, values: values};
}

/**
 * Limpa TODAS as linhas de dados (2..maxRows), removendo também validações de checkbox
 * que mantinham FALSE em linhas vazias. Cabeçalho, formatação e a aba permanecem.
 */
function clearSheetData_(sheetName) {
  var sh = spreadsheet_().getSheetByName(sheetName); if (!sh) return false;
  var maxRows = sh.getMaxRows(), width = Math.max(1, sh.getMaxColumns());
  if (maxRows < 2) return false;
  var range = sh.getRange(2, 1, maxRows - 1, width);
  range.clearDataValidations(); range.clearContent();
  invalidateTableMemo_(sheetName);
  return true;
}

function restoreSheetSnapshot_(snapshot) {
  if (!snapshot) return;
  var sh = spreadsheet_().getSheetByName(snapshot.name); assert_(sh, 'Aba ausente durante rollback: ' + snapshot.name + '.');
  var maxRows = sh.getMaxRows();
  if (maxRows > 1) sh.getRange(2, 1, maxRows - 1, Math.max(1, sh.getMaxColumns())).clearContent();
  if (snapshot.values.length) writeBlock_(sh, 1, snapshot.values, snapshot.width);
  invalidateTableMemo_(snapshot.name);
}

/**
 * Append leve para tabelas de log crescentes (MOVIMENTACOES, COMPRAS, SESSOES_COMPRA, IMPORTACOES):
 * não lê o histórico inteiro. Usa a linha 1 como cabeçalho e getLastRow(), confiável nessas abas porque
 * elas não possuem checkboxes (e a migração remove resíduos). Deve ser chamado dentro do lock.
 */
function appendLog_(tableName, objects) {
  if (!objects || !objects.length) return [];
  var memo = TABLE_MEMO_[tableName];
  if (memo && memo.ssKey === spreadsheetKey_()) return appendObjects_(tableName, objects);
  var sh = sheet_(tableName), headers = sh.getRange('1:1').getValues()[0].map(function (value) { return text_(value); });
  while (headers.length && !headers[headers.length - 1]) headers.pop();
  var rows = objects.map(function (object) { return rowFromObject_(headers, object); }), start = sh.getLastRow() + 1;
  writeBlock_(sh, start, rows, headers.length);
  objects.forEach(function (object, index) { object._row = start + index; });
  return objects.map(function (object) { return object._row; });
}

/**
 * Localiza um registro pela chave com TextFinder na coluna-chave, sem ler a aba inteira
 * (IMPORTACOES guarda texto_raw longo). Devolve o registro com _row e _headers.
 */
function findRowById_(tableName, keyField, id) {
  var memo = TABLE_MEMO_[tableName];
  if (memo && memo.ssKey === spreadsheetKey_()) {
    var cached = readTable_(tableName).filter(function (record) { return String(record[keyField]) === String(id); })[0] || null;
    if (cached) cached._headers = memo.headers;
    return cached;
  }
  var sh = sheet_(tableName), headers = sh.getRange('1:1').getValues()[0].map(function (value) { return text_(value); });
  while (headers.length && !headers[headers.length - 1]) headers.pop();
  var column = headers.indexOf(keyField) + 1, lastRow = sh.getLastRow();
  assert_(column, tableName + ': coluna ' + keyField + ' ausente.');
  if (lastRow < 2 || !text_(id)) return null;
  var cell = sh.getRange(2, column, lastRow - 1, 1).createTextFinder(String(id)).matchEntireCell(true).matchCase(true).findNext();
  if (!cell) return null;
  var row = cell.getRow(), record = objectFromRow_(headers, sh.getRange(row, 1, 1, headers.length).getValues()[0], row);
  record._headers = headers;
  return record;
}

/** Grava um registro obtido por findRowById_ (uma escrita). */
function writeSingleRecord_(tableName, record) {
  var headers = record._headers || tableHeaders_(tableName);
  sheet_(tableName).getRange(record._row, 1, 1, headers.length).setValues([rowFromObject_(headers, record)]);
  var memo = TABLE_MEMO_[tableName];
  if (memo) { var entry = memo.rows.filter(function (item) { return item.row === record._row; })[0]; if (entry) entry.values = rowFromObject_(memo.headers, record); }
}
