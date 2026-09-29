function buildAppData_() {
  var categories=cachedReferenceTable_(TABLES.CATEGORIES).sort(function(a,b){return number_(a.ordem)-number_(b.ordem);});
  var categoryMap={}; categories.forEach(function(c){categoryMap[String(c.categoria_id)]=c;});
  var products=readTable_(TABLES.PRODUCTS), activeProducts=products.filter(function(p){return truthy_(p.ativo);});
  var productMap={}; activeProducts.forEach(function(p){productMap[String(p.produto_id)]=p;});
  var pending=readTable_(TABLES.LIST).filter(function(i){return upper_(i.status)===LIST_STATUS.PENDING;});
  var purchases=readTable_(TABLES.PURCHASES), sessions=readTable_(TABLES.SESSIONS);
  var config=configMap_(), month=monthKey_(now_());
  var spentThisMonth=roundMoney_(sessions.filter(function(s){return upper_(s.status)===SESSION_STATUS.FINISHED && monthKey_(s.data_fim||s.data_inicio)===month;}).reduce(function(sum,s){return sum+number_(s.valor_total);},0));
  var previousDate=new Date(now_().getFullYear(),now_().getMonth()-1,1), previousMonth=monthKey_(previousDate);
  var spentPrevious=roundMoney_(sessions.filter(function(s){return upper_(s.status)===SESSION_STATUS.FINISHED && monthKey_(s.data_fim||s.data_inicio)===previousMonth;}).reduce(function(sum,s){return sum+number_(s.valor_total);},0));
  var budget=Math.max(0,number_(config.ORCAMENTO_MENSAL,0)), percent=budget?roundMoney_(spentThisMonth/budget*100):0;
  var decoratedProducts=activeProducts.map(function(p){
    var copy=publicObject_(p), cat=categoryMap[String(p.categoria_id)];
    copy.categoria=cat?cat.categoria:'Outros'; copy.categoria_icone=cat&&cat.icone?cat.icone:'category';
    copy.estoque_atual=integer_(p.estoque_atual); copy.estoque_minimo=integer_(p.estoque_minimo); copy.estoque_ideal=integer_(p.estoque_ideal);
    copy.ultimo_preco=number_(p.ultimo_preco); copy.preco_medio=number_(p.preco_medio); copy.favorito=truthy_(p.favorito); copy.lista_auto=truthy_(p.lista_auto); copy.recorrente=truthy_(p.recorrente);
    copy.stock_status=copy.estoque_atual<=copy.estoque_minimo?'low':copy.estoque_atual<=copy.estoque_minimo+1?'warning':'healthy'; return copy;
  }).sort(function(a,b){return String(a.categoria).localeCompare(String(b.categoria),'pt-BR')||String(a.produto).localeCompare(String(b.produto),'pt-BR');});
  var decoratedList=pending.map(function(item){
    var copy=publicObject_(item), product=productMap[String(item.produto_id)], cat=product?categoryMap[String(product.categoria_id)]:null;
    copy.produto=product?product.produto:'Produto arquivado'; copy.categoria=cat?cat.categoria:'Outros'; copy.categoria_id=product?product.categoria_id:''; copy.ultimo_preco=product?number_(product.ultimo_preco):0; copy.valor_estimado=roundMoney_(number_(copy.quantidade,1)*copy.ultimo_preco); return copy;
  }).sort(function(a,b){return String(a.categoria).localeCompare(String(b.categoria),'pt-BR')||String(a.produto).localeCompare(String(b.produto),'pt-BR');});
  var monthly=monthlySpending_(sessions,12), byCategory=spendingByCategory_(purchases,productMap,categoryMap), byMarket=spendingByMarket_(sessions);
  var alerts=[];
  var low=decoratedProducts.filter(function(p){return p.stock_status==='low';}).length;
  if(low) alerts.push(low+' '+(low===1?'produto está acabando':'produtos estão acabando'));
  if(decoratedList.length) alerts.push(decoratedList.length+' '+(decoratedList.length===1?'item aguarda compra':'itens aguardam compra'));
  if(spentPrevious>0){var change=Math.round((spentThisMonth-spentPrevious)/spentPrevious*100); if(change) alerts.push('Você gastou '+Math.abs(change)+'% '+(change>0?'a mais':'a menos')+' que no mês passado');}
  var publicConfig={}; Object.keys(config).forEach(function(key){publicConfig[key]=serializeValue_(config[key]);});
  return {
    version:APP.VERSION,generated_at:isoDateTime_(now_),products:decoratedProducts,categories:categories.filter(function(c){return truthy_(c.ativo);}).map(publicObject_),
    list:decoratedList,markets:cachedReferenceTable_(TABLES.MARKETS).filter(function(m){return truthy_(m.ativo);}).map(publicObject_),
    sessions:sessions.filter(function(s){return upper_(s.status)!==SESSION_STATUS.CANCELLED;}).sort(function(a,b){return safeDate_(b.data_inicio)-safeDate_(a.data_inicio);}).slice(0,40).map(publicObject_),
    open_session:(function(){var s=sessions.filter(function(x){return upper_(x.status)===SESSION_STATUS.OPEN;})[0];return s?publicObject_(s):null;})(),config:publicConfig,
    summary:{produtos_ativos:activeProducts.length,categorias_ativas:categories.filter(function(c){return truthy_(c.ativo);}).length,estoques_baixos:low,itens_lista:decoratedList.length,gasto_mes:spentThisMonth,orcamento_mensal:budget,orcamento_percentual:percent,saldo_orcamento:roundMoney_(budget-spentThisMonth),estimativa_lista:roundMoney_(decoratedList.reduce(function(sum,i){return sum+number_(i.valor_estimado);},0)),ticket_medio:roundMoney_(mean_(sessions.filter(function(s){return upper_(s.status)===SESSION_STATUS.FINISHED;}).map(function(s){return number_(s.valor_total);})))},
    favorites:decoratedProducts.filter(function(p){return p.favorito;}).slice(0,8),alerts:alerts,analytics:{monthly:monthly,by_category:byCategory,by_market:byMarket}
  };
}

function monthlySpending_(sessions,limit) {
  var map={}; sessions.filter(function(s){return upper_(s.status)===SESSION_STATUS.FINISHED;}).forEach(function(s){var key=monthKey_(s.data_fim||s.data_inicio);map[key]=roundMoney_((map[key]||0)+number_(s.valor_total));});
  return Object.keys(map).sort().slice(-limit).map(function(key){return {month:key,value:map[key]};});
}
function spendingByCategory_(purchases,productMap,categoryMap) {
  var map={}; purchases.forEach(function(p){var product=productMap[String(p.produto_id)],cat=product&&categoryMap[String(product.categoria_id)],name=cat?cat.categoria:'Outros';map[name]=roundMoney_((map[name]||0)+number_(p.valor_total));});
  return Object.keys(map).map(function(name){return {label:name,value:map[name]};}).sort(function(a,b){return b.value-a.value;}).slice(0,8);
}
function spendingByMarket_(sessions) {
  var map={}; sessions.filter(function(s){return upper_(s.status)===SESSION_STATUS.FINISHED;}).forEach(function(s){var name=text_(s.mercado_nome)||'Sem mercado';map[name]=roundMoney_((map[name]||0)+number_(s.valor_total));});
  return Object.keys(map).map(function(name){return {label:name,value:map[name]};}).sort(function(a,b){return b.value-a.value;});
}

function buildProductDetails_(productId) {
  var product=findRecord_(TABLES.PRODUCTS,'produto_id',assertId_(productId,'Produto')); assert_(product,'Produto não encontrado.');
  var history=readTable_(TABLES.PURCHASES).filter(function(p){return String(p.produto_id)===String(productId);}).sort(function(a,b){return safeDate_(a.data_compra)-safeDate_(b.data_compra);});
  var prices=history.map(function(p){return number_(p.preco_unitario);}).filter(function(v){return v>0;});
  var byMarket={}; history.forEach(function(p){var price=number_(p.preco_unitario);if(price<=0)return;var name=text_(p.mercado_nome)||'Sem mercado';(byMarket[name]=byMarket[name]||[]).push(price);});
  var p25=roundMoney_(percentile_(prices,.25)),p75=roundMoney_(percentile_(prices,.75)),last=prices.length?prices[prices.length-1]:0;
  var classification=prices.length<4?'Histórico insuficiente':last<=p25?'Preço baixo':last>=p75?'Preço alto':'Preço normal';
  return {product:publicObject_(product),stats:{ultimo:last,anterior:prices.length>1?prices[prices.length-2]:0,medio:roundMoney_(mean_(prices)),mediana:roundMoney_(percentile_(prices,.5)),minimo:prices.length?Math.min.apply(null,prices):0,maximo:prices.length?Math.max.apply(null,prices):0,p25:p25,p75:p75,classificacao:classification,observacoes:prices.length,variacao:history.length?history[history.length-1].variacao_preco_pct:''},history:history.map(publicObject_),markets:Object.keys(byMarket).map(function(name){return {market:name,average:roundMoney_(mean_(byMarket[name])),last:byMarket[name][byMarket[name].length-1],samples:byMarket[name].length};}),forecast:calculateForecast_(product,history,configMap_().PROXIMA_COMPRA)};
}

function buildPurchaseDetails_(sessionId) {
  var session=findRecord_(TABLES.SESSIONS,'sessao_compra_id',assertId_(sessionId,'Sessão')); assert_(session,'Sessão não encontrada.');
  var productMap={};readTable_(TABLES.PRODUCTS).forEach(function(p){productMap[String(p.produto_id)]=p.produto;});
  var items=readTable_(TABLES.PURCHASES).filter(function(p){return String(p.sessao_compra_id)===String(sessionId);}).map(function(p){var x=publicObject_(p);x.produto=productMap[String(p.produto_id)]||'Produto arquivado';return x;});
  return {session:publicObject_(session),items:items};
}

function buildArchivedRecords_() {
  return {products:readTable_(TABLES.PRODUCTS).filter(function(x){return !truthy_(x.ativo);}).map(publicObject_),categories:readTable_(TABLES.CATEGORIES).filter(function(x){return !truthy_(x.ativo);}).map(publicObject_),markets:readTable_(TABLES.MARKETS).filter(function(x){return !truthy_(x.ativo);}).map(publicObject_)};
}
