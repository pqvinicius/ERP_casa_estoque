/**
 * Testes de regressão em uma planilha temporária isolada.
 * Não é executado automaticamente e não toca nos dados da planilha principal.
 */
function runRegressionTests() {
  var temporary=SpreadsheetApp.create('CASA_TESTE_'+Date.now()),results=[],started=Date.now();
  TEST_SPREADSHEET_ID_=temporary.getId();invalidateReferenceCache_();
  function test(name,callback){var begin=Date.now();try{callback();results.push({teste:name,status:'PASSOU',duracao_ms:Date.now()-begin,erro:''});}catch(error){results.push({teste:name,status:'FALHOU',duracao_ms:Date.now()-begin,erro:error.message});}}
  try {
    ensureAppReady_();
    var marketId='',productId='';
    test('1. criar mercado',function(){var saved=saveMarket({mercado:'Mercado Teste',observacao:'isolado',favorito:false,usar_como_padrao:false});marketId=saved.mercado_id;assert_(marketId,'ID não gerado.');});
    test('2. criar mercado favorito',function(){var saved=saveMarket({mercado:'Mercado Favorito',favorito:true,usar_como_padrao:false});assert_(truthy_(saved.favorito),'Favorito não persistido.');});
    test('3. definir mercado padrão',function(){var saved=saveMarket({mercado_id:marketId,mercado:'Mercado Teste',favorito:false,usar_como_padrao:true});assert_(saved.usar_como_padrao&&String(configMap_().MERCADO_PADRAO)===marketId,'Padrão não persistido.');});
    test('4. editar mercado e remover padrão',function(){var saved=saveMarket({mercado_id:marketId,mercado:'Mercado Teste Editado',observacao:'editado',favorito:true,usar_como_padrao:false});assert_(saved.mercado==='Mercado Teste Editado','Edição não persistida.');assert_(!saved.usar_como_padrao&&!text_(configMap_().MERCADO_PADRAO),'Mercado padrão não foi limpo.');});
    test('5. impedir mercado duplicado',function(){var failed=false;try{saveMarket({mercado:'  mercado teste editado  ',favorito:false,usar_como_padrao:false});}catch(error){failed=true;}assert_(failed,'Nome duplicado foi aceito.');});
    test('6. salvar configurações',function(){var saved=saveSettings({ORCAMENTO_MENSAL:1500,LISTA_AUTOMATICA:true});assert_(number_(saved.ORCAMENTO_MENSAL)===1500&&truthy_(saved.LISTA_AUTOMATICA),'Configurações divergentes.');});
    test('7. alterar orçamento',function(){var saved=saveSettings({ORCAMENTO_MENSAL:1777.55});assert_(number_(saved.ORCAMENTO_MENSAL)===1777.55,'Orçamento divergente.');});
    test('8. alterar próxima compra',function(){var saved=saveSettings({PROXIMA_COMPRA:'2026-10-03'});assert_(saved.PROXIMA_COMPRA==='2026-10-03','Data divergente.');});
    withDocumentLock_(function(){productId=upsertProduct_({produto:'Produto Teste',categoria_id:'CAT013',estoque_atual:2,estoque_minimo:1,estoque_ideal:4,lista_auto:true});});
    test('9. alterar estoque +1',function(){var result=adjustStock(productId,1,false);assert_(result.estoque_atual===3,'Resultado esperado: 3.');});
    test('10. alterar estoque -1',function(){var result=adjustStock(productId,-1,false);assert_(result.estoque_atual===2,'Resultado esperado: 2.');});
    test('11. cinco incrementos rápidos',function(){var result;for(var index=0;index<5;index++)result=adjustStock(productId,1,false);assert_(result.estoque_atual===7,'Incrementos perdidos.');});
    test('12. + e - alternadamente',function(){var before=number_(findRecord_(TABLES.PRODUCTS,'produto_id',productId).estoque_atual);for(var index=0;index<4;index++){adjustStock(productId,1,false);adjustStock(productId,-1,false);}var after=number_(findRecord_(TABLES.PRODUCTS,'produto_id',productId).estoque_atual);assert_(before===after,'Saldo foi alterado.');});
    test('13. estoque zerar',function(){var result=adjustStock(productId,0,true);assert_(result.estoque_atual===0,'Estoque não zerado.');});
    test('14. entrada automática na lista',function(){var pending=readTable_(TABLES.LIST).filter(function(item){return String(item.produto_id)===productId&&upper_(item.status)===LIST_STATUS.PENDING;})[0];assert_(pending&&upper_(pending.origem)===LIST_ORIGIN.LOW_STOCK,'Item automático ausente.');});
    test('15. saída automática da lista',function(){var result=adjustStock(productId,5,false);assert_(result.saiu_lista,'Item não saiu da lista.');});
    test('16. erro backend preserva valor',function(){var before=findRecord_(TABLES.PRODUCTS,'produto_id',productId).estoque_atual,failed=false;try{adjustStock('ID_INEXISTENTE',1,false);}catch(error){failed=true;}var after=findRecord_(TABLES.PRODUCTS,'produto_id',productId).estoque_atual;assert_(failed&&before===after,'Erro alterou o estoque.');});
    test('17. serialização de duas alterações',function(){var before=number_(findRecord_(TABLES.PRODUCTS,'produto_id',productId).estoque_atual);adjustStock(productId,1,false);adjustStock(productId,1,false);var after=number_(findRecord_(TABLES.PRODUCTS,'produto_id',productId).estoque_atual);assert_(after===before+2,'Uma alteração foi perdida.');});
    test('18. concluir código desconhecido',function(){var scan=recordBarcodeScan({barcode:'7890000000001',barcode_type:'EAN_13'}),done=completeBarcodeImport(scan.importacao_id,productId);assert_(upper_(done.status)==='IMPORTADO'&&number_(done.itens_associados)===1,'Leitura não foi concluída.');});
    test('19. cancelar importação pendente',function(){var draft=saveImportDraft({tipo:'CUPOM_OCR',origem:'teste',itens_detectados:1}),cancelled=cancelImport(draft.importacao_id);assert_(upper_(cancelled.status)==='CANCELADO','Importação não foi cancelada.');});
    test('20. preservar data local',function(){assert_(isoDate_(inputDate_('2026-10-03'))==='2026-10-03','Data local sofreu deslocamento de fuso.');});
    test('healthCheck',function(){var health=healthCheck_();assert_(health.ok,health.problemas.join('; '));});
  } finally {
    TEST_SPREADSHEET_ID_='';invalidateReferenceCache_();
    try{DriveApp.getFileById(temporary.getId()).setTrashed(true);}catch(error){console.warn('Remova manualmente a planilha temporária '+temporary.getId());}
  }
  var report={started_at:isoDateTime_(new Date(started)),duration_ms:Date.now()-started,passed:results.filter(function(result){return result.status==='PASSOU';}).length,failed:results.filter(function(result){return result.status==='FALHOU';}).length,results:results};console.log(JSON.stringify(report));return report;
}

/** Hotfix: cancelamento de compra e resets, sempre em planilha temporária. */
function runHotfixRegressionTests() {
  var temporary=SpreadsheetApp.create('CASA_HOTFIX_TESTE_'+Date.now()),results=[],started=Date.now();
  TEST_SPREADSHEET_ID_=temporary.getId();invalidateReferenceCache_();
  function test(name,callback){var begin=Date.now();try{callback();results.push({teste:name,status:'PASSOU',duracao_ms:Date.now()-begin,erro:''});}catch(error){results.push({teste:name,status:'FALHOU',duracao_ms:Date.now()-begin,erro:error.message});}}
  try {
    ensureAppReady_();
    var log=temporary.insertSheet('APP_LOGS');log.getRange(1,1,1,4).setValues([['timestamp','operation','success','duration_ms']]);
    var market=saveMarket({mercado:'Mercado Hotfix',favorito:true,usar_como_padrao:true}),marketId=market.mercado_id,productId='';
    withDocumentLock_(function(){productId=upsertProduct_({produto:'Produto Hotfix',categoria_id:'CAT013',estoque_atual:3,estoque_minimo:1,estoque_ideal:4,lista_auto:false});upsertListItem_({produto_id:productId,quantidade:2,prioridade:'NORMAL'});});
    var initialList=readTable_(TABLES.LIST).length,initialStock=number_(findRecord_(TABLES.PRODUCTS,'produto_id',productId).estoque_atual),sessionId='',firstCancel=null;
    test('2. estado sem sessão não exige mutação backend',function(){assert_(!readTable_(TABLES.SESSIONS).length&&readTable_(TABLES.LIST).length===initialList,'Estado local inicial divergente.');});
    test('1. cancelar sessão aberta',function(){var startedSession=startPurchaseSession({mercado_id:marketId,orcamento:300});sessionId=startedSession.session.sessao_compra_id;firstCancel=cancelPurchaseSession(sessionId);assert_(firstCancel.success&&firstCancel.status===SESSION_STATUS.CANCELLED,'Sessão não cancelada.');});
    test('3. clique duplo é idempotente',function(){var repeated=cancelPurchaseSession(sessionId);assert_(repeated.success&&repeated.already_cancelled,'Segunda chamada não foi tratada como no-op.');});
    test('4. falha backend não altera dados',function(){var before=readTable_(TABLES.SESSIONS).length,failed=false;try{cancelPurchaseSession('SES_INEXISTENTE');}catch(error){failed=true;}assert_(failed&&readTable_(TABLES.SESSIONS).length===before,'Falha alterou sessões.');});
    test('5. sessão finalizada é rejeitada',function(){var open=startPurchaseSession({mercado_id:marketId,orcamento:50}).session;updateRecord_(TABLES.SESSIONS,'sessao_compra_id',open.sessao_compra_id,{status:SESSION_STATUS.FINISHED,data_fim:now_()});var failed=false;try{cancelPurchaseSession(open.sessao_compra_id);}catch(error){failed=true;}assert_(failed,'Sessão finalizada foi cancelada.');});
    test('6. sessão já cancelada permanece cancelada',function(){var current=findRecord_(TABLES.SESSIONS,'sessao_compra_id',sessionId);assert_(upper_(current.status)===SESSION_STATUS.CANCELLED,'Status cancelado foi alterado.');});
    test('7. lista permanece intacta',function(){assert_(readTable_(TABLES.LIST).length===initialList&&upper_(readTable_(TABLES.LIST)[0].status)===LIST_STATUS.PENDING,'Lista foi alterada pelo cancelamento.');});
    test('8. estoque permanece intacto',function(){assert_(number_(findRecord_(TABLES.PRODUCTS,'produto_id',productId).estoque_atual)===initialStock,'Estoque foi alterado pelo cancelamento.');});
    appendObjects_(TABLES.PURCHASES,[{compra_id:uid_('CMP'),sessao_compra_id:sessionId,data_compra:now_(),mercado_id:marketId,mercado_nome:'Mercado Hotfix',produto_id:productId,quantidade:1,preco_unitario:10,valor_total:10}]);
    var beforePreferences={products:readTable_(TABLES.PRODUCTS).length,markets:readTable_(TABLES.MARKETS).length,purchases:readTable_(TABLES.PURCHASES).length};saveSettings({ORCAMENTO_MENSAL:999,LISTA_AUTOMATICA:false,PREVISAO_ATIVA:true});var preferences=resetPreferencesToDefaults();
    test('9. reset de preferências preserva produtos',function(){assert_(readTable_(TABLES.PRODUCTS).length===beforePreferences.products,'Produtos foram alterados.');});
    test('10. reset de preferências preserva mercados',function(){assert_(readTable_(TABLES.MARKETS).length===beforePreferences.markets,'Mercados foram alterados.');});
    test('11. reset de preferências preserva compras',function(){assert_(readTable_(TABLES.PURCHASES).length===beforePreferences.purchases,'Compras foram alteradas.');});
    test('12. config volta ao default',function(){var defaults=getDefaultConfig_();assert_(preferences.success&&number_(preferences.config.ORCAMENTO_MENSAL)===defaults.ORCAMENTO_MENSAL&&truthy_(preferences.config.LISTA_AUTOMATICA),'Defaults não restaurados.');});
    appendObjects_(TABLES.ALIASES,[{alias_id:uid_('ALS'),produto_id:productId,texto_normalizado:'produto hotfix',texto_original:'Produto Hotfix',origem:'TESTE',vezes_utilizado:1,criado_em:now_(),atualizado_em:now_()}]);
    saveImportDraft({tipo:'CUPOM_OCR',origem:'hotfix',itens_detectados:1});
    var openForReset=startPurchaseSession({mercado_id:marketId,orcamento:100}).session,categoriesBefore=JSON.stringify(readTable_(TABLES.CATEGORIES).map(publicObject_));cachedReferenceTable_(TABLES.MARKETS);cachedReferenceTable_(TABLES.CONFIG);
    var invalidFailed=false;try{resetAllDataPreserveCategories({confirmationText:'ERRADO'});}catch(error){invalidFailed=true;}assert_(invalidFailed,'Confirmação inválida foi aceita.');
    var full=resetAllDataPreserveCategories({confirmationText:'REDEFINIR'});
    test('13. reset total apaga produtos',function(){assert_(!readTable_(TABLES.PRODUCTS).length,'Produtos restantes.');});
    test('14. reset total apaga mercados',function(){assert_(!readTable_(TABLES.MARKETS).length,'Mercados restantes.');});
    test('15. reset total apaga compras',function(){assert_(!readTable_(TABLES.PURCHASES).length,'Compras restantes.');});
    test('16. reset total apaga movimentações',function(){assert_(!readTable_(TABLES.MOVEMENTS).length,'Movimentações restantes.');});
    test('17. reset total apaga aliases',function(){assert_(!readTable_(TABLES.ALIASES).length,'Aliases restantes.');});
    test('18. reset total apaga importações',function(){assert_(!readTable_(TABLES.IMPORTS).length,'Importações restantes.');});
    test('19. categorias são preservadas após bootstrap',function(){ensureAppReady_();assert_(JSON.stringify(readTable_(TABLES.CATEGORIES).map(publicObject_))===categoriesBefore,'Categorias divergentes após novo bootstrap.');});
    test('20. configurações são resetadas',function(){var defaults=getDefaultConfig_(),actual=configMap_();assert_(Object.keys(defaults).every(function(key){return String(actual[key])===String(defaults[key]);}),'CONFIG divergente.');});
    test('21. APP_VERSION é preservada',function(){assert_(String(configMap_().APP_VERSION)===APP.VERSION,'APP_VERSION alterada.');});
    test('22. execução dupla não quebra',function(){var repeated=resetAllDataPreserveCategories({confirmationText:'REDEFINIR'});assert_(repeated.success&&repeated.health.ok,'Segundo reset falhou.');});
    test('23. sessão aberta é removida',function(){assert_(openForReset.sessao_compra_id&&!readTable_(TABLES.SESSIONS).length,'Sessão fantasma permaneceu.');});
    test('24. cache preenchido é invalidado',function(){assert_(!cachedReferenceTable_(TABLES.MARKETS).length&&number_(configMap_().ORCAMENTO_MENSAL)===number_(getDefaultConfig_().ORCAMENTO_MENSAL),'Cache antigo permaneceu.');});
    test('25. resposta permite bootstrap local mínimo',function(){assert_(full.success&&Array.isArray(full.categories)&&full.config&&full.appVersion===APP.VERSION&&full.health.ok,'Resposta mínima incompleta.');});
  } finally {
    TEST_SPREADSHEET_ID_='';invalidateReferenceCache_();
    try{DriveApp.getFileById(temporary.getId()).setTrashed(true);}catch(error){console.warn('Remova manualmente a planilha temporária '+temporary.getId());}
  }
  var report={started_at:isoDateTime_(new Date(started)),duration_ms:Date.now()-started,passed:results.filter(function(result){return result.status==='PASSOU';}).length,failed:results.filter(function(result){return result.status==='FALHOU';}).length,results:results};console.log(JSON.stringify(report));return report;
}
