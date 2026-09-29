function upsertProduct_(payload) {
  payload=payload||{};
  var name=text_(payload.produto);
  assert_(name,'Informe o nome do produto.');
  var categoryId=assertId_(payload.categoria_id,'Categoria');
  var category=findRecord_(TABLES.CATEGORIES,'categoria_id',categoryId);
  assert_(category && truthy_(category.ativo),'Selecione uma categoria ativa.');
  var stock=Math.max(0,integer_(payload.estoque_atual,0));
  var minimum=Math.max(0,integer_(payload.estoque_minimo,0));
  var ideal=Math.max(0,integer_(payload.estoque_ideal,0));
  assert_(ideal>=minimum,'O estoque ideal deve ser maior ou igual ao mínimo.');
  var id=text_(payload.produto_id);
  var allProducts=readTable_(TABLES.PRODUCTS);
  var duplicate=allProducts.filter(function(product){
    return String(product.produto_id)!==id && truthy_(product.ativo) && normalizeName_(product.produto)===normalizeName_(name);
  })[0];
  assert_(!duplicate,'Já existe um produto ativo com esse nome.');
  var barcode=text_(payload.barcode).replace(/\s+/g,'');
  if(barcode){
    var barcodeDuplicate=allProducts.filter(function(product){return String(product.produto_id)!==id && text_(product.barcode)===barcode;})[0];
    assert_(!barcodeDuplicate,'Este código de barras já está vinculado a '+barcodeDuplicate.produto+'.');
  }
  var changes={
    produto:name,categoria_id:categoryId,estoque_atual:stock,estoque_minimo:minimum,estoque_ideal:ideal,
    favorito:truthy_(payload.favorito),ativo:true,lista_auto:payload.lista_auto!==false && !['false','0'].includes(String(payload.lista_auto).toLowerCase()),
    unidade_padrao:text_(payload.unidade_padrao)||'unidade',observacao:text_(payload.observacao),
    recorrente:truthy_(payload.recorrente),intervalo_dias:truthy_(payload.recorrente)?Math.max(1,integer_(payload.intervalo_dias,30)):'',
    barcode:barcode,barcode_type:text_(payload.barcode_type),marca:text_(payload.marca),descricao_embalagem:text_(payload.descricao_embalagem),atualizado_em:now_()
  };
  if(id){
    var old=findRecord_(TABLES.PRODUCTS,'produto_id',id);
    assert_(old,'Produto não encontrado.');
    updateRecord_(TABLES.PRODUCTS,'produto_id',id,changes);
    if(number_(old.estoque_atual)!==stock) appendMovement_(id,'AJUSTE',Math.abs(stock-number_(old.estoque_atual)),number_(old.estoque_atual),stock,'EDICAO_PRODUTO','',text_(payload.observacao));
    return id;
  }
  id=uid_('PRD');
  changes.produto_id=id;
  changes.criado_em=now_();
  changes.ultima_compra=''; changes.ultimo_preco=''; changes.preco_medio='';
  appendObjects_(TABLES.PRODUCTS,[changes]);
  if(stock) appendMovement_(id,'ENTRADA',stock,0,stock,'CADASTRO','','Estoque inicial');
  return id;
}

function adjustStock_(productId, delta, setToZero) {
  productId=assertId_(productId,'Produto');
  var products=readTable_(TABLES.PRODUCTS), originalProducts=products.map(function(item){return Object.assign({},item);});
  var movements=readTable_(TABLES.MOVEMENTS), originalMovements=movements.map(function(item){return Object.assign({},item);});
  var target=null, movement=null;
  products.forEach(function(product){
    if(String(product.produto_id)===productId){
      target=product;
      var before=Math.max(0,integer_(product.estoque_atual,0));
      var after=setToZero?0:Math.max(0,before+integer_(delta,0));
      product.estoque_atual=after; product.atualizado_em=now_();
      if(before!==after) movement={movimentacao_id:uid_('MOV'),data_hora:now_(),produto_id:productId,tipo:after>before?'ENTRADA':'SAIDA',quantidade:Math.abs(after-before),estoque_antes:before,estoque_depois:after,origem:setToZero?'ZEROU':'AJUSTE_APP',referencia_id:'',observacao:''};
    }
  });
  assert_(target && truthy_(target.ativo),'Produto ativo não encontrado.');
  if(!movement) return;
  movements.push(movement);
  try { replaceTableRows_(TABLES.PRODUCTS,products); replaceTableRows_(TABLES.MOVEMENTS,movements); }
  catch(error){
    try { replaceTableRows_(TABLES.PRODUCTS,originalProducts); replaceTableRows_(TABLES.MOVEMENTS,originalMovements); } catch(rollbackError) { console.error('Rollback do estoque falhou: '+rollbackError.message); }
    throw new Error('O estoque não foi alterado. Detalhe: '+error.message);
  }
}

function appendMovement_(productId,type,quantity,before,after,origin,referenceId,note) {
  appendObjects_(TABLES.MOVEMENTS,[{
    movimentacao_id:uid_('MOV'),data_hora:now_(),produto_id:productId,tipo:type,quantidade:quantity,
    estoque_antes:before,estoque_depois:after,origem:origin,referencia_id:referenceId||'',observacao:note||''
  }]);
}

function upsertCategory_(payload) {
  payload=payload||{}; var name=text_(payload.categoria); assert_(name,'Informe o nome da categoria.');
  var id=text_(payload.categoria_id), all=readTable_(TABLES.CATEGORIES);
  assert_(!all.some(function(c){return String(c.categoria_id)!==id && truthy_(c.ativo) && normalizeName_(c.categoria)===normalizeName_(name);}), 'Já existe uma categoria ativa com esse nome.');
  if(id){ updateRecord_(TABLES.CATEGORIES,'categoria_id',id,{categoria:name,icone:text_(payload.icone)||'category',ativo:true});invalidateReferenceCache_(TABLES.CATEGORIES);return id; }
  id=uid_('CAT');
  appendObjects_(TABLES.CATEGORIES,[{categoria_id:id,categoria:name,icone:text_(payload.icone)||'category',ordem:all.length+1,ativo:true}]);
  invalidateReferenceCache_(TABLES.CATEGORIES);return id;
}

function reorderCategories_(categoryIds) {
  assert_(Array.isArray(categoryIds),'Ordem de categorias inválida.');
  var rank={}; categoryIds.forEach(function(id,index){rank[String(id)]=index+1;});
  var records=readTable_(TABLES.CATEGORIES);
  records.forEach(function(category){if(rank[String(category.categoria_id)]) category.ordem=rank[String(category.categoria_id)];});
  replaceTableRows_(TABLES.CATEGORIES,records);
  invalidateReferenceCache_(TABLES.CATEGORIES);
}

function validateCategoryArchive_(categoryId, archived) {
  if(!archived) return;
  var inUse=readTable_(TABLES.PRODUCTS).some(function(product){return truthy_(product.ativo) && String(product.categoria_id)===String(categoryId);});
  assert_(!inUse,'Arquive ou mova os produtos ativos desta categoria primeiro.');
}

function upsertMarket_(payload) {
  payload=payload||{}; var name=text_(payload.mercado); assert_(name,'Informe o nome do mercado.');
  var id=text_(payload.mercado_id), all=readTable_(TABLES.MARKETS),originalMarkets=all.map(function(market){return Object.assign({},market);}),originalConfig=readTable_(TABLES.CONFIG),currentDefault=text_(configMap_().MERCADO_PADRAO);
  assert_(!all.some(function(m){return String(m.mercado_id)!==id && normalizeName_(m.mercado)===normalizeName_(name);}), 'Já existe um mercado com esse nome, inclusive entre os arquivados.');
  var timestamp=now_(),changes={mercado:name,ativo:true,favorito:truthy_(payload.favorito),observacao:text_(payload.observacao),atualizado_em:timestamp};
  if(id){
    var current=all.filter(function(m){return String(m.mercado_id)===id;})[0];assert_(current,'Mercado não encontrado.');
    Object.keys(changes).forEach(function(key){current[key]=changes[key];});
    if(!current.criado_em) current.criado_em=timestamp;
    changes=current;
  } else {id=uid_('MRC');changes.mercado_id=id;changes.criado_em=timestamp;all.push(changes);}
  try {
    replaceTableRows_(TABLES.MARKETS,all);invalidateReferenceCache_(TABLES.MARKETS);
    if(truthy_(payload.usar_como_padrao)) upsertConfigBatch_({MERCADO_PADRAO:id},false);
    else if(currentDefault===id) upsertConfigBatch_({MERCADO_PADRAO:''},false);
  } catch(error) {
    try{replaceTableRows_(TABLES.MARKETS,originalMarkets);replaceTableRows_(TABLES.CONFIG,originalConfig);invalidateReferenceCache_();}catch(rollbackError){console.error('Rollback de mercado falhou: '+rollbackError.message);}
    throw new Error('O mercado não foi salvo. '+error.message);
  }
  var saved=publicObject_(changes);saved.usar_como_padrao=String(configMap_().MERCADO_PADRAO)===id;
  return saved;
}
