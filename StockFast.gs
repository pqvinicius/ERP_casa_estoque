/** Caminho crítico de baixa latência para os botões +, − e Zerou. */
function adjustStockFast_(productId, delta, setToZero) {
  productId=assertId_(productId,'Produto');
  var lock=LockService.getDocumentLock();
  assert_(lock.tryLock(5000),'Outro ajuste está sendo salvo. Tente novamente.');
  try {
    var productSheet=sheet_(TABLES.PRODUCTS),headers=tableHeaders_(TABLES.PRODUCTS),columns=headerMap_(headers);
    var row=findRowInColumn_(productSheet,columns.produto_id,productId);
    assert_(row,'Produto não encontrado.');
    var values=productSheet.getRange(row,1,1,headers.length).getValues()[0];
    var product=objectFromRow_(headers,values,row);
    assert_(truthy_(product.ativo),'Produto arquivado não pode ter estoque alterado.');
    var before=Math.max(0,integer_(product.estoque_atual,0)),beforeUpdated=product.atualizado_em;
    var requested=setToZero?0:before+integer_(delta,0),after=Math.max(0,requested);
    if(after===before) return stockMutationResponse_(product,before,{pending:null,entered:false,left:false});

    product.estoque_atual=after;product.atualizado_em=now_();
    var listMutation=null;
    try {
      productSheet.getRange(row,columns.estoque_atual).setValue(after);
      productSheet.getRange(row,columns.atualizado_em).setValue(product.atualizado_em);
      listMutation=measureExecution_('syncListItem',function(){return syncLowStockItemFast_(product);});
      appendMovement_(productId,after>before?'ENTRADA':'SAIDA',Math.abs(after-before),before,after,setToZero?'ZEROU':'AJUSTE_APP','','');
    } catch(error) {
      try {
        productSheet.getRange(row,columns.estoque_atual).setValue(before);
        productSheet.getRange(row,columns.atualizado_em).setValue(beforeUpdated||'');
        rollbackListMutation_(listMutation);
      } catch(rollbackError) { console.error('Rollback do ajuste falhou: '+rollbackError.message); }
      throw new Error('Não foi possível persistir o estoque. '+error.message);
    }
    return stockMutationResponse_(product,after,listMutation);
  } finally { lock.releaseLock(); }
}

function syncLowStockItemFast_(product) {
  var config=configMap_(),sheet=sheet_(TABLES.LIST),headers=tableHeaders_(TABLES.LIST),columns=headerMap_(headers);
  var rows=readTable_(TABLES.LIST),pending=rows.filter(function(item){return String(item.produto_id)===String(product.produto_id)&&upper_(item.status)===LIST_STATUS.PENDING;})[0]||null;
  var original=pending?Object.assign({},pending):null,stock=integer_(product.estoque_atual),minimum=integer_(product.estoque_minimo),ideal=Math.max(minimum,integer_(product.estoque_ideal));
  if(!truthy_(config.LISTA_AUTOMATICA)) return {pending:pending,entered:false,left:false,rollback:null};
  if(stock<=minimum && truthy_(product.lista_auto)){
    var quantity=Math.max(1,ideal-stock);
    if(!pending){
      pending={lista_id:uid_('LST'),produto_id:product.produto_id,quantidade:quantity,origem:LIST_ORIGIN.LOW_STOCK,status:LIST_STATUS.PENDING,data_adicao:now_(),prioridade:'ALTA',observacao:'Adicionado automaticamente por estoque baixo'};
      var appendRow=sheet.getLastRow()+1;sheet.getRange(appendRow,1,1,headers.length).setValues([rowFromObject_(headers,pending)]);pending._row=appendRow;
      return {pending:pending,entered:true,left:false,rollback:{type:'append',row:appendRow}};
    }
    if(upper_(pending.origem)!==LIST_ORIGIN.MANUAL){
      pending.quantidade=quantity;pending.origem=LIST_ORIGIN.LOW_STOCK;pending.prioridade='ALTA';pending.observacao='Adicionado automaticamente por estoque baixo';
      sheet.getRange(pending._row,1,1,headers.length).setValues([rowFromObject_(headers,pending)]);
      return {pending:pending,entered:false,left:false,rollback:{type:'update',record:original}};
    }
    return {pending:pending,entered:false,left:false,rollback:null};
  }
  if(pending && upper_(pending.origem)===LIST_ORIGIN.LOW_STOCK){
    pending.status=LIST_STATUS.REMOVED;sheet.getRange(pending._row,columns.status).setValue(LIST_STATUS.REMOVED);
    return {pending:null,entered:false,left:true,rollback:{type:'update',record:original}};
  }
  return {pending:pending,entered:false,left:false,rollback:null};
}

function rollbackListMutation_(mutation) {
  if(!mutation||!mutation.rollback)return;
  var sheet=sheet_(TABLES.LIST),headers=tableHeaders_(TABLES.LIST),rollback=mutation.rollback;
  if(rollback.type==='append') sheet.getRange(rollback.row,1,1,headers.length).clearContent();
  if(rollback.type==='update') sheet.getRange(rollback.record._row,1,1,headers.length).setValues([rowFromObject_(headers,rollback.record)]);
}

function stockMutationResponse_(product,stock,listMutation) {
  var status=stock<=integer_(product.estoque_minimo)?'low':stock<=integer_(product.estoque_minimo)+1?'warning':'healthy';
  return {produto_id:String(product.produto_id),estoque_atual:stock,stock_status:status,entrou_lista:Boolean(listMutation.entered),saiu_lista:Boolean(listMutation.left),quantidade_lista:listMutation.pending?integer_(listMutation.pending.quantidade,1):0,list_item:listMutation.pending?publicObject_(listMutation.pending):null};
}

function headerMap_(headers) {var map={};headers.forEach(function(header,index){map[header]=index+1;});return map;}
function objectFromRow_(headers,row,rowNumber){var object={_row:rowNumber};headers.forEach(function(header,index){object[header]=row[index];});return object;}
function findRowInColumn_(sheet,column,id){if(!column||sheet.getLastRow()<2)return null;var values=sheet.getRange(2,column,sheet.getLastRow()-1,1).getValues();for(var index=0;index<values.length;index++){if(String(values[index][0])===String(id))return index+2;}return null;}
