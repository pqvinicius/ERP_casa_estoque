function startPurchaseSession_(payload) {
  payload=payload||{};
  var open=readTable_(TABLES.SESSIONS).filter(function(s){return upper_(s.status)===SESSION_STATUS.OPEN;})[0];
  if(open) return publicObject_(open);
  var marketId=text_(payload.mercado_id), market=marketId?findRecord_(TABLES.MARKETS,'mercado_id',marketId):null;
  assert_(market && truthy_(market.ativo),'Selecione um mercado ativo.');
  var session={sessao_compra_id:uid_('SES'),data_inicio:now_(),data_fim:'',mercado_id:marketId,mercado_nome:market.mercado,orcamento:Math.max(0,number_(payload.orcamento,0)),valor_total:0,total_itens:0,status:SESSION_STATUS.OPEN};
  appendObjects_(TABLES.SESSIONS,[session]);
  return publicObject_(session);
}

function cancelPurchaseSession_(sessionId) {
  sessionId=assertId_(sessionId,'Sessão');var sessions=readTable_(TABLES.SESSIONS),session=sessions.filter(function(item){return String(item.sessao_compra_id)===sessionId;})[0];
  assert_(session,'Sessão não encontrada.');
  if(upper_(session.status)===SESSION_STATUS.CANCELLED)return {success:true,session_id:String(session.sessao_compra_id),status:SESSION_STATUS.CANCELLED,already_cancelled:true};
  assert_(upper_(session.status)===SESSION_STATUS.OPEN,'Apenas uma sessão aberta pode ser cancelada.');
  session.status=SESSION_STATUS.CANCELLED;session.data_fim=now_();replaceTableRows_(TABLES.SESSIONS,sessions);
  return {success:true,session_id:String(session.sessao_compra_id),status:SESSION_STATUS.CANCELLED};
}

function recordQuickPurchase_(payload) {
  payload=payload||{};var productId=assertId_(payload.produto_id,'Produto'),listId=text_(payload.lista_id),quantity=Math.max(1,integer_(payload.quantidade,1)),price=Math.max(0,number_(payload.preco_unitario,0));
  var snapshots={};[TABLES.PRODUCTS,TABLES.LIST,TABLES.PURCHASES,TABLES.MOVEMENTS,TABLES.SESSIONS].forEach(function(table){snapshots[table]=readTable_(table);});
  var products=snapshots[TABLES.PRODUCTS].map(function(item){return Object.assign({},item);}),list=snapshots[TABLES.LIST].map(function(item){return Object.assign({},item);}),purchases=snapshots[TABLES.PURCHASES].map(function(item){return Object.assign({},item);}),movements=snapshots[TABLES.MOVEMENTS].map(function(item){return Object.assign({},item);}),sessions=snapshots[TABLES.SESSIONS].map(function(item){return Object.assign({},item);});
  var product=products.filter(function(item){return String(item.produto_id)===productId&&truthy_(item.ativo);})[0];assert_(product,'Produto ativo não encontrado.');
  var listItem=null;if(listId){listItem=list.filter(function(item){return String(item.lista_id)===listId&&String(item.produto_id)===productId&&upper_(item.status)===LIST_STATUS.PENDING;})[0];assert_(listItem,'Item pendente da lista não encontrado.');}
  var marketId=text_(payload.mercado_id),marketName='Compra rápida';if(marketId){var market=findRecord_(TABLES.MARKETS,'mercado_id',marketId);assert_(market&&truthy_(market.ativo),'Mercado selecionado não está ativo.');marketName=market.mercado;}
  var purchaseDate=inputDate_(payload.data_compra)||now_(),timestamp=now_(),sessionId=uid_('SES'),purchaseId=uid_('CMP'),before=Math.max(0,integer_(product.estoque_atual)),after=before+quantity,total=roundMoney_(quantity*price);
  var history=purchases.filter(function(item){return String(item.produto_id)===productId&&number_(item.preco_unitario)>0;}),previous=history.length?number_(history[history.length-1].preco_unitario):number_(product.ultimo_preco),priorPrices=history.map(function(item){return number_(item.preco_unitario);});
  product.estoque_atual=after;product.ultima_compra=purchaseDate;product.atualizado_em=timestamp;if(price>0){product.ultimo_preco=price;product.preco_medio=roundMoney_(mean_(priorPrices.concat(price)));}
  if(listItem)listItem.status=LIST_STATUS.PURCHASED;
  purchases.push({compra_id:purchaseId,sessao_compra_id:sessionId,data_compra:purchaseDate,mercado_id:marketId,mercado_nome:marketName,produto_id:productId,quantidade:quantity,preco_unitario:price,valor_total:total,preco_anterior:previous||'',variacao_preco_pct:price>0&&previous>0?roundMoney_((price-previous)/previous*100):'',observacao:text_(payload.observacao)||'Compra rápida'});
  movements.push({movimentacao_id:uid_('MOV'),data_hora:timestamp,produto_id:productId,tipo:'ENTRADA',quantidade:quantity,estoque_antes:before,estoque_depois:after,origem:'COMPRA_RAPIDA',referencia_id:purchaseId,observacao:text_(payload.observacao)});
  var session={sessao_compra_id:sessionId,data_inicio:purchaseDate,data_fim:timestamp,mercado_id:marketId,mercado_nome:marketName,orcamento:0,valor_total:total,total_itens:1,status:SESSION_STATUS.FINISHED};sessions.push(session);
  try {
    replaceTableRows_(TABLES.PRODUCTS,products);replaceTableRows_(TABLES.LIST,list);replaceTableRows_(TABLES.PURCHASES,purchases);replaceTableRows_(TABLES.MOVEMENTS,movements);replaceTableRows_(TABLES.SESSIONS,sessions);
  } catch(error) {
    Object.keys(snapshots).forEach(function(table){try{replaceTableRows_(table,snapshots[table]);}catch(rollbackError){console.error('Rollback da compra rápida falhou em '+table+': '+rollbackError.message);}});throw new Error('A compra rápida foi revertida. '+error.message);
  }
  return {success:true,produto_id:productId,estoque_atual:after,ultimo_preco:number_(product.ultimo_preco),preco_medio:number_(product.preco_medio),stock_status:after<=integer_(product.estoque_minimo)?'low':after<=integer_(product.estoque_minimo)+1?'warning':'healthy',lista_id:listId,lista_status:listItem?LIST_STATUS.PURCHASED:'',valor_total:total,updated_at:isoDateTime_(timestamp),session:publicObject_(session)};
}

function finalizePurchase_(payload) {
  payload=payload||{};
  var sessionId=assertId_(payload.sessao_compra_id,'Sessão de compra');
  assert_(Array.isArray(payload.items) && payload.items.length,'Marque ao menos um item comprado.');

  var snapshots={};
  [TABLES.PRODUCTS,TABLES.LIST,TABLES.PURCHASES,TABLES.MOVEMENTS,TABLES.SESSIONS].forEach(function(table){snapshots[table]=readTable_(table);});
  var products=snapshots[TABLES.PRODUCTS].map(function(x){return Object.assign({},x);});
  var list=snapshots[TABLES.LIST].map(function(x){return Object.assign({},x);});
  var purchases=snapshots[TABLES.PURCHASES].map(function(x){return Object.assign({},x);});
  var movements=snapshots[TABLES.MOVEMENTS].map(function(x){return Object.assign({},x);});
  var sessions=snapshots[TABLES.SESSIONS].map(function(x){return Object.assign({},x);});
  var session=sessions.filter(function(x){return String(x.sessao_compra_id)===sessionId;})[0];
  assert_(session && upper_(session.status)===SESSION_STATUS.OPEN,'A sessão de compra não está aberta.');

  var seen={}, prepared=[], now=now_();
  payload.items.forEach(function(item){
    var productId=assertId_(item.produto_id,'Produto');
    assert_(!seen[productId],'O mesmo produto foi enviado duas vezes.'); seen[productId]=true;
    var product=products.filter(function(p){return String(p.produto_id)===productId && truthy_(p.ativo);})[0];
    var listItem=list.filter(function(l){return String(l.lista_id)===String(item.lista_id) && String(l.produto_id)===productId && upper_(l.status)===LIST_STATUS.PENDING;})[0];
    assert_(product,'Produto ativo não encontrado: '+productId);
    assert_(listItem,'Item pendente não encontrado para '+product.produto+'.');
    var quantity=Math.max(1,integer_(item.quantidade,1));
    var price=Math.max(0,number_(item.preco_unitario,0));
    assert_(price>=0,'Preço inválido para '+product.produto+'.');
    var history=purchases.filter(function(p){return String(p.produto_id)===productId;}).sort(function(a,b){return safeDate_(b.data_compra)-safeDate_(a.data_compra);});
    var previous=history.length?number_(history[0].preco_unitario,0):number_(product.ultimo_preco,0);
    var variation=price>0 && previous>0?roundMoney_(((price-previous)/previous)*100):'';
    prepared.push({product:product,listItem:listItem,quantity:quantity,price:price,total:roundMoney_(quantity*price),previous:previous,variation:variation,note:text_(item.observacao)});
  });

  var grandTotal=0;
  prepared.forEach(function(item){
    var before=Math.max(0,integer_(item.product.estoque_atual,0)), after=before+item.quantity;
    var priorPrices=purchases.filter(function(p){return String(p.produto_id)===String(item.product.produto_id);}).map(function(p){return number_(p.preco_unitario,0);}).filter(function(v){return v>0;});
    item.product.estoque_atual=after; item.product.ultima_compra=now;
    if(item.price>0){item.product.ultimo_preco=item.price;item.product.preco_medio=roundMoney_(mean_(priorPrices.concat(item.price)));}
    item.product.atualizado_em=now;
    item.listItem.status=LIST_STATUS.PURCHASED;
    var purchaseId=uid_('CMP');
    purchases.push({compra_id:purchaseId,sessao_compra_id:sessionId,data_compra:now,mercado_id:session.mercado_id,mercado_nome:session.mercado_nome,produto_id:item.product.produto_id,quantidade:item.quantity,preco_unitario:item.price,valor_total:item.total,preco_anterior:item.previous||'',variacao_preco_pct:item.variation,observacao:item.note});
    movements.push({movimentacao_id:uid_('MOV'),data_hora:now,produto_id:item.product.produto_id,tipo:'ENTRADA',quantidade:item.quantity,estoque_antes:before,estoque_depois:after,origem:'COMPRA',referencia_id:purchaseId,observacao:item.note});
    grandTotal+=item.total;
  });
  grandTotal=roundMoney_(grandTotal);
  session.data_fim=now; session.valor_total=grandTotal; session.total_itens=prepared.length; session.status=SESSION_STATUS.FINISHED;

  try {
    replaceTableRows_(TABLES.PRODUCTS,products); replaceTableRows_(TABLES.LIST,list);
    replaceTableRows_(TABLES.PURCHASES,purchases); replaceTableRows_(TABLES.MOVEMENTS,movements); replaceTableRows_(TABLES.SESSIONS,sessions);
  } catch(error) {
    Object.keys(snapshots).forEach(function(table){try{replaceTableRows_(table,snapshots[table]);}catch(rollbackError){console.error('Rollback falhou em '+table+': '+rollbackError.message);}});
    throw new Error('A compra não foi concluída; o estado anterior foi restaurado. Detalhe: '+error.message);
  }

  var sorted=prepared.slice().sort(function(a,b){return b.total-a.total;});
  return {sessao_compra_id:sessionId,mercado:session.mercado_nome,valor_total:grandTotal,orcamento:number_(session.orcamento),saldo:roundMoney_(number_(session.orcamento)-grandTotal),total_itens:prepared.length,maiores_itens:sorted.slice(0,3).map(function(item){return {produto:item.product.produto,valor:item.total};}),variacoes:prepared.filter(function(item){return item.variation!=='';}).map(function(item){return {produto:item.product.produto,variacao:item.variation};})};
}
