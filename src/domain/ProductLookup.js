/**
 * Dados do produto por código de barras, em cascata de fontes GRATUITAS (somente o código é enviado):
 *   1) família Open Food Facts (sem chave, ODbL) — em paralelo;
 *   2) Bluesoft Cosmos (base brasileira de GTIN) — só com token gratuito configurado, até 23 consultas/dia;
 *   3) UPCitemdb (plano trial sem cadastro) — até 90 consultas/dia, pode ser desativado.
 * Resultado sempre é SUGESTÃO para o cadastro: nada é gravado sem o usuário salvar.
 */

var OPEN_PRODUCT_SOURCES_ = [
  {name: 'Open Food Facts', url: 'https://world.openfoodfacts.org/api/v2/product/', kind: 'food'},
  {name: 'Open Products Facts', url: 'https://world.openproductsfacts.org/api/v2/product/', kind: 'products'},
  {name: 'Open Beauty Facts', url: 'https://world.openbeautyfacts.org/api/v2/product/', kind: 'beauty'},
  {name: 'Open Pet Food Facts', url: 'https://world.openpetfoodfacts.org/api/v2/product/', kind: 'pet'}
];
var OPEN_PRODUCT_FIELDS_ = 'product_name,product_name_pt,generic_name_pt,generic_name,brands,quantity,categories_tags,image_front_small_url';
var COSMOS_URL_ = 'https://api.cosmos.bluesoft.com.br/gtins/';
var UPCITEMDB_URL_ = 'https://api.upcitemdb.com/prod/trial/lookup?upc=';
var LOOKUP_USER_AGENT_ = 'CasaEstoque/' + APP.VERSION + ' (uso domestico; Google Apps Script)';

/** Categoria padrão sugerida a partir de tags/textos (só é usada se existir uma categoria com esse nome). */
var CATEGORY_HINTS_ = [
  [/pet-food|animal|dog|cat-food|pets|ração|racao/, 'Pet'],
  [/cleaning|household|detergent|laundry|dishwashing|limpeza|desinfetante|amaciante|lava/, 'Limpeza'],
  [/hygiene|beauty|shampoo|toothpaste|cosmetic|deodorant|soap|toilet-paper|toilet paper|diaper|higiene|papel higi|fralda|sabonete|creme dental/, 'Higiene pessoal'],
  [/frozen|ice-cream|congelad|sorvete/, 'Congelados'],
  [/dairies|milk|cheese|yogurt|butter|laticin|leite|queijo|iogurte/, 'Laticínios'],
  [/beverages|drinks|waters|juices|sodas|beers|wines|bebida|refrigerante|cerveja|suco/, 'Bebidas'],
  [/meats|poultry|sausages|fish|seafood|carne|frango|peixe/, 'Carnes'],
  [/fruits|vegetables|fresh-produce|hortifruti|fruta|legume|verdura/, 'Hortifruti'],
  [/breads|bakery|padaria|pão|pao de/, 'Padaria'],
  [/medicine|pharmacy|farmacia|farmácia|medicament/, 'Farmácia']
];

/** NCM (Mercosul) → categoria padrão. Ordem importa: regras específicas antes das genéricas. */
var NCM_CATEGORY_HINTS_ = [
  [/^2105/, 'Congelados'],
  [/^2309/, 'Pet'],
  [/^(02|03|1601|1602|1604|1605)/, 'Carnes'],
  [/^04/, 'Laticínios'],
  [/^(07|08)/, 'Hortifruti'],
  [/^1905/, 'Padaria'],
  [/^(22|2009)/, 'Bebidas'],
  [/^30/, 'Farmácia'],
  [/^(3402|3405|3808|3809)/, 'Limpeza'],
  [/^(33|3401|4818|9603|9619)/, 'Higiene pessoal'],
  [/^(0[0-9]|1[0-9]|2[01])/, 'Mercearia']
];

function categoryIdByName_(name) {
  if (!name) return '';
  var category = cachedReferenceTable_(TABLES.CATEGORIES).filter(function (item) { return truthy_(item.ativo) && normalizeName_(item.categoria) === normalizeName_(name); })[0];
  return category ? String(category.categoria_id) : '';
}

function hintCategoryName_(textValue) {
  var joined = String(textValue || '').toLowerCase();
  for (var index = 0; index < CATEGORY_HINTS_.length; index++) if (CATEGORY_HINTS_[index][0].test(joined)) return CATEGORY_HINTS_[index][1];
  return '';
}

function suggestCategoryId_(tags, kind) {
  var name = hintCategoryName_((tags || []).join(' '));
  if (!name) name = kind === 'beauty' ? 'Higiene pessoal' : kind === 'pet' ? 'Pet' : kind === 'food' ? 'Mercearia' : '';
  return categoryIdByName_(name);
}

function formatPackageLabel_(size) { return size ? String(size.amount).replace('.', ',') + ' ' + size.unit : ''; }

function ncmCategoryName_(ncm) {
  var code = String(ncm || '').replace(/\D/g, '');
  if (!code) return '';
  for (var index = 0; index < NCM_CATEGORY_HINTS_.length; index++) if (NCM_CATEGORY_HINTS_[index][0].test(code)) return NCM_CATEGORY_HINTS_[index][1];
  return '';
}

function openProductFromJson_(json, source) {
  if (!json || Number(json.status) !== 1 || !json.product) return null;
  var product = json.product, name = text_(product.product_name_pt) || text_(product.product_name) || text_(product.generic_name_pt) || text_(product.generic_name);
  if (!name) return null;
  var quantity = text_(product.quantity), size = parsePackageSize_(quantity) || parsePackageSize_(name), brand = text_(product.brands).split(',')[0].trim();
  return {found: true, source: source.name, name: name, brand: brand, quantity: quantity, package: size, categoria_id: suggestCategoryId_(product.categories_tags, source.kind), image: text_(product.image_front_small_url)};
}

/** Cosmos: {description, brand:{name}, ncm:{code}, gpc:{description}, thumbnail, net_weight}. */
function cosmosProductFromJson_(json) {
  if (!json || !text_(json.description)) return null;
  var name = text_(json.description), ncm = json.ncm ? text_(json.ncm.code) : '', gpc = json.gpc ? text_(json.gpc.description) : '';
  var categoryName = ncmCategoryName_(ncm) || hintCategoryName_(gpc + ' ' + name);
  var size = parsePackageSize_(name);
  return {found: true, source: 'Cosmos (Bluesoft)', name: name, brand: json.brand ? text_(json.brand.name) : '', quantity: size ? formatPackageLabel_(size) : '', package: size, categoria_id: categoryIdByName_(categoryName), image: text_(json.thumbnail), ncm: ncm};
}

/** UPCitemdb: {code:'OK', items:[{title, brand, size, category, images:[]}]}. */
function upcItemFromJson_(json) {
  var item = json && json.items && json.items[0];
  if (!item || !text_(item.title)) return null;
  var quantity = text_(item.size), size = parsePackageSize_(quantity) || parsePackageSize_(item.title);
  return {found: true, source: 'UPCitemdb', name: text_(item.title), brand: text_(item.brand), quantity: quantity, package: size, categoria_id: categoryIdByName_(hintCategoryName_(text_(item.category) + ' ' + text_(item.title))), image: (item.images || [])[0] ? text_(item.images[0]) : ''};
}

function lookupOpenSources_(code, errors) {
  var requests = OPEN_PRODUCT_SOURCES_.map(function (source) {
    return {url: source.url + code + '.json?fields=' + OPEN_PRODUCT_FIELDS_, muteHttpExceptions: true, headers: {'User-Agent': LOOKUP_USER_AGENT_}};
  });
  var responses = [], failures = 0;
  try { responses = UrlFetchApp.fetchAll(requests); }
  catch (error) {
    responses = requests.map(function (request) { try { return UrlFetchApp.fetch(request.url, request); } catch (inner) { failures++; errors.push('Bases abertas: ' + inner.message); return null; } });
  }
  var result = null;
  responses.forEach(function (response, index) {
    if (result || !response || response.getResponseCode() !== 200) return;
    try { result = openProductFromJson_(JSON.parse(response.getContentText('UTF-8')), OPEN_PRODUCT_SOURCES_[index]); } catch (error) { errors.push(error.message); }
  });
  return {result: result, allFailed: failures === requests.length};
}

/** Uma chamada HTTP de fonte com cota. Retorna {json, status, note, transient}. */
function fetchQuotaSource_(quotaName, label, url, headers) {
  if (!consumeQuota_(quotaName)) return {note: label + ': limite diário gratuito atingido (' + INTEGRATION_LIMITS_[quotaName] + ').', transient: true};
  try {
    var response = UrlFetchApp.fetch(url, {muteHttpExceptions: true, headers: headers}), status = response.getResponseCode();
    if (status === 200) return {json: JSON.parse(response.getContentText('UTF-8')), status: status};
    if (status === 404) return {status: status};
    if (status === 401 || status === 403) return {status: status, note: label + ': acesso negado (confira o token).'};
    if (status === 429) return {status: status, note: label + ': cota gratuita esgotada hoje.', transient: true};
    return {status: status, note: label + ': HTTP ' + status + '.', transient: true};
  } catch (error) { return {note: label + ': ' + error.message, transient: true}; }
}

/**
 * Consulta em cascata. Cache de 6 h (limite do CacheService) para achados e para "não encontrado" definitivo;
 * falhas transitórias não entram no cache. Depois que o código é vinculado a um produto, a leitura passa a ser local.
 */
function lookupBarcodeInfo_(barcode) {
  var code = normalizeBarcode_(barcode);
  assert_(/^\d{8,14}$/.test(code), 'Código inválido para consulta.');
  var cache = CacheService.getScriptCache(), key = 'BCINFO2_' + code, cached = null;
  try { cached = JSON.parse(cache.get(key) || 'null'); } catch (error) {}
  if (cached) return cached;
  var errors = [], notes = [], tried = ['Bases abertas'], transient = false, answered = false;
  var open = lookupOpenSources_(code, errors), result = open.result;
  if (open.allFailed) transient = true; else answered = true;
  var settings = integrationSettings_();
  if (!result && settings.cosmosToken) {
    tried.push('Cosmos');
    var cosmos = fetchQuotaSource_('COSMOS', 'Cosmos', COSMOS_URL_ + code + '.json', {'X-Cosmos-Token': settings.cosmosToken, 'User-Agent': 'Cosmos-API-Request'});
    if (cosmos.json) result = cosmosProductFromJson_(cosmos.json);
    if (cosmos.note) notes.push(cosmos.note);
    if (cosmos.transient) transient = true; else answered = true;
  }
  if (!result && settings.upcEnabled) {
    tried.push('UPCitemdb');
    var upc = fetchQuotaSource_('UPCITEMDB', 'UPCitemdb', UPCITEMDB_URL_ + code, {'User-Agent': LOOKUP_USER_AGENT_, 'Accept': 'application/json'});
    if (upc.json) result = upcItemFromJson_(upc.json);
    if (upc.note) notes.push(upc.note);
    if (upc.transient) transient = true; else answered = true;
  }
  if (!result) {
    result = {found: false};
    if (!answered) result.error = 'Fontes indisponíveis: ' + (errors.concat(notes)[0] || 'sem resposta');
  }
  result.code = code; result.tried = tried; if (notes.length) result.notes = notes;
  if (result.found || !transient) try { cache.put(key, JSON.stringify(result), 21600); } catch (error) {}
  return result;
}
