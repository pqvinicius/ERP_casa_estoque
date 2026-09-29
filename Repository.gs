/** Camada única de acesso tabular. Evita getRange/setValue dentro de loops. */
var TEST_SPREADSHEET_ID_ = '';
function spreadsheet_() {
  var ss = TEST_SPREADSHEET_ID_?SpreadsheetApp.openById(TEST_SPREADSHEET_ID_):SpreadsheetApp.getActiveSpreadsheet();
  assert_(ss, 'Este projeto precisa estar vinculado a uma planilha Google Sheets.');
  return ss;
}

function sheet_(tableName) {
  var sh = spreadsheet_().getSheetByName(tableName);
  assert_(sh, 'A aba ' + tableName + ' não existe. Execute setupApp().');
  return sh;
}

function isMeaningfulDataRow_(row, headers, options) {
  options=options||{};var selected=options.meaningfulHeaders||headers,positions={};headers.forEach(function(header,index){positions[header]=index;});
  return selected.some(function(header){
    var value=row[positions[header]];if(value==null)return false;
    if(typeof value==='string')return value.trim()!=='';
    if(typeof value==='boolean')return value===true || options.countFalse===true;
    if(value instanceof Date)return !isNaN(value.getTime());
    return true;
  });
}

function readTable_(tableName, options) {
  options=options||{};
  var sh = sheet_(tableName);
  if (sh.getLastRow() < 2) return [];
  var width=Math.max(1,sh.getLastColumn()),lastRow=sh.getLastRow(),headers=sh.getRange(1,1,1,width).getValues()[0].map(String),values=sh.getRange(2,1,lastRow-1,width).getValues();
  var records=values.map(function(row, index) {
    if(!isMeaningfulDataRow_(row,headers,options))return null;
    var item = {_row:index + 2};
    headers.forEach(function(header, column) { item[header] = row[column]; });
    return item;
  }).filter(Boolean);
  if(options.requireKey){var key=assertId_(options.keyField,'Campo-chave');records.forEach(function(item){assert_(text_(item[key]),tableName+': registro sem '+key+' na linha '+item._row+'.');});}
  return records;
}

function tableHeaders_(tableName) {
  var sh = sheet_(tableName);
  return sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(String);
}

function rowFromObject_(headers, object) {
  return headers.map(function(header) { return object[header] == null ? '' : object[header]; });
}

function appendObjects_(tableName, objects) {
  if (!objects || !objects.length) return;
  var sh = sheet_(tableName);
  var headers = tableHeaders_(tableName);
  var rows = objects.map(function(object) { return rowFromObject_(headers, object); });
  sh.getRange(sh.getLastRow()+1,1,rows.length,headers.length).setValues(rows);
}

function replaceTableRows_(tableName, records) {
  var sh = sheet_(tableName);
  var headers = tableHeaders_(tableName);
  var oldCount = Math.max(0, sh.getLastRow()-1);
  var rows = (records || []).map(function(record) { return rowFromObject_(headers, record); });
  if (rows.length) sh.getRange(2,1,rows.length,headers.length).setValues(rows);
  if (oldCount > rows.length) sh.getRange(rows.length+2,1,oldCount-rows.length,headers.length).clearContent();
}

function updateRecord_(tableName, idField, idValue, changes) {
  var records = readTable_(tableName);
  var found = false;
  records.forEach(function(record) {
    if (String(record[idField]) === String(idValue)) {
      Object.keys(changes || {}).forEach(function(key) { record[key] = changes[key]; });
      found = true;
    }
  });
  assert_(found, 'Registro não encontrado em ' + tableName + '.');
  replaceTableRows_(tableName, records);
  return records.filter(function(record) { return String(record[idField]) === String(idValue); })[0];
}

function findRecord_(tableName, idField, idValue) {
  return readTable_(tableName).filter(function(record) { return String(record[idField]) === String(idValue); })[0] || null;
}

function archiveRecord_(tableName, idField, idValue, active) {
  assertId_(idValue);
  return updateRecord_(tableName, idField, idValue, {ativo:Boolean(active)});
}

function configMap_() {
  var map = {};
  cachedReferenceTable_(TABLES.CONFIG).forEach(function(row) { map[text_(row.chave)] = row.valor; });
  return map;
}

function updateConfig_(payload) {
  return upsertConfigBatch_(payload, true);
}

function upsertConfigBatch_(payload, allowSystemKeys) {
  payload=payload||{};
  var rules={
    ORCAMENTO_MENSAL:'number',LISTA_AUTOMATICA:'boolean',MERCADO_PADRAO:'string',PROXIMA_COMPRA:'date',
    MOSTRAR_PRECOS:'boolean',MODO_DEMO:'boolean',PREVISAO_ATIVA:'boolean',DEBUG_PERFORMANCE:'boolean',APP_VERSION:'string',BACKUP_FOLDER_ID:'string'
  };
  var publicKeys=['ORCAMENTO_MENSAL','LISTA_AUTOMATICA','MERCADO_PADRAO','PROXIMA_COMPRA','MOSTRAR_PRECOS','PREVISAO_ATIVA'];
  var keys=Object.keys(payload);
  keys.forEach(function(key){
    assert_(Object.prototype.hasOwnProperty.call(rules,key),'Configuração não permitida: '+key);
    assert_(allowSystemKeys || publicKeys.indexOf(key)>=0,'Configuração protegida: '+key);
  });
  var descriptions={};DEFAULT_CONFIG.forEach(function(row){descriptions[row[0]]=row[2];});
  var existing=readTable_(TABLES.CONFIG),original=existing.map(function(record){return Object.assign({},record);}),unique=[],byKey={};
  existing.forEach(function(record){
    var key=text_(record.chave);if(!key || byKey[key])return;
    byKey[key]=record;unique.push(record);
  });
  keys.forEach(function(key){
    var type=rules[key],value=payload[key];
    if(type==='number'){value=Math.max(0,number_(value,0));}
    if(type==='boolean'){value=truthy_(value);}
    if(type==='string'){value=text_(value);}
    if(type==='date'){value=text_(value);assert_(!value || /^\d{4}-\d{2}-\d{2}$/.test(value),'Data inválida para '+key+'.');}
    if(!byKey[key]){byKey[key]={chave:key,valor:value,descricao:descriptions[key]||''};unique.push(byKey[key]);}
    else byKey[key].valor=value;
  });
  try{replaceTableRows_(TABLES.CONFIG,unique);}catch(error){try{replaceTableRows_(TABLES.CONFIG,original);}catch(rollbackError){console.error('Rollback de CONFIG falhou: '+rollbackError.message);}throw new Error('As configurações não foram salvas. '+error.message);}
  invalidateReferenceCache_(TABLES.CONFIG);
  var result={};unique.forEach(function(row){result[row.chave]=serializeValue_(row.valor);});
  return result;
}

function cachedReferenceTable_(tableName) {
  var allowed=[TABLES.CATEGORIES,TABLES.MARKETS,TABLES.CONFIG];
  assert_(allowed.indexOf(tableName)>=0,'Cache não permitido para '+tableName+'.');
  var cache=CacheService.getScriptCache(),key='REF_'+APP.VERSION+'_'+tableName,cached=cache.get(key);
  if(cached){try{return JSON.parse(cached);}catch(error){cache.remove(key);}}
  var records=readTable_(tableName).map(publicObject_);
  try{cache.put(key,JSON.stringify(records),300);}catch(error){if(DEBUG_PERFORMANCE)console.warn('Cache ignorado: '+error.message);}
  return records;
}

function invalidateReferenceCache_(tableName) {
  var cache=CacheService.getScriptCache(),tables=tableName?[tableName]:[TABLES.CATEGORIES,TABLES.MARKETS,TABLES.CONFIG];
  cache.removeAll(tables.map(function(name){return 'REF_'+APP.VERSION+'_'+name;}));
}

function snapshotSheetData_(sheetName) {
  var sh=spreadsheet_().getSheetByName(sheetName);if(!sh)return null;
  var width=Math.max(1,sh.getLastColumn()),range=sh.getLastRow()?sh.getRange(1,1,sh.getLastRow(),width):null,values=range?range.getValues():[],formulas=range?range.getFormulas():[];
  return {name:sheetName,width:width,values:values,formulas:formulas};
}

function clearSheetData_(sheetName) {
  var sh=spreadsheet_().getSheetByName(sheetName);if(!sh||sh.getLastRow()<2)return false;
  sh.getRange(2,1,sh.getLastRow()-1,Math.max(1,sh.getLastColumn())).clearContent();return true;
}

function restoreSheetSnapshot_(snapshot) {
  if(!snapshot)return;var sh=spreadsheet_().getSheetByName(snapshot.name);assert_(sh,'Aba ausente durante rollback: '+snapshot.name+'.');
  if(sh.getLastRow())sh.getRange(1,1,sh.getLastRow(),Math.max(sh.getLastColumn(),snapshot.width)).clearContent();
  if(snapshot.values.length){var restored=snapshot.values.map(function(row,rowIndex){return row.map(function(value,columnIndex){return snapshot.formulas[rowIndex][columnIndex]||value;});});sh.getRange(1,1,restored.length,snapshot.width).setValues(restored);}
}
