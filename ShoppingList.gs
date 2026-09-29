function upsertListItem_(payload) {
  payload=payload||{};
  var productId=assertId_(payload.produto_id,'Produto');
  var product=findRecord_(TABLES.PRODUCTS,'produto_id',productId);
  assert_(product && truthy_(product.ativo),'Produto ativo não encontrado.');
  var quantity=Math.max(1,integer_(payload.quantidade,1));
  var priority=['BAIXA','NORMAL','ALTA'].indexOf(upper_(payload.prioridade))>=0?upper_(payload.prioridade):'NORMAL';
  var records=readTable_(TABLES.LIST), id=text_(payload.lista_id);
  var pending=records.filter(function(item){return String(item.produto_id)===productId && upper_(item.status)===LIST_STATUS.PENDING;})[0];
  if(id){
    updateRecord_(TABLES.LIST,'lista_id',id,{quantidade:quantity,prioridade:priority,observacao:text_(payload.observacao),origem:LIST_ORIGIN.MANUAL});
    return id;
  }
  if(pending){
    updateRecord_(TABLES.LIST,'lista_id',pending.lista_id,{quantidade:quantity,prioridade:priority,observacao:text_(payload.observacao),origem:LIST_ORIGIN.MANUAL});
    return pending.lista_id;
  }
  id=uid_('LST');
  appendObjects_(TABLES.LIST,[{lista_id:id,produto_id:productId,quantidade:quantity,origem:LIST_ORIGIN.MANUAL,status:LIST_STATUS.PENDING,data_adicao:now_(),prioridade:priority,observacao:text_(payload.observacao)}]);
  return id;
}

function setListStatus_(listId,status) {
  assertId_(listId,'Item da lista');
  assert_([LIST_STATUS.PENDING,LIST_STATUS.PURCHASED,LIST_STATUS.REMOVED].indexOf(status)>=0,'Status de lista inválido.');
  updateRecord_(TABLES.LIST,'lista_id',listId,{status:status});
}

function removePendingForProduct_(productId) {
  var records=readTable_(TABLES.LIST), changed=false;
  records.forEach(function(item){
    if(String(item.produto_id)===String(productId) && upper_(item.status)===LIST_STATUS.PENDING){item.status=LIST_STATUS.REMOVED;changed=true;}
  });
  if(changed) replaceTableRows_(TABLES.LIST,records);
}

function syncSmartList_() {
  var config=configMap_();
  if(!truthy_(config.LISTA_AUTOMATICA)) return;
  var products=readTable_(TABLES.PRODUCTS).filter(function(p){return truthy_(p.ativo);});
  var list=readTable_(TABLES.LIST), purchases=readTable_(TABLES.PURCHASES), changed=false;
  products.forEach(function(product){
    var pending=list.filter(function(item){return String(item.produto_id)===String(product.produto_id) && upper_(item.status)===LIST_STATUS.PENDING;})[0];
    var suggestion=smartSuggestion_(product,purchases,config);
    if(suggestion){
      if(!pending){
        list.push({_row:0,lista_id:uid_('LST'),produto_id:product.produto_id,quantidade:suggestion.quantity,origem:suggestion.origin,status:LIST_STATUS.PENDING,data_adicao:now_(),prioridade:suggestion.priority,observacao:suggestion.note}); changed=true;
      } else if(upper_(pending.origem)!==LIST_ORIGIN.MANUAL && (number_(pending.quantidade)!==suggestion.quantity || upper_(pending.origem)!==suggestion.origin)) {
        pending.quantidade=suggestion.quantity; pending.origem=suggestion.origin; pending.observacao=suggestion.note; changed=true;
      }
    } else if(pending && upper_(pending.origem)!==LIST_ORIGIN.MANUAL){
      pending.status=LIST_STATUS.REMOVED; changed=true;
    }
  });
  if(changed) replaceTableRows_(TABLES.LIST,list);
}

function smartSuggestion_(product,purchases,config) {
  var stock=Math.max(0,integer_(product.estoque_atual,0)), minimum=Math.max(0,integer_(product.estoque_minimo,0)), ideal=Math.max(minimum,integer_(product.estoque_ideal,minimum));
  if(truthy_(product.lista_auto) && stock<=minimum) return {quantity:Math.max(1,ideal-stock),origin:LIST_ORIGIN.LOW_STOCK,priority:'ALTA',note:'Adicionado automaticamente por estoque baixo'};
  var history=purchases.filter(function(p){return String(p.produto_id)===String(product.produto_id);}).sort(function(a,b){return safeDate_(a.data_compra)-safeDate_(b.data_compra);});
  if(truthy_(product.recorrente) && integer_(product.intervalo_dias,0)>0 && history.length){
    var elapsed=daysBetween_(history[history.length-1].data_compra,now_());
    if(elapsed>=integer_(product.intervalo_dias)) return {quantity:Math.max(1,ideal-stock),origin:LIST_ORIGIN.RECURRENCE,priority:'NORMAL',note:'Recorrência de '+product.intervalo_dias+' dias'};
  }
  if(truthy_(config.PREVISAO_ATIVA) && history.length>=3){
    var forecast=calculateForecast_(product,history,config.PROXIMA_COMPRA);
    if(forecast.suggested>0) return {quantity:forecast.suggested,origin:LIST_ORIGIN.FORECAST,priority:'NORMAL',note:'Sugestão baseada no histórico de consumo'};
  }
  return null;
}

function calculateForecast_(product,history,nextPurchase) {
  var sorted=history.slice().sort(function(a,b){return safeDate_(a.data_compra)-safeDate_(b.data_compra);});
  if(sorted.length<3) return {eligible:false,suggested:0};
  var total=sorted.reduce(function(sum,item){return sum+Math.max(0,number_(item.quantidade));},0);
  var period=Math.max(1,daysBetween_(sorted[0].data_compra,sorted[sorted.length-1].data_compra));
  var daily=total/period;
  var next=safeDate_(nextPurchase), days=next?Math.max(1,daysBetween_(now_(),next)):Math.max(7,Math.round(period/(sorted.length-1)));
  var intervals=[];for(var index=1;index<sorted.length;index++)intervals.push(daysBetween_(sorted[index-1].data_compra,sorted[index].data_compra));
  return {eligible:true,purchases:sorted.length,warning:'Compras registradas são uma aproximação, não consumo observado.',average_interval:Math.round(period/(sorted.length-1)),median_interval:Math.round(percentile_(intervals,.5)),average_quantity:roundMoney_(total/sorted.length),daily_consumption:roundMoney_(daily),approximate_coverage_days:daily>0?Math.round(number_(product.estoque_atual)/daily):0,days_to_next_purchase:days,suggested:Math.max(0,Math.ceil(daily*days-number_(product.estoque_atual)))};
}
