function resetPreferencesToDefaults_() {
  var started=Date.now();
  return measureExecution_('resetPreferencesToDefaults',function(){
    return withDocumentLock_(function(){
      var snapshot=snapshotSheetData_(TABLES.CONFIG);
      try {
        replaceTableRows_(TABLES.CONFIG,defaultConfigRecords_());invalidateReferenceCache_(TABLES.CONFIG);
        var config=publicConfigMap_();recordAppEvent_('PREFERENCES_RESET',true,Date.now()-started);
        return {success:true,config:config,appVersion:APP.VERSION};
      } catch(error) {
        try{restoreSheetSnapshot_(snapshot);invalidateReferenceCache_(TABLES.CONFIG);}catch(rollbackError){console.error('Rollback das preferências falhou: '+rollbackError.message);}
        recordAppEvent_('PREFERENCES_RESET',false,Date.now()-started);throw new Error('As configurações não foram restauradas. '+error.message);
      }
    });
  });
}

function resetAllDataPreserveCategories_(payload) {
  payload=payload||{};assert_(text_(payload.confirmationText)==='REDEFINIR','Confirmação inválida.');
  var started=Date.now();
  return measureExecution_('resetAllDataPreserveCategories',function(){
    return withDocumentLock_(function(){
      assertResetStructure_();
      var categories=snapshotSheetData_(TABLES.CATEGORIES),categoryRecords=readTable_(TABLES.CATEGORIES).map(function(record){return Object.assign({},record);}),categorySignature=JSON.stringify(categoryRecords.map(publicObject_)),categoryCount=categoryRecords.length,names=resettableSheetNames_(),snapshots={};
      names.forEach(function(name){var snapshot=snapshotSheetData_(name);if(snapshot)snapshots[name]=snapshot;});
      try {
        names.forEach(function(name){if(name!==TABLES.CONFIG)clearSheetData_(name);});
        replaceTableRows_(TABLES.CATEGORIES,categoryRecords);
        replaceTableRows_(TABLES.CONFIG,defaultConfigRecords_());invalidateReferenceCache_();
        assert_(categorySignature===JSON.stringify(readTable_(TABLES.CATEGORIES).map(publicObject_)),'As categorias reais foram alteradas durante o reset.');
        var health=healthCheckAfterFullReset_(categoryCount);assert_(health.ok,health.problemas.join('; '));
        recordAppEvent_('FULL_RESET',true,Date.now()-started);
        return {success:true,config:publicConfigMap_(),categories:readTable_(TABLES.CATEGORIES).filter(function(category){return truthy_(category.ativo);}).map(publicObject_),appVersion:APP.VERSION,health:health};
      } catch(error) {
        Object.keys(snapshots).forEach(function(name){try{restoreSheetSnapshot_(snapshots[name]);}catch(rollbackError){console.error('Rollback do reset falhou em '+name+': '+rollbackError.message);}});
        try{restoreSheetSnapshot_(categories);invalidateReferenceCache_();}catch(categoryRollbackError){console.error('Rollback de categorias falhou: '+categoryRollbackError.message);}
        recordAppEvent_('FULL_RESET',false,Date.now()-started);throw new Error('O reset total foi revertido. '+error.message);
      }
    });
  });
}

function defaultConfigRecords_() {
  return defaultConfigRows_().map(function(row){return {chave:row[0],valor:row[1],descricao:row[2]};});
}

function publicConfigMap_() {
  var result={};readTable_(TABLES.CONFIG).forEach(function(row){result[text_(row.chave)]=serializeValue_(row.valor);});return result;
}

function resettableSheetNames_() {
  var names=[TABLES.PRODUCTS,TABLES.MARKETS,TABLES.LIST,TABLES.PURCHASES,TABLES.SESSIONS,TABLES.MOVEMENTS,TABLES.ALIASES,TABLES.IMPORTS,TABLES.CONFIG];
  ['AGGREGATES','PRODUCT_STATS','MARKET_STATS','CATEGORY_STATS','MONTHLY_STATS','APP_LOGS'].forEach(function(name){if(spreadsheet_().getSheetByName(name))names.push(name);});
  return names;
}

function assertResetStructure_() {
  var ss=spreadsheet_();Object.keys(SCHEMAS).forEach(function(name){var sh=ss.getSheetByName(name);assert_(sh,'Aba ausente: '+name+'.');var headers=sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getValues()[0].map(String);SCHEMAS[name].forEach(function(header){assert_(headers.indexOf(header)>=0,name+': coluna ausente '+header+'.');});});
}

function healthCheckAfterFullReset_(expectedCategories) {
  var problems=[],emptyTables=[TABLES.PRODUCTS,TABLES.MARKETS,TABLES.LIST,TABLES.PURCHASES,TABLES.SESSIONS,TABLES.MOVEMENTS,TABLES.ALIASES,TABLES.IMPORTS];
  emptyTables.forEach(function(name){var count=readTable_(name).length;if(count)problems.push(name+' deveria estar vazia, mas contém '+count+' registro(s).');});
  var categories=readTable_(TABLES.CATEGORIES);if(categories.length!==expectedCategories)problems.push('A quantidade de categorias foi alterada.');
  var actual=publicConfigMap_(),defaults=getDefaultConfig_();Object.keys(defaults).forEach(function(key){if(String(actual[key])!==String(defaults[key]))problems.push('Configuração divergente após reset: '+key);});
  if(String(actual.APP_VERSION)!==APP.VERSION)problems.push('APP_VERSION divergente após reset.');
  var general=healthCheck_();if(!general.ok)problems=problems.concat(general.problemas);
  return {ok:!problems.length,categorias:categories.length,produtos:readTable_(TABLES.PRODUCTS).length,mercados:readTable_(TABLES.MARKETS).length,compras:readTable_(TABLES.PURCHASES).length,movimentacoes:readTable_(TABLES.MOVEMENTS).length,lista:readTable_(TABLES.LIST).length,sessoes:readTable_(TABLES.SESSIONS).length,problemas:problems};
}

function recordAppEvent_(operation,success,durationMs) {
  try {
    var sh=spreadsheet_().getSheetByName('APP_LOGS');if(!sh||sh.getLastRow()<1||sh.getLastColumn()<1)return;
    var headers=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(String),record={timestamp:now_(),data_hora:now_(),operation:operation,operacao:operation,success:Boolean(success),sucesso:Boolean(success),duration_ms:Math.max(0,integer_(durationMs,0)),duracao_ms:Math.max(0,integer_(durationMs,0))};
    sh.getRange(sh.getLastRow()+1,1,1,headers.length).setValues([headers.map(function(header){var key=normalizeName_(header).replace(/\s+/g,'_');return Object.prototype.hasOwnProperty.call(record,key)?record[key]:'';})]);
  } catch(error) {console.warn('Auditoria não registrada: '+error.message);}
}
