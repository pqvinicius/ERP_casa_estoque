function setupApp() {
  return withDocumentLock_(function () {
    ensureAppReadyUnlocked_();
    return healthCheck_();
  });
}

function ensureAppReady_() {
  return withDocumentLock_(ensureAppReadyUnlocked_);
}

function ensureAppReadyUnlocked_() {
  var ss=spreadsheet_(),changed=false;
  Object.keys(SCHEMAS).forEach(function(tableName){changed=ensureSheetSchema_(ss,tableName,SCHEMAS[tableName])||changed;});
  seedDefaults_();
  var properties=PropertiesService.getDocumentProperties();
  if(changed || properties.getProperty('CASA_SCHEMA_VERSION')!==APP.VERSION){
    applySheetFormatting_();applyValidations_();properties.setProperty('CASA_SCHEMA_VERSION',APP.VERSION);
  }
  var currentVersion=configMap_().APP_VERSION;
  if(String(currentVersion)!==APP.VERSION) upsertConfigBatch_({APP_VERSION:APP.VERSION},true);
}

function migrateToLatestVersion() {
  return measureExecution_('migrateToLatestVersion',function(){
    return withDocumentLock_(function(){ensureAppReadyUnlocked_();upsertConfigBatch_({APP_VERSION:APP.VERSION},true);invalidateReferenceCache_();return healthCheck_();});
  });
}

function ensureSheetSchema_(ss, tableName, requiredHeaders) {
  var sh = ss.getSheetByName(tableName), changed=false;
  if(!sh){sh=ss.insertSheet(tableName);changed=true;}
  if (sh.getLastRow() === 0 || sh.getLastColumn() === 0) {
    sh.getRange(1,1,1,requiredHeaders.length).setValues([requiredHeaders]);
    return true;
  }
  var width = Math.max(1,sh.getLastColumn());
  var current = sh.getRange(1,1,1,width).getValues()[0].map(String);
  if (current.every(function(value){ return !value; })) current = [];
  var missing = requiredHeaders.filter(function(header){ return current.indexOf(header) < 0; });
  if (missing.length){sh.getRange(1,current.length+1,1,missing.length).setValues([missing]);changed=true;}
  return changed;
}

function seedDefaults_() {
  var categories=readTable_(TABLES.CATEGORIES),configs=readTable_(TABLES.CONFIG),categoriesChanged=false,seedAllCategories=!categories.length&&!configs.length;
  DEFAULT_CATEGORIES.forEach(function(row){
    var current=categories.filter(function(category){return String(category.categoria_id)===row[0];})[0];
    if(!current){if(seedAllCategories){categories.push({categoria_id:row[0],categoria:row[1],icone:row[2],ordem:row[3],ativo:row[4]});categoriesChanged=true;}return;}
  });
  if(categoriesChanged){replaceTableRows_(TABLES.CATEGORIES,categories);invalidateReferenceCache_(TABLES.CATEGORIES);}
  var existing = configs.map(function(row){ return row.chave; });
  var missing = DEFAULT_CONFIG.filter(function(row){ return existing.indexOf(row[0]) < 0; }).map(function(row){
    return {chave:row[0],valor:row[1],descricao:row[2]};
  });
  appendObjects_(TABLES.CONFIG, missing);
  if(missing.length) invalidateReferenceCache_(TABLES.CONFIG);
}

function applySheetFormatting_() {
  Object.keys(SCHEMAS).forEach(function(tableName) {
    var sh = sheet_(tableName);
    sh.setFrozenRows(1);
    sh.getRange(1,1,1,sh.getLastColumn()).setFontWeight('bold').setBackground('#0B6E4F').setFontColor('#FFFFFF');
    if (sh.getLastColumn()) sh.autoResizeColumns(1,sh.getLastColumn());
  });
  var dateColumns = {
    PRODUTOS:['ultima_compra','criado_em','atualizado_em'], LISTA_COMPRAS:['data_adicao'],
    COMPRAS:['data_compra'], SESSOES_COMPRA:['data_inicio','data_fim'], MOVIMENTACOES:['data_hora'],
    ALIASES_PRODUTOS:['criado_em','atualizado_em'],IMPORTACOES:['data_inicio','data_fim','criado_em']
  };
  Object.keys(dateColumns).forEach(function(tableName){
    var headers=tableHeaders_(tableName), sh=sheet_(tableName), rows=Math.max(1,sh.getMaxRows()-1);
    dateColumns[tableName].forEach(function(header){ var col=headers.indexOf(header)+1; if(col) sh.getRange(2,col,rows,1).setNumberFormat('dd/mm/yyyy hh:mm'); });
  });
  var textColumns={PRODUTOS:['barcode'],ALIASES_PRODUTOS:['barcode'],IMPORTACOES:['texto_raw']};
  Object.keys(textColumns).forEach(function(tableName){var headers=tableHeaders_(tableName),sh=sheet_(tableName),rows=Math.max(1,sh.getMaxRows()-1);textColumns[tableName].forEach(function(header){var col=headers.indexOf(header)+1;if(col)sh.getRange(2,col,rows,1).setNumberFormat('@');});});
}

function applyValidations_() {
  var checkboxColumns={PRODUTOS:['favorito','ativo','lista_auto','recorrente'],CATEGORIAS:['ativo'],MERCADOS:['ativo','favorito']};
  Object.keys(checkboxColumns).forEach(function(tableName){
    var sh=sheet_(tableName),headers=tableHeaders_(tableName),height=Math.max(1,sh.getMaxRows()-1);
    checkboxColumns[tableName].forEach(function(header){var column=headers.indexOf(header)+1;if(column)sh.getRange(2,column,height,1).insertCheckboxes();});
  });
  var lists={
    LISTA_COMPRAS:{origem:Object.keys(LIST_ORIGIN).map(function(key){return LIST_ORIGIN[key];}),status:Object.keys(LIST_STATUS).map(function(key){return LIST_STATUS[key];}),prioridade:['BAIXA','NORMAL','ALTA']},
    SESSOES_COMPRA:{status:Object.keys(SESSION_STATUS).map(function(key){return SESSION_STATUS[key];})},
    MOVIMENTACOES:{tipo:['ENTRADA','SAIDA','AJUSTE']},
    IMPORTACOES:{tipo:['BARCODE','CUPOM_OCR','NFCE_QR'],status:['PROCESSANDO','REVISAO','IMPORTADO','CANCELADO','ERRO']}
  };
  Object.keys(lists).forEach(function(tableName){
    var sh=sheet_(tableName),headers=tableHeaders_(tableName),height=Math.max(1,sh.getMaxRows()-1);
    Object.keys(lists[tableName]).forEach(function(header){
      var column=headers.indexOf(header)+1;if(!column)return;
      var rule=SpreadsheetApp.newDataValidation().requireValueInList(lists[tableName][header],true).setAllowInvalid(false).build();
      sh.getRange(2,column,height,1).setDataValidation(rule);
    });
  });
  var nonNegative={PRODUTOS:['estoque_atual','estoque_minimo','estoque_ideal','intervalo_dias'],LISTA_COMPRAS:['quantidade'],COMPRAS:['quantidade','preco_unitario','valor_total'],SESSOES_COMPRA:['orcamento','valor_total','total_itens']};
  var numberRule=SpreadsheetApp.newDataValidation().requireNumberGreaterThanOrEqualTo(0).setAllowInvalid(false).build();
  Object.keys(nonNegative).forEach(function(tableName){var sh=sheet_(tableName),headers=tableHeaders_(tableName),height=Math.max(1,sh.getMaxRows()-1);nonNegative[tableName].forEach(function(header){var column=headers.indexOf(header)+1;if(column)sh.getRange(2,column,height,1).setDataValidation(numberRule);});});
}

function seedDemoData() {
  return withDocumentLock_(function () {
    setupAppUnlocked_();
    assert_(!readTable_(TABLES.PRODUCTS).length, 'A aba PRODUTOS já contém dados. A demonstração não foi aplicada.');
    var now=now_();
    var demo=[
      ['Arroz','CAT005',1,1,3,8.49],['Feijão','CAT005',2,1,3,7.9],['Café','CAT005',1,1,3,18.9],
      ['Leite','CAT003',2,2,6,5.49],['Ovos','CAT003',1,1,2,14.9],['Banana','CAT001',0,1,3,7.5],
      ['Frango','CAT002',1,1,3,18.5],['Detergente','CAT008',2,1,3,2.79],
      ['Papel higiênico','CAT009',1,1,4,22.9],['Shampoo','CAT009',1,1,2,19.9],['Ração','CAT010',1,1,2,74.9]
    ];
    appendObjects_(TABLES.PRODUCTS,demo.map(function(row,index){ return {
      produto_id:uid_('PRD'),produto:row[0],categoria_id:row[1],estoque_atual:row[2],estoque_minimo:row[3],
      estoque_ideal:row[4],favorito:index<5,ativo:true,lista_auto:true,ultimo_preco:row[5],preco_medio:row[5],
      unidade_padrao:'unidade',observacao:'Dado de demonstração',recorrente:row[0]==='Ração',intervalo_dias:row[0]==='Ração'?15:'',
      criado_em:now,atualizado_em:now
    }; }));
    appendObjects_(TABLES.MARKETS,[
      {mercado_id:uid_('MRC'),mercado:'Mercado Central',ativo:true,favorito:true,observacao:'Dado de demonstração'},
      {mercado_id:uid_('MRC'),mercado:'Supermercado Bairro',ativo:true,favorito:false,observacao:'Dado de demonstração'}
    ]);
    invalidateReferenceCache_(TABLES.MARKETS);
    updateConfig_({MODO_DEMO:true});
    syncSmartList_();
    return buildAppData_();
  });
}

function setupAppUnlocked_() {
  ensureAppReadyUnlocked_();
}

function clearDemoData() {
  return withDocumentLock_(function () {
    assert_(truthy_(configMap_().MODO_DEMO), 'Proteção ativa: MODO_DEMO não está habilitado. Nada foi apagado.');
    var demoProducts=readTable_(TABLES.PRODUCTS).filter(function(p){ return text_(p.observacao)==='Dado de demonstração'; });
    var ids=demoProducts.map(function(p){ return String(p.produto_id); });
    replaceTableRows_(TABLES.PRODUCTS,readTable_(TABLES.PRODUCTS).filter(function(p){ return ids.indexOf(String(p.produto_id))<0; }));
    [TABLES.LIST,TABLES.PURCHASES,TABLES.MOVEMENTS].forEach(function(table){
      replaceTableRows_(table,readTable_(table).filter(function(row){ return ids.indexOf(String(row.produto_id))<0; }));
    });
    replaceTableRows_(TABLES.MARKETS,readTable_(TABLES.MARKETS).filter(function(m){ return text_(m.observacao)!=='Dado de demonstração'; }));
    invalidateReferenceCache_(TABLES.MARKETS);
    updateConfig_({MODO_DEMO:false});
    return {removidos:ids.length,health:healthCheck_()};
  });
}

function healthCheck() { return setupApp(); }

function healthCheck_() {
  var ss=spreadsheet_(), problems=[], duplicateIds={};
  var keyMap={PRODUTOS:'produto_id',CATEGORIAS:'categoria_id',LISTA_COMPRAS:'lista_id',COMPRAS:'compra_id',SESSOES_COMPRA:'sessao_compra_id',MOVIMENTACOES:'movimentacao_id',MERCADOS:'mercado_id',ALIASES_PRODUTOS:'alias_id',IMPORTACOES:'importacao_id'};
  Object.keys(SCHEMAS).forEach(function(name){
    var sh=ss.getSheetByName(name);
    if(!sh){ problems.push('Aba ausente: '+name); return; }
    var headers=sh.getRange(1,1,1,Math.max(1,sh.getLastColumn())).getValues()[0].map(String);
    SCHEMAS[name].forEach(function(header){ if(headers.indexOf(header)<0) problems.push(name+': coluna ausente '+header); });
    var key=keyMap[name];
    if(key){ var seen={}; readTable_(name).forEach(function(row){ var id=text_(row[key]); if(!id) problems.push(name+': registro sem '+key); else if(seen[id]) duplicateIds[id]=(duplicateIds[id]||1)+1; else seen[id]=true; }); }
  });
  Object.keys(duplicateIds).forEach(function(id){ problems.push('ID duplicado: '+id); });
  var products=readTable_(TABLES.PRODUCTS), productIds=products.map(function(p){return String(p.produto_id);});
  var categoryIds=readTable_(TABLES.CATEGORIES).map(function(c){return String(c.categoria_id);});
  products.forEach(function(p){ if(categoryIds.indexOf(String(p.categoria_id))<0) problems.push('Produto '+p.produto_id+' aponta para categoria inexistente.'); });
  readTable_(TABLES.LIST).forEach(function(item){ if(productIds.indexOf(String(item.produto_id))<0) problems.push('Lista '+item.lista_id+' aponta para produto inexistente.'); });
  var configKeys={},configValues={};readTable_(TABLES.CONFIG).forEach(function(item){var key=text_(item.chave);if(configKeys[key])problems.push('CONFIG possui chave duplicada: '+key);configKeys[key]=true;configValues[key]=item.valor;});
  Object.keys(getDefaultConfig_()).forEach(function(key){if(!configKeys[key])problems.push('CONFIG não possui a chave obrigatória: '+key);});
  if(String(configValues.APP_VERSION)!==APP.VERSION)problems.push('CONFIG.APP_VERSION não corresponde à versão atual.');
  [TABLES.PURCHASES,TABLES.MOVEMENTS,TABLES.ALIASES].forEach(function(name){readTable_(name).forEach(function(item){if(productIds.indexOf(String(item.produto_id))<0)problems.push(name+': referência a produto inexistente '+item.produto_id);});});
  var functions={
    getAppData:typeof getAppData==='function',saveProduct:typeof saveProduct==='function',setProductArchived:typeof setProductArchived==='function',
    saveListItem:typeof saveListItem==='function',removeFromList:typeof removeFromList==='function',adjustStock:typeof adjustStock==='function',
    startPurchaseSession:typeof startPurchaseSession==='function',cancelPurchaseSession:typeof cancelPurchaseSession==='function',finalizePurchase:typeof finalizePurchase==='function',
    recordQuickPurchase:typeof recordQuickPurchase==='function',
    saveMarket:typeof saveMarket==='function',setMarketArchived:typeof setMarketArchived==='function',saveCategory:typeof saveCategory==='function',
    setCategoryArchived:typeof setCategoryArchived==='function',reorderCategories:typeof reorderCategories==='function',saveSettings:typeof saveSettings==='function',
    getProductDetails:typeof getProductDetails==='function',getPurchaseDetails:typeof getPurchaseDetails==='function',getArchivedRecords:typeof getArchivedRecords==='function',
    findProductByBarcode:typeof findProductByBarcode==='function',recordBarcodeScan:typeof recordBarcodeScan==='function',completeBarcodeImport:typeof completeBarcodeImport==='function',
    getImportReferenceData:typeof getImportReferenceData==='function',saveImportDraft:typeof saveImportDraft==='function',cancelImport:typeof cancelImport==='function',confirmImport:typeof confirmImport==='function',
    createBackup:typeof createBackup==='function',createWeeklyBackupTrigger:typeof createWeeklyBackupTrigger==='function',
    resetPreferencesToDefaults:typeof resetPreferencesToDefaults==='function',resetAllDataPreserveCategories:typeof resetAllDataPreserveCategories==='function'
  };
  Object.keys(functions).forEach(function(name){if(!functions[name])problems.push('Função pública ausente: '+name);});
  return {ok:!problems.length,versao:APP.VERSION,abas:Object.keys(SCHEMAS).filter(function(name){return !!ss.getSheetByName(name);}),produtos:products.length,categorias:categoryIds.length,itens_pendentes:readTable_(TABLES.LIST).filter(function(i){return upper_(i.status)===LIST_STATUS.PENDING;}).length,funcoes:functions,problemas:problems};
}
