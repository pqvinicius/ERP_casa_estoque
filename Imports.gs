function findProductByBarcode(barcode) {
  var code=text_(barcode).replace(/\s+/g,'');
  assert_(code,'Código não informado.');
  var product=readTable_(TABLES.PRODUCTS).filter(function(item){return truthy_(item.ativo)&&text_(item.barcode)===code;})[0];
  if(!product){var alias=readTable_(TABLES.ALIASES).filter(function(item){return text_(item.barcode)===code;})[0];if(alias)product=readTable_(TABLES.PRODUCTS).filter(function(item){return truthy_(item.ativo)&&String(item.produto_id)===String(alias.produto_id);})[0];}
  return product?publicObject_(product):null;
}

function recordBarcodeScan(payload) {
  payload=payload||{};return withDocumentLock_(function(){
    assert_(text_(payload.barcode),'Código não informado.');
    var associated=text_(payload.produto_id);if(associated){var product=findRecord_(TABLES.PRODUCTS,'produto_id',associated);assert_(product&&truthy_(product.ativo),'Produto associado ao código não encontrado.');}
    var record={importacao_id:uid_('IMP'),tipo:'BARCODE',data_inicio:now_(),data_fim:associated?now_():'',status:associated?'IMPORTADO':'REVISAO',origem:text_(payload.barcode_type)||'SCANNER',sessao_compra_id:'',texto_raw:text_(payload.barcode),itens_detectados:1,itens_associados:associated?1:0,erro:'',criado_em:now_()};
    appendObjects_(TABLES.IMPORTS,[record]);return publicObject_(record);
  });
}

function getImportReferenceData() {
  ensureAppReady_();
  return {products:readTable_(TABLES.PRODUCTS).filter(function(product){return truthy_(product.ativo);}).map(function(product){return {produto_id:String(product.produto_id),produto:product.produto,barcode:text_(product.barcode)};}),aliases:readTable_(TABLES.ALIASES).map(function(alias){return {produto_id:String(alias.produto_id),texto_normalizado:alias.texto_normalizado,barcode:text_(alias.barcode)};})};
}

function saveImportDraft(payload) {
  return measureExecution_('saveImportDraft',function(){
    return withDocumentLock_(function(){
      payload=payload||{};var type=upper_(payload.tipo);
      assert_(['BARCODE','CUPOM_OCR','NFCE_QR'].indexOf(type)>=0,'Tipo de importação inválido.');
      var requestedStatus=upper_(payload.status),status=['PROCESSANDO','REVISAO','IMPORTADO','CANCELADO','ERRO'].indexOf(requestedStatus)>=0?requestedStatus:'REVISAO';
      var record={importacao_id:uid_('IMP'),tipo:type,data_inicio:now_(),data_fim:status==='ERRO'?now_():'',status:status,origem:text_(payload.origem),sessao_compra_id:'',texto_raw:text_(payload.texto_raw).slice(0,45000),itens_detectados:Math.max(0,integer_(payload.itens_detectados,0)),itens_associados:0,erro:text_(payload.erro),criado_em:now_()};
      appendObjects_(TABLES.IMPORTS,[record]);return publicObject_(record);
    });
  });
}

function cancelImport(importId) {
  return withDocumentLock_(function(){
    importId=assertId_(importId,'Importação');var current=findRecord_(TABLES.IMPORTS,'importacao_id',importId);assert_(current,'Importação não encontrada.');
    if(upper_(current.status)==='CANCELADO')return publicObject_(current);
    assert_(['REVISAO','PROCESSANDO'].indexOf(upper_(current.status))>=0,'Apenas importações pendentes podem ser canceladas.');
    return publicObject_(updateRecord_(TABLES.IMPORTS,'importacao_id',importId,{status:'CANCELADO',data_fim:now_()}));
  });
}

function completeBarcodeImport(importId,productId) {
  return withDocumentLock_(function(){
    importId=assertId_(importId,'Importação');productId=assertId_(productId,'Produto');
    var current=findRecord_(TABLES.IMPORTS,'importacao_id',importId),product=findRecord_(TABLES.PRODUCTS,'produto_id',productId);
    assert_(current&&upper_(current.tipo)==='BARCODE','Leitura de código não encontrada.');assert_(product&&truthy_(product.ativo),'Produto associado não encontrado.');
    if(upper_(current.status)==='IMPORTADO')return publicObject_(current);
    assert_(upper_(current.status)==='REVISAO','Leitura de código não está pendente.');
    return publicObject_(updateRecord_(TABLES.IMPORTS,'importacao_id',importId,{status:'IMPORTADO',data_fim:now_(),itens_associados:1,erro:''}));
  });
}

function confirmImport(payload) {
  return measureExecution_('confirmImport',function(){
    return withDocumentLock_(function(){var result=confirmImport_(payload);syncSmartList_();return result;},30000);
  });
}

function confirmImport_(payload) {
  payload=payload||{};var importId=assertId_(payload.importacao_id,'Importação');
  assert_(Array.isArray(payload.items),'Itens da importação inválidos.');
  var tables=[TABLES.PRODUCTS,TABLES.PURCHASES,TABLES.MOVEMENTS,TABLES.SESSIONS,TABLES.ALIASES,TABLES.IMPORTS],snapshots={};
  tables.forEach(function(table){snapshots[table]=readTable_(table);});
  var products=snapshots[TABLES.PRODUCTS].map(cloneRecord_),purchases=snapshots[TABLES.PURCHASES].map(cloneRecord_),movements=snapshots[TABLES.MOVEMENTS].map(cloneRecord_),sessions=snapshots[TABLES.SESSIONS].map(cloneRecord_),aliases=snapshots[TABLES.ALIASES].map(cloneRecord_),imports=snapshots[TABLES.IMPORTS].map(cloneRecord_);
  var importRecord=imports.filter(function(item){return String(item.importacao_id)===importId;})[0];
  assert_(importRecord && ['REVISAO','PROCESSANDO'].indexOf(upper_(importRecord.status))>=0,'Importação não está disponível para confirmação.');
  var selected=payload.items.filter(function(item){return !truthy_(item.ignorar)&&text_(item.produto_id);});
  assert_(selected.length,'Associe ao menos um item antes de importar.');
  var purchaseDate=inputDate_(payload.data)||now_(),sessionId=uid_('SES'),marketId=text_(payload.mercado_id),marketName=text_(payload.estabelecimento)||'Importação de cupom';
  if(marketId){var market=findRecord_(TABLES.MARKETS,'mercado_id',marketId);assert_(market&&truthy_(market.ativo),'Mercado associado não está ativo.');marketName=market.mercado;}
  var total=0;
  selected.forEach(function(item){
    var product=products.filter(function(candidate){return String(candidate.produto_id)===String(item.produto_id)&&truthy_(candidate.ativo);})[0];
    assert_(product,'Produto associado não encontrado: '+item.produto_id);
    var quantity=Math.max(1,number_(item.quantity,1)),unit=Math.max(0,number_(item.unit_price,0)),reportedTotal=Math.max(0,number_(item.total_price,0)),itemTotal=reportedTotal>0?reportedTotal:roundMoney_(quantity*unit);
    if(!unit&&quantity)unit=roundMoney_(itemTotal/quantity);total+=itemTotal;
    var previous=number_(product.ultimo_preco,0),priorPrices=purchases.filter(function(p){return String(p.produto_id)===String(product.produto_id)&&number_(p.preco_unitario)>0;}).map(function(p){return number_(p.preco_unitario);});
    var before=number_(product.estoque_atual,0),after=before+quantity,purchaseId=uid_('CMP');
    product.estoque_atual=after;product.ultima_compra=purchaseDate;product.atualizado_em=now_();
    if(unit>0){product.ultimo_preco=unit;product.preco_medio=roundMoney_(mean_(priorPrices.concat(unit)));}
    purchases.push({compra_id:purchaseId,sessao_compra_id:sessionId,data_compra:purchaseDate,mercado_id:marketId,mercado_nome:marketName,produto_id:product.produto_id,quantidade:quantity,preco_unitario:unit,valor_total:itemTotal,preco_anterior:previous||'',variacao_preco_pct:unit>0&&previous>0?roundMoney_((unit-previous)/previous*100):'',observacao:'Importado de '+importRecord.tipo});
    movements.push({movimentacao_id:uid_('MOV'),data_hora:now_(),produto_id:product.produto_id,tipo:'ENTRADA',quantidade:quantity,estoque_antes:before,estoque_depois:after,origem:importRecord.tipo,referencia_id:purchaseId,observacao:text_(item.description)});
    upsertAliasInMemory_(aliases,product.produto_id,item.description,item.barcode,importRecord.tipo);
  });
  total=roundMoney_(number_(payload.total,total)||total);
  sessions.push({sessao_compra_id:sessionId,data_inicio:purchaseDate,data_fim:now_(),mercado_id:marketId,mercado_nome:marketName,orcamento:0,valor_total:total,total_itens:selected.length,status:SESSION_STATUS.FINISHED});
  importRecord.data_fim=now_();importRecord.status='IMPORTADO';importRecord.sessao_compra_id=sessionId;importRecord.itens_associados=selected.length;importRecord.erro='';
  try {
    replaceTableRows_(TABLES.PRODUCTS,products);replaceTableRows_(TABLES.PURCHASES,purchases);replaceTableRows_(TABLES.MOVEMENTS,movements);replaceTableRows_(TABLES.SESSIONS,sessions);replaceTableRows_(TABLES.ALIASES,aliases);replaceTableRows_(TABLES.IMPORTS,imports);
  } catch(error) {
    tables.forEach(function(table){try{replaceTableRows_(table,snapshots[table]);}catch(rollbackError){console.error('Rollback da importação falhou em '+table+': '+rollbackError.message);}});
    throw new Error('A importação foi revertida. '+error.message);
  }
  return {importacao_id:importId,sessao_compra_id:sessionId,valor_total:total,total_itens:selected.length,mercado:marketName};
}

function upsertAliasInMemory_(aliases,productId,original,barcode,origin) {
  var normalized=normalizeProductText_(original);if(!normalized&&!barcode)return;
  var alias=aliases.filter(function(item){return String(item.produto_id)===String(productId)&&((normalized&&item.texto_normalizado===normalized)||(barcode&&text_(item.barcode)===text_(barcode)));})[0];
  if(alias){alias.vezes_utilizado=integer_(alias.vezes_utilizado,0)+1;alias.atualizado_em=now_();return;}
  aliases.push({alias_id:uid_('ALS'),produto_id:productId,texto_normalizado:normalized,texto_original:text_(original),barcode:text_(barcode),origem:origin,vezes_utilizado:1,criado_em:now_(),atualizado_em:now_()});
}

function normalizeProductText_(value) {
  return normalizeName_(value).replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|g|mg|l|ml|un|und|unid|pct|cx)\b/g,' ').replace(/\b(?:trad|tradicional|integral|produto|item)\b/g,' ').replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
}

function cloneRecord_(record){return Object.assign({},record);}
