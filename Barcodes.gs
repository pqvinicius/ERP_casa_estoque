/**
 * Códigos de barras em PRODUTO_BARCODES (vários por produto; código ATIVO é único).
 * PRODUTOS.barcode é legado: migrado uma vez por migrateToLatestVersion() e não é mais a fonte de verdade.
 */

function normalizeBarcode_(value) {
  var code = text_(value).replace(/\s+/g, '');
  return /^[0-9-]+$/.test(code) ? code.replace(/-/g, '') : code;
}

function inferBarcodeType_(code) {
  code = normalizeBarcode_(code);
  if (/^\d{13}$/.test(code)) return 'EAN_13';
  if (/^\d{12}$/.test(code)) return 'UPC_A';
  if (/^\d{8}$/.test(code)) return 'EAN_8';
  if (/^0\d{7}$/.test(code) || /^\d{6}$/.test(code)) return 'UPC_E';
  return 'CODE_128';
}

/** Dígito verificador GS1 (EAN-13, EAN-8, UPC-A). */
function isValidGs1_(code) {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  var digits = code.split('').map(Number), check = digits.pop(), sum = 0;
  digits.reverse().forEach(function (digit, index) { sum += digit * (index % 2 === 0 ? 3 : 1); });
  return (10 - (sum % 10)) % 10 === check;
}

function validateBarcode_(code, type) {
  assert_(code, 'Código de barras não informado.');
  assert_(code.length <= 80, 'Código de barras muito longo.');
  type = upper_(type) || inferBarcodeType_(code);
  if (['EAN_13','EAN_8','UPC_A'].indexOf(type) >= 0) assert_(isValidGs1_(code), 'Código ' + code + ' inválido para ' + type + ' (dígito verificador).');
  return type;
}

function activeBarcodeRecord_(code) {
  return readTable_(TABLES.BARCODES, {skipIncomplete: true}).filter(function (item) { return truthy_(item.ativo) && normalizeBarcode_(item.barcode) === code; })[0] || null;
}

function assertBarcodeAvailable_(code, productId) {
  var current = activeBarcodeRecord_(code);
  if (!current || String(current.produto_id) === String(productId || '')) return;
  var product = findRecord_(TABLES.PRODUCTS, 'produto_id', current.produto_id);
  throw new Error('Este código de barras já está vinculado a ' + (product ? product.produto : current.produto_id) + '.');
}

/** Associa (ou reativa) um código ao produto. Chamar dentro do lock. */
function ensureProductBarcode_(productId, barcode, barcodeType) {
  var code = normalizeBarcode_(barcode), type = validateBarcode_(code, barcodeType);
  assertBarcodeAvailable_(code, productId);
  var records = readTable_(TABLES.BARCODES, {skipIncomplete: true});
  var existing = records.filter(function (item) { return String(item.produto_id) === String(productId) && normalizeBarcode_(item.barcode) === code; })[0];
  if (existing) {
    if (!truthy_(existing.ativo)) { existing.ativo = true; existing.atualizado_em = now_(); writeRecords_(TABLES.BARCODES, [existing]); }
    return publicBarcode_(existing);
  }
  var record = {barcode_id: uid_('BAR'), produto_id: productId, barcode: code, barcode_type: type, ativo: true, criado_em: now_(), atualizado_em: now_()};
  appendObjects_(TABLES.BARCODES, [record]);
  return publicBarcode_(record);
}

function setBarcodeActive_(barcodeId, active) {
  barcodeId = assertId_(barcodeId, 'Código');
  var record = findRecord_(TABLES.BARCODES, 'barcode_id', barcodeId); assert_(record, 'Código não encontrado.');
  if (active) assertBarcodeAvailable_(normalizeBarcode_(record.barcode), record.produto_id);
  record.ativo = Boolean(active); record.atualizado_em = now_();
  writeRecords_(TABLES.BARCODES, [record]);
  return publicBarcode_(record);
}

function publicBarcode_(record) {
  return {barcode_id: String(record.barcode_id), produto_id: String(record.produto_id), barcode: normalizeBarcode_(record.barcode), barcode_type: text_(record.barcode_type), ativo: truthy_(record.ativo)};
}

/** Índice local enviado ao frontend (somente códigos ativos). */
function barcodeIndex_() {
  return readTable_(TABLES.BARCODES, {skipIncomplete: true}).filter(function (item) { return truthy_(item.ativo); }).map(publicBarcode_);
}

function barcodesForProduct_(productId) {
  return barcodeIndex_().filter(function (item) { return item.produto_id === String(productId); });
}

function findProductByBarcode_(barcode) {
  var code = normalizeBarcode_(barcode); assert_(code, 'Código não informado.');
  var record = activeBarcodeRecord_(code); if (!record) return null;
  var product = findRecord_(TABLES.PRODUCTS, 'produto_id', record.produto_id);
  return product && truthy_(product.ativo) ? decorateProduct_(product, categoryMap_()) : null;
}

/* ------------------------- Dados do produto por código (bases abertas, gratuitas) ------------------------- */

/** Bases abertas da família Open Food Facts: sem chave, sem cobrança, dados colaborativos (licença ODbL). */
var OPEN_PRODUCT_SOURCES_ = [
  {name: 'Open Food Facts', url: 'https://world.openfoodfacts.org/api/v2/product/', kind: 'food'},
  {name: 'Open Products Facts', url: 'https://world.openproductsfacts.org/api/v2/product/', kind: 'products'},
  {name: 'Open Beauty Facts', url: 'https://world.openbeautyfacts.org/api/v2/product/', kind: 'beauty'},
  {name: 'Open Pet Food Facts', url: 'https://world.openpetfoodfacts.org/api/v2/product/', kind: 'pet'}
];
var OPEN_PRODUCT_FIELDS_ = 'product_name,product_name_pt,generic_name_pt,generic_name,brands,quantity,categories_tags,image_front_small_url';

/** Categoria padrão sugerida a partir das tags da base aberta (só é usada se existir uma categoria com esse nome). */
var CATEGORY_HINTS_ = [
  [/pet-food|animal|dog|cat-food|pets/, 'Pet'],
  [/cleaning|household|detergent|laundry|dishwashing|limpeza/, 'Limpeza'],
  [/hygiene|beauty|shampoo|toothpaste|cosmetic|deodorant|soap|toilet-paper|diaper|higiene/, 'Higiene pessoal'],
  [/frozen|ice-cream|congelad/, 'Congelados'],
  [/dairies|milk|cheese|yogurt|butter|laticin|leite|queijo|iogurte/, 'Laticínios'],
  [/beverages|drinks|waters|juices|sodas|beers|wines|bebida/, 'Bebidas'],
  [/meats|poultry|sausages|fish|seafood|carne/, 'Carnes'],
  [/fruits|vegetables|fresh-produce|hortifruti/, 'Hortifruti'],
  [/breads|bakery|padaria/, 'Padaria'],
  [/medicine|pharmacy|farmacia/, 'Farmácia']
];

function suggestCategoryId_(tags, kind) {
  var joined = (tags || []).join(' ').toLowerCase(), name = '';
  for (var index = 0; index < CATEGORY_HINTS_.length && !name; index++) if (CATEGORY_HINTS_[index][0].test(joined)) name = CATEGORY_HINTS_[index][1];
  if (!name) name = kind === 'beauty' ? 'Higiene pessoal' : kind === 'pet' ? 'Pet' : kind === 'food' ? 'Mercearia' : '';
  if (!name) return '';
  var category = cachedReferenceTable_(TABLES.CATEGORIES).filter(function (item) { return truthy_(item.ativo) && normalizeName_(item.categoria) === normalizeName_(name); })[0];
  return category ? String(category.categoria_id) : '';
}

function openProductFromJson_(json, source) {
  if (!json || Number(json.status) !== 1 || !json.product) return null;
  var product = json.product, name = text_(product.product_name_pt) || text_(product.product_name) || text_(product.generic_name_pt) || text_(product.generic_name);
  if (!name) return null;
  var quantity = text_(product.quantity), size = parsePackageSize_(quantity) || parsePackageSize_(name), brand = text_(product.brands).split(',')[0].trim();
  return {found: true, source: source.name, name: name, brand: brand, quantity: quantity, package: size, categoria_id: suggestCategoryId_(product.categories_tags, source.kind), image: text_(product.image_front_small_url)};
}

/**
 * Consulta um código nas bases abertas (em paralelo) e devolve o primeiro resultado por ordem de prioridade.
 * Resultado em cache por 6 h (limite do CacheService). Somente o código de barras é enviado.
 */
function lookupBarcodeInfo_(barcode) {
  var code = normalizeBarcode_(barcode);
  assert_(/^\d{8,14}$/.test(code), 'Código inválido para consulta.');
  var cache = CacheService.getScriptCache(), key = 'BCINFO_' + code, cached = null;
  try { cached = JSON.parse(cache.get(key) || 'null'); } catch (error) {}
  if (cached) return cached;
  var requests = OPEN_PRODUCT_SOURCES_.map(function (source) {
    return {url: source.url + code + '.json?fields=' + OPEN_PRODUCT_FIELDS_, muteHttpExceptions: true, headers: {'User-Agent': 'CasaEstoque/' + APP.VERSION + ' (uso domestico; Google Apps Script)'}};
  });
  var responses = [], errors = [];
  try { responses = UrlFetchApp.fetchAll(requests); }
  catch (error) {
    responses = requests.map(function (request) { try { return UrlFetchApp.fetch(request.url, request); } catch (inner) { errors.push(inner.message); return null; } });
  }
  var result = null;
  responses.forEach(function (response, index) {
    if (result || !response || response.getResponseCode() !== 200) return;
    try { result = openProductFromJson_(JSON.parse(response.getContentText('UTF-8')), OPEN_PRODUCT_SOURCES_[index]); } catch (error) { errors.push(error.message); }
  });
  if (!result) {
    if (errors.length && errors.length === requests.length) return {found: false, code: code, error: 'Bases abertas indisponíveis: ' + errors[0]};
    result = {found: false, code: code};
  }
  result.code = code;
  try { cache.put(key, JSON.stringify(result), 21600); } catch (error) {}
  return result;
}
