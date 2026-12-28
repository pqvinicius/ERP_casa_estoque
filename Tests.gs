/**
 * Testes de regressão em planilhas temporárias isoladas (nunca tocam a planilha principal).
 * Execute pelo editor: runRegressionTests(). Retorna {passed, failed, results:[{teste,status,duracao_ms,erro}]}.
 * runHotfixRegressionTests() é mantido como alias.
 */
function runRegressionTests() {
  var report = {started_at: isoDateTime_(now_()), suites: []}, started = Date.now();
  report.suites.push(runTestSuite_('PARTE W — regressão obrigatória', regressionSuite_));
  report.suites.push(runTestSuite_('PARTE A/B/V — linhas residuais, reset e migração', residueSuite_));
  report.suites.push(runTestSuite_('PARTE X — V2.2 backend', importSuite_));
  report.suites.push(runTestSuite_('PARTE F — fallbacks gratuitos', fallbackSuite_));
  report.suites.push(runTestSuite_('PARTE R — associar cupom a compra existente', reconcileSuite_));
  report.suites.push(runTestSuite_('PARTE E — regras de estoque baixo/alerta', stockRuleSuite_));
  report.suites.push(runTestSuite_('PARTE G — governança (flags e ambiente)', governanceSuite_));
  report.suites.push(runTestSuite_('PARTE S — analytics materializado', statsSuite_));
  report.suites.push(runTestSuite_('PARTE I — inteligência de preço, orçamento e projeção', insightsSuite_));
  report.suites.push(runTestSuite_('PARTE C — comparador de cesta', basketSuite_));
  report.suites.push(runTestSuite_('PARTE L — consumo e lista inteligente 2.0', listV2Suite_));
  report.suites.push(runTestSuite_('PARTE H — casa: consumo, descarte, local e cestas', householdSuite_));
  report.suites.push(runTestSuite_('PARTE D — desfazer, histórico de importações e alias por mercado', undoImportSuite_));
  report.suites.push(runTestSuite_('PARTE Y — local-first: sync incremental, concorrência e idempotência', syncSuite_));
  report.suites.push(runTestSuite_('PARTE K — unidade de estoque (unidade, contagem, estimada, medida)', stockUnitsSuite_));
  report.results = []; report.suites.forEach(function (suite) { report.results = report.results.concat(suite.results); });
  report.passed = report.results.filter(function (r) { return r.status === 'PASSOU'; }).length;
  report.failed = report.results.filter(function (r) { return r.status === 'FALHOU'; }).length;
  report.duration_ms = Date.now() - started;
  console.log('Regressão: ' + report.passed + ' passaram, ' + report.failed + ' falharam em ' + report.duration_ms + ' ms');
  report.suites.forEach(function (suite) { console.log(suite.suite + ': ' + suite.passed + '/' + (suite.passed + suite.failed)); });
  report.results.filter(function (r) { return r.status === 'FALHOU'; }).forEach(function (r) { console.log('FALHOU ' + r.teste + ' → ' + r.erro); });
  return report;
}

/**
 * Mede SOMENTE os endpoints (sem verificações dos testes) em uma planilha temporária com volume realista
 * (40 produtos, 400 movimentações, 90 compras). Execute pelo editor: runPerformanceBenchmark(10).
 * Retorna e registra P50/P95/máx por operação para comparar com as metas (P50 < 1 s, P95 < 2,5 s).
 */
function runPerformanceBenchmark(iterations) {
  iterations = Math.max(3, Math.min(30, integer_(iterations, 10)));
  var temporary = SpreadsheetApp.create('CASA_BENCH_' + Date.now()), previous = TEST_SPREADSHEET_ID_, samples = {}, started = Date.now();
  function measure(op, callback) { var begin = Date.now(); callback(); (samples[op] = samples[op] || []).push(Date.now() - begin); }
  TEST_SPREADSHEET_ID_ = temporary.getId(); SS_MEMO_ = null; resetRepositoryMemo_(); invalidateAllCaches_();
  try {
    setupApp();
    var now = now_(), products = [], movements = [], purchases = [];
    for (var i = 0; i < 40; i++) products.push({produto_id: 'PRD_B' + i, produto: 'Produto ' + i, categoria_id: DEFAULT_CATEGORIES[i % 13][0], estoque_atual: 5, estoque_minimo: 1, estoque_ideal: 6, favorito: i < 4, ativo: true, lista_auto: true, ultimo_preco: 9.9, criado_em: now, atualizado_em: now});
    for (var m = 0; m < 400; m++) movements.push({movimentacao_id: 'MOV_B' + m, data_hora: now, produto_id: 'PRD_B' + (m % 40), tipo: 'ENTRADA', quantidade: 1, estoque_antes: 4, estoque_depois: 5, origem: 'AJUSTE_APP'});
    for (var c = 0; c < 90; c++) purchases.push({compra_id: 'CMP_B' + c, sessao_compra_id: '', data_compra: now, produto_id: 'PRD_B' + (c % 40), quantidade: 1, preco_unitario: 9.9, valor_total: 9.9});
    appendObjects_(TABLES.PRODUCTS, products); appendObjects_(TABLES.MOVEMENTS, movements); appendObjects_(TABLES.PURCHASES, purchases);
    SpreadsheetApp.flush();
    var market = saveMarket({mercado: 'Mercado Bench', favorito: false, usar_como_padrao: false});
    for (var n = 0; n < iterations; n++) {
      resetRepositoryMemo_();
      measure('adjustStock +1', function () { adjustStock('PRD_B1', 1, false); });
      measure('adjustStock -1', function () { adjustStock('PRD_B1', -1, false); });
      measure('adjustStock +5 (5 cliques)', function () { adjustStock('PRD_B2', 5, false); });
      measure('saveMarket (criar)', function () { saveMarket({mercado: 'Mercado ' + n + '_' + Date.now(), favorito: n % 2 === 0, usar_como_padrao: false}); });
      measure('saveMarket (padrão)', function () { saveMarket({mercado_id: market.mercado_id, mercado: 'Mercado Bench', favorito: false, usar_como_padrao: n % 2 === 0}); });
      measure('saveSettings', function () { saveSettings({ORCAMENTO_MENSAL: 1000 + n}); });
      var session = startPurchaseSession({mercado_id: market.mercado_id, orcamento: 10}).session;
      measure('cancelPurchaseSession', function () { cancelPurchaseSession(session.sessao_compra_id); });
      var item = saveListItem({produto_id: 'PRD_B' + (n % 40), quantidade: 1});
      var open = startPurchaseSession({mercado_id: market.mercado_id, orcamento: 50}).session;
      measure('finalizePurchase (1 item)', function () { finalizePurchase({sessao_compra_id: open.sessao_compra_id, items: [{lista_id: item.lista_id, produto_id: item.produto_id, quantidade: 1, preco_unitario: 9.9}]}); });
      measure('getAppData', function () { resetRepositoryMemo_(); getAppData(); });
      if (n < 3) measure('healthCheck', function () { healthCheck(); });
    }
  } finally {
    invalidateAllCaches_(); TEST_SPREADSHEET_ID_ = previous; SS_MEMO_ = null; resetRepositoryMemo_();
    try { DriveApp.getFileById(temporary.getId()).setTrashed(true); } catch (error) { console.warn('Remova manualmente a planilha temporária ' + temporary.getId()); }
  }
  var table = Object.keys(samples).map(function (op) {
    var values = samples[op], p50 = Math.round(percentile_(values, .5)), p95 = Math.round(percentile_(values, .95));
    return {operacao: op, amostras: values.length, p50_ms: p50, p95_ms: p95, max_ms: Math.max.apply(null, values), meta_ok: p50 < 1000 && p95 < 2500};
  });
  console.log('Benchmark (' + iterations + ' iterações, ' + (Date.now() - started) + ' ms):');
  table.forEach(function (row) { console.log(row.operacao + ': P50 ' + row.p50_ms + ' ms · P95 ' + row.p95_ms + ' ms · máx ' + row.max_ms + ' ms · n=' + row.amostras + (row.meta_ok ? '' : '  ← ACIMA DA META')); });
  return {iteracoes: iterations, duracao_ms: Date.now() - started, resultados: table};
}

function runHotfixRegressionTests() { return runRegressionTests(); }

function runTestSuite_(name, suite) {
  var temporary = SpreadsheetApp.create('CASA_TESTE_' + Date.now()), results = [];
  var previous = TEST_SPREADSHEET_ID_;
  TEST_SPREADSHEET_ID_ = temporary.getId(); SS_MEMO_ = null; resetRepositoryMemo_(); invalidateAllCaches_();
  function test(label, callback) {
    var begin = Date.now();
    try { resetRepositoryMemo_(); callback(); results.push({suite: name, teste: label, status: 'PASSOU', duracao_ms: Date.now() - begin, erro: ''}); }
    catch (error) { results.push({suite: name, teste: label, status: 'FALHOU', duracao_ms: Date.now() - begin, erro: error.message}); }
  }
  try { setupApp(); suite(test); }
  catch (error) { results.push({suite: name, teste: 'infraestrutura da suíte', status: 'FALHOU', duracao_ms: 0, erro: error.message}); }
  finally {
    invalidateAllCaches_(); TEST_SPREADSHEET_ID_ = previous; SS_MEMO_ = null; resetRepositoryMemo_();
    try { DriveApp.getFileById(temporary.getId()).setTrashed(true); } catch (error) { console.warn('Remova manualmente a planilha temporária ' + temporary.getId()); }
  }
  return {suite: name, passed: results.filter(function (r) { return r.status === 'PASSOU'; }).length, failed: results.filter(function (r) { return r.status === 'FALHOU'; }).length, results: results};
}

function stockOf_(productId) { resetRepositoryMemo_(); return integer_(findRecord_(TABLES.PRODUCTS, 'produto_id', productId).estoque_atual); }
function pendingOf_(productId) { resetRepositoryMemo_(); return readTable_(TABLES.LIST, {skipIncomplete: true}).filter(function (item) { return String(item.produto_id) === String(productId) && upper_(item.status) === LIST_STATUS.PENDING; })[0] || null; }
function countOf_(table) { resetRepositoryMemo_(); return readTable_(table, {skipIncomplete: true}).length; }

function regressionSuite_(test) {
  var marketId = '', productId = '', manualProductId = '';
  test('1. criar mercado', function () { var saved = saveMarket({mercado: 'Mercado Teste', observacao: 'isolado', favorito: false, usar_como_padrao: false}); marketId = saved.mercado_id; assert_(marketId && countOf_(TABLES.MARKETS) === 1, 'Mercado não persistido.'); });
  test('2. mercado favorito', function () { var saved = saveMarket({mercado: 'Mercado Favorito', favorito: true, usar_como_padrao: false}); assert_(saved.favorito === true && truthy_(findRecord_(TABLES.MARKETS, 'mercado_id', saved.mercado_id).favorito), 'Favorito não persistido.'); });
  test('3. mercado padrão', function () { var saved = saveMarket({mercado_id: marketId, mercado: 'Mercado Teste', favorito: false, usar_como_padrao: true}); invalidateReferenceCache_(TABLES.CONFIG); assert_(saved.usar_como_padrao && String(configMap_().MERCADO_PADRAO) === marketId, 'Padrão não persistido.'); });
  test('4. editar mercado', function () { var saved = saveMarket({mercado_id: marketId, mercado: 'Mercado Teste Editado', observacao: 'editado', favorito: true, usar_como_padrao: false}); invalidateReferenceCache_(TABLES.CONFIG); assert_(saved.mercado === 'Mercado Teste Editado' && !saved.usar_como_padrao && !text_(configMap_().MERCADO_PADRAO) && countOf_(TABLES.MARKETS) === 2, 'Edição incorreta.'); });
  test('5. mercado duplicado', function () { var failed = false; try { saveMarket({mercado: '  mercado teste EDITADO ', usar_como_padrao: false}); } catch (error) { failed = /já existe/i.test(error.message); } assert_(failed && countOf_(TABLES.MARKETS) === 2, 'Duplicado aceito.'); });
  test('6. salvar config', function () { var saved = saveSettings({ORCAMENTO_MENSAL: 1500, LISTA_AUTOMATICA: true, MOSTRAR_PRECOS: false}).config; assert_(number_(saved.ORCAMENTO_MENSAL) === 1500 && saved.LISTA_AUTOMATICA === true && saved.MOSTRAR_PRECOS === false, 'Config divergente.'); });
  test('7. orçamento', function () { assert_(number_(saveSettings({ORCAMENTO_MENSAL: 1777.55}).config.ORCAMENTO_MENSAL) === 1777.55, 'Orçamento divergente.'); });
  test('8. próxima compra', function () { assert_(saveSettings({PROXIMA_COMPRA: '2026-10-03'}).config.PROXIMA_COMPRA === '2026-10-03', 'Data divergente.'); var failed = false; try { saveSettings({PROXIMA_COMPRA: '03/10/2026'}); } catch (error) { failed = true; } assert_(failed, 'Data inválida aceita.'); });
  productId = saveProduct({produto: 'Produto Teste', categoria_id: 'CAT013', estoque_atual: 2, estoque_minimo: 1, estoque_ideal: 4, lista_auto: true}).product.produto_id;
  manualProductId = saveProduct({produto: 'Produto Manual', categoria_id: 'CAT013', estoque_atual: 5, estoque_minimo: 1, estoque_ideal: 6, lista_auto: true}).product.produto_id;
  test('9. estoque +1', function () { var movements = countOf_(TABLES.MOVEMENTS), result = adjustStock(productId, 1, false); assert_(result.estoque_atual === 3 && stockOf_(productId) === 3 && countOf_(TABLES.MOVEMENTS) === movements + 1, 'Esperado 3 e uma movimentação.'); assert_(result.perf && result.perf.steps.readProducts != null && !result.products, 'Resposta não é delta com perfil.'); });
  test('10. estoque -1', function () { var result = adjustStock(productId, -1, false); assert_(result.estoque_atual === 2 && stockOf_(productId) === 2, 'Esperado 2.'); });
  test('11. +++++ rápido (coalescido em +5, uma movimentação)', function () { var movements = countOf_(TABLES.MOVEMENTS), result = adjustStock(productId, 5, false); assert_(result.estoque_atual === 7 && stockOf_(productId) === 7, 'Esperado 7.'); assert_(countOf_(TABLES.MOVEMENTS) === movements + 1, 'Deveria haver UMA movimentação consolidada.'); var last = readTable_(TABLES.MOVEMENTS).pop(); assert_(number_(last.quantidade) === 5 && last.origem === 'AJUSTE_APP', 'Movimentação consolidada incorreta.'); });
  test('12. +/- rápido (saldo líquido)', function () { var before = stockOf_(productId); [1, -1, 1, -1, 1].forEach(function (delta) { adjustStock(productId, delta, false); }); assert_(stockOf_(productId) === before + 1, 'Saldo incorreto.'); var noop = adjustStock(productId, 0, false); assert_(noop.estoque_atual === before + 1 && noop.lista_delta.action === 'NONE', 'Delta zero alterou estado.'); });
  test('13. zerar', function () { var result = adjustStock(productId, 0, true); assert_(result.estoque_atual === 0 && stockOf_(productId) === 0, 'Não zerou.'); });
  test('14. lista automática entrada', function () { var pending = pendingOf_(productId); assert_(pending && upper_(pending.origem) === LIST_ORIGIN.LOW_STOCK && integer_(pending.quantidade) === 4, 'Item automático ausente ou quantidade errada.'); });
  test('15. lista automática saída', function () { var result = adjustStock(productId, 5, false); assert_(result.saiu_lista && result.lista_delta.action === 'REMOVED' && !pendingOf_(productId), 'Item não saiu da lista.'); });
  test('15b. item manual não sai quando estoque sobe', function () { saveListItem({produto_id: manualProductId, quantidade: 2}); adjustStock(manualProductId, 3, false); var pending = pendingOf_(manualProductId); assert_(pending && upper_(pending.origem) === LIST_ORIGIN.MANUAL, 'Item manual foi removido.'); });
  test('16. erro backend não altera dados', function () { var before = stockOf_(productId), movements = countOf_(TABLES.MOVEMENTS), failed = false; try { adjustStock('PRD_INEXISTENTE', 1, false); } catch (error) { failed = true; } assert_(failed && stockOf_(productId) === before && countOf_(TABLES.MOVEMENTS) === movements, 'Erro alterou dados.'); var archivedFailed = false; setProductArchived(manualProductId, true); try { adjustStock(manualProductId, 1, false); } catch (error) { archivedFailed = true; } setProductArchived(manualProductId, false); assert_(archivedFailed, 'Produto arquivado foi alterado.'); });
  test('17. concorrência serializada (lock) sem perda', function () { var before = stockOf_(productId); for (var index = 0; index < 4; index++) adjustStock(productId, index % 2 ? -1 : 2, false); assert_(stockOf_(productId) === before + 2, 'Alteração perdida.'); });
  test('18. healthCheck', function () { var health = healthCheck(); assert_(health.ok, health.problemas.join('; ')); assert_(health.contagens.orfaos === 0, 'Órfãos encontrados.'); });
  test('19. reset predefinições', function () {
    var products = countOf_(TABLES.PRODUCTS), markets = countOf_(TABLES.MARKETS), movements = countOf_(TABLES.MOVEMENTS), stock = stockOf_(productId);
    saveSettings({ORCAMENTO_MENSAL: 999, LISTA_AUTOMATICA: false, PREVISAO_ATIVA: true, MERCADO_PADRAO: marketId});
    var result = resetPreferencesToDefaults(), defaults = getDefaultConfig_();
    assert_(result.success && number_(result.config.ORCAMENTO_MENSAL) === defaults.ORCAMENTO_MENSAL && result.config.LISTA_AUTOMATICA === true && result.config.PREVISAO_ATIVA === false && result.config.MERCADO_PADRAO === '', 'Defaults não restaurados.');
    assert_(countOf_(TABLES.PRODUCTS) === products && countOf_(TABLES.MARKETS) === markets && countOf_(TABLES.MOVEMENTS) === movements && stockOf_(productId) === stock, 'Dados foram alterados.');
    assert_(result.config.APP_VERSION === APP.VERSION && String(result.config.SCHEMA_VERSION) === APP.SCHEMA_VERSION, 'Versões alteradas.');
  });
  test('22. cancelar compra persistida', function () {
    var stock = stockOf_(productId), list = countOf_(TABLES.LIST), purchases = countOf_(TABLES.PURCHASES), movements = countOf_(TABLES.MOVEMENTS);
    var session = startPurchaseSession({mercado_id: marketId, orcamento: 300}).session, result = cancelPurchaseSession(session.sessao_compra_id);
    assert_(result.success && result.status === SESSION_STATUS.CANCELLED && result.data_fim, 'Sessão não cancelada.');
    var saved = findRecord_(TABLES.SESSIONS, 'sessao_compra_id', session.sessao_compra_id);
    assert_(upper_(saved.status) === SESSION_STATUS.CANCELLED && safeDate_(saved.data_fim), 'Status/data_fim não gravados.');
    assert_(stockOf_(productId) === stock && countOf_(TABLES.LIST) === list && countOf_(TABLES.PURCHASES) === purchases && countOf_(TABLES.MOVEMENTS) === movements, 'Cancelamento alterou estoque/lista/compras/movimentações.');
    var again = cancelPurchaseSession(session.sessao_compra_id); assert_(again.success && again.already_cancelled, 'Clique duplo não é idempotente.');
  });
  test('22b. sessão finalizada não é cancelada e não trava', function () { var open = startPurchaseSession({mercado_id: marketId, orcamento: 50}).session; updateRecord_(TABLES.SESSIONS, 'sessao_compra_id', open.sessao_compra_id, {status: SESSION_STATUS.FINISHED}); var result = cancelPurchaseSession(open.sessao_compra_id); assert_(result.success === false && result.code === 'NOT_OPEN' && upper_(findRecord_(TABLES.SESSIONS, 'sessao_compra_id', open.sessao_compra_id).status) === SESSION_STATUS.FINISHED, 'Sessão finalizada alterada ou erro não estruturado.'); });
  test('23. cancelar sem sessão persistida', function () { var sessions = countOf_(TABLES.SESSIONS), result = cancelPurchaseSession('SES_LOCAL_INEXISTENTE'); assert_(result.success === false && result.code === 'NOT_FOUND' && countOf_(TABLES.SESSIONS) === sessions, 'Cancelamento local deveria ser no-op estruturado.'); });
  test('finalizar compra devolve delta sem getAppData', function () {
    adjustStock(productId, 0, true);
    var pending = pendingOf_(productId), session = startPurchaseSession({mercado_id: marketId, orcamento: 100}).session;
    var result = finalizePurchase({sessao_compra_id: session.sessao_compra_id, items: [{lista_id: pending.lista_id, produto_id: productId, quantidade: 4, preco_unitario: 2.5}]});
    assert_(result.valor_total === 10 && result.delta && result.delta.products[0].estoque_atual === 4 && !result.appData, 'Finalização incorreta.');
    assert_(!pendingOf_(productId), 'Item comprado continua pendente.');
  });
  var categoriesBefore = JSON.stringify(readTable_(TABLES.CATEGORIES, {skipIncomplete: true}).map(publicObject_).map(function (c) { delete c.undefined; return c; }));
  saveImportDraft({tipo: 'OCR', origem: 'teste', itens_detectados: 1, texto_raw: 'CAFE 10,00'});
  saveProductBarcode(productId, '7891000100103', 'EAN_13');
  startPurchaseSession({mercado_id: marketId, orcamento: 10});
  test('20. reset total', function () {
    var invalid = false; try { resetAllDataPreserveCategories({confirmationText: 'redefinir'}); } catch (error) { invalid = true; }
    assert_(invalid, 'Confirmação inválida aceita.');
    var result = resetAllDataPreserveCategories({confirmationText: 'REDEFINIR'}), counts = result.health.contagens;
    assert_(result.success && result.health.ok, (result.health.problemas || []).join('; '));
    assert_(counts.categorias > 0 && !counts.produtos && !counts.mercados && !counts.compras && !counts.sessoes && !counts.movimentacoes && !counts.aliases && !counts.importacoes && !counts.lista && !counts.barcodes && !counts.orfaos, 'Contagens pós-reset incorretas: ' + JSON.stringify(counts));
    invalidateReferenceCache_(); var config = configMap_(), defaults = getDefaultConfig_();
    assert_(Object.keys(defaults).every(function (key) { return String(serializeValue_(config[key])) === String(defaults[key]); }), 'CONFIG não voltou ao default.');
    assert_(String(config.APP_VERSION) === APP.VERSION && String(config.SCHEMA_VERSION) === APP.SCHEMA_VERSION, 'Versões não preservadas.');
    assert_(!cachedReferenceTable_(TABLES.MARKETS).length, 'Cache de mercados não invalidado.');
    var again = resetAllDataPreserveCategories({confirmationText: 'REDEFINIR'}); assert_(again.success && again.health.ok, 'Segundo reset falhou.');
  });
  test('21. preservar categorias', function () { var after = JSON.stringify(readTable_(TABLES.CATEGORIES, {skipIncomplete: true}).map(publicObject_).map(function (c) { delete c.undefined; return c; })); assert_(after === categoriesBefore, 'Categorias divergentes após reset.'); ensureAppReady_(); assert_(countOf_(TABLES.CATEGORIES) === JSON.parse(categoriesBefore).length, 'Bootstrap alterou categorias.'); });
}

/** PARTE A/B/V: checkboxes legados em ~1000 linhas NÃO podem virar "registro sem ID". */
function residueSuite_(test) {
  function injectLegacyCheckboxes() {
    [[TABLES.PRODUCTS, ['favorito','ativo','lista_auto','recorrente']], [TABLES.CATEGORIES, ['ativo']], [TABLES.MARKETS, ['ativo','favorito']]].forEach(function (entry) {
      var sh = sheet_(entry[0]), headers = tableHeaders_(entry[0]), rows = sh.getMaxRows() - 1;
      entry[1].forEach(function (header) { sh.getRange(2, headers.indexOf(header) + 1, rows, 1).insertCheckboxes(); });
    });
    SpreadsheetApp.flush(); resetRepositoryMemo_();
  }
  var productId = '';
  test('A1. linha vazia com FALSE não é registro', function () {
    productId = saveProduct({produto: 'Café', categoria_id: 'CAT005', estoque_atual: 1, estoque_minimo: 0, estoque_ideal: 2}).product.produto_id;
    injectLegacyCheckboxes();
    assert_(sheet_(TABLES.PRODUCTS).getLastRow() > 100, 'Simulação de resíduo não reproduziu getLastRow inflado.');
    var health = healthCheck();
    assert_(!health.problemas.some(function (p) { return /sem produto_id|sem categoria_id|sem mercado_id/.test(p); }), 'Linhas vazias viraram registros: ' + health.problemas.slice(0, 3).join('; '));
    assert_(health.contagens.produtos === 1 && health.avisos.length > 0, 'Contagem/aviso incorretos.');
  });
  test('A2. append após resíduo usa a última linha REAL', function () { var saved = saveProduct({produto: 'Arroz', categoria_id: 'CAT005', estoque_atual: 1, estoque_minimo: 0, estoque_ideal: 2}).product; var row = findRecord_(TABLES.PRODUCTS, 'produto_id', saved.produto_id)._row; assert_(row === 3, 'Produto gravado na linha ' + row + ' em vez de 3.'); });
  test('A3. linha parcial sem ID é reportada', function () {
    var sh = sheet_(TABLES.PRODUCTS), headers = tableHeaders_(TABLES.PRODUCTS), row = rowFromObject_(headers, {produto: 'Feijão', categoria_id: 'CAT005'});
    sh.getRange(4, 1, 1, headers.length).setValues([row]); resetRepositoryMemo_();
    var health = healthCheck(); assert_(health.problemas.some(function (p) { return /linha 4 preenchida sem produto_id/.test(p); }), 'Linha parcial não reportada.');
    sh.getRange(4, 1, 1, headers.length).clearContent(); resetRepositoryMemo_();
  });
  test('B. reset total com resíduo preserva só categorias reais', function () {
    injectLegacyCheckboxes();
    var before = countOf_(TABLES.CATEGORIES), result = resetAllDataPreserveCategories({confirmationText: 'REDEFINIR'});
    assert_(result.success && result.health.ok && result.health.contagens.categorias === before && !result.health.contagens.produtos, 'Reset falhou: ' + (result.health.problemas || []).join('; '));
    assert_(sheet_(TABLES.CATEGORIES).getLastRow() === before + 1, 'Resíduo de checkbox permaneceu em CATEGORIAS (lastRow ' + sheet_(TABLES.CATEGORIES).getLastRow() + ').');
  });
  test('V. migração limpa resíduos, é idempotente e não semeia', function () {
    saveProduct({produto: 'Leite', categoria_id: 'CAT003', estoque_atual: 2, estoque_minimo: 1, estoque_ideal: 3, barcode: '7891000100103', barcode_type: 'EAN_13'});
    injectLegacyCheckboxes();
    var first = migrateToLatestVersion(), second = migrateToLatestVersion();
    assert_(first.ok && second.ok, (first.problemas || []).concat(second.problemas || []).join('; '));
    assert_(sheet_(TABLES.PRODUCTS).getLastRow() === 2 && !first.avisos.length && !second.migracao.residuos.length, 'Resíduos não removidos ou migração não idempotente.');
    assert_(countOf_(TABLES.PRODUCTS) === 1 && countOf_(TABLES.BARCODES) === 1, 'Migração alterou dados.');
  });
}

function importSuite_(test) {
  var cafe = saveProduct({produto: 'Café', categoria_id: 'CAT005', estoque_atual: 1, estoque_minimo: 1, estoque_ideal: 3, barcode: '7891000053508', barcode_type: 'EAN_13'}).product;
  var leite = saveProduct({produto: 'Leite', categoria_id: 'CAT003', estoque_atual: 0, estoque_minimo: 1, estoque_ideal: 6}).product;
  test('X1. EAN-13 conhecido', function () { var found = findProductByBarcode('7891000053508'); assert_(found && found.produto_id === cafe.produto_id, 'Produto não encontrado pelo código.'); });
  test('X2. EAN-8 válido associado', function () { var saved = saveProductBarcode(leite.produto_id, '96385074', 'EAN_8'); assert_(saved.barcode === '96385074' && findProductByBarcode('96385074').produto_id === leite.produto_id, 'EAN-8 não associado.'); });
  test('X3. código desconhecido', function () { assert_(findProductByBarcode('7890000000000') === null, 'Código desconhecido retornou produto.'); });
  test('X4. dígito verificador inválido é rejeitado', function () { var failed = false; try { saveProductBarcode(leite.produto_id, '7891000053509', 'EAN_13'); } catch (error) { failed = true; } assert_(failed, 'EAN inválido aceito.'); });
  test('X5. barcode ativo é único', function () { var failed = false; try { saveProductBarcode(leite.produto_id, '7891000053508', 'EAN_13'); } catch (error) { failed = /já está vinculado/.test(error.message); } assert_(failed, 'Código duplicado aceito.'); });
  test('X6. rascunho de importação não altera estoque', function () { var before = stockOf_(cafe.produto_id); saveImportDraft({tipo: 'OCR', texto_raw: 'CAFE PILAO 500G 1 X 18,90 18,90', itens_detectados: 1}); assert_(stockOf_(cafe.produto_id) === before, 'Rascunho alterou estoque.'); });
  test('X7. confirmação em batch + alias aprendido', function () {
    var draft = saveImportDraft({tipo: 'OCR', texto_raw: 'CAFE PILAO TRAD 500G 2 X 18,90 37,80', itens_detectados: 2});
    var result = confirmImportedPurchase({importacao_id: draft.importacao_id, tipo: 'OCR', estabelecimento: 'Mercado X', data: '2026-09-20', total: 42.29, items: [
      {description: 'CAFE PILAO TRAD 500G', produto_id: cafe.produto_id, quantity: 2, unit_price: 18.9, total_price: 37.8, remember_alias: true},
      {description: 'LEITE INTEGRAL 1L', produto_id: leite.produto_id, quantity: 1, unit_price: 4.49, total_price: 4.49, remember_alias: true},
      {description: 'SACOLA', ignorar: true, quantity: 1, total_price: 0.1}
    ]});
    assert_(result.total_itens === 2 && result.aliases_salvos === 2 && stockOf_(cafe.produto_id) === 3 && stockOf_(leite.produto_id) === 1, 'Confirmação incorreta.');
    assert_(result.delta.products.length === 2 && !result.appData, 'Resposta não é delta.');
    var imported = findRecord_(TABLES.IMPORTS, 'importacao_id', draft.importacao_id); assert_(upper_(imported.status) === 'IMPORTADO' && imported.sessao_compra_id === result.sessao_compra_id, 'Importação não finalizada.');
    var alias = readTable_(TABLES.ALIASES).filter(function (a) { return a.texto_normalizado === normalizeProductText_('CAFE PILAO TRAD 500G'); })[0]; assert_(alias && alias.produto_id === cafe.produto_id, 'Alias não salvo.');
  });
  test('X8. importação confirmada não pode ser reconfirmada', function () { var draft = saveImportDraft({tipo: 'OCR', itens_detectados: 1}); cancelImport(draft.importacao_id); var failed = false; try { confirmImportedPurchase({importacao_id: draft.importacao_id, tipo: 'OCR', items: [{description: 'x', produto_id: cafe.produto_id, quantity: 1, unit_price: 1}]}); } catch (error) { failed = true; } assert_(failed, 'Importação cancelada foi confirmada.'); });
  test('X9. item sem associação bloqueia confirmação', function () { var failed = false; try { confirmImportedPurchase({tipo: 'MANUAL', items: [{description: 'desconhecido', quantity: 1, unit_price: 1}]}); } catch (error) { failed = /Associe um produto/.test(error.message); } assert_(failed, 'Item sem produto importado.'); });
  test('U1. preço por unidade: compra rápida com embalagem padrão e com embalagem diferente', function () {
    var arroz = saveProduct({produto: 'Arroz', categoria_id: 'CAT005', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 1, unidade_comparacao: 'kg', conteudo_padrao: 5}).product;
    var first = recordQuickPurchase({produto_id: arroz.produto_id, quantidade: 1, preco_unitario: 24.9});
    assert_(first.preco_por_unidade === 4.98 && first.unidade_comparacao === 'kg', 'padrão 5 kg: ' + first.preco_por_unidade);
    var second = recordQuickPurchase({produto_id: arroz.produto_id, quantidade: 2, preco_unitario: 5.49, conteudo_embalagem: 1, unidade_comparacao: 'kg'});
    assert_(second.preco_por_unidade === 5.49 && second.product.ultimo_preco_unidade === 5.49, 'embalagem 1 kg: ' + second.preco_por_unidade);
    var details = getProductDetails(arroz.produto_id);
    assert_(details.comparacao.por_unidade && details.comparacao.unidade === 'kg' && details.stats.minimo === 4.98 && details.stats.ultimo === 5.49, 'detalhes por kg: ' + JSON.stringify(details.stats));
  });
  test('U2. embalagem incompatível é ignorada e produto sem unidade não calcula', function () {
    var papel = saveProduct({produto: 'Papel higiênico', categoria_id: 'CAT009', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 1, unidade_comparacao: 'un', conteudo_padrao: 12}).product;
    var result = recordQuickPurchase({produto_id: papel.produto_id, quantidade: 1, preco_unitario: 22.9, conteudo_embalagem: 5, unidade_comparacao: 'kg'});
    assert_(result.preco_por_unidade === 1.91, 'deveria usar 12 un: ' + result.preco_por_unidade);
    var plain = recordQuickPurchase({produto_id: leite.produto_id, quantidade: 1, preco_unitario: 4.99});
    assert_(plain.preco_por_unidade === '' || plain.preco_por_unidade == null, 'sem unidade não calcula');
    var failed = false; try { saveProduct({produto: 'X', categoria_id: 'CAT005', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 1, unidade_comparacao: 'kg', conteudo_padrao: 0}); } catch (error) { failed = true; } assert_(failed, 'conteúdo zero aceito');
  });
  test('U3. importação grava embalagem do cupom', function () {
    var cafePack = saveProduct({produto: 'Café em pó', categoria_id: 'CAT005', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 1, unidade_comparacao: 'kg', conteudo_padrao: 0.5}).product;
    var result = confirmImportedPurchase({tipo: 'MANUAL', items: [{description: 'CAFE 250G', produto_id: cafePack.produto_id, quantity: 2, unit_price: 10, total_price: 20, conteudo_embalagem: 0.25, unidade_comparacao: 'kg'}]});
    var purchase = readTable_(TABLES.PURCHASES).filter(function (p) { return p.sessao_compra_id === result.sessao_compra_id; })[0];
    assert_(number_(purchase.preco_por_unidade) === 40 && number_(purchase.conteudo_embalagem) === 0.25, 'R$/kg da importação: ' + purchase.preco_por_unidade);
  });
  test('U4. migração detecta embalagem pelo nome sem sobrescrever', function () {
    var sh = sheet_(TABLES.PRODUCTS), headers = tableHeaders_(TABLES.PRODUCTS), now = now_();
    appendObjects_(TABLES.PRODUCTS, [{produto_id: uid_('PRD'), produto: 'Feijão 1kg', categoria_id: 'CAT005', estoque_atual: 1, estoque_minimo: 0, estoque_ideal: 1, ativo: true, lista_auto: true, criado_em: now, atualizado_em: now}]);
    SpreadsheetApp.flush(); migrateToLatestVersion(); resetRepositoryMemo_();
    var feijao = readTable_(TABLES.PRODUCTS).filter(function (p) { return p.produto === 'Feijão 1kg'; })[0], arroz = readTable_(TABLES.PRODUCTS).filter(function (p) { return p.produto === 'Arroz'; })[0];
    assert_(feijao.unidade_comparacao === 'kg' && number_(feijao.conteudo_padrao) === 1 && number_(arroz.conteudo_padrao) === 5, 'migração: ' + feijao.unidade_comparacao + ' ' + feijao.conteudo_padrao);
  });
  test('B1. código desconhecido busca dados abertos (nome, marca, embalagem, categoria)', function () {
    var original = UrlFetchApp.fetch, originalAll = UrlFetchApp.fetchAll;
    try {
      UrlFetchApp.fetchAll = function (requests) { return requests.map(function (request) { var food = /openfoodfacts/.test(request.url); return {getResponseCode: function () { return food ? 200 : 404; }, getContentText: function () { return food ? JSON.stringify({status: 1, product: {product_name_pt: 'Leite Integral Piracanjuba', brands: 'Piracanjuba,Outra', quantity: '1 L', categories_tags: ['en:dairies', 'en:milks']}}) : '{"status":0}'; }}; }); };
      var info = lookupBarcodeInfo('7898215151708');
      var dairy = readTable_(TABLES.CATEGORIES).filter(function (c) { return c.categoria === 'Laticínios'; })[0];
      assert_(info.found && info.name === 'Leite Integral Piracanjuba' && info.brand === 'Piracanjuba' && info.package.unit === 'L' && info.package.amount === 1 && info.categoria_id === String(dairy.categoria_id) && info.source === 'Open Food Facts', JSON.stringify(info));
      UrlFetchApp.fetchAll = function () { throw new Error('network'); }; UrlFetchApp.fetch = function () { throw new Error('offline'); };
      var down = lookupBarcodeInfo('7891000053508');
      assert_(!down.found && /indisponíveis/.test(down.error), 'falha de rede deveria ser informada: ' + JSON.stringify(down));
      var failed = false; try { lookupBarcodeInfo('abc'); } catch (error) { failed = true; } assert_(failed, 'código inválido aceito');
    } finally { UrlFetchApp.fetch = original; UrlFetchApp.fetchAll = originalAll; invalidateAllCaches_(); }
  });
  test('N1. QR NFC-e (URL + chave)', function () { var info = parseNfceQr('https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx?p=43240912345678000190650010000123451123456789|2|1|1|ABCDEF'); assert_(info.is_nfce && info.chave.length === 44 && info.uf === 'RS' && info.modelo === '65' && info.cnpj === '12345678000190', 'QR NFC-e não interpretado.'); });
  test('N2. QR comum não é NFC-e', function () { var info = parseNfceQr('https://example.com/promo'); assert_(!info.is_nfce, 'QR comum classificado como NFC-e.'); });
  test('N3. URL não permitida não é consultada', function () { assert_(fetchNfcePublic('https://example.com/?p=43240912345678000190650010000123451123456789').status === 'NOT_ALLOWED' && fetchNfcePublic('https://sefaz.example.com/x').status === 'NOT_ALLOWED' && !isAllowedNfceUrl_('javascript:alert(1)'), 'URL fora de *.gov.br foi aceita.'); });
  test('N5. layout MG por texto (Qtde total de ítens 1.0000 · Valor total R$)', function () {
    var parsed = parseNfceText_('SUPERMERCADO BH LTDA\nCNPJ: 11.222.333/0001-81\nARROZ TIO JOAO 5KG (Código: 7896006744115)\nQtde total de ítens: 1.0000\nUN: UN\nValor total R$: R$ 24,90\nBANANA PRATA KG (Código: 123)\nQtde total de ítens: 0.5320 UN: KG Valor total R$: R$ 4,25\nValor a pagar R$: 29,15\nData de Emissão: 20/09/2026 10:15:00');
    assert_(parsed.items.length === 2 && parsed.items[0].description === 'ARROZ TIO JOAO 5KG' && parsed.items[0].quantity === 1 && parsed.items[0].total_price === 24.9 && Math.abs(parsed.items[1].quantity - 0.532) < 1e-9 && parsed.total === 29.15 && parsed.date === '2026-09-20' && parsed.cnpj === '11222333000181', JSON.stringify(parsed));
  });
  test('N6. falha de certificado repete sem validação; permissão ausente é explicada', function () {
    var original = UrlFetchApp.fetch, calls = [];
    try {
      UrlFetchApp.fetch = function (url, options) { calls.push(options.validateHttpsCertificates); if (options.validateHttpsCertificates) throw new Error('SSL handshake failed: certificate'); return {getResponseCode: function () { return 200; }, getContentText: function () { return 'ARROZ 5KG (Código: 1) Qtde.:1 UN: UN Vl. Unit.: 24,90 Vl. Total 24,90'; }}; };
      var ok = fetchNfcePublic('https://portalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml?p=31260911222333000181650010025860731988250690|2|1|1|X');
      assert_(ok.status === 'OK' && ok.purchase.items.length === 1 && calls.join(',') === 'true,false', 'retry sem validação: ' + ok.status + ' ' + calls.join(','));
      UrlFetchApp.fetch = function () { throw new Error('Você não tem permissão para chamar UrlFetchApp.fetch. Permissões necessárias: https://www.googleapis.com/auth/script.external_request'); };
      var denied = fetchNfcePublic('https://portalsped.fazenda.mg.gov.br/x?p=31260911222333000181650010025860731988250690');
      assert_(denied.status === 'UNAVAILABLE' && /Conectar-se a um serviço externo/.test(denied.message), denied.message);
    } finally { UrlFetchApp.fetch = original; }
  });
  test('N4. página pública estruturada', function () {
    var html = '<div id="u20" class="txtTopo">SUPERMERCADO EXEMPLO LTDA</div><div class="text">CNPJ: 12.345.678/0001-90</div><table id="tabResult"><tr id="Item + 1"><td><span class="txtTit">CAF&Eacute; PIL&Atilde;O 500G</span><span class="RCod">(C&oacute;digo: 7891000053508 )</span><span class="Rqtd"><strong>Qtde.:</strong>2</span><span class="RUN"><strong>UN: </strong>UN</span><span class="RvlUnit"><strong>Vl. Unit.:</strong>&nbsp;18,90</span></td><td><span class="valor">37,80</span></td></tr></table><span class="totalNumb txtMax">37,80</span><li><strong>Emiss&atilde;o: </strong>20/09/2026 10:15:00</li>';
    var parsed = parseNfceHtml_(html);
    assert_(parsed.items.length === 1 && parsed.items[0].description === 'CAFÉ PILÃO 500G' && parsed.items[0].quantity === 2 && parsed.items[0].unit_price === 18.9 && parsed.items[0].barcode === '7891000053508', 'Item não interpretado: ' + JSON.stringify(parsed.items));
    assert_(parsed.establishment === 'SUPERMERCADO EXEMPLO LTDA' && parsed.cnpj === '12345678000190' && parsed.date === '2026-09-20' && parsed.total === 37.8, 'Cabeçalho não interpretado: ' + JSON.stringify(parsed));
  });
}

/** Guarda e restaura as Script Properties de integração: os testes nunca alteram tokens/cotas reais. */
function withIntegrationSandbox_(callback) {
  var props = PropertiesService.getScriptProperties(), saved = {}, all = props.getProperties() || {};
  Object.keys(all).forEach(function (key) { if (key.indexOf('INT_') === 0) { saved[key] = all[key]; props.deleteProperty(key); } });
  var originalFetch = UrlFetchApp.fetch, originalAll = UrlFetchApp.fetchAll;
  try { return callback(props); }
  finally {
    UrlFetchApp.fetch = originalFetch; UrlFetchApp.fetchAll = originalAll;
    var now = props.getProperties() || {};
    Object.keys(now).forEach(function (key) { if (key.indexOf('INT_') === 0) props.deleteProperty(key); });
    Object.keys(saved).forEach(function (key) { props.setProperty(key, saved[key]); });
    invalidateAllCaches_();
  }
}

function fakeResponse_(status, body) { return {getResponseCode: function () { return status; }, getContentText: function () { return typeof body === 'string' ? body : JSON.stringify(body); }}; }

function fallbackSuite_(test) {
  var arroz = saveProduct({produto: 'Arroz', categoria_id: 'CAT005', estoque_atual: 0, estoque_minimo: 1, estoque_ideal: 2}).product;
  var cafe = saveProduct({produto: 'Café', categoria_id: 'CAT005', estoque_atual: 0, estoque_minimo: 1, estoque_ideal: 2, barcode: '7891000053508', barcode_type: 'EAN_13'}).product;
  test('F1. cascata: bases abertas → Cosmos (token, NCM → categoria) com cota contada', function () {
    withIntegrationSandbox_(function () {
      saveIntegrationSettings({cosmos_token: 'tokenCosmos123'});
      var calls = [];
      UrlFetchApp.fetchAll = function (requests) { return requests.map(function () { return fakeResponse_(404, {status: 0}); }); };
      UrlFetchApp.fetch = function (url, options) { calls.push(url); if (/cosmos/.test(url)) { assert_(options.headers['X-Cosmos-Token'] === 'tokenCosmos123', 'token não enviado'); return fakeResponse_(200, {description: 'DETERGENTE LIQUIDO YPE NEUTRO 500ML', brand: {name: 'YPE'}, ncm: {code: '34022000'}, thumbnail: 'https://x/y.png'}); } return fakeResponse_(500, ''); };
      var info = lookupBarcodeInfo('7896098900208'), limpeza = readTable_(TABLES.CATEGORIES).filter(function (c) { return c.categoria === 'Limpeza'; })[0];
      assert_(info.found && info.source === 'Cosmos (Bluesoft)' && info.brand === 'YPE' && info.categoria_id === String(limpeza.categoria_id) && info.package.unit === 'L', JSON.stringify(info));
      assert_(calls.length === 1 && getIntegrationStatus().cosmos.used === 1, 'cota do Cosmos não contada: ' + JSON.stringify(getIntegrationStatus()));
      assert_(JSON.stringify(getIntegrationStatus()).indexOf('tokenCosmos123') < 0, 'status expôs o token');
    });
  });
  test('F2. cota do Cosmos esgotada pula para UPCitemdb; UPCitemdb desativado não é chamado', function () {
    withIntegrationSandbox_(function (props) {
      saveIntegrationSettings({cosmos_token: 'tokenCosmos123'});
      props.setProperty(quotaKey_('COSMOS'), String(INTEGRATION_LIMITS_.COSMOS));
      var calls = [];
      UrlFetchApp.fetchAll = function (requests) { return requests.map(function () { return fakeResponse_(404, {status: 0}); }); };
      UrlFetchApp.fetch = function (url) { calls.push(url); return /upcitemdb/.test(url) ? fakeResponse_(200, {code: 'OK', items: [{title: 'Papel Higienico Neve 12 rolos', brand: 'Neve', category: 'Toilet Paper'}]}) : fakeResponse_(500, ''); };
      var info = lookupBarcodeInfo('7891172422413');
      assert_(info.found && info.source === 'UPCitemdb' && info.package.amount === 12 && calls.length === 1 && /limite/.test((info.notes || []).join(' ')), JSON.stringify(info) + ' ' + calls.join(','));
      calls = [];
      saveIntegrationSettings({upcitemdb_enabled: false, clear_cosmos: true});
      var none = lookupBarcodeInfo('7891172422420');
      assert_(!none.found && !calls.length && none.tried.join(',') === 'Bases abertas', 'UPCitemdb chamado mesmo desativado: ' + JSON.stringify(none));
    });
  });
  test('F3. confirmação aprende GTIN dos itens e não rouba código de outro produto', function () {
    var result = confirmImportedPurchase({tipo: 'NFCE', items: [
      {description: 'ARROZ TIO JOAO 5KG', barcode: '7896006744115', produto_id: arroz.produto_id, quantity: 1, unit_price: 24.9, total_price: 24.9},
      {description: 'CAFE X', barcode: '7891000053508', produto_id: arroz.produto_id, quantity: 1, unit_price: 10, total_price: 10}
    ]});
    assert_(result.barcodes_aprendidos === 1 && result.barcodes_conflito === 1 && result.delta.barcodes[0].barcode === '7896006744115', JSON.stringify({a: result.barcodes_aprendidos, c: result.barcodes_conflito}));
    assert_(findProductByBarcode('7896006744115').produto_id === arroz.produto_id && findProductByBarcode('7891000053508').produto_id === cafe.produto_id, 'vínculos incorretos');
    var again = confirmImportedPurchase({tipo: 'NFCE', items: [{description: 'ARROZ', barcode: '7896006744115', produto_id: arroz.produto_id, quantity: 1, unit_price: 24.9, total_price: 24.9}]});
    assert_(again.barcodes_aprendidos === 0 && countOf_(TABLES.BARCODES) === 2, 'código duplicado em PRODUTO_BARCODES');
  });
  test('F4. texto colado da página da NFC-e (MG) e HTML colado', function () {
    var pasted = parseNfceText('SUPERMERCADO BOM PRECO LTDA\nCNPJ: 11.222.333/0001-81\nARROZ TIO JOAO 5KG (Código: 7896006744115)\nQtde total de ítens: 1.0000 UN: UN Valor total R$: R$ 24,90\nValor a pagar R$: 24,90\nChave de acesso: 3126 0911 2223 3300 0181 6500 1002 5860 7319 8825 0690');
    assert_(pasted.status === 'OK' && pasted.purchase.items.length === 1 && pasted.purchase.items[0].barcode === '7896006744115' && pasted.purchase.establishment === 'SUPERMERCADO BOM PRECO LTDA' && pasted.chave.length === 44, JSON.stringify(pasted.purchase));
    var html = parseNfceText('<table><tr id="Item + 1"><td><span class="txtTit">LEITE 1L</span><span class="Rqtd">Qtde.:2</span><span class="RvlUnit">Vl. Unit.: 4,50</span></td><td><span class="valor">9,00</span></td></tr></table>');
    assert_(html.status === 'OK' && html.purchase.items[0].total_price === 9, JSON.stringify(html));
    assert_(parseNfceText('texto qualquer sem itens de nota fiscal').status === 'NO_ITEMS', 'texto sem itens');
    var failed = false; try { parseNfceText('curto'); } catch (error) { failed = true; } assert_(failed, 'conteúdo curto aceito');
  });
  test('F5. OCR do Drive: cria, exporta e SEMPRE exclui o temporário', function () {
    if (typeof Drive !== 'undefined') return;
    withIntegrationSandbox_(function () {
      var calls = [];
      UrlFetchApp.fetch = function (url, options) { calls.push((options.method || 'get') + ' ' + url.split('?')[0]); if (/upload/.test(url)) return fakeResponse_(200, {id: 'DOC1'}); if (/export/.test(url)) return fakeResponse_(200, 'SUPERMERCADO\nARROZ 5KG 1 X 24,90 24,90'); return fakeResponse_(204, ''); };
      var image = Utilities.base64Encode(Utilities.newBlob(new Array(200).join('x')).getBytes());
      var out = ocrImageWithDrive({data: image, mimeType: 'image/jpeg'});
      assert_(/ARROZ/.test(out.text) && calls.join('|') === 'post https://www.googleapis.com/upload/drive/v3/files|get https://www.googleapis.com/drive/v3/files/DOC1/export|delete https://www.googleapis.com/drive/v3/files/DOC1', calls.join('|'));
      calls = [];
      UrlFetchApp.fetch = function (url, options) { calls.push(options.method || 'get'); if (/upload/.test(url)) return fakeResponse_(200, {id: 'DOC2'}); if (/export/.test(url)) return fakeResponse_(500, 'erro'); return fakeResponse_(204, ''); };
      var failed = false; try { ocrImageWithDrive({data: image, mimeType: 'image/jpeg'}); } catch (error) { failed = /Drive/.test(error.message); }
      assert_(failed && calls[calls.length - 1] === 'delete', 'temporário não excluído após falha: ' + calls.join(','));
      failed = false; try { ocrImageWithDrive({data: image, mimeType: 'application/pdf'}); } catch (error) { failed = true; } assert_(failed, 'formato inválido aceito');
    });
  });
  test('F6. IA (Gemini) desligada por padrão; resposta é saneada e cota contada', function () {
    withIntegrationSandbox_(function () {
      var failed = false; try { extractReceiptWithAi({text: 'ARROZ 24,90'}); } catch (error) { failed = /desativada/.test(error.message); } assert_(failed, 'IA rodou desativada');
      failed = false; try { saveIntegrationSettings({gemini_enabled: true}); } catch (error) { failed = /chave/.test(error.message); } assert_(failed, 'IA ativada sem chave');
      saveIntegrationSettings({gemini_key: 'AIzaSyTESTKEY_1234567890abcdef', gemini_enabled: true});
      var sent = null;
      UrlFetchApp.fetch = function (url, options) { sent = {url: url, key: options.headers['x-goog-api-key'], body: JSON.parse(options.payload)}; return fakeResponse_(200, {candidates: [{content: {parts: [{text: JSON.stringify({estabelecimento: 'MERCADO X', cnpj: '11.222.333/0001-81', data: '2026-09-20', total: '34,90', itens: [{descricao: 'ARROZ 5KG', codigo: '7896006744115', quantidade: 1, valor_total: 24.9}, {descricao: 'DESCONTO', valor_total: 0}, {descricao: 'CAFE', codigo: '123', quantidade: -3, preco_unitario: 5, valor_total: 10}]})}]}}]}); };
      var out = extractReceiptWithAi({data: Utilities.base64Encode(Utilities.newBlob('imagem').getBytes()), mimeType: 'image/jpeg'});
      assert_(/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-flash-lite-latest:generateContent/.test(sent.url) && sent.key === 'AIzaSyTESTKEY_1234567890abcdef' && sent.body.contents[0].parts[1].inline_data.mime_type === 'image/jpeg', JSON.stringify(sent && sent.url));
      var p = out.purchase;
      assert_(p.items.length === 2 && p.items[0].barcode === '7896006744115' && p.items[1].quantity === 2 && p.items[1].barcode === '' && p.cnpj === '11222333000181' && p.total === 34.9 && p.items[0].confidence < 0.9, JSON.stringify(p));
      assert_(getIntegrationStatus().gemini.used === 1 && JSON.stringify(getIntegrationStatus()).indexOf('AIzaSy') < 0, 'cota/segredo');
      UrlFetchApp.fetch = function () { return fakeResponse_(429, {error: {message: 'quota'}}); };
      failed = false; try { extractReceiptWithAi({text: 'ARROZ 24,90'}); } catch (error) { failed = /esgotada/.test(error.message); } assert_(failed, '429 sem mensagem clara');
    });
  });
}

function reconcileSuite_(test) {
  var arroz = saveProduct({produto: 'Arroz', categoria_id: 'CAT005', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 5}).product;
  var cafe = saveProduct({produto: 'Café', categoria_id: 'CAT005', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 5}).product;
  var leite = saveProduct({produto: 'Leite', categoria_id: 'CAT003', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 5}).product;
  var key = '31260911222333000181650010025860731988250690', sessionId = '';
  test('R1. compra registrada aparece no contexto com itens agregados', function () {
    var first = confirmImportedPurchase({tipo: 'MANUAL', estabelecimento: 'Mercado BH', total: 44.9, items: [
      {description: 'Arroz', produto_id: arroz.produto_id, quantity: 1, unit_price: 24.9, total_price: 24.9},
      {description: 'Café', produto_id: cafe.produto_id, quantity: 2, unit_price: 10, total_price: 20}]});
    sessionId = first.sessao_compra_id;
    var context = getImportMatchContext({chave: key});
    var session = context.sessions.filter(function (s) { return s.sessao_compra_id === sessionId; })[0];
    assert_(!context.duplicate && session && session.items.length === 2 && session.valor_total === 44.9 && typeof session.data === 'string', JSON.stringify(context));
    assert_(stockOf_(arroz.produto_id) === 1 && stockOf_(cafe.produto_id) === 2, 'estoque inicial');
  });
  test('R2. cupom associado à compra: já registrado não soma, diferença soma, item novo entra e compõe a compra', function () {
    var draft = saveImportDraft({tipo: 'NFCE', chave: key, itens_detectados: 3});
    var result = confirmImportedPurchase({importacao_id: draft.importacao_id, tipo: 'NFCE', chave: key, sessao_compra_id: sessionId, items: [
      {description: 'ARROZ 5KG', produto_id: arroz.produto_id, quantity: 1, unit_price: 24.9, total_price: 24.9, acao: 'SKIP'},
      {description: 'CAFE 500G', produto_id: cafe.produto_id, quantity: 3, unit_price: 10, total_price: 30, acao: 'DIFF'},
      {description: 'LEITE 1L', produto_id: leite.produto_id, quantity: 1, unit_price: 4.5, total_price: 4.5, acao: 'DIFF'}]});
    assert_(result.compra_existente && result.sessao_compra_id === sessionId && result.total_itens === 2 && result.itens_ja_registrados === 1 && result.valor_adicionado === 14.5, JSON.stringify(result));
    assert_(stockOf_(arroz.produto_id) === 1 && stockOf_(cafe.produto_id) === 3 && stockOf_(leite.produto_id) === 1, 'estoque: ' + [stockOf_(arroz.produto_id), stockOf_(cafe.produto_id), stockOf_(leite.produto_id)].join(','));
    var session = findRecord_(TABLES.SESSIONS, 'sessao_compra_id', sessionId);
    assert_(number_(session.valor_total, 0) === 59.4 && integer_(session.total_itens, 0) === 4 && countOf_(TABLES.SESSIONS) === 1, 'sessão não atualizada: ' + session.valor_total + ' / ' + session.total_itens);
    var imported = findRecord_(TABLES.IMPORTS, 'importacao_id', draft.importacao_id);
    assert_(imported.chave_acesso === key && imported.sessao_compra_id === sessionId && upper_(imported.status) === 'IMPORTADO', 'importação sem chave/sessão');
  });
  test('R3. mesma NFC-e de novo: indicada como duplicada e bloqueada como compra nova', function () {
    var context = getImportMatchContext({chave: key});
    assert_(context.duplicate && context.duplicate.sessao_compra_id === sessionId, 'duplicada não detectada');
    var failed = false; try { confirmImportedPurchase({tipo: 'NFCE', chave: key, items: [{description: 'ARROZ', produto_id: arroz.produto_id, quantity: 1, unit_price: 24.9}]}); } catch (error) { failed = /NFCE_DUPLICADA/.test(error.message); }
    assert_(failed && stockOf_(arroz.produto_id) === 1, 'duplicação não bloqueada');
    var again = confirmImportedPurchase({tipo: 'NFCE', chave: key, sessao_compra_id: sessionId, items: [{description: 'ARROZ', produto_id: arroz.produto_id, quantity: 1, unit_price: 24.9, acao: 'DIFF'}, {description: 'CAFE', produto_id: cafe.produto_id, quantity: 3, unit_price: 10, acao: 'DIFF'}]});
    assert_(again.total_itens === 0 && again.itens_ja_registrados === 2 && stockOf_(arroz.produto_id) === 1 && stockOf_(cafe.produto_id) === 3, 'reassociação somou de novo');
    var forced = confirmImportedPurchase({tipo: 'NFCE', chave: key, permitir_duplicada: true, items: [{description: 'ARROZ', produto_id: arroz.produto_id, quantity: 1, unit_price: 24.9}]});
    assert_(!forced.compra_existente && stockOf_(arroz.produto_id) === 2, 'duplicação explícita não aceita');
  });
  test('R4. saldo já registrado é consumido na ordem (mesmo produto em duas linhas)', function () {
    var out = reconcileImportItems_([{produto_id: 'P', quantidade: 2, valor_total: 20, acao: 'DIFF'}, {produto_id: 'P', quantidade: 2, valor_total: 20, acao: 'DIFF'}], {P: 3});
    assert_(out.toStock.length === 1 && out.toStock[0].quantidade === 1 && out.toStock[0].valor_total === 10 && out.skipped === 1, JSON.stringify(out));
  });
  test('R5. compra não finalizada não pode ser associada', function () {
    var market = saveMarket({mercado: 'Mercado R5'}), open = startPurchaseSession({mercado_id: market.mercado_id, orcamento: 0}).session, failed = false;
    try { confirmImportedPurchase({tipo: 'OCR', sessao_compra_id: open.sessao_compra_id, items: [{description: 'A', produto_id: arroz.produto_id, quantity: 1, unit_price: 1}]}); } catch (error) { failed = /não está finalizada/.test(error.message); }
    assert_(failed, 'sessão aberta aceita');
  });
}

function stockRuleSuite_(test) {
  test('E1. mínimo = ideal e estoque no mínimo: estoque OK, fora da lista', function () {
    assert_(stockStatus_(2, 2, 2) === 'healthy' && stockStatus_(1, 2, 2) === 'low' && stockStatus_(0, 0, 0) === 'healthy', 'status mín = ideal');
    assert_(stockStatus_(3, 2, 3) === 'healthy' && stockStatus_(2, 2, 3) === 'low' && stockStatus_(3, 2, 6) === 'warning' && stockStatus_(1, 1, 3) === 'low', 'regras com mínimo < ideal mudaram');
    var product = saveProduct({produto: 'Sabão', categoria_id: 'CAT008', estoque_atual: 2, estoque_minimo: 2, estoque_ideal: 2, lista_auto: true}).product;
    var pending = function () { return readTable_(TABLES.LIST).filter(function (i) { return i.produto_id === product.produto_id && upper_(i.status) === LIST_STATUS.PENDING; }); };
    assert_(product.stock_status === 'healthy' && !pending().length, 'produto no ideal foi para a lista');
    adjustStock(product.produto_id, -1, false);
    assert_(pending().length === 1 && integer_(pending()[0].quantidade, 0) === 1, 'abaixo do mínimo deveria entrar na lista com 1');
    adjustStock(product.produto_id, 1, false);
    assert_(!pending().length, 'ao voltar ao ideal deveria sair da lista');
  });
}

function governanceSuite_(test) {
  test('G1. feature flags: default ligado, desligar bloqueia o recurso no backend, reset restaura', function () {
    assert_(featureEnabled_('DRIVE_OCR') && featureEnabled_('FF_HOME_INSIGHTS') && !featureEnabled_('NAO_EXISTE'), 'defaults');
    assert_(publicFeatureFlags_().length === Object.keys(FEATURE_FLAGS).length, 'flags públicas');
    saveSettings({FF_DRIVE_OCR: false});
    assert_(!featureEnabled_('DRIVE_OCR'), 'flag não desligou');
    var failed = false; try { ocrImageWithDrive({data: 'x', mimeType: 'image/jpeg'}); } catch (error) { failed = /desligado/.test(error.message); }
    assert_(failed, 'recurso desligado continuou acessível');
    resetPreferencesToDefaults();
    assert_(featureEnabled_('DRIVE_OCR'), 'reset de preferências não religou a flag');
  });
  test('G4. acesso: conta sem permissão na planilha vê página explicativa; outros erros seguem o fluxo normal', function () {
    var ok = {getId: function () { return 'X'; }};
    assert_(spreadsheetAccessError_(function () { return ok; }) === '', 'acesso normal');
    assert_(spreadsheetAccessError_(function () { throw new Error('You do not have permission to access the requested document.'); }) === 'NO_PERMISSION', 'sem permissão (en)');
    assert_(spreadsheetAccessError_(function () { throw new Error('Você não tem permissão para acessar o documento solicitado.'); }) === 'NO_PERMISSION', 'sem permissão (pt)');
    assert_(spreadsheetAccessError_(function () { return null; }) === 'NO_SPREADSHEET', 'script não vinculado');
    assert_(spreadsheetAccessError_(function () { throw new Error('Service invoked too many times'); }) === '', 'erro comum não pode bloquear o dono');
    var html = accessDeniedHtml_('NO_PERMISSION', 'a<b>@x.com');
    assert_(/compartilhar a planilha/.test(html) && /a&lt;b&gt;@x\.com/.test(html) && !/<b>@x/.test(html), 'texto/escape da página');
    assert_(/clasp create --type sheets/.test(accessDeniedHtml_('NO_SPREADSHEET', '')) && spreadsheetAccessError_() === '', 'instalação incompleta / planilha atual acessível');
    var page = doGet(); assert_(page && typeof page.setTitle === 'function' && !(page.getContent && /não tem acesso/.test(page.getContent())), 'doGet do dono deveria servir o app');
  });
  test('G2. ambiente DEV/PROD em Script Properties (restaura o valor real)', function () {
    var props = PropertiesService.getScriptProperties(), saved = props.getProperty('APP_ENV');
    try {
      assert_(['DEV', 'PROD'].indexOf(appEnvironment_()) >= 0, 'ambiente inválido');
      setEnvironment('dev'); assert_(appEnvironment_() === 'DEV', 'DEV não aplicado');
      var failed = false; try { setEnvironment('HML'); } catch (error) { failed = true; } assert_(failed, 'ambiente inválido aceito');
      var empty = ''; try { setEnvironment(); } catch (error) { empty = error.message; } assert_(/setEnvironmentProd/.test(empty), 'sem argumento deveria orientar: ' + empty);
      setEnvironmentProd(); assert_(appEnvironment_() === 'PROD', 'setEnvironmentProd');
    } finally { if (saved == null) props.deleteProperty('APP_ENV'); else props.setProperty('APP_ENV', saved); }
  });
}

/** Compra com data relativa a hoje (dias atrás), via importação MANUAL (mesmo caminho de gravação das compras). */
function buyDaysAgo_(daysAgo, marketName, items) {
  var date = new Date(now_().getTime() - daysAgo * 86400000), iso = Utilities.formatDate(date, APP.TIME_ZONE, 'yyyy-MM-dd');
  return confirmImportedPurchase({tipo: 'MANUAL', data: iso, estabelecimento: marketName, items: items});
}

function statsSuite_(test) {
  var arroz = saveProduct({produto: 'Arroz', categoria_id: 'CAT005', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 2, unidade_comparacao: 'kg', conteudo_padrao: 5}).product;
  var leite = saveProduct({produto: 'Leite', categoria_id: 'CAT003', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 6}).product;
  test('S1. PRODUCT_STATS: preço por kg, janelas, faixa e consumo aparente', function () {
    [[200, 30], [150, 25], [100, 26], [60, 27], [30, 28], [2, 22.5]].forEach(function (entry) {
      buyDaysAgo_(entry[0], 'Mercado A', [{description: 'Arroz 5kg', produto_id: arroz.produto_id, quantity: 1, unit_price: entry[1], total_price: entry[1]}]);
    });
    var report = rebuildStats(), stats = productStatsMap_()[arroz.produto_id];
    assert_(report.produtos >= 1 && stats, 'sem estatística do produto');
    assert_(stats.comparison_unit === 'kg' && number_(stats.last_unit_price) === 4.5 && number_(stats.observations_6m) === 5, 'unidade/obs: ' + JSON.stringify(stats));
    assert_(number_(stats.median_unit_price) === 5.2 && stats.price_band === 'BAIXO' && number_(stats.price_change_pct) === -19.64, 'mediana/faixa/variação: ' + stats.median_unit_price + ' ' + stats.price_band + ' ' + stats.price_change_pct);
    assert_(number_(stats.median_unit_price_3m) === 5.4 && number_(stats.min_unit_price_3m) === 4.5 && number_(stats.purchase_count) === 6, '3 meses: ' + stats.median_unit_price_3m + ' / ' + stats.min_unit_price_3m);
    assert_(Math.abs(number_(stats.estimated_daily_consumption) - 5 / 198) < 0.001 && number_(stats.median_interval_days) > 30, 'consumo: ' + stats.estimated_daily_consumption);
  });
  test('S2. MONTHLY/CATEGORY/MARKET_STATS coerentes com as compras', function () {
    buyDaysAgo_(0, 'Mercado B', [{description: 'Leite', produto_id: leite.produto_id, quantity: 2, unit_price: 5, total_price: 10}, {description: 'Arroz', produto_id: arroz.produto_id, quantity: 1, unit_price: 25, total_price: 25}]);
    rebuildStats();
    var monthly = monthlyStatsRows_(), month = monthKey_(now_()), current = monthly.filter(function (row) { return row.month === month; })[0];
    var expected = readTable_(TABLES.SESSIONS).filter(function (s) { return monthKey_(s.data_fim || s.data_inicio) === month; }).reduce(function (sum, s) { return sum + number_(s.valor_total); }, 0);
    var cumulative = String(current && current.cumulative_by_day).split(';').map(Number);
    assert_(current && number_(current.total_spent) === roundMoney_(expected) && cumulative.length === 31 && cumulative[30] === roundMoney_(expected) && cumulative[now_().getDate() - 1] === roundMoney_(expected), 'mensal: ' + JSON.stringify(current));
    var dairy = categoryStatsRows_().filter(function (row) { return row.categoria_id === 'CAT003' && row.month === month; })[0];
    assert_(dairy && number_(dairy.total_spent) === 10 && number_(dairy.purchase_count) === 1, 'categoria: ' + JSON.stringify(dairy));
    var markets = marketStatsRows_().filter(function (row) { return row.produto_id === arroz.produto_id; });
    assert_(markets.length >= 1 && markets.every(function (row) { return number_(row.observations_total) >= 1 && row.mercado_key; }), 'mercado: ' + JSON.stringify(markets));
  });
  test('S3. ciclo sujo → atualizado: compra marca, boot reconstrói, reset limpa', function () {
    buyDaysAgo_(0, 'Mercado A', [{description: 'Leite', produto_id: leite.produto_id, quantity: 1, unit_price: 6, total_price: 6}]);
    assert_(!statsAreFresh_(), 'compra não marcou estatísticas como pendentes');
    var data = getAppData();
    assert_(statsAreFresh_() && data.summary.gasto_mes > 0 && data.analytics.monthly.length >= 1, 'boot não reconstruiu: ' + data.summary.gasto_mes);
    resetAllDataPreserveCategories({confirmationText: 'REDEFINIR'});
    getAppData();
    assert_(countOf_(TABLES.PRODUCT_STATS) === 0 && countOf_(TABLES.MONTHLY_STATS) === 0, 'reset não limpou as estatísticas');
  });
}

function insightsSuite_(test) {
  var cafe = saveProduct({produto: 'Café', categoria_id: 'CAT005', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 2, unidade_comparacao: 'kg', conteudo_padrao: 0.5}).product;
  var carne = saveProduct({produto: 'Picanha', categoria_id: 'CAT002', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 1}).product;
  test('I1. detalhes trazem Price Intelligence (R$/kg, medianas, faixa) e preço por mercado com amostra', function () {
    [[170, 'Alfa', 21], [120, 'Alfa', 22], [80, 'Beta', 23], [40, 'Alfa', 21.6], [3, 'Beta', 19.9]].forEach(function (e) { buyDaysAgo_(e[0], e[1], [{description: 'Café 500g', produto_id: cafe.produto_id, quantity: 1, unit_price: e[2], total_price: e[2]}]); });
    var details = getProductDetails(cafe.produto_id), intel = details.intel;
    assert_(intel && intel.por_unidade && intel.unidade === 'kg' && intel.referencia === 39.8 && intel.ultimo_pago === 19.9, 'referência: ' + JSON.stringify(intel));
    assert_(intel.mediana_6m === 43.2 && intel.faixa === 'BAIXO' && intel.vs_mediana_pct === -7.87 && intel.observacoes_6m === 5, 'mediana/faixa: ' + JSON.stringify(intel));
    var markets = details.market_prices, alfa = markets.filter(function (m) { return m.mercado === 'Alfa'; })[0], beta = markets.filter(function (m) { return m.mercado === 'Beta'; })[0];
    assert_(alfa && alfa.observacoes_6m === 3 && alfa.confiavel && alfa.mediana_6m === 43.2 && beta && !beta.confiavel && beta.observacoes_6m === 2, 'mercados: ' + JSON.stringify(markets));
  });
  test('I2. orçamento por categoria: salvar, ler no boot com gasto do mês, 0 remove', function () {
    buyDaysAgo_(0, 'Alfa', [{description: 'Picanha', produto_id: carne.produto_id, quantity: 1, unit_price: 90, total_price: 90}]);
    var saved = saveCategoryBudgets({CAT002: 120, CAT005: '200'});
    assert_(saved.category_budgets.length === 2, 'budgets salvos: ' + JSON.stringify(saved.category_budgets));
    var boot = getAppData(), meat = boot.category_budgets.filter(function (b) { return b.categoria_id === 'CAT002'; })[0];
    assert_(meat && meat.orcamento === 120 && meat.gasto === 90 && meat.percentual === 75, 'gasto da categoria: ' + JSON.stringify(meat));
    saveCategoryBudgets({CAT005: 0});
    assert_(getAppData().category_budgets.length === 1, '0 deveria remover o orçamento');
    var failed = false; try { saveCategoryBudgets({CAT002: -5}); } catch (error) { failed = true; } assert_(failed, 'orçamento negativo aceito');
  });
  test('I3. projeção do mês: ritmo histórico (≥ 2 meses) e linear sem histórico', function () {
    var cumulative = function (perDay) { var out = [], run = 0; for (var d = 1; d <= 31; d++) { run += perDay(d); out.push(run); } return out.join(';'); };
    var now = new Date(2026, 9, 10, 12), rows = [
      {month: '2026-08', total_spent: 1000, cumulative_by_day: cumulative(function (d) { return d <= 10 ? 50 : 500 / 21; })},
      {month: '2026-09', total_spent: 1000, cumulative_by_day: cumulative(function (d) { return d <= 10 ? 50 : 500 / 21; })}
    ];
    var historic = monthProjection_(600, rows, now);
    assert_(historic.metodo === 'HISTORICO' && historic.tipico_pct === 50 && historic.valor === 1200 && historic.atual_pct === 60, JSON.stringify(historic));
    var linear = monthProjection_(310, [], now);
    assert_(linear.metodo === 'LINEAR' && linear.valor === 961, JSON.stringify(linear));
  });
  test('I4. compra fora do padrão: contexto com ticket mediano e categoria acima da mediana', function () {
    [30, 20, 10].forEach(function (d) { buyDaysAgo_(d, 'Alfa', [{description: 'Picanha', produto_id: carne.produto_id, quantity: 1, unit_price: 100, total_price: 100}]); });
    rebuildStats();
    var result = buyDaysAgo_(0, 'Alfa', [{description: 'Picanha', produto_id: carne.produto_id, quantity: 3, unit_price: 100, total_price: 300}]);
    var ctx = result.contexto;
    assert_(ctx && ctx.suficiente && ctx.fora_do_padrao && ctx.variacao_pct >= 100 && ctx.categorias.length === 1 && ctx.categorias[0].categoria_id === 'CAT002', JSON.stringify(ctx));
  });
}

function basketSuite_(test) {
  var make = function (name) { return saveProduct({produto: name, categoria_id: 'CAT005', estoque_atual: 5, estoque_minimo: 0, estoque_ideal: 5}).product; };
  var a = make('Arroz'), b = make('Feijão'), c = make('Óleo'), d = make('Sal');
  test('C1. cesta comum só com produtos em todos os mercados; cobertura e faltantes informados', function () {
    var item = function (p, price) { return {description: p.produto, produto_id: p.produto_id, quantity: 1, unit_price: price, total_price: price}; };
    buyDaysAgo_(20, 'Alfa', [item(a, 25), item(b, 8), item(c, 7)]);
    buyDaysAgo_(10, 'Beta', [item(a, 27), item(b, 9), item(c, 6.5), item(d, 3)]);
    buyDaysAgo_(400, 'Antigo', [item(a, 10)]);
    var result = compareBasket({items: [{produto_id: a.produto_id, quantidade: 2}, {produto_id: b.produto_id, quantidade: 1}, {produto_id: c.produto_id, quantidade: 1}, {produto_id: d.produto_id, quantidade: 1}]});
    var alfa = result.mercados.filter(function (m) { return m.mercado === 'Alfa'; })[0], beta = result.mercados.filter(function (m) { return m.mercado === 'Beta'; })[0];
    assert_(result.mercados.length === 2 && !result.mercados.some(function (m) { return m.mercado === 'Antigo'; }), 'mercado com preço velho (> 6 meses) entrou: ' + JSON.stringify(result.mercados.map(function (m) { return m.mercado; })));
    assert_(beta.cobertos === 4 && beta.estimativa === 72.5 && alfa.cobertos === 3 && alfa.estimativa === 65 && alfa.sem_historico.join() === 'Sal', 'estimativas: ' + JSON.stringify(result.mercados));
    assert_(result.cesta_comum.suficiente && result.cesta_comum.produtos === 3 && result.cesta_comum.ranking[0].mercado === 'Alfa' && result.cesta_comum.ranking[0].cesta_comum === 65 && result.cesta_comum.economia === 4.5, 'cesta comum: ' + JSON.stringify(result.cesta_comum));
  });
  test('C2. poucos produtos em comum: sem ranking (não afirma qual é mais barato)', function () {
    var result = compareBasket({items: [{produto_id: a.produto_id, quantidade: 1}, {produto_id: d.produto_id, quantidade: 1}]});
    assert_(!result.cesta_comum.suficiente && !result.cesta_comum.ranking.length, JSON.stringify(result.cesta_comum));
    saveSettings({FF_BASKET_COMPARE: false}); var failed = false; try { compareBasket({}); } catch (error) { failed = /desligada/.test(error.message); }
    saveSettings({FF_BASKET_COMPARE: true}); assert_(failed, 'flag ignorada');
  });
}

function listV2Suite_(test) {
  var pendingFor = function (id) { resetRepositoryMemo_(); return readTable_(TABLES.LIST).filter(function (i) { return i.produto_id === id && upper_(i.status) === LIST_STATUS.PENDING; })[0] || null; };
  var forceDailySync = function () { invalidateAllCaches_(); rebuildStats(); syncSmartList_(); };
  test('L1. plano de consumo (exemplo: estoque 4, 0,45/dia, próxima compra em 12 dias → faltam 1,4 → comprar 2)', function () {
    var plan = consumptionPlan_(4, 0.45, 12);
    assert_(plan.disponivel && plan.cobertura_dias === 8.9 && plan.risco && plan.necessidade === 1.4 && toPurchaseQuantity_({}, plan.necessidade) === 2, JSON.stringify(plan));
    assert_(!consumptionPlan_(4, '', 12).disponivel && !consumptionPlan_(10, 0.45, 12).risco, 'sem consumo / sem risco');
  });
  test('L2. múltiplos motivos num item só, quantidade = máximo das necessidades', function () {
    var product = saveProduct({produto: 'Ração', categoria_id: 'CAT010', estoque_atual: 1, estoque_minimo: 1, estoque_ideal: 3, lista_auto: true, recorrente: true, intervalo_dias: 7}).product;
    buyDaysAgo_(15, 'Pet Shop', [{description: 'Ração', produto_id: product.produto_id, quantity: 1, unit_price: 80, total_price: 80}]);
    adjustStock(product.produto_id, -(stockOf_(product.produto_id) - 1), false);
    forceDailySync();
    var item = pendingFor(product.produto_id);
    assert_(item && listReasons_(item).join() === 'ESTOQUE_BAIXO,RECORRENCIA' && integer_(item.quantidade) === 2 && item.origem === 'ESTOQUE_BAIXO' && item.prioridade === 'ALTA', JSON.stringify(item && {m: item.motivos, q: item.quantidade, o: item.origem}));
    assert_(readTable_(TABLES.LIST).filter(function (i) { return i.produto_id === product.produto_id && upper_(i.status) === LIST_STATUS.PENDING; }).length === 1, 'item duplicado');
  });
  test('L3. manual + estoque baixo: nunca reduz a quantidade manual; ao normalizar, mantém o manual', function () {
    var product = saveProduct({produto: 'Detergente', categoria_id: 'CAT008', estoque_atual: 5, estoque_minimo: 2, estoque_ideal: 6, lista_auto: true}).product;
    saveListItem({produto_id: product.produto_id, quantidade: 3});
    adjustStock(product.produto_id, -3, false);
    var item = pendingFor(product.produto_id);
    assert_(listReasons_(item).join() === 'MANUAL,ESTOQUE_BAIXO' && integer_(item.quantidade) === 4 && item.origem === 'MANUAL', 'baixo: ' + JSON.stringify({m: item.motivos, q: item.quantidade}));
    adjustStock(product.produto_id, 4, false);
    item = pendingFor(product.produto_id);
    assert_(item && listReasons_(item).join() === 'MANUAL' && integer_(item.quantidade) === 4, 'normalizado: ' + JSON.stringify(item && {m: item.motivos, q: item.quantidade}));
  });
  test('L4. previsão: pode faltar antes da próxima compra → motivo PREVISAO com a necessidade', function () {
    var product = saveProduct({produto: 'Leite', categoria_id: 'CAT003', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 1, lista_auto: true}).product;
    [60, 30].forEach(function (d) { buyDaysAgo_(d, 'Mercado', [{description: 'Leite', produto_id: product.produto_id, quantity: 12, unit_price: 5, total_price: 60}]); });
    adjustStock(product.produto_id, 3 - stockOf_(product.produto_id), false);
    var next = new Date(now_().getTime() + 20 * 86400000);
    saveSettings({PREVISAO_ATIVA: true, PROXIMA_COMPRA: Utilities.formatDate(next, APP.TIME_ZONE, 'yyyy-MM-dd')});
    forceDailySync();
    var item = pendingFor(product.produto_id);
    assert_(item && listReasons_(item).join() === 'PREVISAO' && integer_(item.quantidade) === 5, 'previsão: ' + JSON.stringify(item && {m: item.motivos, q: item.quantidade}));
    var boot = getAppData(), listItem = boot.list.filter(function (i) { return i.produto_id === product.produto_id; })[0];
    assert_(listItem && listItem.motivos.join() === 'PREVISAO' && boot.horizon.fonte === 'PROXIMA_COMPRA', 'boot: ' + JSON.stringify(listItem && listItem.motivos));
    saveSettings({PREVISAO_ATIVA: false}); forceDailySync();
    assert_(!pendingFor(product.produto_id), 'sem previsão ativa o item automático deveria sair');
  });
}

function householdSuite_(test) {
  var banana = saveProduct({produto: 'Banana', categoria_id: 'CAT001', estoque_atual: 6, estoque_minimo: 1, estoque_ideal: 6, local_estoque: 'Geladeira'}).product;
  var arroz = saveProduct({produto: 'Arroz', categoria_id: 'CAT005', estoque_atual: 1, estoque_minimo: 0, estoque_ideal: 2, local_estoque: 'Despensa'}).product;
  var carvao = saveProduct({produto: 'Carvão', categoria_id: 'CAT012', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 1}).product;
  test('H1. movimentações com natureza: compra, consumo, perda, ajuste e correção', function () {
    buyDaysAgo_(0, 'Feira', [{description: 'Banana', produto_id: banana.produto_id, quantity: 6, unit_price: 0.8, total_price: 4.8}]);
    consumeStock(banana.produto_id, 2, false);
    adjustStock(banana.produto_id, -1, false); adjustStock(banana.produto_id, 1, false);
    saveProduct({produto_id: banana.produto_id, produto: 'Banana', categoria_id: 'CAT001', estoque_atual: 9, estoque_minimo: 1, estoque_ideal: 6, local_estoque: 'Geladeira'});
    var natures = readTable_(TABLES.MOVEMENTS).filter(function (m) { return m.produto_id === banana.produto_id; }).map(function (m) { return m.natureza; });
    assert_(natures.join(',') === 'AJUSTE,COMPRA,CONSUMO,CONSUMO,AJUSTE,CORRECAO', natures.join(','));
    assert_(productStock_(banana.produto_id) === 9 && getAppData().products.filter(function (p) { return p.produto_id === banana.produto_id; })[0].local_estoque === 'Geladeira', 'local/estoque');
  });
  test('H2. descarte: PERDA, linha em DESCARTES com valor estimado e resumo de desperdício', function () {
    var result = discardStock({produto_id: banana.produto_id, quantidade: 3, motivo: 'Estragou'});
    assert_(result.estoque_atual === 6 && result.descarte.valor_estimado === 2.4 && result.descarte.motivo === 'Estragou', JSON.stringify(result.descarte));
    var movement = readTable_(TABLES.MOVEMENTS).filter(function (m) { return m.movimentacao_id === result.descarte.movimentacao_id; })[0];
    assert_(movement && movement.natureza === 'PERDA' && movement.origem === 'DESCARTE', 'movimentação de perda');
    var summary = getWasteSummary();
    assert_(summary.valor_mes === 2.4 && summary.mais_descartados_90d[0].produto === 'Banana' && summary.por_motivo_90d[0].motivo === 'Estragou', JSON.stringify(summary));
    rebuildStats(); var month = monthStatsFor_(monthKey_(now_()));
    assert_(month && number_(month.waste_value) === 2.4 && integer_(month.waste_count) === 1, 'MONTHLY_STATS waste: ' + JSON.stringify(month));
    var failed = false; try { discardStock({produto_id: carvao.produto_id, quantidade: 1, motivo: 'Outro'}); } catch (error) { failed = /estoque para descartar/.test(error.message); }
    assert_(failed && countOf_(TABLES.WASTE) === 1, 'descarte sem estoque aceito');
  });
  test('H3. cestas: salvar, adicionar à lista descontando estoque, opcionais e motivo CESTA protegido', function () {
    var saved = saveBasket({nome: 'Churrasco', itens: [{produto_id: carvao.produto_id, quantidade: 2}, {produto_id: arroz.produto_id, quantidade: 3, obrigatorio: false}, {produto_id: banana.produto_id, quantidade: 2}]}).basket;
    assert_(saved.itens.length === 3 && getBaskets().length === 1, 'cesta não salva');
    var failed = false; try { saveBasket({nome: 'churrasco', itens: [{produto_id: carvao.produto_id, quantidade: 1}]}); } catch (error) { failed = /Já existe/.test(error.message); } assert_(failed, 'nome duplicado aceito');
    var onlyRequired = addBasketToList(saved.cesta_id, {incluir_opcionais: false});
    assert_(onlyRequired.adicionados === 1 && onlyRequired.list[0].produto_id === carvao.produto_id && onlyRequired.list[0].quantidade === 2 && onlyRequired.list[0].motivos.indexOf('CESTA') >= 0, 'obrigatórios: ' + JSON.stringify(onlyRequired));
    assert_(onlyRequired.pulados.some(function (p) { return p.motivo === 'já tem em casa'; }), 'banana (6 em casa) deveria ser pulada');
    var all = addBasketToList(saved.cesta_id, {});
    var arrozItem = all.list.filter(function (i) { return i.produto_id === arroz.produto_id; })[0];
    assert_(all.adicionados === 2 && arrozItem.quantidade === 2, 'opcional com desconto do estoque: ' + JSON.stringify(all.list));
    invalidateAllCaches_(); syncSmartList_();
    var pending = readTable_(TABLES.LIST).filter(function (i) { return i.produto_id === carvao.produto_id && upper_(i.status) === LIST_STATUS.PENDING; });
    assert_(pending.length === 1 && listReasons_(pending[0]).indexOf('CESTA') >= 0, 'item da cesta removido pela sincronização');
    archiveBasket(saved.cesta_id); assert_(!getBaskets().length, 'cesta não arquivada');
  });
}

function productStock_(id) { resetRepositoryMemo_(); return integer_(findRecord_(TABLES.PRODUCTS, 'produto_id', id).estoque_atual, 0); }
function monthStatsFor_(month) { return monthlyStatsRows_().filter(function (row) { return row.month === month; })[0] || null; }

function undoImportSuite_(test) {
  var cafe = saveProduct({produto: 'Café', categoria_id: 'CAT005', estoque_atual: 2, estoque_minimo: 0, estoque_ideal: 3}).product;
  test('D1. desfazer ajuste: delta inverso registrado como CORRECAO; estoque_anterior na resposta', function () {
    var plus = adjustStock(cafe.produto_id, 3, false);
    assert_(plus.estoque_anterior === 2 && plus.estoque_atual === 5, 'resposta: ' + JSON.stringify({a: plus.estoque_anterior, b: plus.estoque_atual}));
    var undo = adjustStock(cafe.produto_id, -3, false, {origin: 'DESFAZER'});
    var last = readTable_(TABLES.MOVEMENTS).filter(function (m) { return m.produto_id === cafe.produto_id; }).pop();
    assert_(undo.estoque_atual === 2 && last.origem === 'DESFAZER' && last.natureza === 'CORRECAO', 'desfazer: ' + JSON.stringify({e: undo.estoque_atual, o: last.origem, n: last.natureza}));
    var other = adjustStock(cafe.produto_id, -1, false, {origin: 'HACK'}), mov = readTable_(TABLES.MOVEMENTS).pop();
    assert_(mov.origem === 'AJUSTE_APP', 'origem arbitrária aceita do cliente');
  });
  test('D2. desfazer remoção da lista: reativa sem duplicar', function () {
    var item = saveListItem({produto_id: cafe.produto_id, quantidade: 2});
    removeFromList(item.lista_id);
    var restored = restoreListItem(item.lista_id);
    assert_(restored.lista_id === item.lista_id && upper_(findRecord_(TABLES.LIST, 'lista_id', item.lista_id).status) === LIST_STATUS.PENDING, 'não reativou');
    var again = restoreListItem(item.lista_id);
    assert_(readTable_(TABLES.LIST).filter(function (i) { return i.produto_id === cafe.produto_id && upper_(i.status) === LIST_STATUS.PENDING; }).length === 1 && again.lista_id === item.lista_id, 'duplicou');
  });
  test('D3. alias por mercado (CNPJ) + resumo da importação no histórico e nos detalhes', function () {
    var draft = saveImportDraft({tipo: 'NFCE', itens_detectados: 2, texto_raw: 'CAF PIL TRAD 500G'});
    var result = confirmImportedPurchase({importacao_id: draft.importacao_id, tipo: 'NFCE', cnpj: '11.222.333/0001-81', estabelecimento: 'Alfa', items: [{description: 'CAF PIL TRAD 500G', produto_id: cafe.produto_id, quantity: 1, unit_price: 19.9, total_price: 19.9, barcode: '7896089012345'}, {description: 'SACOLA', ignorar: true, quantity: 1, total_price: 0.1}]});
    var scoped = readTable_(TABLES.ALIASES).filter(function (a) { return a.texto_normalizado === normalizeProductText_('CAF PIL TRAD 500G'); });
    assert_(scoped.length === 2 && scoped.some(function (a) { return a.mercado_key === 'CNPJ:11222333000181'; }) && scoped.some(function (a) { return !a.mercado_key; }), 'aliases: ' + JSON.stringify(scoped.map(function (a) { return a.mercado_key; })));
    assert_(getImportReferenceData().aliases.some(function (a) { return a.mercado_key === 'CNPJ:11222333000181'; }), 'referência sem mercado_key');
    var history = getImportHistory(10), row = history.filter(function (h) { return h.importacao_id === draft.importacao_id; })[0];
    assert_(row && row.status === 'IMPORTADO' && row.itens_detectados === 2 && row.aliases === 1 && row.ignorados === 1, 'histórico: ' + JSON.stringify(row));
    var details = getImportDetails(draft.importacao_id);
    assert_(details.itens.length === 1 && details.itens[0].produto === 'Café' && details.aliases_criados[0] === 'CAF PIL TRAD 500G' && details.compra && details.compra.valor_total === 19.9 && /CAF PIL/.test(details.texto_original), 'detalhes: ' + JSON.stringify(details.itens));
    assert_(importSummaryJson_({itens: new Array(400).join('x').split('x').map(function () { return {d: new Array(150).join('a')}; }), aliases: [], barcodes: []}).length <= 40000, 'resumo não limitado');
  });
}

function syncSuite_(test) {
  var c = saveProduct({produto: 'Sabão', categoria_id: 'CAT008', estoque_atual: 5, estoque_minimo: 0, estoque_ideal: 6}).product;
  var a = saveProduct({produto: 'Arroz', categoria_id: 'CAT005', estoque_atual: 2, estoque_minimo: 0, estoque_ideal: 3}).product;
  var b = saveProduct({produto: 'Feijão', categoria_id: 'CAT005', estoque_atual: 2, estoque_minimo: 0, estoque_ideal: 3}).product;
  test('Y1. getChangesSince: só produtos alterados + arquivados; resto completo; versão diferente → completo', function () {
    var boot = getAppData();
    Utilities.sleep(5); var since = new Date(now_().getTime() + SYNC_MARGIN_MS_ + 1000);
    var future = changesSince_({since: isoDateTime_(since), version: APP.VERSION, schema_version: APP.SCHEMA_VERSION});
    assert_(future.mode === 'delta' && future.products.length === 0 && future.summary.produtos_ativos === boot.summary.produtos_ativos && future.list.length === boot.list.length, 'nada mudou: ' + future.products.length);
    var delta = changesSince_({since: boot.generated_at, version: APP.VERSION, schema_version: APP.SCHEMA_VERSION});
    assert_(delta.mode === 'delta' && delta.products.length >= 1, 'delta recente deveria trazer produtos');
    setProductArchived(b.produto_id, true);
    var archived = changesSince_({since: isoDateTime_(new Date(now_().getTime() - 1000)), version: APP.VERSION, schema_version: APP.SCHEMA_VERSION});
    assert_(archived.removed_product_ids.indexOf(b.produto_id) >= 0, 'arquivado não informado');
    var other = changesSince_({since: boot.generated_at, version: '0.0.1', schema_version: APP.SCHEMA_VERSION});
    var old = changesSince_({since: '2020-01-01T00:00:00', version: APP.VERSION, schema_version: APP.SCHEMA_VERSION});
    assert_(other.mode === 'full' && other.reason === 'versao' && old.mode === 'full' && old.reason === 'antigo', 'modos completos');
    var endpoint = getChangesSince({since: boot.generated_at, version: APP.VERSION, schema_version: APP.SCHEMA_VERSION});
    assert_(endpoint.mode === 'delta' && endpoint.features && endpoint.perf, 'endpoint');
  });
  test('Y2. concorrência: versão só muda em escrita absoluta; conflito detectado; force sobrescreve; estoque não enviado é preservado', function () {
    var v1 = integer_(getProduct(c.produto_id).versao, 0);
    adjustStock(c.produto_id, -2, false);
    assert_(integer_(getProduct(c.produto_id).versao, 0) === v1, 'delta de estoque mudou a versão');
    var edited = saveProduct({produto_id: c.produto_id, produto: 'Sabão em pó', categoria_id: 'CAT008', estoque_minimo: 0, estoque_ideal: 6, expected_version: v1}).product;
    assert_(edited.versao === v1 + 1 && edited.estoque_atual === 3, 'edição sem estoque deveria preservar o delta: ' + edited.estoque_atual);
    var failed = false; try { saveProduct({produto_id: c.produto_id, produto: 'Sabão líquido', categoria_id: 'CAT008', estoque_minimo: 0, estoque_ideal: 6, expected_version: v1}); } catch (error) { failed = /CONFLITO_VERSAO/.test(error.message); }
    assert_(failed && getProduct(c.produto_id).produto === 'Sabão em pó', 'conflito não detectado');
    var forced = saveProduct({produto_id: c.produto_id, produto: 'Sabão líquido', categoria_id: 'CAT008', estoque_minimo: 0, estoque_ideal: 6, expected_version: v1, force: true}).product;
    assert_(forced.produto === 'Sabão líquido' && forced.versao === v1 + 2, 'force');
    setProductArchived(c.produto_id, true); setProductArchived(c.produto_id, false);
    assert_(integer_(getProduct(c.produto_id).versao, 0) === v1 + 4, 'arquivar/restaurar deveria versionar');
  });
  test('Y3. idempotência: o mesmo operation_id nunca aplica duas vezes (cache e, sem cache, pela movimentação)', function () {
    var before = productStock_(c.produto_id), op = 'op_test_' + Date.now();
    var first = adjustStock(c.produto_id, 3, false, {operation_id: op}), second = adjustStock(c.produto_id, 3, false, {operation_id: op});
    assert_(first.estoque_atual === before + 3 && second.duplicate && productStock_(c.produto_id) === before + 3, 'cache: ' + productStock_(c.produto_id));
    CacheService.getScriptCache().remove('OP_' + op);
    var third = adjustStock(c.produto_id, 3, false, {operation_id: op});
    assert_(third.duplicate && productStock_(c.produto_id) === before + 3, 'durável: ' + productStock_(c.produto_id));
    assert_(readTable_(TABLES.MOVEMENTS).filter(function (m) { return m.referencia_id === op; }).length === 1, 'movimentação duplicada');
    var invalid = false; try { adjustStock(c.produto_id, 1, false, {operation_id: 'x'}); } catch (error) { invalid = /operation_id/.test(error.message); } assert_(invalid, 'operation_id inválido aceito');
  });
}

function stockUnitsSuite_(test) {
  var ovos, papel, maca, carne;
  test('K1. conversões compra ↔ estoque nos 4 tipos', function () {
    var egg = {tipo_estoque: 'CONTAGEM', fator_conversao: 30, unidade_estoque: 'ovo', unidade_compra: 'bandeja'}, apple = {tipo_estoque: 'ESTIMADA', fator_conversao: 6}, meat = {tipo_estoque: 'MEDIDA', unidade_estoque: 'kg', passo_estoque: 0.1}, plain = {};
    assert_(toStockQuantity_(egg, 2) === 60 && toStockQuantity_(apple, 2.3) === 14 && toStockQuantity_(meat, 1.35) === 1.35 && toStockQuantity_(plain, 3) === 3, 'compra → estoque');
    assert_(toPurchaseQuantity_(egg, 24) === 1 && toPurchaseQuantity_(egg, 31) === 2 && toPurchaseQuantity_(apple, 5) === 0.9 && toPurchaseQuantity_(meat, 0.45) === 0.5 && toPurchaseQuantity_(plain, 2.2) === 3, 'estoque → compra');
    var p = stockProfile_(apple), m = stockProfile_(meat);
    assert_(p.conversao === 'APROXIMADA' && p.unidade_compra === 'kg' && p.unidade_estoque === 'un' && m.decimais === 2 && m.passo === 0.1 && stockProfile_(plain).tipo === 'UNIDADE', 'perfis');
  });
  test('K2. cadastro CONTAGEM (ovos): mínimo/ideal em ovos, preço por ovo automático, validações', function () {
    ovos = saveProduct({produto: 'Ovos', categoria_id: 'CAT003', estoque_atual: 28, estoque_minimo: 6, estoque_ideal: 30, tipo_estoque: 'CONTAGEM', unidade_estoque: 'ovo', unidade_compra: 'bandeja', fator_conversao: 30}).product;
    assert_(ovos.tipo_estoque === 'CONTAGEM' && ovos.fator_conversao === 30 && ovos.estoque_atual === 28 && ovos.unidade_comparacao === 'un' && ovos.conteudo_padrao === 30 && ovos.stock_status === 'healthy', JSON.stringify(ovos));
    var failed = false; try { saveProduct({produto: 'Cápsulas', categoria_id: 'CAT005', estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 10, tipo_estoque: 'CONTAGEM', unidade_estoque: 'cápsula', unidade_compra: 'caixa'}); } catch (error) { failed = /quantas unidades/.test(error.message); }
    assert_(failed, 'CONTAGEM sem quantidade por embalagem aceita');
    papel = saveProduct({produto: 'Papel higiênico', categoria_id: 'CAT009', estoque_atual: 9, estoque_minimo: 4, estoque_ideal: 12, tipo_estoque: 'CONTAGEM', unidade_estoque: 'rolo', unidade_compra: 'pacote', fator_conversao: 12}).product;
  });
  test('K3. compra de 1 bandeja (R$ 24) → +30 ovos, R$ 0,80/ovo; COMPRAS guarda as duas quantidades', function () {
    var result = recordQuickPurchase({produto_id: ovos.produto_id, quantidade: 1, preco_unitario: 24});
    assert_(result.estoque_atual === 58 && result.quantidade_estoque === 30 && result.preco_por_unidade === 0.8, JSON.stringify({e: result.estoque_atual, q: result.quantidade_estoque, p: result.preco_por_unidade}));
    var purchase = readTable_(TABLES.PURCHASES).filter(function (p) { return p.produto_id === ovos.produto_id; }).pop();
    assert_(number_(purchase.quantidade) === 1 && number_(purchase.quantidade_estoque) === 30 && purchase.unidade_estoque === 'ovo', 'COMPRAS');
    var movement = readTable_(TABLES.MOVEMENTS).filter(function (m) { return m.produto_id === ovos.produto_id; }).pop();
    assert_(number_(movement.quantidade) === 30 && number_(movement.estoque_depois) === 58, 'movimentação em ovos');
  });
  test('K4. ESTIMADA (maçã, 1 kg ≈ 6): 2,3 kg → ≈14 un, contagem real informada prevalece, preço por kg', function () {
    maca = saveProduct({produto: 'Maçã', categoria_id: 'CAT001', estoque_atual: 0, estoque_minimo: 3, estoque_ideal: 12, tipo_estoque: 'ESTIMADA', fator_conversao: 6, unidade_estoque: 'maçã'}).product;
    var estimated = recordQuickPurchase({produto_id: maca.produto_id, quantidade: 2.3, preco_unitario: 9.5});
    assert_(estimated.estoque_atual === 14 && estimated.preco_por_unidade === 9.5 && estimated.unidade_comparacao === 'kg', JSON.stringify({e: estimated.estoque_atual, p: estimated.preco_por_unidade}));
    var real = recordQuickPurchase({produto_id: maca.produto_id, quantidade: 1, preco_unitario: 9.5, quantidade_estoque: 5});
    assert_(real.estoque_atual === 19 && real.quantidade_estoque === 5, 'contagem real: ' + real.estoque_atual);
    var exact = recordQuickPurchase({produto_id: ovos.produto_id, quantidade: 1, preco_unitario: 24, quantidade_estoque: 7});
    assert_(exact.quantidade_estoque === 30, 'tipo exato não deve aceitar contagem manual');
  });
  test('K5. MEDIDA (carne, kg, passo 0,1): estoque decimal, ajuste fracionado, faixa proporcional ao passo', function () {
    carne = saveProduct({produto: 'Carne moída', categoria_id: 'CAT002', estoque_atual: 1.35, estoque_minimo: 0.5, estoque_ideal: 2, tipo_estoque: 'MEDIDA', unidade_estoque: 'kg', passo_estoque: 0.1}).product;
    assert_(carne.estoque_atual === 1.35 && carne.passo_estoque === 0.1, 'decimal: ' + carne.estoque_atual);
    var after = adjustStock(carne.produto_id, -0.1, false);
    assert_(after.estoque_atual === 1.25, 'ajuste fracionado: ' + after.estoque_atual);
    assert_(stockStatus_(0.9, 0.5, 2, 0.1) === 'warning' && stockStatus_(1, 0.5, 2, 0.1) === 'healthy' && stockStatus_(0.5, 0.5, 2, 0.1) === 'low', 'faixa com passo 0,1');
  });
  test('K6. lista em unidade de compra: faltam 25 ovos → 1 bandeja; faltam 70 → 3 bandejas', function () {
    adjustStock(ovos.produto_id, -(productStock_(ovos.produto_id) - 5), false);
    var pending = readTable_(TABLES.LIST).filter(function (i) { return i.produto_id === ovos.produto_id && upper_(i.status) === LIST_STATUS.PENDING; })[0];
    assert_(pending && number_(pending.quantidade) === 1, 'bandejas: ' + (pending && pending.quantidade));
    saveProduct({produto_id: ovos.produto_id, produto: 'Ovos', categoria_id: 'CAT003', estoque_atual: 0, estoque_minimo: 6, estoque_ideal: 70, tipo_estoque: 'CONTAGEM', unidade_estoque: 'ovo', unidade_compra: 'bandeja', fator_conversao: 30});
    pending = readTable_(TABLES.LIST).filter(function (i) { return i.produto_id === ovos.produto_id && upper_(i.status) === LIST_STATUS.PENDING; })[0];
    var boot = getAppData().list.filter(function (i) { return i.produto_id === ovos.produto_id; })[0];
    assert_(number_(pending.quantidade) === 3 && boot.unidade_compra === 'bandeja' && boot.quantidade_estoque === 90, 'lista: ' + pending.quantidade + ' / ' + JSON.stringify(boot && {u: boot.unidade_compra, e: boot.quantidade_estoque}));
  });
  test('K7. descarte em ovos com valor por ovo; consumo aparente em unidade de estoque', function () {
    adjustStock(ovos.produto_id, 10, false);
    var waste = discardStock({produto_id: ovos.produto_id, quantidade: 2, motivo: 'Quebrou/derramou'});
    assert_(waste.descarte.valor_estimado === 1.6, 'valor por ovo: ' + waste.descarte.valor_estimado);
    [40, 20].forEach(function (d) { buyDaysAgo_(d, 'Mercado', [{description: 'Papel', produto_id: papel.produto_id, quantity: 1, unit_price: 22.8, total_price: 22.8}]); });
    rebuildStats();
    var stats = productStatsMap_()[papel.produto_id];
    assert_(Math.abs(number_(stats.estimated_daily_consumption) - 0.6) < 0.001 && number_(stats.median_quantity) === 12, 'consumo em rolos/dia: ' + stats.estimated_daily_consumption);
  });
}
