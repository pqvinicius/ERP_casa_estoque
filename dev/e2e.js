/**
 * E2E no Chromium (Playwright) contra dev/e2e-server.js. `NODE_PATH=$(npm root -g) node dev/e2e.js`
 * Latência RPC simulada de 700 ms (ordem de grandeza do google.script.run) para validar UI otimista e coalescing.
 */
'use strict';
const path = require('path'), fs = require('fs');
const {chromium} = require('playwright');
const {createApp} = require('./e2e-server');
const shots = process.env.E2E_SHOTS || path.join(__dirname, 'screenshots');
const results = [], pageErrors = [];
let currentPage = null;
async function test(name, fn) {
  const started = Date.now();
  try { await fn(); results.push(['PASSOU', name, '', Date.now() - started]); }
  catch (error) {
    let context = '';
    try { context = await currentPage.evaluate(() => ' | diálogos=' + [...document.querySelectorAll('dialog[open]')].map(d => d.id).join(',') + ' toasts=' + [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' / ') + ' erros=' + [...document.querySelectorAll('.form-error:not(.hidden)')].map(e => e.id + ':' + e.textContent).join(' / ')); } catch (e) {}
    results.push(['FALHOU', name, (process.env.E2E_STACK ? error.stack : error.message.split('\n')[0]) + context, Date.now() - started]);
  }
  try { await currentPage.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); } catch (e) {}
}
function assert(condition, message) { if (!condition) throw new Error(message); }
const zxingLocal = process.env.ZXING_FILE;

const NFCE_OK = '<div id="u20" class="txtTopo">MERCADO TESTE LTDA</div><div class="text">CNPJ: 12.345.678/0001-90</div><table id="tabResult"><tr id="Item + 1"><td><span class="txtTit">ARROZ AGULHINHA 5KG</span><span class="Rqtd"><strong>Qtde.:</strong>1</span><span class="RvlUnit"><strong>Vl. Unit.:</strong>&nbsp;24,90</span></td><td><span class="valor">24,90</span></td></tr><tr id="Item + 2"><td><span class="txtTit">CAFE 500G</span><span class="Rqtd"><strong>Qtde.:</strong>2</span><span class="RvlUnit"><strong>Vl. Unit.:</strong>&nbsp;18,90</span></td><td><span class="valor">37,80</span></td></tr></table><span class="totalNumb txtMax">62,70</span><li><strong>Emiss&atilde;o: </strong>20/09/2026 10:15:00</li>';

(async () => {
  fs.mkdirSync(shots, {recursive: true});
  const {server, context: backend} = createApp({nfcePages: {
    'https://www.sefaz.rs.gov.br/NFCE/ok': {html: NFCE_OK},
    'https://www.fazenda.sp.gov.br/captcha': {html: '<html><div class="g-recaptcha"></div></html>'},
    'https://world.openfoodfacts.org/api/v2/product/7898215151708': {html: JSON.stringify({status: 1, product: {product_name_pt: 'LEITE INTEGRAL PIRACANJUBA', brands: 'Piracanjuba', quantity: '1 L', categories_tags: ['en:dairies']}})},
    'https://api.cosmos.bluesoft.com.br/gtins/7896098900208': {html: JSON.stringify({description: 'DETERGENTE LIQUIDO YPE NEUTRO 500ML', brand: {name: 'YPE'}, ncm: {code: '34022000'}})},
    'https://www.googleapis.com/upload/drive/v3/files': {html: JSON.stringify({id: 'DOCE2E'})},
    'https://www.googleapis.com/drive/v3/files/DOCE2E/export': {html: 'MERCADO EXEMPLO LTDA\nARROZ TIO JOAO 5KG 1 X 24,90 24,90\nTOTAL R$ 24,90'},
    'https://www.googleapis.com/drive/v3/files/DOCE2E': {code: 204, html: ''}
  }});
  await new Promise(resolve => server.listen(0, resolve));
  const base = `http://localhost:${server.address().port}`, crossBase = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']});
  const external = [];
  async function openPage(viewport = {width: 390, height: 844}) {
    const page = await browser.newPage({viewport});
    await page.addInitScript(() => {
      window.__gum = 0; window.__tracksLive = () => (window.__streams || []).flatMap(s => s.getTracks()).filter(t => t.readyState === 'live').length;
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) { const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (c) => { window.__gum++; const s = await original(c); (window.__streams = window.__streams || []).push(s); return s; }; }
    });
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      external.push(url);
      if (zxingLocal && url.includes('@zxing/browser')) return route.fulfill({path: zxingLocal, contentType: 'application/javascript'});
      return route.abort();
    });
    await page.goto(base);
    await page.waitForSelector('#appShell:not(.is-loading)', {timeout: 15000});
    return page;
  }
  const productId = name => backend.readTable_('PRODUTOS').find(p => p.produto === name).produto_id;
  const stockOf = name => { backend.resetRepositoryMemo_(); return Number(backend.readTable_('PRODUTOS').find(p => p.produto === name).estoque_atual); };
  const rpcCount = (page, method) => page.evaluate(m => window.__rpcLog.filter(e => e.method === m).length, method);

  const page = await openPage();
  currentPage = page;
  page.on('pageerror', error => { pageErrors.push(error.message); console.log('pageerror:', error.message); });
  await test('T1. startup não carrega ZXing/Tesseract nem aciona câmera', async () => {
    assert(!external.some(u => /zxing|tesseract/i.test(u)), 'Biblioteca pesada no startup: ' + external.filter(u => /zxing|tesseract/i.test(u)));
    assert(await page.evaluate(() => window.__gum) === 0, 'getUserMedia chamado no startup');
    assert(await rpcCount(page, 'getAppData') === 1, 'getAppData != 1');
  });
  await page.click('[data-nav=stock]');
  const arroz = productId('Arroz'), card = `[data-product-card="${arroz}"]`;
  await test('T2. +1 reflete na tela em < 300 ms (UI otimista) e persiste', async () => {
    const before = stockOf('Arroz');
    const elapsed = await page.evaluate(async (sel) => { const value = document.querySelector(sel + ' [data-stock-value]'), start = performance.now(), initial = value.textContent; document.querySelector(sel + ' [data-delta="1"]').click(); await new Promise(r => requestAnimationFrame(r)); return value.textContent !== initial ? performance.now() - start : 9999; }, card);
    assert(elapsed < 300, 'resposta visual ' + elapsed + ' ms');
    await page.waitForFunction(() => window.__rpcLog.some(e => e.method === 'adjustStock'), null, {timeout: 5000});
    await page.waitForTimeout(1200);
    assert(stockOf('Arroz') === before + 1, 'não persistiu');
  });
  await test('T3. +++++ rápido → UMA chamada adjustStock(+5)', async () => {
    const before = stockOf('Arroz'), calls = await rpcCount(page, 'adjustStock');
    for (let i = 0; i < 5; i++) await page.click(`${card} [data-delta="1"]`, {delay: 0});
    assert(await page.textContent(`${card} [data-stock-value]`) === String(before + 5), 'UI não mostrou +5 imediatamente');
    await page.waitForTimeout(1600);
    const log = await page.evaluate(() => window.__rpcLog.filter(e => e.method === 'adjustStock'));
    assert(log.length === calls + 1 && log[log.length - 1].args[1] === 5, 'chamadas: ' + JSON.stringify(log.slice(calls).map(e => e.args[1])));
    assert(stockOf('Arroz') === before + 5, 'backend ' + stockOf('Arroz'));
  });
  await test('T4. +/- alternado rápido → nenhuma chamada (delta líquido 0)', async () => {
    const before = stockOf('Arroz'), calls = await rpcCount(page, 'adjustStock');
    for (let i = 0; i < 8; i++) await page.click(`${card} [data-delta="${i % 2 ? -1 : 1}"]`);
    await page.waitForTimeout(1200);
    assert(await rpcCount(page, 'adjustStock') === calls && stockOf('Arroz') === before, 'houve chamada ou alteração');
    assert(await page.textContent(`${card} [data-stock-value]`) === String(before), 'UI divergente');
  });
  await test('T5. cliques durante requisição em voo formam o próximo lote (sem perda)', async () => {
    const before = stockOf('Arroz'), calls = await rpcCount(page, 'adjustStock');
    await page.click(`${card} [data-delta="1"]`); await page.waitForTimeout(500);
    await page.click(`${card} [data-delta="1"]`); await page.click(`${card} [data-delta="1"]`);
    await page.waitForTimeout(2600);
    assert(stockOf('Arroz') === before + 3, 'backend ' + stockOf('Arroz') + ' esperado ' + (before + 3));
    assert(await rpcCount(page, 'adjustStock') === calls + 2, 'esperadas 2 chamadas');
    assert(await page.textContent(`${card} [data-stock-value]`) === String(before + 3), 'UI divergente');
  });
  await test('T6. erro do backend → rollback visual + reconciliação', async () => {
    const before = stockOf('Arroz');
    await page.evaluate(() => { window.__failNext = 'adjustStock'; });
    await page.click(`${card} [data-delta="1"]`);
    assert(await page.textContent(`${card} [data-stock-value]`) === String(before + 1), 'sem atualização otimista');
    await page.waitForFunction((args) => document.querySelector(args[0] + ' [data-stock-value]').textContent === String(args[1]), [card, before], {timeout: 5000});
    assert(await page.locator('.toast.error').count() > 0, 'sem toast de erro');
    await page.waitForTimeout(900);
    assert(await rpcCount(page, 'getStockSnapshot') >= 1 && stockOf('Arroz') === before, 'sem reconciliação ou backend alterado');
  });
  await test('T7. zerar + entrada/saída automática na lista', async () => {
    page.once('dialog', d => d.accept());
    await page.click(`${card} [data-action=zero-stock]`); await page.click('#confirmButton');
    await page.waitForTimeout(1300);
    assert(stockOf('Arroz') === 0, 'não zerou: ' + JSON.stringify(await page.evaluate(() => window.__rpcLog.slice(-3).map(e => [e.method, e.args]))) + ' toasts=' + await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join('|')));
    const inList = await page.evaluate(id => State.data.list.some(i => i.produto_id === id && i.origem === 'ESTOQUE_BAIXO'), arroz);
    assert(inList, 'não entrou na lista local');
    for (let i = 0; i < 5; i++) await page.click(`${card} [data-delta="1"]`);
    await page.waitForTimeout(1600);
    const stillIn = await page.evaluate(id => State.data.list.some(i => i.produto_id === id), arroz);
    assert(!stillIn && stockOf('Arroz') === 5, 'não saiu da lista');
  });
  await test('T8. server() nunca fica pendente (timeout)', async () => {
    const message = await page.evaluate(async () => { try { await server('getDiagnostics', opts({timeout: 100})); return 'resolveu'; } catch (e) { return e.message; } });
    assert(/não respondeu a tempo/.test(message), message);
  });


  const noAppDataSinceBoot = async (pg) => assert(await rpcCount(pg, 'getAppData') === 1, 'getAppData chamado após mutation');
  await test('T9. criar mercado favorito e padrão (sem recarregar app)', async () => {
    await page.click('[data-action=open-settings]'); await page.click('[data-action=new-market]');
    await page.fill('#marketForm [name=mercado]', 'Atacadão Teste'); await page.check('#marketForm [name=favorito]', {force: true}); await page.check('#marketForm [name=usar_como_padrao]', {force: true});
    await page.click('#saveMarketButton'); await page.waitForFunction(() => !document.querySelector('#marketDialog').open, null, {timeout: 5000});
    backend.invalidateReferenceCache_(); const market = backend.readTable_('MERCADOS').find(m => m.mercado === 'Atacadão Teste');
    assert(market && market.favorito === true && String(backend.configMap_().MERCADO_PADRAO) === market.mercado_id, 'mercado/padrão não persistido');
    await noAppDataSinceBoot(page);
  });
  await test('T10. mercado duplicado mostra erro e mantém modal aberto', async () => {
    await page.click('[data-action=open-settings]'); await page.click('[data-action=new-market]'); await page.fill('#marketForm [name=mercado]', ' atacadão teste '); await page.click('#saveMarketButton');
    await page.waitForSelector('#marketFormError:not(.hidden)', {timeout: 5000}); assert(await page.evaluate(() => document.querySelector('#marketDialog').open), 'modal fechou');
    await page.click('#marketDialog [data-close-dialog=marketDialog]');
  });
  await test('T11. salvar configurações (orçamento e próxima compra)', async () => {
    await page.click('[data-action=open-settings]'); await page.fill('#settingsForm [name=ORCAMENTO_MENSAL]', '2345.67'); await page.fill('#settingsForm [name=PROXIMA_COMPRA]', '2026-10-10');
    await page.click('#saveSettingsButton'); await page.waitForTimeout(1200); backend.invalidateReferenceCache_();
    assert(Number(backend.configMap_().ORCAMENTO_MENSAL) === 2345.67, 'orçamento não salvo');
    assert(await page.evaluate(() => State.data.summary.orcamento_mensal) === 2345.67, 'resumo local não atualizado');
    await page.click('#settingsDialog [data-close-dialog=settingsDialog]'); await noAppDataSinceBoot(page);
  });
  await test('T12. cancelar compra persistida: sai do modo mercado, sessão CANCELADA, lista intacta', async () => {
    await page.click('[data-nav=market]'); await page.click('#sessionForm [type=submit]'); await page.waitForSelector('[data-action=cancel-session].danger', {timeout: 5000});
    const listBefore = await page.evaluate(() => State.data.list.length), sessionId = await page.evaluate(() => State.data.open_session.sessao_compra_id);
    await page.click('[data-action=cancel-session]'); await page.click('#confirmButton');
    await page.waitForFunction(() => State.view === 'list' && !State.data.open_session, null, {timeout: 5000});
    backend.resetRepositoryMemo_(); const session = backend.findRecord_('SESSOES_COMPRA', 'sessao_compra_id', sessionId);
    assert(session.status === 'CANCELADA' && session.data_fim, 'sessão não cancelada no backend');
    assert(await page.evaluate(() => State.data.list.length) === listBefore, 'lista alterada');
    assert(!(await page.locator('.button.loading').count()), 'loading preso');
  });
  await test('T13. cancelar sem sessão persistida: 100% local, nenhuma chamada', async () => {
    const calls = await page.evaluate(() => window.__rpcLog.length);
    await page.click('[data-nav=market]'); await page.click('#marketSetup [data-action=cancel-session]'); await page.click('#confirmButton');
    await page.waitForFunction(() => State.view === 'list', null, {timeout: 3000});
    assert(await page.evaluate(() => window.__rpcLog.length) === calls, 'houve chamada ao backend');
  });
  await test('T14. sessão já finalizada no backend: cancelar não trava e encerra o modo mercado', async () => {
    await page.click('[data-nav=market]'); await page.click('#sessionForm [type=submit]'); await page.waitForSelector('[data-action=cancel-session].danger', {timeout: 5000});
    const sessionId = await page.evaluate(() => State.data.open_session.sessao_compra_id);
    backend.updateRecord_('SESSOES_COMPRA', 'sessao_compra_id', sessionId, {status: 'FINALIZADA'});
    await page.click('[data-action=cancel-session]'); await page.click('#confirmButton');
    await page.waitForFunction(() => State.view === 'list' && !State.data.open_session, null, {timeout: 5000});
  });
  await test('T15. finalizar compra aplica delta (sem getAppData)', async () => {
    await page.click('[data-nav=market]'); await page.click('#sessionForm [type=submit]'); await page.waitForSelector('.market-check', {timeout: 5000});
    const item = await page.evaluate(() => State.data.list[0]), before = Number(backend.findRecord_('PRODUTOS', 'produto_id', item.produto_id).estoque_atual);
    await page.check(`.market-check[data-id="${item.lista_id}"]`); await page.fill(`.market-price[data-id="${item.lista_id}"]`, '3.5');
    await page.click('[data-action=finish-purchase]'); await page.click('#confirmButton'); await page.waitForSelector('#detailsDialog[open]', {timeout: 6000});
    backend.resetRepositoryMemo_();
    assert(Number(backend.findRecord_('PRODUTOS', 'produto_id', item.produto_id).estoque_atual) === before + Number(item.quantidade), 'estoque não atualizado');
    assert(!(await page.evaluate(id => State.data.list.some(i => i.lista_id === id), item.lista_id)), 'item continua na lista local');
    await noAppDataSinceBoot(page); await page.click('#detailsDialog [data-close-dialog=detailsDialog]');
  });
  await test('T16. câmera ao vivo só após clique; fechar desliga as trilhas', async () => {
    await page.click('[data-action=open-camera-menu]'); await page.click('[data-action=scan-product]');
    assert(await page.evaluate(() => window.__gum) === 0, 'câmera acionada sem clique');
    await page.click('#scannerLiveButton'); await page.waitForFunction(() => window.__tracksLive() > 0, null, {timeout: 5000});
    await page.click('#scannerDialog [data-close-dialog=scannerDialog]'); await page.waitForTimeout(200);
    assert(await page.evaluate(() => window.__tracksLive()) === 0, 'trilha da câmera continua ativa');
  });
  await test('T17. iframe sem permissão de câmera: "não disponível neste contexto", nunca "negada"', async () => {
    const frameHost = await browser.newPage({viewport: {width: 390, height: 844}});
    await frameHost.route('**/*', route => (route.request().url().startsWith(base) || route.request().url().startsWith(crossBase)) ? route.continue() : route.abort());
    await frameHost.goto(base + '/frame'); await frameHost.waitForTimeout(500); const frame = frameHost.frames().find(f => f !== frameHost.mainFrame());
    await frame.waitForSelector('#appShell:not(.is-loading)', {timeout: 15000});
    await frame.click('[data-action=open-camera-menu]'); await frame.click('[data-action=scan-product]'); await frame.waitForTimeout(300);
    const text = await frame.textContent('#scannerError'), liveHidden = await frame.evaluate(() => document.querySelector('#scannerLiveButton').classList.contains('hidden'));
    const probe = await frame.evaluate(async () => { const r = await diagnoseCameraCapability({probe: true}); return r.status; });
    assert(/não está disponível neste contexto/.test(text) && !/negad/i.test(text) && liveHidden, 'mensagem: ' + text);
    assert(probe === 'BLOCKED_BY_EMBEDDING', 'probe classificou como ' + probe);
    assert(await frame.isVisible('label:has(#barcodeCaptureInput)') && await frame.isVisible('label:has(#barcodeImageInput)'), 'fallback por foto indisponível');
    await frameHost.close();
  });
  const ean = '7891000053508';
  const eanPng = await page.evaluate((code) => {
    const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'], G = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'], R = L.map(p => p.replace(/./g, b => b === '0' ? '1' : '0')), P = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
    const d = code.split('').map(Number); let bits = '101'; for (let i = 1; i <= 6; i++) bits += (P[d[0]][i - 1] === 'L' ? L : G)[d[i]]; bits += '01010'; for (let i = 7; i <= 12; i++) bits += R[d[i]]; bits += '101';
    const m = 4, q = 15, canvas = document.createElement('canvas'); canvas.width = (bits.length + 2 * q) * m; canvas.height = 220; const c = canvas.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height); c.fillStyle = '#000';
    [...bits].forEach((b, i) => { if (b === '1') c.fillRect((q + i) * m, 20, m, 180); }); return canvas.toDataURL('image/png');
  }, ean);
  const pngBuffer = Buffer.from(eanPng.split(',')[1], 'base64');
  if (zxingLocal) {
    await test('T18. foto → código desconhecido → Cadastrar produto (código preenchido) → índice local atualizado', async () => {
      await page.click('[data-action=open-camera-menu]'); await page.click('[data-action=scan-product]');
      await page.setInputFiles('#barcodeImageInput', {name: 'ean.png', mimeType: 'image/png', buffer: pngBuffer});
      await page.waitForSelector('#barcodeResultDialog[open]', {timeout: 15000});
      assert(/não cadastrado/i.test(await page.textContent('#barcodeResultTitle')), 'título: ' + await page.textContent('#barcodeResultTitle'));
      await page.click('[data-action=scan-register]');
      assert(await page.inputValue('#productForm [name=barcode]') === ean, 'código não preenchido');
      await page.fill('#productForm [name=produto]', 'Café Pilão'); await page.selectOption('#productForm [name=categoria_id]', 'CAT005');
      await page.click('#productForm [type=submit]'); await page.waitForFunction(() => !document.querySelector('#productDialog').open, null, {timeout: 6000});
      assert(await page.evaluate(code => State.data.barcodes.some(b => b.barcode === code), ean), 'índice local sem o código');
      backend.resetRepositoryMemo_(); assert(backend.findProductByBarcode(ean).produto === 'Café Pilão', 'backend sem associação');
      await noAppDataSinceBoot(page);
    });
    await test('T19. foto do mesmo código → produto conhecido (índice local, sem ida ao servidor para buscar)', async () => {
      const before = await page.evaluate(() => window.__rpcLog.filter(e => e.method === 'findProductByBarcode').length);
      await page.click('[data-action=open-camera-menu]'); await page.click('[data-action=scan-product]');
      await page.setInputFiles('#barcodeImageInput', {name: 'ean.png', mimeType: 'image/png', buffer: pngBuffer});
      await page.waitForSelector('#barcodeResultDialog[open]', {timeout: 15000});
      assert(/encontrado/i.test(await page.textContent('#barcodeResultTitle')) && /Café Pilão/.test(await page.textContent('#barcodeResultContent')), 'produto não exibido');
      assert(await page.evaluate(() => window.__rpcLog.filter(e => e.method === 'findProductByBarcode').length) === before, 'buscou no servidor');
      await page.click('#barcodeResultDialog [data-action=cancel-barcode-import]');
    });
    await test('T20. QR NFC-e → consulta pública gratuita → revisão → confirmar importação', async () => {
      const qrPng = await page.evaluate(async () => { const svg = new ZXingBrowser.BrowserQRCodeSvgWriter().write('https://www.sefaz.rs.gov.br/NFCE/ok?p=43260912345678000190650010000123451123456789|2|1|1|ABC', 360, 360); const img = new Image(); img.src = 'data:image/svg+xml;base64,' + btoa(new XMLSerializer().serializeToString(svg)); await img.decode(); const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 400; const c = canvas.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 400, 400); c.drawImage(img, 20, 20); return canvas.toDataURL('image/png'); });
      await page.click('[data-action=open-camera-menu]'); await page.click('[data-action=scan-nfce]');
      await page.setInputFiles('#barcodeImageInput', {name: 'qr.png', mimeType: 'image/png', buffer: Buffer.from(qrPng.split(',')[1], 'base64')});
      await page.waitForSelector('#ocrReviewDialog[open]', {timeout: 15000});
      assert(await page.locator('[data-review-item]').count() === 2, 'itens na revisão');
      const arrozBefore = stockOf('Arroz');
      await page.selectOption('[data-review-item="0"] [data-review-field=produto_id]', {label: 'Arroz'});
      await page.selectOption('[data-review-item="1"] [data-review-field=produto_id]', {label: 'Café Pilão'});
      assert(stockOf('Arroz') === arrozBefore, 'estoque alterado antes da confirmação');
      await page.click('#confirmImportButton'); await page.waitForSelector('#detailsDialog[open]', {timeout: 8000});
      assert(stockOf('Arroz') === arrozBefore + 1 && stockOf('Café Pilão') === 2, 'estoque pós-importação incorreto');
      backend.resetRepositoryMemo_(); assert(backend.readTable_('ALIASES_PRODUTOS').some(a => a.texto_normalizado === 'arroz agulhinha'), 'alias não lembrado');
      await noAppDataSinceBoot(page); await page.click('#detailsDialog [data-close-dialog=detailsDialog]');
    });
  }
  await test('T21. NFC-e com CAPTCHA → sem contorno, oferece foto/galeria/manual', async () => {
    await page.evaluate(() => handleNfceQr('https://www.fazenda.sp.gov.br/captcha?p=35260912345678000190650010000123451123456789|2|1'));
    await page.waitForSelector('[data-action=nfce-to-ocr]', {timeout: 8000});
    assert(/CAPTCHA/.test(await page.textContent('#nfceStatus')), await page.textContent('#nfceStatus'));
    await page.click('[data-action=nfce-manual]'); await page.waitForSelector('#ocrReviewDialog[open]');
    await page.click('#ocrReviewDialog .dialog-actions [data-action=cancel-import]');
  });
  await test('T22. OCR (Tesseract simulado) → revisão obrigatória → confirmar', async () => {
    await page.evaluate(() => { window.__ocrTerminated = 0; window.Tesseract = {createWorker: async () => ({setParameters: async () => {}, recognize: async () => ({data: {confidence: 87, text: 'MERCADO BOM PRECO\nCNPJ 12.345.678/0001-90\n20/09/2026 10:15\n001 FEIJAO CARIOCA 1KG 2 UN X 7,90 15,80\n002 PAPEL ALUMINIO 4,99\nTOTAL R$ 20,79'}}), terminate: async () => { window.__ocrTerminated++; }})}; });
    await page.setInputFiles('#ocrGalleryInput', {name: 'cupom.png', mimeType: 'image/png', buffer: pngBuffer});
    await page.waitForSelector('#ocrPrepareDialog[open]'); await page.click('[data-action=ocr-rotate][data-degrees="90"]'); await page.click('[data-action=ocr-run]');
    await page.waitForSelector('#ocrReviewDialog[open]', {timeout: 8000});
    const feijao = stockOf('Feijão');
    assert(await page.inputValue('[data-review-item="0"] [data-review-field=produto_id]') === '' && /Sugestão: Feijão/.test(await page.textContent('[data-review-item="0"] .ocr-match')), 'Feijão deveria ser SUGESTÃO (0,80–0,929), não associação automática');
    await page.click('[data-review-item="0"] [data-action=review-accept-suggestion]');
    assert(await page.inputValue('[data-review-item="0"] [data-review-field=produto_id]') === productId('Feijão'), 'sugestão não aplicada');
    await page.check('[data-review-item="1"] [data-review-treat][value=IGNORE]');
    await page.click('#confirmImportButton'); await page.waitForSelector('#detailsDialog[open]', {timeout: 8000});
    assert(stockOf('Feijão') === feijao + 2, 'estoque do feijão');
    await page.click('#detailsDialog [data-close-dialog=detailsDialog]');
  });
  await test('T23. cancelar OCR em andamento encerra o worker', async () => {
    await page.evaluate(() => { Ocr.worker = null; window.Tesseract = {createWorker: async () => ({setParameters: async () => {}, recognize: () => new Promise(() => {}), terminate: async () => { window.__ocrTerminated++; }})}; });
    const before = await page.evaluate(() => window.__ocrTerminated);
    await page.setInputFiles('#ocrGalleryInput', {name: 'cupom.png', mimeType: 'image/png', buffer: pngBuffer});
    await page.waitForSelector('#ocrPrepareDialog[open]'); await page.click('[data-action=ocr-run]'); await page.waitForSelector('#ocrProgressDialog[open]');
    await page.waitForTimeout(200); await page.click('#ocrProgressDialog [data-action=cancel-ocr]'); await page.waitForTimeout(200);
    assert(await page.evaluate(() => window.__ocrTerminated) === before + 1 && !(await page.evaluate(() => document.querySelector('#ocrProgressDialog').open)), 'worker não encerrado');
  });
  await test('T28. preço por kg/unidade: sugestão pelo nome, compra rápida e detalhes', async () => {
    await page.click('[data-nav=stock]'); await page.click('.fab');
    await page.fill('#productForm [name=produto]', 'Papel higiênico Neve 12 rolos');
    assert(await page.inputValue('#productForm [name=embalagem_qtd]') === '12' && await page.inputValue('#productForm [name=embalagem_unidade]') === 'un', 'embalagem não sugerida pelo nome');
    await page.selectOption('#productForm [name=categoria_id]', 'CAT009'); await page.click('#productForm [type=submit]');
    await page.waitForFunction(() => !document.querySelector('#productDialog').open, null, {timeout: 6000});
    const papel = await page.evaluate(() => State.data.products.find(p => p.produto.startsWith('Papel higiênico Neve')));
    assert(papel.unidade_comparacao === 'un' && Number(papel.conteudo_padrao) === 12, 'produto sem unidade: ' + JSON.stringify(papel));
    await page.evaluate(id => openQuickPurchase({produto_id: id, lista_id: '', quantidade: 1}), papel.produto_id);
    await page.fill('#quickPurchaseForm [name=preco_unitario]', '22.90');
    assert(/1,91\/un/.test(await page.textContent('#quickUnitPrice')), 'R$/un ao vivo: ' + await page.textContent('#quickUnitPrice'));
    await page.click('#saveQuickPurchaseButton'); await page.waitForFunction(() => !document.querySelector('#quickPurchaseDialog').open, null, {timeout: 6000});
    backend.resetRepositoryMemo_(); const purchase = backend.readTable_('COMPRAS').filter(p => p.produto_id === papel.produto_id).pop();
    assert(Number(purchase.preco_por_unidade) === 1.91 && purchase.unidade_comparacao === 'un', 'compra sem preço por unidade');
    await page.click('[data-nav=stock]'); await page.fill('#stockSearch', 'Papel higiênico Neve');
    assert(/1,91\/un/.test(await page.textContent(`[data-product-card="${papel.produto_id}"]`)), 'cartão sem R$/un');
    await page.fill('#stockSearch', '');
    await page.evaluate(id => showProductDetails(id), papel.produto_id); await page.waitForSelector('#detailsDialog[open]', {timeout: 6000});
    const details = await page.textContent('#detailsContent');
    assert(/Comparação por un/.test(details) && /1,91\/un/.test(details), 'detalhes sem comparação por unidade');
    await page.click('#detailsDialog [data-close-dialog=detailsDialog]');
  });
  await test('T29. cadastro: * só nos obrigatórios e autocomplete evita duplicado', async () => {
    await page.click('[data-nav=stock]'); await page.click('.fab');
    const marks = await page.evaluate(() => [...document.querySelectorAll('#productForm .field')].map(f => [f.textContent.trim().split('\n')[0].slice(0, 20), f.classList.contains('required')]));
    const required = marks.filter(m => m[1]).map(m => m[0]).join('|');
    assert(/Produto/.test(required) && /Categoria/.test(required) && /Atual/.test(required) && !/Marca|Observa|Embalagem padrão|Adicionar código/.test(required), 'obrigatórios: ' + required);
    await page.selectOption('#productForm [name=embalagem_unidade]', 'kg');
    assert(await page.evaluate(() => document.querySelector('[name=embalagem_qtd]').closest('.field').classList.contains('required')), 'embalagem não ficou obrigatória com unidade escolhida');
    await page.selectOption('#productForm [name=embalagem_unidade]', '');
    await page.fill('#productNameInput', ''); await page.type('#productNameInput', 'arr');
    await page.waitForSelector('#productSuggestions:not(.hidden)', {timeout: 3000});
    assert(/Arroz/.test(await page.textContent('#productSuggestions')), 'sem sugestão para "arr"');
    await page.fill('#productNameInput', 'ARROZ'); await page.dispatchEvent('#productNameInput', 'input');
    assert(await page.isDisabled('#productForm [type=submit]') && /Já existe/.test(await page.textContent('#productDuplicate')), 'duplicado exato não bloqueado');
    await page.click('#productSuggestions [data-action=suggest-product]');
    assert(await page.textContent('#productDialogTitle') === 'Editar produto' && await page.inputValue('#productNameInput') === 'Arroz' && !(await page.isDisabled('#productForm [type=submit]')), 'não abriu o produto existente');
    await page.click('#productDialog [data-close-dialog=productDialog]');
  });
  await test('T30. aba Sugestões: próximos do mínimo, fora da lista, adicionar com 1 toque', async () => {
    const id = productId('Detergente');
    backend.saveProduct(Object.assign(backend.publicObject_(backend.findRecord_('PRODUTOS', 'produto_id', id)), {produto_id: id, estoque_atual: 3, estoque_minimo: 2, estoque_ideal: 6, lista_auto: true}));
    await page.evaluate(pid => { const p = productById(pid); Object.assign(p, {estoque_atual: 3, estoque_minimo: 2, estoque_ideal: 6}); p.stock_status = stockStatus(p); State.data.list = State.data.list.filter(i => i.produto_id !== pid); }, id);
    await page.click('[data-nav=list]'); await page.click('[data-list-tab=suggestions]');
    const card = `#suggestionList [data-product-card="${id}"]`;
    await page.waitForSelector(card, {timeout: 3000});
    assert(/Faltam 1 para o mínimo/.test(await page.textContent(card)) && await page.textContent(`${card} [data-action=add-suggestion]`) === 'add_shopping_cart3', 'sugestão/quantidade: ' + await page.textContent(card));
    assert(await page.evaluate(pid => productById(pid).stock_status, id) === 'warning', 'status deveria ser "próximo do mínimo"');
    await page.click(`${card} [data-action=add-suggestion]`);
    await page.waitForFunction(pid => State.data.list.some(i => i.produto_id === pid), id, {timeout: 5000});
    assert(!(await page.$(card)), 'continua em Sugestões após adicionar');
    backend.resetRepositoryMemo_(); const item = backend.readTable_('LISTA_COMPRAS').find(i => i.produto_id === id && i.status === 'PENDENTE');
    assert(item && item.origem === 'MANUAL' && Number(item.quantidade) === 3, 'item no backend: ' + JSON.stringify(item && {origem: item.origem, q: item.quantidade}));
    await page.click('[data-list-tab=list]');
    assert(/estoque 3 \/ mín\. 2/.test(await page.textContent('#shoppingList')), 'lista sem estoque/mínimo');
    await noAppDataSinceBoot(page);
  });
  await test('T31. modo mercado: adicionar produto fora da lista (existente e novo) e finalizar entra no estoque', async () => {
    await page.click('[data-nav=market]');
    if (!(await page.evaluate(() => State.data.open_session))) { await page.click('#sessionForm [type=submit]'); }
    await page.waitForSelector('[data-action=market-add-product]', {timeout: 5000});
    const ovos = productId('Ovos');
    await page.evaluate(pid => { State.data.list = State.data.list.filter(i => i.produto_id !== pid); renderMarket(); }, ovos);
    backend.resetRepositoryMemo_(); backend.readTable_('LISTA_COMPRAS').filter(i => i.produto_id === ovos && i.status === 'PENDENTE').forEach(i => backend.updateRecord_('LISTA_COMPRAS', 'lista_id', i.lista_id, {status: 'REMOVIDO'}));
    const ovosBefore = stockOf('Ovos');
    await page.click('[data-action=market-add-product]'); await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'marketAddSearch', null, {timeout: 3000}); await page.type('#marketAddSearch', 'ovo');
    await page.waitForSelector('#marketAddResults [data-action=market-add-pick]', {timeout: 3000});
    await page.click(`#marketAddResults [data-id="${ovos}"]`);
    await page.fill('#marketAddForm [name=quantidade]', '2'); await page.fill('#marketAddForm [name=preco_unitario]', '15.5');
    await page.click('#marketAddButton'); await page.waitForFunction(() => !document.querySelector('#marketAddDialog').open, null, {timeout: 5000});
    const added = await page.evaluate(pid => { const item = State.data.list.find(i => i.produto_id === pid); const draft = item && State.market.items[item.lista_id]; return item && draft && {selected: draft.selected, q: draft.quantity, p: draft.price}; }, ovos);
    assert(added && added.selected && added.q === 2 && added.p === 15.5, 'item não entrou marcado no carrinho: ' + JSON.stringify(added));
    await page.click('[data-action=market-add-product]'); await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'marketAddSearch', null, {timeout: 3000});
    await page.fill('#marketAddSearch', 'Guardanapo'); await page.fill('#marketAddForm [name=preco_unitario]', '3.99');
    await page.click('#marketAddDialog .dialog-actions [data-action=market-add-new-product]');
    await page.waitForSelector('#productDialog[open]'); const carried = await page.inputValue('#productNameInput'); assert(carried === 'Guardanapo', 'nome não levado ao cadastro: ' + JSON.stringify(carried));
    await page.selectOption('#productForm [name=categoria_id]', 'CAT012'); await page.click('#productForm [type=submit]');
    await page.waitForFunction(() => State.data.list.some(i => i.produto === 'Guardanapo' && State.market.items[i.lista_id]?.selected), null, {timeout: 6000});
    const selectedIds = await page.evaluate(() => State.data.list.filter(i => State.market.items[i.lista_id]?.selected).map(i => i.lista_id));
    await page.evaluate(ids => State.data.list.forEach(i => { if (!ids.includes(i.lista_id)) currentMarketItem(i.lista_id).selected = false; }), selectedIds);
    await page.evaluate(() => renderMarket());
    await page.click('[data-action=finish-purchase]'); await page.click('#confirmButton'); await page.waitForSelector('#detailsDialog[open]', {timeout: 8000});
    assert(stockOf('Ovos') === ovosBefore + 2 && stockOf('Guardanapo') === 1, 'estoque: ovos ' + stockOf('Ovos') + ' guardanapo ' + stockOf('Guardanapo'));
    backend.resetRepositoryMemo_(); const purchase = backend.readTable_('COMPRAS').filter(p => p.produto_id === ovos).pop();
    assert(Number(purchase.preco_unitario) === 15.5 && Number(purchase.quantidade) === 2, 'compra registrada incorreta');
    await page.click('#detailsDialog [data-close-dialog=detailsDialog]'); await noAppDataSinceBoot(page);
  });
  await test('T32. filtro por categoria na Lista e no modo mercado', async () => {
    await page.click('[data-nav=list]'); await page.click('[data-list-tab=list]');
    const target = await page.evaluate(() => { const counts = {}; State.data.list.forEach(i => { const c = itemCategoryId(i); counts[c] = (counts[c] || 0) + 1; }); return Object.keys(counts).length >= 2 ? Object.keys(counts)[0] : null; });
    if (!target) { await page.evaluate(async () => { for (const p of State.data.products.slice(0, 6)) if (!State.data.list.some(i => i.produto_id === p.produto_id)) Store.upsertListItem(await server('saveListItem', {produto_id: p.produto_id, quantidade: 1})); renderShoppingList(); }); }
    const cat = await page.evaluate(() => { const counts = {}; State.data.list.forEach(i => { const c = itemCategoryId(i); counts[c] = (counts[c] || 0) + 1; }); return Object.keys(counts)[0]; });
    await page.click(`#listCategoryChips [data-list-category="${cat}"]`);
    const shown = await page.evaluate(c => ({cards: document.querySelectorAll('#shoppingList .list-card').length, expected: State.data.list.filter(i => itemCategoryId(i) === c).length}), cat);
    assert(shown.cards === shown.expected && shown.cards > 0, 'filtro da lista: ' + JSON.stringify(shown));
    await page.click('#listCategoryChips [data-list-category="ALL"]');
    await page.click('[data-nav=market]'); if (!(await page.evaluate(() => State.data.open_session))) await page.click('#sessionForm [type=submit]');
    await page.waitForFunction(() => State.data.open_session, null, {timeout: 5000});
    await page.waitForSelector(`#marketCategoryChips [data-market-category="${cat}"]`, {timeout: 5000});
    await page.click(`#marketCategoryChips [data-market-category="${cat}"]`);
    const market = await page.evaluate(c => ({cards: document.querySelectorAll('#marketList .market-product').length, expected: State.data.list.filter(i => itemCategoryId(i) === c).length, total: document.querySelector('#marketSelected').textContent}), cat);
    assert(market.cards === market.expected && new RegExp('/ ' + (await page.evaluate(() => State.data.list.length)) + ' itens').test(market.total), 'filtro do mercado: ' + JSON.stringify(market));
    await page.click('[data-action=cancel-session]'); await page.click('#confirmButton');
    await page.waitForFunction(() => !State.data.open_session, null, {timeout: 5000});
  });
  await test('T33. código desconhecido: busca dados abertos e pré-preenche o cadastro', async () => {
    await page.evaluate(() => { Scanner.mode = 'product'; handleScanResult({value: '7898215151708', format: 'EAN_13'}); });
    await page.waitForSelector('#barcodeLookupResult .lookup-card', {timeout: 8000});
    assert(/Open Food Facts/.test(await page.textContent('#barcodeLookupStatus')), 'fonte não exibida');
    await page.click('#barcodeResultDialog [data-action=scan-register]'); await page.waitForSelector('#productDialog[open]');
    const form = await page.evaluate(() => { const f = document.querySelector('#productForm').elements; return {nome: f.produto.value, marca: f.marca.value, cat: f.categoria_id.options[f.categoria_id.selectedIndex].text, qtd: f.embalagem_qtd.value, un: f.embalagem_unidade.value, code: f.barcode.value}; });
    assert(form.nome === 'Leite Integral Piracanjuba' && form.marca === 'Piracanjuba' && form.cat === 'Laticínios' && form.qtd === '1' && form.un === 'L' && form.code === '7898215151708', JSON.stringify(form));
    await page.click('#productDialog [data-close-dialog=productDialog]');
  });
  await test('T34. NFC-e sem resposta do servidor: abrir no navegador + colar texto → revisão → GTIN aprendido', async () => {
    const url = 'https://portalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml?p=31260911222333000181650010025860731988250690|2|1|1|ABC';
    await page.evaluate(u => handleNfceQr(u), url);
    await page.waitForSelector('[data-action=nfce-open-paste]', {timeout: 8000});
    assert(await page.getAttribute('#nfceActions a[data-nfce-portal]', 'href') === url, 'link do portal ausente');
    await page.click('[data-action=nfce-open-paste]'); await page.waitForSelector('#nfcePasteDialog[open]');
    assert(await page.isVisible('#nfcePastePortalLink'), 'passo "abrir portal" oculto');
    await page.click('[data-action=nfce-paste-parse]');
    assert(/Cole o conteúdo/.test(await page.textContent('#nfcePasteError')), 'validação de campo vazio');
    await page.fill('#nfcePasteText', 'SUPERMERCADO BOM PRECO LTDA\nCNPJ: 11.222.333/0001-81\nFEIJAO CARIOCA 1KG (Código: 7896006744115)\nQtde total de ítens: 2.0000 UN: UN Valor total R$: R$ 15,80\nValor a pagar R$: 15,80');
    await page.click('[data-action=nfce-paste-parse]'); await page.waitForSelector('#ocrReviewDialog[open]', {timeout: 8000});
    assert(/texto colado/.test(await page.textContent('#ocrReviewSource')) && /Código 7896006744115/.test(await page.textContent('#ocrReviewItems')), 'revisão sem origem/código');
    const target = await page.evaluate(() => { const p = State.data.products[0]; const select = document.querySelector('[data-review-item="0"] [data-review-field=produto_id]'); select.value = p.produto_id; select.dispatchEvent(new Event('change', {bubbles: true})); return p.produto_id; });
    await page.click('#confirmImportButton');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /código\(s\) de barras aprendido/.test(t.textContent)), null, {timeout: 8000});
    backend.resetRepositoryMemo_();
    const saved = backend.readTable_('PRODUTO_BARCODES').find(b => b.barcode === '7896006744115');
    assert(saved && saved.produto_id === target && await page.evaluate(() => State.data.barcodes.some(b => b.barcode === '7896006744115')), 'GTIN não aprendido');
    await noAppDataSinceBoot(page);
  });
  await test('T35. fontes de fallback: token salvo sem vazar; IA exige chave; gravação atômica', async () => {
    await page.click('[data-action=open-settings]'); await page.waitForSelector('#settingsDialog[open]');
    await page.fill('#integrationsForm [name=cosmos_token]', 'tokenE2E12345');
    await page.check('#integrationsForm [name=gemini_enabled]', {force: true});
    await page.click('#saveIntegrationsButton');
    await page.waitForFunction(() => /chave do Gemini/.test(document.querySelector('#integrationsError').textContent), null, {timeout: 6000});
    assert(!backend.integrationStatus_().cosmos.configured, 'gravação parcial com erro de validação');
    await page.uncheck('#integrationsForm [name=gemini_enabled]', {force: true});
    await page.click('#saveIntegrationsButton');
    await page.waitForFunction(() => /Ativo · 0\/23/.test(document.querySelector('#integrationCosmosStatus').textContent), null, {timeout: 6000});
    const leaked = await page.evaluate(() => JSON.stringify(State.data.integrations).includes('tokenE2E12345') || document.querySelector('#integrationsForm [name=cosmos_token]').value !== '');
    assert(!leaked && await page.isVisible('#clearCosmosButton'), 'token exposto no frontend');
    await page.click('#settingsDialog [data-close-dialog=settingsDialog]');
  });
  await test('T36. código só existente no Cosmos: cascata sugere nome, marca e categoria por NCM', async () => {
    await page.evaluate(() => { Scanner.mode = 'product'; handleScanResult({value: '7896098900208', format: 'EAN_13'}); });
    await page.waitForSelector('#barcodeLookupResult .lookup-card', {timeout: 10000});
    assert(/Cosmos/.test(await page.textContent('#barcodeLookupStatus')) && /Limpeza/.test(await page.textContent('#barcodeLookupResult')), await page.textContent('#barcodeResultContent'));
    await page.click('#barcodeResultDialog [data-action=cancel-barcode-import]');
  });
  await test('T38. cupom lido depois da compra: sugere a compra registrada e não duplica o estoque', async () => {
    const names = await page.evaluate(() => State.data.products.slice(0, 3).map(p => p.produto));
    const [a, b, c] = names, today = new Date().toISOString().slice(0, 10);
    const first = backend.confirmImportedPurchase({tipo: 'MANUAL', data: today, items: [{description: a, produto_id: productId(a), quantity: 1, unit_price: 10, total_price: 10}, {description: b, produto_id: productId(b), quantity: 1, unit_price: 5, total_price: 5}]});
    const before = [a, b, c].map(stockOf);
    const key = '31260911222333000181650010025860731988250991';
    await page.evaluate(({a, b, c, today, key}) => ImportPipeline.start({source: 'NFCE', establishment: 'MERCADO', date: today, total: 21, items: [{description: a, quantity: 1, unit_price: 10, total_price: 10}, {description: b, quantity: 2, unit_price: 5, total_price: 10}, {description: c, quantity: 1, unit_price: 1, total_price: 1}]}, {tipo: 'NFCE', texto_raw: 'x', origem: 'teste', chave: key}), {a, b, c, today, key});
    await page.waitForSelector('#ocrReviewDialog[open]');
    assert(await page.inputValue('#ocrSession') === first.sessao_compra_id, 'compra registrada não sugerida: ' + await page.evaluate(() => JSON.stringify({ctx: State.importDraft.match_context && State.importDraft.match_context.sessions.slice(0, 2), items: State.importDraft.items.map(i => [i.description, i.produto_id, i.match && i.match.level]), date: State.importDraft.date})));
    const actions = await page.$$eval('[data-review-treat]:checked', els => els.map(e => e.value));
    assert(actions.join(',') === 'SKIP,DIFF,ALL', 'ações sugeridas: ' + actions.join(','));
    const impactText = (await page.textContent('#ocrImpactSummary')).replace(/\s+/g, ' ');
    assert(/1 já registrado → não altera o estoque/.test(impactText) && /1 com diferença/.test(impactText) && /1 novo → entra no estoque/.test(impactText), impactText);
    await page.click('#confirmImportButton');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /já registrado/.test(t.textContent)), null, {timeout: 8000});
    const after = [a, b, c].map(stockOf);
    assert(after[0] === before[0] && after[1] === before[1] + 1 && after[2] === before[2] + 1, `estoque ${before} → ${after}`);
    backend.resetRepositoryMemo_();
    assert(backend.readTable_('SESSOES_COMPRA').filter(s => s.sessao_compra_id === first.sessao_compra_id).length === 1 && Number(backend.findRecord_('SESSOES_COMPRA', 'sessao_compra_id', first.sessao_compra_id).total_itens) === 4, 'compra não recebeu os itens novos');
    await noAppDataSinceBoot(page);
  });
  await test('T39. mesma NFC-e de novo: aviso de nota já importada e nada é somado', async () => {
    const names = await page.evaluate(() => State.data.products.slice(0, 3).map(p => p.produto)), before = names.map(stockOf), today = new Date().toISOString().slice(0, 10);
    await page.evaluate(({names, today}) => ImportPipeline.start({source: 'NFCE', establishment: 'MERCADO', date: today, total: 21, items: [{description: names[0], quantity: 1, unit_price: 10, total_price: 10}, {description: names[1], quantity: 2, unit_price: 5, total_price: 10}, {description: names[2], quantity: 1, unit_price: 1, total_price: 1}]}, {tipo: 'NFCE', texto_raw: 'x', origem: 'teste', chave: '31260911222333000181650010025860731988250991'}), {names, today});
    await page.waitForSelector('#ocrReviewDialog[open]');
    assert(await page.$eval('#ocrReconcile', el => el.classList.contains('warn')) && /já foi importada/.test(await page.textContent('#ocrReconcileInfo')), 'aviso de duplicada ausente: ' + await page.evaluate(() => JSON.stringify({dup: State.importDraft.match_context && State.importDraft.match_context.duplicate, chave: State.importDraft.chave})) + JSON.stringify(backend.readTable_('IMPORTACOES').slice(-3).map(r => [r.status, r.chave_acesso, r.sessao_compra_id])));
    assert((await page.$$eval('[data-review-treat]:checked', els => els.map(e => e.value))).every(v => v === 'SKIP'), 'itens já registrados não vieram como SKIP');
    assert(/Nada será adicionado ao estoque/.test(await page.textContent('#ocrImpactSummary')) && /nada muda no estoque/.test(await page.textContent('#confirmImportButton')), 'resumo deveria dizer que nada muda');
    await page.click('#confirmImportButton'); await page.waitForFunction(() => !document.querySelector('#ocrReviewDialog').open && !State.importDraft, null, {timeout: 8000});
    assert(JSON.stringify(names.map(stockOf)) === JSON.stringify(before), 'estoque mudou ao reimportar a mesma nota');
  });
  await test('T40. frontend: mínimo = ideal no mínimo é estoque OK (sem alerta e fora das Sugestões)', async () => {
    const out = await page.evaluate(() => ({eq: stockStatus({estoque_atual: 2, estoque_minimo: 2, estoque_ideal: 2}), below: stockStatus({estoque_atual: 1, estoque_minimo: 2, estoque_ideal: 2}), atIdeal: stockStatus({estoque_atual: 3, estoque_minimo: 2, estoque_ideal: 3}), near: stockStatus({estoque_atual: 3, estoque_minimo: 2, estoque_ideal: 6})}));
    assert(out.eq === 'healthy' && out.below === 'low' && out.atIdeal === 'healthy' && out.near === 'warning', JSON.stringify(out));
  });
  await test('T41. governança: Recursos liga/desliga (Comparar mercados), selo de ambiente e desfecho das chamadas', async () => {
    assert(await page.evaluate(() => document.querySelector('#envBadge').classList.contains('hidden') && State.data.env === 'PROD'), 'selo DEV visível em PROD');
    await page.click('[data-nav=list]');
    assert(await page.evaluate(() => !State.data.list.length || !document.querySelector('#compareBasketButton').classList.contains('hidden')), 'botão de comparar deveria aparecer com a flag ligada');
    await page.click('[data-action=open-settings]'); await page.waitForSelector('#settingsDialog[open]');
    await page.evaluate(() => { document.querySelector('.feature-flags').open = true; });
    await page.uncheck('#featureFlags [name=FF_BASKET_COMPARE]', {force: true});
    await page.click('#saveSettingsButton'); await page.waitForFunction(() => State.data.config.FF_BASKET_COMPARE === false, null, {timeout: 6000});
    await page.click('#settingsDialog [data-close-dialog=settingsDialog]');
    await page.click('[data-nav=list]');
    assert(await page.evaluate(() => document.querySelector('#compareBasketButton').classList.contains('hidden')), 'botão de comparar visível com a flag desligada');
    const outcomes = await page.evaluate(() => Perf.outcomes());
    assert(outcomes.some(o => o.method === 'saveSettings' && o.success >= 1), 'desfecho não registrado: ' + JSON.stringify(outcomes.slice(0, 3)));
    await page.evaluate(() => server('saveSettings', {FF_BASKET_COMPARE: true}).then(r => { State.data.config = {...State.data.config, ...r.config}; Store.refreshViews(); }));
  });
  await test('T42. Price Intelligence nos detalhes, orçamento por categoria na Home e contexto da compra', async () => {
    const name = await page.evaluate(() => State.data.products[0].produto), id = productId(name), day = d => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    [[100, 10], [70, 11], [40, 12], [10, 13], [1, 9]].forEach(([d, price]) => backend.confirmImportedPurchase({tipo: 'MANUAL', data: day(d), estabelecimento: 'Alfa', items: [{description: name, produto_id: id, quantity: 1, unit_price: price, total_price: price}]}));
    await page.evaluate(i => showProductDetails(i), id); await page.waitForSelector('#detailsDialog[open] .price-intel', {timeout: 8000});
    const card = await page.$eval('#detailsContent .price-intel', el => el.innerText);
    assert(/Mediana 6 meses/.test(card) && /Faixa histórica: (BAIXO|NORMAL|ALTO)/.test(card) && /\d+ preço\(s\) em 6 meses/.test(card) && /vs compra anterior/.test(card), card);
    assert(/Amostra ainda pequena|menor mediana/.test(await page.textContent('#detailsContent')), 'preço por mercado sem amostra');
    await page.click('#detailsDialog [data-close-dialog=detailsDialog]');
    const category = await page.evaluate(i => productById(i).categoria_id, id);
    await page.click('[data-action=open-settings]'); await page.waitForSelector('#settingsDialog[open]');
    await page.fill(`#categoryBudgetFields [name="${category}"]`, '50');
    await page.click('#saveCategoryBudgetsButton'); await page.waitForFunction(() => (State.data.category_budgets || []).length >= 1, null, {timeout: 6000});
    await page.click('#settingsDialog [data-close-dialog=settingsDialog]'); await page.click('[data-nav=home]');
    const budgets = await page.textContent('#categoryBudgets');
    assert(/Orçamento por categoria/.test(budgets) && /R\$\s?50,00/.test(budgets), budgets);
    const projected = await page.evaluate(() => Number(State.data.projection && State.data.projection.valor) > 0);
    assert(/Projeção do mês/.test(await page.textContent('#heroSummary')) === projected, 'projeção: exibida só com gasto no mês');
  });
  await test('T43. comparar mercados para a lista: cobertura por mercado e aviso', async () => {
    await page.click('[data-nav=list]'); await page.waitForSelector('#compareBasketButton:not(.hidden)', {timeout: 5000});
    await page.click('#compareBasketButton'); await page.waitForSelector('#detailsDialog[open]', {timeout: 8000});
    const text = await page.textContent('#detailsContent');
    assert(/baseada em \d+ de \d+ produtos|Sem histórico suficiente/.test(text) && /(mediana do preço pago|Ainda não há preços)/.test(text), text.slice(0, 300));
    await page.click('#detailsDialog [data-close-dialog=detailsDialog]');
  });
  await test('T44. Home "Precisa de atenção" (≤ 5) e motivos na lista', async () => {
    await page.click('[data-nav=home]');
    const insights = await page.$$eval('#alerts .insight', els => els.length);
    const heading = await page.textContent('#alerts');
    assert(/Precisa de atenção/.test(heading) && insights <= 5 && (insights > 0 || /Nada urgente/.test(heading)), heading.slice(0, 200));
    await page.click('[data-nav=list]');
    const chips = await page.$$eval('#shoppingList .reason-chip', els => els.map(e => e.textContent));
    assert(chips.length > 0 && chips.every(t => /Estoque baixo|Adicionado por você|Pode acabar|recorrente/i.test(t)), 'motivos: ' + chips.slice(0, 5).join(' | '));
  });
  await test('T45. casa: Consumir 1 e Descartar no produto; cesta criada e adicionada à lista', async () => {
    const product = await page.evaluate(() => { const p = State.data.products.find(x => x.estoque_atual >= 3); return {id: p.produto_id, name: p.produto}; });
    product.stock = stockOf(product.name);
    await page.evaluate(id => openProduct(productById(id)), product.id); await page.waitForSelector('#productQuickActions:not(.hidden)');
    await page.click('[data-action=consume-one]');
    await page.waitForFunction(([id, s]) => productById(id).estoque_atual === s - 1, [product.id, product.stock], {timeout: 8000}).catch(async () => { throw new Error('consumo: ' + JSON.stringify(await page.evaluate(([id]) => ({stock: productById(id).estoque_atual, queue: StockSync.queues[id], toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), log: window.__rpcLog.slice(-4).map(e => e.method)}), [product.id])) + ' esperado ' + (product.stock - 1)); });
    await page.click('[data-action=open-discard]'); await page.waitForSelector('#discardDialog[open]');
    await page.fill('#discardForm [name=quantidade]', '1'); await page.click('#discardButton');
    await page.waitForFunction(([id, s]) => productById(id).estoque_atual === s - 2, [product.id, product.stock], {timeout: 8000});
    backend.resetRepositoryMemo_();
    const natures = backend.readTable_('MOVIMENTACOES').filter(m => m.produto_id === product.id).slice(-2).map(m => m.natureza);
    assert(natures.join() === 'CONSUMO,PERDA' && stockOf(product.name) === product.stock - 2, 'naturezas: ' + natures.join());
    await page.click('#productDialog [data-close-dialog=productDialog]');
    await page.click('[data-nav=list]'); await page.click('[data-action=open-baskets]'); await page.waitForSelector('#basketsDialog[open]');
    await page.click('[data-action=new-basket]'); await page.waitForSelector('#basketEditorDialog[open]');
    await page.fill('#basketForm [name=nome]', 'Café da manhã');
    const target = await page.evaluate(() => State.data.products.find(p => !State.data.list.some(i => i.produto_id === p.produto_id)).produto_id);
    await page.selectOption('#basketItems [data-basket-field=produto_id]', target); await page.fill('#basketItems [data-basket-field=quantidade]', '50');
    await page.click('#saveBasketButton'); await page.waitForSelector('#basketsList [data-action=add-basket]', {timeout: 8000});
    await page.click('#basketsList [data-action=add-basket]');
    await page.waitForFunction(id => State.data.list.some(i => i.produto_id === id && listReasonsOf(i).includes('CESTA')), target, {timeout: 8000});
    await page.click('#basketsDialog [data-close-dialog=basketsDialog]');
    await noAppDataSinceBoot(page);
  });
  await test('T46. desfazer: ajuste de estoque e remoção da lista voltam com um toque; histórico de importações', async () => {
    await page.click('[data-nav=stock]');
    const id = await page.evaluate(() => document.querySelector('[data-product-card] [data-action=stock][data-delta="1"]').dataset.id);
    const name = await page.evaluate(i => productById(i).produto, id), before = stockOf(name);
    await page.evaluate(() => document.querySelectorAll('.undo-toast').forEach(t => t.remove()));
    await page.click(`[data-product-card="${id}"] [data-action=stock][data-delta="1"]`);
    await page.waitForFunction(n => [...document.querySelectorAll('.undo-toast')].some(t => t.textContent.includes(n)), name, {timeout: 6000});
    assert(stockOf(name) === before + 1, 'ajuste não persistiu');
    await page.click('.undo-toast button'); await page.waitForFunction(i => [...document.querySelectorAll('.toast')].some(t => /desfeito/.test(t.textContent)), id, {timeout: 6000});
    assert(stockOf(name) === before, 'desfazer não voltou o estoque: ' + stockOf(name));
    await page.click('[data-nav=list]'); const listId = await page.evaluate(() => State.data.list[0].lista_id);
    await page.evaluate(() => document.querySelectorAll('.undo-toast').forEach(t => t.remove()));
    await page.click(`[data-action=remove-list][data-id="${listId}"]`);
    await page.waitForFunction(() => [...document.querySelectorAll('.undo-toast')].some(t => /removido da lista/.test(t.textContent)), null, {timeout: 6000}); assert(!(await page.evaluate(i => !!listById(i), listId)), 'item não saiu');
    await page.click('.undo-toast button'); await page.waitForFunction(i => !!listById(i), listId, {timeout: 6000});
    await page.click('[data-nav=history]'); await page.click('[data-history-tab=imports]');
    await page.waitForSelector('#importHistory [data-action=import-details]', {timeout: 8000});
    await page.click('#importHistory [data-action=import-details]'); await page.waitForSelector('#detailsDialog[open]', {timeout: 8000});
    await page.click('#detailsDialog [data-close-dialog=detailsDialog]');
    await noAppDataSinceBoot(page);
  });
  await test('T48. offline: ajuste guardado na fila, enviado ao voltar a conexão, sem duplicar', async () => {
    await page.click('[data-nav=stock]');
    const id = await page.evaluate(() => document.querySelector('[data-product-card] [data-action=stock][data-delta="1"]').dataset.id);
    const name = await page.evaluate(i => productById(i).produto, id), before = stockOf(name);
    await page.evaluate(() => { window.__networkDown = true; });
    await page.click(`[data-product-card="${id}"] [data-action=stock][data-delta="1"]`);
    await page.waitForFunction(() => Outbox.ops.length === 1 && !document.querySelector('#outboxBadge').classList.contains('hidden'), null, {timeout: 8000});
    assert(stockOf(name) === before && await page.evaluate(i => productById(i).estoque_atual, id) === before + 1, 'valor otimista/servidor');
    const stored = await page.evaluate(async () => (await LocalStore.all('outbox')).length);
    assert(stored === 1, 'não persistiu no IndexedDB');
    await page.evaluate(() => { window.__networkDown = false; return Outbox.flush(); });
    await page.waitForFunction(() => Outbox.ops.length === 0, null, {timeout: 8000});
    assert(stockOf(name) === before + 1, 'não aplicado: ' + stockOf(name));
    await page.evaluate(() => Outbox.flush());
    assert(stockOf(name) === before + 1 && await page.evaluate(() => document.querySelector('#outboxBadge').classList.contains('hidden')), 'duplicou ou badge ficou');
  });
  await test('T49. conflito: produto editado em outro aparelho → escolher manter as minhas alterações', async () => {
    const p = await page.evaluate(() => { const x = State.data.products[0]; openProduct(x); return {id: x.produto_id, name: x.produto, cat: x.categoria_id, min: x.estoque_minimo, ideal: x.estoque_ideal}; });
    backend.saveProduct({produto_id: p.id, produto: p.name + ' (outro aparelho)', categoria_id: p.cat, estoque_minimo: p.min, estoque_ideal: p.ideal});
    await page.fill('#productNameInput', p.name + ' (meu)');
    await page.click('#productForm [type=submit]');
    await page.waitForFunction(() => document.querySelector('#confirmDialog').open && /outro aparelho/.test(document.querySelector('#confirmTitle').textContent), null, {timeout: 8000});
    await page.click('#confirmButton');
    await page.waitForFunction(() => !document.querySelector('#productDialog').open, null, {timeout: 8000});
    backend.resetRepositoryMemo_();
    const saved = backend.readTable_('PRODUTOS').find(x => x.produto_id === p.id);
    assert(saved.produto === p.name + ' (meu)' && Number(saved.versao) >= 2, 'sobrescrita: ' + saved.produto + ' v' + saved.versao);
  });
  await test('T50. unidade de estoque: ovos por bandeja no cadastro/card e maçã por kg com contagem editável na compra', async () => {
    await page.evaluate(() => { document.querySelectorAll('.undo-toast').forEach(n => n.remove()); openProduct(); });
    await page.fill('#productNameInput', 'Ovos teste'); await page.evaluate(() => { const select = document.querySelector('#productForm [name=categoria_id]'); select.value = State.data.categories[0].categoria_id; }); await page.selectOption('#productForm [name=tipo_estoque]', 'CONTAGEM');
    assert(await page.isVisible('#productForm [name=fator_conversao]') && !(await page.isVisible('#productForm [name=unidade_medida]')), 'campos de CONTAGEM não exibidos');
    await page.fill('#productForm [name=unidade_compra]', 'bandeja'); await page.fill('#productForm [name=unidade_estoque]', 'ovo'); await page.fill('#productForm [name=fator_conversao]', '30');
    assert(/1 bandeja = 30 ovos/.test(await page.textContent('#stockTypeHint')), 'dica: ' + await page.textContent('#stockTypeHint'));
    await page.fill('#productForm [name=estoque_atual]', '28'); await page.fill('#productForm [name=estoque_minimo]', '6'); await page.fill('#productForm [name=estoque_ideal]', '30');
    await page.click('#productForm [type=submit]');
    await page.waitForFunction(() => !document.querySelector('#productDialog').open, null, {timeout: 8000}).catch(async () => { throw new Error('produto não salvo: ' + await page.evaluate(() => [...document.querySelector('#productForm').elements].filter(e => e.willValidate && !e.checkValidity()).map(e => e.name + ':' + e.validationMessage).join(', '))); });
    backend.resetRepositoryMemo_(); const eggs = backend.readTable_('PRODUTOS').find(x => x.produto === 'Ovos teste');
    assert(eggs.tipo_estoque === 'CONTAGEM' && Number(eggs.fator_conversao) === 30 && eggs.unidade_compra === 'bandeja' && Number(eggs.estoque_atual) === 28, JSON.stringify(eggs));
    await page.click('[data-nav=stock]'); await page.fill('#stockSearch', 'Ovos teste'); await page.dispatchEvent('#stockSearch', 'input');
    const card = `[data-product-card="${eggs.produto_id}"]`; await page.waitForSelector(card);
    const text = (await page.textContent(card)).replace(/\s+/g, ' ');
    assert(/≈ 0,93 bandeja/.test(text) && /28 ovos/.test(text), 'card: ' + text);
    await page.click(`${card} [data-delta="1"]`); await page.waitForFunction(id => !StockSync.queues[id] || (!StockSync.queues[id].inFlight && !StockSync.queues[id].pending), eggs.produto_id, {timeout: 8000});
    assert(stockOf('Ovos teste') === 29, 'estoque após +1: ' + stockOf('Ovos teste'));
    await page.fill('#stockSearch', ''); await page.dispatchEvent('#stockSearch', 'input');

    const apple = await page.evaluate(() => server('saveProduct', {produto: 'Maçã teste', categoria_id: State.data.categories[0].categoria_id, tipo_estoque: 'ESTIMADA', unidade_estoque: 'maçã', fator_conversao: 6, estoque_atual: 2, estoque_minimo: 3, estoque_ideal: 8}).then(r => { Store.upsertProduct(r.product); Store.refreshViews(); return r.product; }));
    assert(apple.unidade_compra === 'kg' && apple.conversao === 'APROXIMADA', JSON.stringify(apple));
    await page.evaluate(() => openQuickPurchase(null)); await page.selectOption('#quickPurchaseForm [name=produto_id]', apple.produto_id);
    await page.fill('#quickPurchaseForm [name=quantidade]', '2.3'); await page.fill('#quickPurchaseForm [name=preco_unitario]', '9.50');
    assert(await page.inputValue('#quickPurchaseForm [name=quantidade_estoque]') === '14', 'estimativa: ' + await page.inputValue('#quickPurchaseForm [name=quantidade_estoque]'));
    await page.fill('#quickPurchaseForm [name=quantidade_estoque]', '13');
    await page.click('#saveQuickPurchaseButton'); await page.waitForFunction(() => !document.querySelector('#quickPurchaseDialog').open, null, {timeout: 8000});
    backend.resetRepositoryMemo_(); const purchase = backend.readTable_('COMPRAS').filter(x => x.produto_id === apple.produto_id).pop();
    assert(stockOf('Maçã teste') === 15 && Number(purchase.quantidade) === 2.3 && Number(purchase.quantidade_estoque) === 13 && purchase.unidade_estoque === 'maçã', 'compra: ' + JSON.stringify(purchase) + ' estoque ' + stockOf('Maçã teste'));
    assert(await page.evaluate(id => State.data.products.find(p => p.produto_id === id).estoque_atual, apple.produto_id) === 15, 'estado local da maçã');
  });
  await test('T51. locais da casa: grade por local, acabando só daquele local, +/− dentro do local', async () => {
    await page.evaluate(async () => {
      document.querySelectorAll('.undo-toast').forEach(n => n.remove());
      const cat = State.data.categories[0].categoria_id;
      for (const p of [{produto: 'Leite E2E', local_estoque: 'Geladeira E2E', estoque_atual: 0, estoque_minimo: 2, estoque_ideal: 4}, {produto: 'Iogurte E2E', local_estoque: 'Geladeira E2E', estoque_atual: 6, estoque_minimo: 1, estoque_ideal: 4}, {produto: 'Arroz E2E', local_estoque: 'Despensa E2E', estoque_atual: 0, estoque_minimo: 1, estoque_ideal: 3}]) {
        const r = await server('saveProduct', {...p, categoria_id: cat, lista_auto: false}); Store.upsertProduct(r.product);
      }
      Store.refreshViews();
    });
    await page.click('[data-nav=stock]'); await page.click('[data-stock-tab=locations]');
    const fridgeCard = '[data-action=open-location][data-key="Geladeira E2E"]';
    await page.waitForSelector(fridgeCard);
    await page.screenshot({path: path.join(shots, 'locais-grade-dados.png'), fullPage: true});
    const cardText = (await page.textContent(fridgeCard)).replace(/\s+/g, ' ');
    assert(/2 itens/.test(cardText) && /1 abaixo do mínimo/.test(cardText), 'card do local: ' + cardText);
    assert(!(await page.isVisible('#stockList')) && !(await page.isVisible('[data-action=toggle-stock-filters]')), 'aba Produtos ainda visível');
    await page.click(fridgeCard); await page.waitForSelector('[data-action=close-location]');
    await page.screenshot({path: path.join(shots, 'locais-detalhe-dados.png'), fullPage: true});
    const detail = (await page.textContent('#locationsPane')).replace(/\s+/g, ' ');
    const endingPart = detail.split('Disponível')[0];
    assert(/Acabando aqui \(1\)/.test(detail) && /Leite E2E/.test(endingPart) && !/Iogurte E2E/.test(endingPart) && !/Arroz E2E/.test(detail) && /Disponível \(1\)/.test(detail), 'detalhe: ' + detail.slice(0, 400));
    backend.resetRepositoryMemo_(); const leiteId = productId('Leite E2E');
    await page.click(`#locationsPane [data-product-card="${leiteId}"] [data-delta="1"]`);
    await page.waitForFunction(id => !StockSync.queues[id] || (!StockSync.queues[id].inFlight && !StockSync.queues[id].pending), leiteId, {timeout: 8000});
    assert(stockOf('Leite E2E') === 1, 'estoque do leite: ' + stockOf('Leite E2E'));
    await page.fill('#stockSearch', 'iog'); await page.dispatchEvent('#stockSearch', 'input');
    const searched = (await page.textContent('#locationsPane')).replace(/\s+/g, ' ');
    assert(/Iogurte E2E/.test(searched) && !/Leite E2E/.test(searched), 'busca no local: ' + searched.slice(0, 300));
    await page.click('[data-action=close-location]'); await page.waitForSelector('.location-grid');
    await page.click('[data-stock-tab=products]'); await page.waitForSelector('#stockList .product-card');
  });
  await test('T52. revisão 2.0: já registrado +0, diferença, novo e ignorado — impacto visível antes de confirmar', async () => {
    await page.evaluate(() => document.querySelectorAll('.undo-toast').forEach(n => n.remove()));
    const names = ['Arroz R2', 'Café R2', 'Leite R2'], today = new Date().toISOString().slice(0, 10);
    await page.evaluate(async names => { const cat = State.data.categories[0].categoria_id; for (const produto of names) { const r = await server('saveProduct', {produto, categoria_id: cat, estoque_atual: 0, estoque_minimo: 0, estoque_ideal: 5, lista_auto: false}); Store.upsertProduct(r.product); } Store.refreshViews(); }, names);
    backend.resetRepositoryMemo_();
    const first = backend.confirmImportedPurchase({tipo: 'MANUAL', data: today, total: 31, items: [{description: 'Arroz R2', produto_id: productId('Arroz R2'), quantity: 1, unit_price: 25, total_price: 25}, {description: 'Café R2', produto_id: productId('Café R2'), quantity: 2, unit_price: 3, total_price: 6}]});
    const before = names.map(stockOf);
    assert(before.join(',') === '1,2,0', 'estoque após a compra manual: ' + before);
    await page.evaluate(({today}) => ImportPipeline.start({source: 'OCR', establishment: 'MERCADO', date: today, total: 43.5, items: [{description: 'Arroz R2', quantity: 1, unit_price: 25, total_price: 25}, {description: 'Café R2', quantity: 3, unit_price: 3, total_price: 9}, {description: 'Leite R2', quantity: 2, unit_price: 4.5, total_price: 9}, {description: 'SACOLA PLASTICA', quantity: 1, unit_price: 0.5, total_price: 0.5}]}, {tipo: 'OCR', texto_raw: 'x', origem: 'teste'}), {today});
    await page.waitForSelector('#ocrReviewDialog[open]');
    if (await page.inputValue('#ocrSession') !== first.sessao_compra_id || !(await page.isChecked('[name=ocrLink][value=existing]'))) {
      await page.check('[name=ocrLink][value=existing]'); await page.selectOption('#ocrSession', first.sessao_compra_id);
    }
    assert(await page.isVisible('.reconcile-session') && /Sim, vincular a uma compra existente/.test(await page.textContent('#ocrReconcile')), 'bloco de vínculo');
    await page.check('[data-review-item="3"] [data-review-treat][value=IGNORE]');
    const treats = await page.$$eval('[data-review-treat]:checked', els => els.map(e => e.value));
    assert(treats.join(',') === 'SKIP,DIFF,ALL,IGNORE', 'tratamentos: ' + treats);
    const chips = await page.$$eval('[data-review-impact]', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
    assert(/Já registrado.*Estoque: \+0/.test(chips[0]) && /Diferença.*Estoque: \+1/.test(chips[1]) && /Novo.*Estoque: \+2/.test(chips[2]) && /Ignorado.*Não será registrado/.test(chips[3]), 'selos: ' + chips.join(' | '));
    const summary = (await page.textContent('#ocrImpactSummary')).replace(/\s+/g, ' ');
    assert(/4 itens no cupom/.test(summary) && /1 já registrado → não altera o estoque/.test(summary) && /1 com diferença → soma só o que falta/.test(summary) && /1 novo → entra no estoque/.test(summary) && /1 ignorado → não será registrado/.test(summary), 'resumo: ' + summary);
    assert(/Café R2 ?\+1/.test(summary) && /Leite R2 ?\+2/.test(summary) && !/Arroz R2 ?\+/.test(summary), 'estoque que será adicionado: ' + summary);
    await page.locator('#ocrReconcile').screenshot({path: path.join(shots, 'revisao2-vinculo.png')}); await page.locator('[data-review-item="1"]').screenshot({path: path.join(shots, 'revisao2-item-diferenca.png')}); await page.locator('#ocrImpactSummary').screenshot({path: path.join(shots, 'revisao2-resumo.png')});
    assert(/Confirmar e aplicar \(2 produtos no estoque\)/.test(await page.textContent('#confirmImportButton')), 'botão: ' + await page.textContent('#confirmImportButton'));

    await page.check('[data-review-item="0"] [data-review-treat][value=ALL]');
    assert(/Soma de novo/.test(await page.textContent('[data-review-item="0"] [data-review-impact]')), 'arroz deveria virar "soma de novo"');
    await page.click('#confirmImportButton');
    await page.waitForFunction(() => document.querySelector('#confirmDialog').open && /Somar de novo/.test(document.querySelector('#confirmTitle').textContent), null, {timeout: 8000});
    await page.click('#confirmDialog button[value=cancel]');
    await page.waitForFunction(() => !document.querySelector('#confirmDialog').open, null, {timeout: 5000});
    assert(names.map(stockOf).join(',') === before.join(','), 'cancelar o alerta não pode alterar o estoque');
    await page.check('[data-review-item="0"] [data-review-treat][value=SKIP]');

    await page.click('#confirmImportButton');
    await page.waitForFunction(() => !document.querySelector('#ocrReviewDialog').open && !State.importDraft, null, {timeout: 10000});
    const after = names.map(stockOf);
    assert(after.join(',') === '1,3,2', 'estoque: ' + before + ' → ' + after);
    backend.resetRepositoryMemo_();
    const rows = backend.readTable_('COMPRAS').filter(c => c.sessao_compra_id === first.sessao_compra_id).map(c => backend.readTable_('PRODUTOS').find(p => p.produto_id === c.produto_id).produto + ':' + Number(c.quantidade));
    assert(rows.sort().join(',') === 'Arroz R2:1,Café R2:1,Café R2:2,Leite R2:2', 'linhas da compra: ' + rows);
    const imported = backend.readTable_('IMPORTACOES').filter(r => r.sessao_compra_id === first.sessao_compra_id && /OCR/.test(r.tipo)).pop(), resumo = JSON.parse(imported.resumo_json);
    assert(resumo.itens.length === 3 && resumo.itens.some(i => i.a === 'SKIP') && !resumo.itens.some(i => /SACOLA/.test(i.d)) && resumo.ja_registrados === 1, 'resumo da importação: ' + imported.resumo_json);
  });
  await test('T53. ajuda contextual: "?" abre o catálogo sem mexer no formulário; Veja também, Voltar e ajuda no diálogo de conflito', async () => {
    await page.evaluate(() => { document.querySelectorAll('.undo-toast').forEach(n => n.remove()); openProduct(); });
    await page.fill('#productNameInput', 'Produto da ajuda');
    const autoBefore = await page.isChecked('#productForm [name=lista_auto]');
    await page.click('#productForm [data-help=stock_type]');
    await page.waitForSelector('#helpDialog[open]');
    assert(await page.textContent('#helpTitle') === 'Como controlar o estoque' && /1 bandeja = 30 ovos/.test(await page.textContent('#helpContent')) && !(await page.isVisible('#helpBackButton')), 'conteúdo do tipo de estoque');
    await page.click('#helpContent [data-help=stock_levels]');
    assert(await page.textContent('#helpTitle') === 'Atual, mínimo e ideal' && await page.isVisible('#helpBackButton'), 'Veja também não navegou');
    await page.click('#helpBackButton');
    assert(await page.textContent('#helpTitle') === 'Como controlar o estoque' && !(await page.isVisible('#helpBackButton')), 'Voltar não retornou');
    await page.click('#helpDialog .dialog-actions [data-close-dialog=helpDialog]');
    await page.waitForFunction(() => !document.querySelector('#helpDialog').open);
    const autoHelp = '#productForm label.switch-row [data-help=smart_list]';
    const autoNow = await page.isChecked('#productForm [name=lista_auto]');
    await page.click(autoHelp); await page.waitForSelector('#helpDialog[open]');
    assert(await page.isChecked('#productForm [name=lista_auto]') === autoNow, 'o "?" dentro do interruptor alterou a Lista automática');
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('#helpDialog').open);
    assert(await page.evaluate(() => document.querySelector('#productDialog').open) && await page.inputValue('#productNameInput') === 'Produto da ajuda' && await page.inputValue('#productForm [name=tipo_estoque]') === 'UNIDADE', 'formulário perdeu estado');
    await page.evaluate(() => closeDialog('productDialog'));
    void autoBefore;

    const pending = page.evaluate(() => confirmAction('Alterado em outro aparelho', 'teste', 'Manter as minhas', {cancelLabel: 'Carregar a versão atual', help: 'conflict'}));
    await page.waitForSelector('#confirmDialog[open]');
    assert(await page.textContent('#confirmCancelButton') === 'Carregar a versão atual' && await page.isVisible('#confirmHelp'), 'conflito sem rótulo/ajuda');
    await page.click('#confirmHelp'); await page.waitForSelector('#helpDialog[open]');
    assert(await page.textContent('#helpTitle') === 'Alterado em outro aparelho' && await page.evaluate(() => document.querySelector('#confirmDialog').open), 'ajuda do conflito');
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('#helpDialog').open);
    await page.click('#confirmCancelButton'); assert(await pending === false, 'cancelar deveria resolver false');
    const plain = page.evaluate(() => confirmAction('Outra', 'x'));
    await page.waitForSelector('#confirmDialog[open]');
    assert(await page.textContent('#confirmCancelButton') === 'Cancelar' && !(await page.isVisible('#confirmHelp')), 'confirmação comum herdou ajuda/rótulo');
    await page.click('#confirmCancelButton'); await plain;
  });
  await test('T54. acesso pelo celular sem terminal: cartão na Início → Configurações → Ativar → endereço da Tailscale', async () => {
    const state = path.join(require('os').tmpdir(), 'casa-e2e-tailscale-' + Date.now());
    process.env.CASA_TAILSCALE = path.join(__dirname, 'fake-tailscale.mjs'); process.env.FAKE_TAILSCALE_STATE = state;
    await page.evaluate(() => { try { localStorage.removeItem('casa.desktopCardDismissed'); } catch (e) {} document.querySelectorAll('.undo-toast').forEach(n => n.remove()); });
    await page.click('[data-nav=home]'); await page.evaluate(() => loadDesktopStatus());
    await page.waitForSelector('#desktopHomeCard [data-action=desktop-open]');
    assert(/Use também no celular/.test(await page.textContent('#desktopHomeCard')), 'cartão da Início ausente');
    await page.click('#desktopHomeCard [data-action=desktop-open]'); await page.waitForSelector('#settingsDialog[open] #desktopAccess [data-action=desktop-serve-on]');
    assert(await page.isDisabled('#desktopAutostart') && /executável/.test(await page.textContent('#desktopAccess')), 'iniciar com o computador deveria explicar que é do executável');
    await page.click('#desktopAccess [data-action=desktop-serve-on]'); await page.waitForSelector('#desktopUrl');
    assert(await page.textContent('#desktopUrl') === 'https://meu-pc.exemplo.ts.net' && require('fs').readFileSync(state, 'utf8').trim() === '8787', 'serve não publicou a porta do app');
    await page.click('#settingsDialog [data-close-dialog=settingsDialog]');
    assert((await page.textContent('#desktopHomeCard')).trim() === '', 'cartão deveria sumir com o acesso ativo');
    await page.click('[data-action=open-settings]'); await page.waitForSelector('#desktopAccess [data-action=desktop-serve-off]');
    await page.click('#desktopAccess [data-action=desktop-serve-off]'); await page.waitForSelector('#desktopAccess [data-action=desktop-serve-on]');
    assert(!require('fs').existsSync(state), 'desativar não removeu o serve');
    await page.click('#settingsDialog [data-close-dialog=settingsDialog]');
    await page.click('#desktopHomeCard [data-action=desktop-dismiss]');
    assert((await page.textContent('#desktopHomeCard')).trim() === '', '"Agora não" deveria esconder o cartão');
    delete process.env.CASA_TAILSCALE;
  });
  await test('T55. modo mercado com orçamento do mês estourado: campo vazio, sessão abre; saldo positivo continua preenchido', async () => {
    const backToMarket = async () => {
      await page.click('[data-nav=market]');
      if (await page.evaluate(() => !!State.data.open_session)) { await page.click('#marketSetup [data-action=cancel-session]'); await page.click('#confirmButton'); await page.waitForFunction(() => !State.data.open_session, null, {timeout: 5000}); await page.click('[data-nav=market]'); }
      await page.waitForSelector('#sessionForm [name=orcamento]');
    };
    const original = await page.evaluate(() => State.data.summary.saldo_orcamento);
    await page.evaluate(() => { State.data.summary.saldo_orcamento = 123.4; }); await backToMarket(); await page.evaluate(() => renderMarket());
    assert(await page.inputValue('#sessionForm [name=orcamento]') === '123.40', 'saldo positivo deveria preencher o campo');
    await page.fill('#sessionForm [name=orcamento]', '-10'); await page.click('#sessionForm [type=submit]'); await page.waitForTimeout(300);
    assert(await page.$eval('#sessionForm [name=orcamento]', el => el.validity.rangeUnderflow) && !(await page.evaluate(() => !!State.data.open_session)), 'valor negativo digitado deveria ser recusado');
    await page.evaluate(() => { State.data.summary.saldo_orcamento = -874.95; renderMarket(); });
    assert(await page.inputValue('#sessionForm [name=orcamento]') === '', 'saldo negativo não deveria preencher o campo');
    assert(await page.$eval('#sessionForm', f => f.checkValidity()), 'formulário inválido sem edição');
    await page.click('#sessionForm [type=submit]'); await page.waitForSelector('[data-action=cancel-session].danger', {timeout: 5000});
    const sessionId = await page.evaluate(() => State.data.open_session.sessao_compra_id);
    backend.resetRepositoryMemo_(); assert(Number(backend.findRecord_('SESSOES_COMPRA', 'sessao_compra_id', sessionId).orcamento) === 0, 'orçamento da sessão deveria ser 0');
    await page.click('[data-action=cancel-session]'); await page.click('#confirmButton'); await page.waitForFunction(() => !State.data.open_session, null, {timeout: 5000});
    await page.evaluate(s => { State.data.summary.saldo_orcamento = s; }, original);
  });
  await test('T24. REDEFINIR PREDEFINIÇÕES preserva dados', async () => {
    const products = await page.evaluate(() => State.data.products.length);
    await page.click('[data-action=open-settings]'); await page.click('[data-action=reset-preferences]'); await page.click('#confirmButton'); await page.waitForTimeout(1300);
    backend.invalidateReferenceCache_(); assert(Number(backend.configMap_().ORCAMENTO_MENSAL) === 1500 && await page.evaluate(() => State.data.products.length) === products, 'reset de preferências incorreto');
  });
  await test('T25. REDEFINIR TUDO exige "REDEFINIR" e preserva categorias', async () => {
    const categories = backend.readTable_('CATEGORIAS').length;
    await page.click('[data-action=open-settings]'); await page.click('[data-action=open-full-reset]'); await page.fill('#resetConfirmationInput', 'redefinir');
    assert(await page.isDisabled('#confirmFullResetButton'), 'botão habilitado com texto errado');
    await page.fill('#resetConfirmationInput', 'REDEFINIR'); await page.click('#confirmFullResetButton');
    await page.click('[data-action=execute-full-reset][data-backup=false]'); await page.waitForFunction(() => State.data.products.length === 0, null, {timeout: 8000});
    backend.resetRepositoryMemo_(); const health = backend.healthCheck();
    assert(health.ok && health.contagens.categorias === categories && !health.contagens.produtos && !health.contagens.lista, JSON.stringify(health.contagens) + health.problemas.join(';'));
    assert(await page.evaluate(() => State.view === 'home' && State.data.categories.length) === categories, 'estado local');
    await noAppDataSinceBoot(page);
  });
  await test('T27. baseline de performance: amostras persistem (reload e reset) e o gate é exibido', async () => {
    const stats = await page.evaluate(() => { Perf.save(); return {ui: Perf.stats('ui_stock'), adjust: Perf.stats('adjustStock'), boot: Perf.stats('boot'), market: Perf.stats('saveMarket')}; });
    assert(stats.ui.n >= 5 && stats.ui.client.p95 < 300, 'UI otimista: ' + JSON.stringify(stats.ui.client) + ' n=' + stats.ui.n);
    assert(stats.adjust.n >= 3 && stats.adjust.steps.readProducts && stats.adjust.steps.writeMovement && stats.adjust.transport.p50 > 0, 'etapas/transporte ausentes: ' + JSON.stringify(stats.adjust.steps));
    assert(stats.boot.n === 1 && stats.market.n >= 1, 'boot/saveMarket não registrados');
    await page.reload(); await page.waitForSelector('#appShell:not(.is-loading)', {timeout: 15000});
    const after = await page.evaluate(() => ({adjust: Perf.stats('adjustStock').n, boot: Perf.stats('boot').n}));
    assert(after.adjust === stats.adjust.n && after.boot === 2, 'amostras não persistiram após reload: ' + JSON.stringify(after));
    await page.click('[data-action=open-settings]');
    const panel = await page.textContent('#settingsDiagnostics');
    assert(/Baseline de performance/.test(panel) && /adjustStock por etapa/.test(panel) && /transporte/.test(panel), 'painel do gate ausente');
    const report = await page.evaluate(() => Perf.report());
    assert(/\| adjustStock \|/.test(report) && /\| readProducts \|/.test(report) && /INSUFICIENTE|OK|ACIMA/.test(report), report.slice(0, 300));
    await page.click('#settingsDialog [data-close-dialog=settingsDialog]');
  });
  await test('T56. conteúdo começa logo abaixo do cabeçalho no computador; celular igual; telas longas rolam', async () => {
    const problems = [], top = pg => pg.$eval('#mainContent', el => Math.round(el.getBoundingClientRect().top));
    const desk = await openPage({width: 1366, height: 900});
    await desk.click('[data-nav=stock]'); await desk.click('[data-stock-tab=locations]'); await desk.waitForTimeout(200);
    if (await top(desk) >= 140) problems.push(`locais@1366: topo ${await top(desk)}px`);
    for (const view of ['home', 'stock', 'list', 'market', 'history']) {
      await desk.click(`[data-nav=${view}]`); await desk.waitForTimeout(200);
      const t = await top(desk); if (t >= 140) problems.push(`${view}@1366: topo ${t}px`);
    }
    await desk.click('[data-nav=stock]'); await desk.click('[data-stock-tab=products]'); await desk.waitForTimeout(200);
    await desk.evaluate(() => { const box = document.querySelector('#stockList'); for (let i = 0; i < 40; i++) box.insertAdjacentHTML('beforeend', '<div class="card" style="height:60px">fictício</div>'); });
    if (!(await desk.evaluate(() => document.documentElement.scrollHeight > innerHeight))) problems.push('estoque longo não rola');
    const sticky = await desk.evaluate(async () => { scrollTo(0, 800); await new Promise(r => setTimeout(r, 100)); const el = document.querySelector('[data-view=stock] .toolbar-card'); const t = el ? Math.round(el.getBoundingClientRect().top) : null; scrollTo(0, 0); return t; });
    if (sticky === null || Math.abs(sticky - 88) > 2) problems.push(`barra de busca do Estoque não gruda em 88px: ${sticky}px`);
    await desk.close();
    const phone = await openPage({width: 390, height: 844}), phoneTops = [];
    for (const view of ['home', 'stock', 'list', 'market', 'history']) { await phone.click(`[data-nav=${view}]`); await phone.waitForTimeout(200); phoneTops.push(await top(phone)); }
    await phone.close();
    if (phoneTops.some(t => t !== 76)) problems.push('celular mudou: ' + phoneTops.join(','));
    assert(!problems.length, problems.join(' | '));
  });
  await test('T57. quadros de preço cabem no diálogo (computador e celular); Início segue com 4 colunas no computador', async () => {
    const problems = [], day = d => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const created = await page.evaluate(() => server('saveProduct', {produto: 'Produto preço longo fictício', categoria_id: State.data.categories[0].categoria_id, estoque_atual: 1, estoque_minimo: 0, estoque_ideal: 2}));
    const id = created.product.produto_id;
    [[40, 12345.67], [30, 23456.78], [20, 34567.89], [10, 45678.91]].forEach(([d, price]) => backend.confirmImportedPurchase({tipo: 'MANUAL', data: day(d), estabelecimento: 'Alfa', items: [{description: 'Produto preço longo fictício', produto_id: id, quantity: 1, unit_price: price, total_price: price}]}));
    const overflow = pg => pg.evaluate(() => { const box = document.querySelector('#detailsContent').getBoundingClientRect(); return [...document.querySelectorAll('#detailsContent .kpi')].map(k => Math.round(k.getBoundingClientRect().right - box.right)).filter(d => d > 1); });
    for (const viewport of [{width: 1366, height: 900}, {width: 390, height: 844}]) {
      const pg = await openPage(viewport);
      await pg.evaluate(i => showProductDetails(i), id); await pg.waitForSelector('#detailsDialog[open] #detailsContent .kpi', {timeout: 8000});
      await pg.screenshot({path: path.join(shots, `precos-${viewport.width}.png`)});
      const out = await overflow(pg); if (out.length) problems.push(`quadros vazam ${out.join(',')}px @${viewport.width}`);
      if (viewport.width === 1366) {
        await pg.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); await pg.click('[data-nav=home]');
        const cols = await pg.$eval('#summaryCards', el => getComputedStyle(el).gridTemplateColumns.split(' ').length); if (cols !== 4) problems.push(`Início com ${cols} colunas`);
      }
      await pg.close();
    }
    assert(!problems.length, problems.join(' | '));
  });
  await test('T58. detalhe de preço sem compras mostra —; com compras, os valores', async () => {
    const day = d => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const make = name => page.evaluate(n => server('saveProduct', {produto: n, categoria_id: State.data.categories[0].categoria_id, estoque_atual: 1, estoque_minimo: 0, estoque_ideal: 2}).then(r => r.product.produto_id), name);
    const buy = (id, name, prices) => prices.forEach(([d, price]) => backend.confirmImportedPurchase({tipo: 'MANUAL', data: day(d), estabelecimento: 'Alfa', items: [{description: name, produto_id: id, quantity: 1, unit_price: price, total_price: price}]}));
    const kpis = async id => { await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close())); await page.evaluate(i => showProductDetails(i), id); await page.waitForSelector('#detailsDialog[open] #detailsContent .kpi', {timeout: 8000}); return page.$$eval('#detailsContent .kpi', els => Object.fromEntries(els.map(e => [e.querySelector('small').textContent.trim(), e.querySelector('b').textContent.replace(/\u00a0/g, ' ').trim()]))); };
    const empty = await make('Produto sem compras fictício'), none = await kpis(empty);
    assert(Object.values(none).length === 6 && Object.values(none).every(v => v === '—'), 'sem compras deveria mostrar —: ' + JSON.stringify(none));
    assert(/Histórico insuficiente/.test(await page.textContent('#detailsContent')), 'aviso de histórico insuficiente sumiu');
    const four = await make('Produto quatro compras fictício'); buy(four, 'Produto quatro compras fictício', [[40, 10], [30, 11], [20, 12], [10, 13]]);
    const many = await kpis(four);
    assert(many['Último'] === 'R$ 13,00' && !Object.values(many).includes('—'), 'com compras deveria mostrar valores: ' + JSON.stringify(many));
    const one = await make('Produto uma compra fictício'); buy(one, 'Produto uma compra fictício', [[5, 7.5]]);
    const single = await kpis(one);
    assert(['Último', 'Mediana', 'Mínimo', 'Máximo'].every(k => single[k] === 'R$ 7,50'), 'uma compra deveria mostrar R$ 7,50: ' + JSON.stringify(single));
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
  });
  await test('T47. local-first: reabrir pinta do IndexedDB e sincroniza só o que mudou (getChangesSince)', async () => {
    await page.evaluate(() => server('saveProduct', {produto: 'Produto offline', categoria_id: State.data.categories[0].categoria_id, estoque_atual: 1, estoque_minimo: 0, estoque_ideal: 2}).then(r => { Store.upsertProduct(r.product); Store.refreshViews(); }));
    await page.evaluate(() => LocalStore.saveNow());
    const saved = await page.evaluate(async () => { const s = await LocalStore.get('snapshot', 'appData'); return s ? {v: s.version, n: s.products.length} : null; });
    assert(saved && saved.n > 0, 'snapshot não gravado: ' + JSON.stringify(saved));
    const name = await page.evaluate(() => State.data.products[0].produto);
    backend.adjustStock(productId(name), 2, false);
    await page.reload(); await page.waitForSelector('#appShell:not(.is-loading)', {timeout: 15000});
    await page.waitForFunction(() => window.__rpcLog.some(e => e.method === 'getChangesSince'), null, {timeout: 10000});
    await page.waitForFunction(() => document.querySelector('#syncBanner').classList.contains('hidden'), null, {timeout: 10000});
    const state = await page.evaluate(n => ({methods: window.__rpcLog.map(e => e.method), stock: State.data.products.find(p => p.produto === n).estoque_atual, cached: Perf.stats('boot_cached').n}), name);
    assert(!state.methods.includes('getAppData') && state.cached >= 1 && state.stock === stockOf(name), 'estado: ' + JSON.stringify(state) + ' esperado ' + stockOf(name));
  });
  await test('T26. layouts mobile e desktop sem rolagem horizontal', async () => {
    const problems = [];
    for (const viewport of [{width: 360, height: 780}, {width: 1280, height: 800}]) {
      const pg = await openPage(viewport);
      for (const view of ['home', 'stock', 'list', 'market', 'history']) {
        await pg.click(`[data-nav=${view}]`, {timeout: 5000}).catch(error => problems.push(`nav ${view}@${viewport.width}: ${error.message.split('\n').slice(0, 8).join(' ')}`)); await pg.waitForTimeout(250);
        const overflow = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow > 1) problems.push(`${view}@${viewport.width}: +${overflow}px`);
        await pg.screenshot({path: path.join(shots, `${view}-${viewport.width}.png`)});
      }
      await pg.click('[data-nav=stock]'); await pg.click('[data-stock-tab=locations]'); await pg.waitForTimeout(200);
      for (const step of ['grade', 'detalhe']) {
        if (step === 'detalhe') { const first = await pg.$('[data-action=open-location]'); if (!first) break; await first.click(); await pg.waitForTimeout(200); }
        const overflow = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow > 1) problems.push(`locais (${step})@${viewport.width}: +${overflow}px`);
        await pg.screenshot({path: path.join(shots, `locais-${step}-${viewport.width}.png`), fullPage: true});
      }
      await pg.click('[data-stock-tab=products]');
      await pg.evaluate(() => { openProduct(); const f = document.querySelector('#productForm'); f.elements.tipo_estoque.value = 'CONTAGEM'; syncStockTypeFields(f); });
      const dialogOverflow = await pg.evaluate(() => { const d = document.querySelector('#productDialog'); return d.scrollWidth - d.clientWidth; });
      if (dialogOverflow > 1) problems.push(`produto (unidade de estoque)@${viewport.width}: +${dialogOverflow}px`);
      await pg.screenshot({path: path.join(shots, `produto-unidade-estoque-${viewport.width}.png`)});
      await pg.evaluate(() => closeDialog('productDialog'));
      await pg.evaluate(() => openHelp('import_item'));
      const helpOverflow = await pg.evaluate(() => { const d = document.querySelector('#helpDialog'); return d.scrollWidth - d.clientWidth; });
      if (helpOverflow > 1) problems.push(`ajuda@${viewport.width}: +${helpOverflow}px`);
      await pg.screenshot({path: path.join(shots, `ajuda-${viewport.width}.png`)});
      await pg.evaluate(() => closeDialog('helpDialog'));
      await pg.click('[data-action=open-settings]', {timeout: 5000}).catch(error => problems.push('settings: ' + error.message.split('\n').slice(0, 8).join(' ')));
      await pg.click('[data-action=run-diagnostics]', {timeout: 5000}).catch(error => problems.push('diag: ' + error.message.split('\n').slice(0, 8).join(' ')));
      await pg.waitForTimeout(900);
      await pg.screenshot({path: path.join(shots, `diagnostico-${viewport.width}.png`), fullPage: false});
      await pg.close();
    }
    assert(!problems.length, problems.join(', '));
  });
  results.push([pageErrors.length ? 'FALHOU' : 'PASSOU', 'T99. nenhum erro de JavaScript na página durante a suíte', pageErrors.slice(0, 3).join(' | '), 0]);
  results.forEach(([s, n, e, ms]) => console.log(`${s}  ${n} (${ms} ms)${e ? '  → ' + e : ''}`));
  const failed = results.filter(r => r[0] === 'FALHOU').length;
  console.log(`\nTotal: ${results.length - failed} passaram, ${failed} falharam`);
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(1); });
