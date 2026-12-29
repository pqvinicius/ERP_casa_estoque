/** Testes da lógica pura do frontend (parser PT-BR, matching, NFC-e, barcode). `node dev/run-frontend-tests.js` */
'use strict';
const {loadHtmlScript} = require('./load-html-script');
const core = loadHtmlScript('Scripts_ImportCore.html');
const planning = loadHtmlScript('Scripts_Planning.html');
const sync = loadHtmlScript('Scripts_SyncCore.html');
const units = loadHtmlScript('Scripts_StockUnits.html');
const locations = loadHtmlScript('Scripts_Locations.html');
const help = loadHtmlScript('Scripts_Help.html');
const results = [];
function test(name, fn) { try { fn(); results.push(['PASSOU', name, '']); } catch (error) { results.push(['FALHOU', name, error.message]); } }
function assert(condition, message) { if (!condition) throw new Error(message); }
const near = (a, b) => Math.abs(a - b) < 0.005;

const refs = {
  products: [
    {produto_id: 'P_CAFE', produto: 'Café', marca: 'Pilão'}, {produto_id: 'P_LEITE', produto: 'Leite integral', marca: ''},
    {produto_id: 'P_ARROZ', produto: 'Arroz agulhinha', marca: 'Tio João'}, {produto_id: 'P_DETERG', produto: 'Detergente', marca: 'Ypê'},
    {produto_id: 'P_BANANA', produto: 'Banana prata', marca: ''}
  ],
  barcodes: [{barcode: '7891000053508', produto_id: 'P_CAFE'}],
  aliases: [{texto_normalizado: core.normalizeProductText('LTE INT PIRACANJUBA 1L'), produto_id: 'P_LEITE'}]
};

test('preços PT-BR: 5,49 | R$ 5,49 | 1.234,56', () => { assert(core.parseBrNumber('5,49') === 5.49 && core.parseBrNumber('R$ 5,49') === 5.49 && core.parseBrNumber('1.234,56') === 1234.56 && core.parseBrNumber('18.90') === 18.9, 'conversão incorreta'); });
test('OCR troca O por 0 em números', () => { assert(core.parseBrNumber('1O,9O') === 10.9, 'O→0 falhou'); });
test('normalização preserva essência e remove tamanho/acentos', () => { assert(core.normalizeProductText('CAFÉ PILÃO TRAD. 500G') === 'cafe pilao', core.normalizeProductText('CAFÉ PILÃO TRAD. 500G')); });

const clearReceipt = `SUPERMERCADO BOM PRECO LTDA
CNPJ: 12.345.678/0001-90
Rua das Flores, 100
CUPOM FISCAL ELETRONICO - SAT
20/09/2026 10:15:33
ITEM COD DESCRICAO QTD UN VL UNIT VL ITEM
001 7891000053508 CAFE PILAO TRAD 500G 2 UN X 18,90 37,80
002 7896004000015 LEITE INTEGRAL 1L
3 UN X 4,49 13,47
003 BANANA PRATA KG 0,532 KG X 7,99 4,25
004 DETERGENTE YPE 500ML 2,79
TOTAL R$ 58,31
CARTAO DEBITO 58,31`;
test('cupom claro: cabeçalho', () => { const p = core.parseReceiptText(clearReceipt); assert(p.establishment === 'SUPERMERCADO BOM PRECO LTDA' && p.cnpj === '12345678000190' && p.date === '2026-09-20' && p.time === '10:15:33' && near(p.total, 58.31), JSON.stringify({e: p.establishment, c: p.cnpj, d: p.date, t: p.total})); });
test('cupom claro: itens (linha única, duas linhas, peso, simples)', () => {
  const p = core.parseReceiptText(clearReceipt);
  assert(p.items.length === 4, 'itens: ' + JSON.stringify(p.items.map(i => i.description)));
  const [cafe, leite, banana, det] = p.items;
  assert(cafe.description === 'CAFE PILAO TRAD 500G' && cafe.quantity === 2 && cafe.unit_price === 18.9 && cafe.total_price === 37.8 && cafe.barcode === '7891000053508' && cafe.confidence >= 0.95, JSON.stringify(cafe));
  assert(leite.description === 'LEITE INTEGRAL 1L' && leite.quantity === 3 && near(leite.total_price, 13.47), JSON.stringify(leite));
  assert(near(banana.quantity, 0.532) && near(banana.total_price, 4.25), JSON.stringify(banana));
  assert(det.description === 'DETERGENTE YPE 500ML' && det.total_price === 2.79 && det.confidence < 0.8, JSON.stringify(det));
  assert(near(p.items_total, 58.31), 'soma ' + p.items_total);
});
test('cupom escuro/ruidoso (OCR com | e espaços em preços)', () => {
  const p = core.parseReceiptText('MERCADO X\n001 CAFE PILAO 500G 1 UN X 18, 90 18,9O\n| TOTAL 18,90');
  assert(p.items.length === 1 && p.items[0].total_price === 18.9 && near(p.total, 18.9), JSON.stringify(p));
});
test('OCR errado não inventa itens de linhas de pagamento/imposto', () => {
  const p = core.parseReceiptText('TROCO 0,00\nTributos aprox. R$ 3,21\nCPF 123.456.789-00\nVALOR A PAGAR 10,00');
  assert(p.items.length === 0 && p.total === 10, JSON.stringify(p));
});
test('cupom inclinado (linhas desalinhadas com espaços extras)', () => { const p = core.parseReceiptText('   002    ARROZ   TIO JOAO   5KG     1   UN   X   24,90    24,90  '); assert(p.items.length === 1 && p.items[0].total_price === 24.9, JSON.stringify(p.items)); });

test('matching: barcode exato', () => { const m = core.matchProduct({description: 'qualquer', barcode: '7891000053508'}, refs); assert(m.product_id === 'P_CAFE' && m.confidence === 1 && m.level === 'strong', JSON.stringify(m)); });
test('matching: alias exato', () => { const m = core.matchProduct({description: 'LTE INT PIRACANJUBA 1L'}, refs); assert(m.product_id === 'P_LEITE' && m.level === 'strong' && m.reason === 'alias aprendido', JSON.stringify(m)); });
test('matching: nome exato', () => { const m = core.matchProduct({description: 'DETERGENTE'}, refs); assert(m.product_id === 'P_DETERG' && m.confidence === 0.97, JSON.stringify(m)); });
test('matching: marca + nome', () => { const m = core.matchProduct({description: 'CAFE PILAO'}, refs); assert(m.product_id === 'P_CAFE' && m.reason === 'marca + nome' && m.level === 'strong', JSON.stringify(m)); });
test('matching: alta similaridade (erro de OCR) ≥ 0,93', () => { const m = core.matchProduct({description: 'BANANA PRAT4'}, refs); assert(m.product_id === 'P_BANANA' && m.level === 'strong', JSON.stringify(m)); });
test('matching: média similaridade 0,80–0,929 vira sugestão', () => { const m = core.matchProduct({description: 'LEITE INTEGRAL PIRACANJUBA'}, refs); assert(m.product_id === 'P_LEITE' && m.level === 'suggestion', JSON.stringify(m)); });
test('matching: nenhuma associação < 0,80', () => { const m = core.matchProduct({description: 'PAPEL ALUMINIO WYDA'}, refs); assert(!m.product_id && m.level === 'none' && m.confidence < 0.8, JSON.stringify(m)); });
test('thresholds exatos', () => { assert(core.MATCH_THRESHOLDS.strong === 0.93 && core.MATCH_THRESHOLDS.suggestion === 0.8, 'thresholds'); });

test('NFC-e: QR com URL e chave', () => { const i = core.parseNfceQr('https://www.fazenda.sp.gov.br/NFCe/qrcode?p=35240912345678000190650010000123451123456789|2|1|1|ABC'); assert(i.is_nfce && i.uf === 'SP' && i.cnpj === '12345678000190' && i.modelo === '65', JSON.stringify(i)); });
test('NFC-e: QR comum', () => { assert(!core.parseNfceQr('https://loja.com/promo?id=1').is_nfce && !core.parseNfceQr('texto qualquer').is_nfce, 'QR comum aceito'); });
test('NFC-e: URL inválida sem chave não quebra', () => { const i = core.parseNfceQr('http://%%%'); assert(i.is_nfce === false, JSON.stringify(i)); });
test('NFC-e estruturada → ParsedPurchase', () => { const p = core.fromNfceStructured({establishment: 'X', total: 10, items: [{description: 'A', quantity: 2, unit_price: 5, total_price: 10}]}); assert(p.source === 'NFCE' && p.items[0].quantity === 2 && p.items[0].confidence === 0.99, JSON.stringify(p)); });
test('barcode: EAN-13 e EAN-8 válidos, inválido detectado', () => { assert(core.isValidGs1('7891000053508') && core.isValidGs1('96385074') && !core.isValidGs1('7891000053509') && core.inferBarcodeFormat('96385074') === 'EAN_8', 'GS1'); });

test('embalagem: kg, g, L, ml, multipack, rolos, L12P11', () => {
  const cases = [['ARROZ TIO JOAO 5KG', 5, 'kg'], ['CAFE PILAO 500G', 0.5, 'kg'], ['LEITE INTEGRAL 1L', 1, 'L'], ['REFRI 350ML', 0.35, 'L'], ['AGUA 6X1,5L', 9, 'L'], ['PAPEL HIG NEVE 12 ROLOS', 12, 'un'], ['PAPEL HIG L12P11', 12, 'un'], ['FRALDA C/ 40', 40, 'un'], ['Papel higiênico 12 unidades', 12, 'un']];
  cases.forEach(([text, amount, unit]) => { const size = core.parsePackageSize(text); assert(size && Math.abs(size.amount - amount) < 1e-9 && size.unit === unit, text + ' → ' + JSON.stringify(size)); });
  assert(core.parsePackageSize('DETERGENTE YPE') === null, 'sem tamanho deveria ser null');
});
test('preço por unidade: 12 rolos R$ 22,90 → R$ 1,91/un; 5 kg R$ 24,90 → R$ 4,98/kg; 500 g R$ 18,90 → R$ 37,80/kg', () => {
  assert(core.unitPriceOf(22.9, 1, 12) === 1.91 && core.unitPriceOf(24.9, 1, 5) === 4.98 && core.unitPriceOf(18.9, 1, 0.5) === 37.8 && core.unitPriceOf(4.25, 0.532, 1) === 7.99, 'cálculo');
  assert(core.formatPackage(0.5, 'kg') === '500 g' && core.formatPackage(12, 'un') === '12 un' && core.packageFormValues(0.35, 'L').unit === 'ml', 'formatação');
  assert(core.parsePackageInput('12', 'un').amount === 12 && core.parsePackageInput('500g', 'kg').amount === 0.5, 'entrada digitada');
});
test('chave NFC-e: DV módulo 11 e extração de texto com grupos de 4', () => {
  const key = '31260911222333000181650010025860731988250690';
  assert(core.nfceKeyIsValid(key) && !core.nfceKeyIsValid(key.slice(0, 43) + '2'), 'DV');
  assert(core.extractNfceKey('Consulte pela Chave de Acesso\n3126 0911 2223 3300 0181 6500 1002 5860 7319 8825 0690\nProtocolo 1') === key, 'extração com espaços');
  assert(core.extractNfceKey('TOTAL 12345678901234567890123456789012345678901234') === '', 'número aleatório aceito');
});
test('reconciliação: já registrado não soma, diferença soma, saldo consumido na ordem', () => {
  const items = [{produto_id: 'A', quantity: 1}, {produto_id: 'B', quantity: 3}, {produto_id: 'B', quantity: 1}, {produto_id: 'C', quantity: 2}, {produto_id: 'A', quantity: 1, ignorar: true}];
  const out = core.allocateAgainstSession(items, [{produto_id: 'A', quantidade: 1}, {produto_id: 'B', quantidade: 2}]);
  assert(out.map(o => o.action).join(',') === 'SKIP,DIFF,ALL,ALL,ALL' && out[1].already === 2, JSON.stringify(out));
});
test('sugestão de compra: mesmos produtos no mesmo dia vence compra antiga', () => {
  const draft = {date: '2026-09-20', total: 60, items: [{produto_id: 'A'}, {produto_id: 'B'}, {produto_id: 'C'}]};
  const same = core.scoreSessionMatch(draft, {data: '2026-09-20T18:00:00', valor_total: 45, items: [{produto_id: 'A'}, {produto_id: 'B'}]});
  const old = core.scoreSessionMatch(draft, {data: '2026-09-01T10:00:00', valor_total: 60, items: [{produto_id: 'A'}]});
  assert(same.suggested && same.common === 2 && !old.suggested && same.score > old.score, JSON.stringify({same, old}));
});

test('consumo: mesma regra do backend (estoque 4, 0,45/dia, 12 dias → cobertura 8,9, comprar 2)', () => {
  const plan = planning.consumptionPlan(4, 0.45, 12);
  assert(plan.disponivel && plan.cobertura_dias === 8.9 && plan.risco && plan.necessidade === 1.4 && planning.planPurchaseText({}, plan.necessidade) === '2', JSON.stringify(plan));
  assert(!planning.consumptionPlan(4, 0, 12).disponivel, 'sem consumo deveria ficar indisponível');
});
test('Home inteligente: no máximo 5 avisos, 1 por produto, mais urgentes primeiro', () => {
  const now = new Date('2026-10-10T12:00:00');
  const products = [
    {produto_id: 'R', produto: 'Ração', estoque_atual: 1, stock_status: 'healthy'},
    {produto_id: 'L', produto: 'Leite', estoque_atual: 4, stock_status: 'healthy'},
    {produto_id: 'D', produto: 'Detergente', estoque_atual: 3, stock_status: 'warning'},
    {produto_id: 'C', produto: 'Café', estoque_atual: 9, stock_status: 'healthy'},
    {produto_id: 'S', produto: 'Sal', estoque_atual: 1, stock_status: 'low'},
    {produto_id: 'A', produto: 'Arroz', estoque_atual: 1, stock_status: 'warning'}
  ];
  const intel = [
    {produto_id: 'R', consumo_diario: 0.5}, {produto_id: 'L', consumo_diario: 0.45},
    {produto_id: 'C', consumo_diario: 0.01, obs_6m: 6, mediana_6m: 45, referencia: 39.6, ultima_compra: '2026-10-08T10:00:00'}
  ];
  const out = planning.homeInsights({products, product_intel: intel, list: [], summary: {orcamento_mensal: 1500, orcamento_percentual: 76}, projection: {valor: 1400}, category_budgets: [], horizon: {dias: 12}}, now);
  assert(out.length === 5, 'máximo 5: ' + out.length);
  assert(out[0].title === 'Ração' && /~2 dias/.test(out[0].text), 'mais urgente primeiro: ' + JSON.stringify(out[0]));
  assert(out.some(i => i.title === 'Leite' && /comprar 2/.test(i.text)) && out.some(i => i.title === 'Orçamento' && /76%/.test(i.text)), JSON.stringify(out.map(i => i.title + ': ' + i.text)));
  assert(new Set(out.map(i => i.title)).size === out.length, 'duplicado por produto');
  const quiet = planning.homeInsights({products: [{produto_id: 'X', produto: 'X', estoque_atual: 9, stock_status: 'healthy'}], product_intel: [], list: [], summary: {}, category_budgets: []}, now);
  assert(quiet.length === 0, 'sem avisos quando está tudo em ordem');
});

test('alias por mercado tem prioridade (100%) sobre o alias geral; resumo da revisão', () => {
  const refs = {products: [{produto_id: 'A', produto: 'Café Pilão'}, {produto_id: 'B', produto: 'Café Melitta'}], barcodes: [], aliases: [
    {texto_normalizado: core.normalizeProductText('CAF TRAD 500G'), produto_id: 'B', mercado_key: ''},
    {texto_normalizado: core.normalizeProductText('CAF TRAD 500G'), produto_id: 'A', mercado_key: 'CNPJ:11222333000181'}]};
  const inMarket = core.matchProduct({description: 'CAF TRAD 500G'}, {...refs, marketKey: core.marketKeyOf({cnpj: '11.222.333/0001-81'})});
  const elsewhere = core.matchProduct({description: 'CAF TRAD 500G'}, {...refs, marketKey: 'CNPJ:11111111000111'});
  assert(inMarket.product_id === 'A' && inMarket.confidence === 1 && /neste mercado/.test(inMarket.reason) && elsewhere.product_id === 'B' && elsewhere.confidence === 0.99, JSON.stringify({inMarket, elsewhere}));
  assert(core.marketKeyOf({mercado_id: 'MRC_1'}) === 'MKT:MRC_1' && core.marketKeyOf({}) === '', 'chave do mercado');
  const summary = core.reviewSummary([{produto_id: 'A', match: {level: 'strong'}}, {produto_id: 'B', match: {level: 'suggestion'}}, {produto_id: ''}, {produto_id: 'A', ignorar: true, match: {level: 'strong'}}]);
  assert(summary.total === 3 && summary.alta_confianca === 1 && summary.revisar === 1 && summary.nao_identificado === 1 && summary.ignorados === 1, JSON.stringify(summary));
});

test('sync local-first: mescla delta, remove arquivados, preserva estoque otimista e valida snapshot', () => {
  const current = {products: [{produto_id: 'A', produto: 'Arroz', categoria: 'M', estoque_atual: 1}, {produto_id: 'B', produto: 'Feijão', categoria: 'M', estoque_atual: 2}, {produto_id: 'C', produto: 'Sal', categoria: 'M', estoque_atual: 3}]};
  const merged = sync.mergeSyncPayload(current, {mode: 'delta', products: [{produto_id: 'A', produto: 'Arroz', categoria: 'M', estoque_atual: 5}, {produto_id: 'D', produto: 'Óleo', categoria: 'M', estoque_atual: 1}], removed_product_ids: ['B'], list: []});
  assert(merged.products.map(p => p.produto_id + ':' + p.estoque_atual).join() === 'A:5,D:1,C:3' && merged.mode === 'merged', JSON.stringify(merged.products));
  const full = {mode: 'full', products: [{produto_id: 'Z'}]};
  assert(sync.mergeSyncPayload(current, full) === full, 'completo substitui');
  const products = [{produto_id: 'A', estoque_atual: 5}];
  sync.preserveLocalStock(products, {A: 7}, ['A']);
  assert(products[0].estoque_atual === 7, 'ajuste pendente perdido');
  const snap = {version: '4.0.0', schema_version: '14', generated_at: 'x', config: {FF_LOCAL_CACHE: true}};
  assert(sync.snapshotIsUsable(snap, {version: '4.0.0', schema: '14'}) && !sync.snapshotIsUsable(snap, {version: '4.0.1', schema: '14'}) && !sync.snapshotIsUsable({...snap, config: {FF_LOCAL_CACHE: false}}, {version: '4.0.0', schema: '14'}) && !sync.snapshotIsUsable(null, {}), 'validação do snapshot');
});

test('fila offline: erro de rede × regra; ajustes pendentes aplicados em ordem sobre o servidor', () => {
  assert(sync.isNetworkError({timeout: true}) && sync.isNetworkError(new Error('NetworkError when attempting to fetch')) && sync.isNetworkError(new Error('qualquer'), false) && !sync.isNetworkError(new Error('Produto arquivado não pode ter estoque alterado.')), 'classificação');
  const products = [{produto_id: 'A', estoque_atual: 4}, {produto_id: 'B', estoque_atual: 2}];
  sync.applyOutboxToProducts(products, [{produto_id: 'A', delta: -1, created_at: 2}, {produto_id: 'A', zero: true, created_at: 1}, {produto_id: 'B', delta: 3, created_at: 1}]);
  assert(products[0].estoque_atual === 0 && products[1].estoque_atual === 5, JSON.stringify(products));
  assert(/^op_/.test(sync.newOperationId()) && sync.newOperationId() !== sync.newOperationId(), 'operation_id');
});


/* ------------------------------ Unidade de estoque (v4.4) ------------------------------ */
const EGGS = {tipo_estoque: 'CONTAGEM', unidade_compra: 'bandeja', unidade_estoque: 'ovo', fator_conversao: 30, estoque_atual: 28};
const APPLE = {tipo_estoque: 'ESTIMADA', unidade_estoque: 'maçã', fator_conversao: 6, estoque_atual: 5};
const MEAT = {tipo_estoque: 'MEDIDA', unidade_estoque: 'kg', estoque_atual: 1.6};

test('unidade de estoque: perfis UNIDADE/CONTAGEM/ESTIMADA/MEDIDA iguais ao backend', () => {
  const plain = units.stockProfile({unidade_padrao: 'pacote'}), eggs = units.stockProfile(EGGS), apple = units.stockProfile(APPLE), meat = units.stockProfile(MEAT);
  assert(plain.tipo === 'UNIDADE' && plain.fator === 1 && plain.passo === 1 && plain.unidade_estoque === 'pacote' && !plain.compra_fracionada, JSON.stringify(plain));
  assert(eggs.conversao === 'EXATA' && eggs.fator === 30 && eggs.unidade_compra === 'bandeja' && eggs.passo === 1, JSON.stringify(eggs));
  assert(apple.conversao === 'APROXIMADA' && apple.unidade_compra === 'kg' && apple.compra_fracionada && apple.decimais === 0, JSON.stringify(apple));
  assert(meat.passo === 0.1 && meat.decimais === 2 && meat.unidade_compra === 'kg' && units.stockProfile({tipo_estoque: 'MEDIDA', unidade_estoque: 'g'}).unidade_estoque === 'kg', JSON.stringify(meat));
});

test('unidade de estoque: conversões compra ↔ estoque e arredondamento da lista', () => {
  assert(units.toStockQuantity(EGGS, 2) === 60 && units.toStockQuantity(APPLE, 2.3) === 14 && units.toStockQuantity(MEAT, 1.234) === 1.23, 'compra → estoque');
  assert(units.toPurchaseQuantity(EGGS, 32) === 2 && units.toPurchaseQuantity(EGGS, 30) === 1 && units.toPurchaseQuantity(APPLE, 7) === 1.2 && units.toPurchaseQuantity(MEAT, 0.25) === 0.3 && units.toPurchaseQuantity(EGGS, 0) === 0, 'estoque → compra');
  assert(units.toPurchaseQuantity({}, 1.4) === 2, 'unidade simples arredonda para cima');
});

test('unidade de estoque: rótulos "28 ovos ≈ 0,93 bandeja", plural PT e medida decimal', () => {
  assert(units.stockLabel(EGGS) === '28 ovos' && units.packagesHint(EGGS) === '≈ 0,93 bandeja' && units.purchaseLabel(EGGS, 2) === '2 bandejas', units.stockLabel(EGGS) + ' | ' + units.packagesHint(EGGS));
  assert(units.stockLabel(MEAT) === '1,6 kg' && units.packagesHint(MEAT) === '' && units.stockLabel(APPLE) === '5 maçãs' && units.packagesHint(APPLE) === '≈ 0,83 kg', units.stockLabel(APPLE));
  assert(units.unitLabel('pão', 3) === 'pães' && units.unitLabel('rolo', 1) === 'rolo' && units.unitLabel('barril', 2) === 'barris' && units.unitLabel('limão', 0) === 'limões' && units.unitLabel('kg', 5) === 'kg', 'plural');
});


/* ------------------------------ Locais da casa (v4.5) ------------------------------ */
const HOUSE = [
  {produto_id: 'a', produto: 'Leite', local_estoque: 'Geladeira', estoque_atual: 0, estoque_minimo: 2, stock_status: 'low'},
  {produto_id: 'b', produto: 'Queijo', local_estoque: 'Geladeira ', estoque_atual: 3, estoque_minimo: 2, stock_status: 'warning'},
  {produto_id: 'c', produto: 'Manteiga', local_estoque: 'Geladeira', estoque_atual: 1, estoque_minimo: 2, stock_status: 'low'},
  {produto_id: 'd', produto: 'Iogurte', local_estoque: 'Geladeira', estoque_atual: 6, estoque_minimo: 2, stock_status: 'healthy'},
  {produto_id: 'e', produto: 'Arroz', local_estoque: 'Despensa', estoque_atual: 4, estoque_minimo: 1, stock_status: 'healthy'},
  {produto_id: 'f', produto: 'Sabonete', local_estoque: 'Banheiro', estoque_atual: 1, estoque_minimo: 1, stock_status: 'warning'},
  {produto_id: 'g', produto: 'Pilhas', local_estoque: '', estoque_atual: 0, estoque_minimo: 0, stock_status: 'low'}
];

test('locais: agrupa por local (espaços ignorados), conta acabando/zerados e ordena por criticidade', () => {
  const index = locations.buildLocationIndex(HOUSE), names = index.map(e => e.name);
  assert(names.join('|') === 'Geladeira|Banheiro|Despensa|Sem local', names.join('|'));
  const fridge = index[0];
  assert(fridge.total === 4 && fridge.low === 2 && fridge.warning === 1 && fridge.zero === 1, JSON.stringify({t: fridge.total, l: fridge.low, w: fridge.warning, z: fridge.zero}));
  assert(fridge.ending.map(p => p.produto).join(',') === 'Leite,Manteiga,Queijo' && fridge.available.map(p => p.produto).join(',') === 'Iogurte', 'acabando: ' + fridge.ending.map(p => p.produto));
  assert(fridge.icon === 'kitchen' && index[3].key === locations.NO_LOCATION_KEY && index[3].icon === 'help' && locations.locationIcon('Despensa') === 'shelves', 'ícones');
});

test('locais: o que acaba só aparece no seu local; busca filtra dentro do local sem mudar as contagens', () => {
  const index = locations.buildLocationIndex(HOUSE), pantry = index.find(e => e.name === 'Despensa');
  assert(!pantry.ending.length && pantry.available.length === 1, 'despensa não deveria ter itens acabando');
  const filtered = locations.filterLocationProducts(index[0], 'mant');
  assert(filtered.ending.length === 1 && !filtered.available.length && filtered.total === 4 && filtered.low === 2, JSON.stringify(filtered.ending));
  assert(!locations.buildLocationIndex([]).length && locations.filterLocationProducts(index[0], '') === index[0], 'vazio / sem busca');
});


/* ------------------------------ Import Review 2.0 (v4.6): impacto antes de confirmar ------------------------------ */
test('revisão 2.0: arroz já registrado +0, café só a diferença +1, leite novo +2, sacola ignorada', () => {
  const items = [
    {produto_id: 'ARROZ', quantity: 1}, {produto_id: 'CAFE', quantity: 3}, {produto_id: 'LEITE', quantity: 2}, {produto_id: '', quantity: 1, description: 'SACOLA', ignorar: true}
  ];
  const allocation = core.allocateAgainstSession(items, [{produto_id: 'ARROZ', quantidade: 1}, {produto_id: 'CAFE', quantidade: 2}]);
  items.forEach((item, i) => { item.already = allocation[i].already; item.acao = allocation[i].action; });
  const impact = core.importImpactSummary(items, true);
  assert(impact.effects.map(e => e.status).join(',') === 'SKIP,DIFF,NEW,IGNORED', impact.effects.map(e => e.status).join(','));
  assert(impact.effects.map(e => e.quantity).join(',') === '0,1,2,0', impact.effects.map(e => e.quantity).join(','));
  assert(impact.counts.SKIP === 1 && impact.counts.DIFF === 1 && impact.counts.NEW === 1 && impact.counts.IGNORED === 1 && impact.counts.UNMATCHED === 0, JSON.stringify(impact.counts));
  assert(impact.stock.map(e => e.produto_id + '+' + e.quantity).join(',') === 'CAFE+1,LEITE+2' && impact.changes === 2, JSON.stringify(impact.stock));
});

test('revisão 2.0: "somar tudo" em item já registrado vira REPEAT (alerta); compra nova soma tudo; sem produto conta como pendente', () => {
  const repeat = core.importItemEffect({produto_id: 'CAFE', quantity: 3, already: 2, acao: 'ALL'}, true);
  assert(repeat.status === 'REPEAT' && repeat.quantity === 3 && repeat.already === 2, JSON.stringify(repeat));
  const fresh = core.importImpactSummary([{produto_id: 'CAFE', quantity: 3, already: 2, acao: 'SKIP'}, {produto_id: 'CAFE', quantity: 1}, {produto_id: '', quantity: 1}], false);
  assert(fresh.effects.every(e => e.status === 'NEW') && fresh.stock[0].quantity === 4 && fresh.counts.UNMATCHED === 1, JSON.stringify(fresh));
  assert(core.importItemEffect({produto_id: 'X', quantity: 2, already: 2, acao: 'DIFF'}, true).quantity === 0, 'DIFF sem excedente soma 0');
});


/* ------------------------------ Ajuda contextual (v4.7) ------------------------------ */
test('ajuda: toda entrada tem título, "O que é", exemplos em lista e "Veja também" válido', () => {
  const bad = help.helpKeys().filter(key => { const e = help.HELP_CONTENT[key]; return !e.title || !e.what || (e.example && !Array.isArray(e.example)) || (e.tech && !Array.isArray(e.tech)) || (e.see || []).some(ref => !help.HELP_CONTENT[ref] || ref === key); });
  assert(!bad.length && help.helpKeys().length >= 25, 'entradas inválidas: ' + bad.join(', ') + ' / total ' + help.helpKeys().length);
});

test('ajuda: todo "?" da interface aponta para uma entrada existente e nenhuma entrada fica sem uso', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..', 'src', 'web');
  const files = fs.readdirSync(root).filter(f => /\.html$/.test(f) && f !== 'Scripts_Help.html');
  const used = new Set();
  files.forEach(f => {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    for (const m of src.matchAll(/data-help="([a-z_]+)"/g)) used.add(m[1]);
    for (const m of src.matchAll(/helpButton\('([a-z_]+)'/g)) used.add(m[1]);
    for (const m of src.matchAll(/help:'([a-z_]+)'/g)) used.add(m[1]);
    const flags = src.match(/const FLAG_HELP=\{([^}]*)\}/); if (flags) for (const m of flags[1].matchAll(/:'([a-z_]+)'/g)) used.add(m[1]);
  });
  const missing = [...used].filter(key => !help.HELP_CONTENT[key]), orphan = help.helpKeys().filter(key => !used.has(key));
  assert(!missing.length && !orphan.length, 'sem entrada: ' + missing.join(', ') + ' | sem "?" na interface: ' + orphan.join(', '));
});

test('ajuda: modelo fixo (O que é · Exemplo · O que o app faz · Atenção · detalhes técnicos recolhidos)', () => {
  const html = help.helpHtml('price_intel');
  assert(/<h3>O que é<\/h3>/.test(html) && /<h3>Exemplo<\/h3>/.test(html) && /<h3>O que o app faz<\/h3>/.test(html) && /<h3>Atenção<\/h3>/.test(html) && /<details class="help-tech">/.test(html) && /data-help="market_compare"/.test(html), html.slice(0, 200));
  assert(/Ajuda indisponível/.test(help.helpHtml('nao_existe')) && /aria-label="Ajuda: x&quot;y"/.test(help.helpButton('stock_type', 'x"y')), 'fallback / escape do rótulo');
});

results.forEach(([status, name, error]) => console.log(`${status}  ${name}${error ? '  → ' + error : ''}`));
const failed = results.filter(r => r[0] === 'FALHOU').length;
console.log(`\nTotal: ${results.length - failed} passaram, ${failed} falharam`);
process.exit(failed ? 1 : 0);
