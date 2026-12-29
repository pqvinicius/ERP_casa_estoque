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

/**
 * Aprende códigos GTIN de itens importados e confirmados na revisão (NFC-e traz o código de cada item).
 * Nunca "rouba" um código ativo de outro produto: conflitos são apenas contados. Chamar dentro do lock.
 * records: PRODUTO_BARCODES já lidos; uow: unidade de trabalho da confirmação.
 */
function learnImportBarcodes_(items, records, uow) {
  var learned = [], conflicts = 0, seen = {};
  items.forEach(function (item) {
    var code = normalizeBarcode_(item.barcode), productId = String(item.produto_id || '');
    if (!code || !productId || seen[code] || !/^\d{8,14}$/.test(code) || !isValidGs1_(code)) return;
    seen[code] = true;
    var active = records.filter(function (record) { return truthy_(record.ativo) && normalizeBarcode_(record.barcode) === code; })[0];
    if (active) { if (String(active.produto_id) !== productId) conflicts++; return; }
    var inactive = records.filter(function (record) { return String(record.produto_id) === productId && normalizeBarcode_(record.barcode) === code; })[0];
    if (inactive && inactive._row) { inactive.ativo = true; inactive.atualizado_em = now_(); uow.update(TABLES.BARCODES, inactive); learned.push(inactive); return; }
    var record = {barcode_id: uid_('BAR'), produto_id: productId, barcode: code, barcode_type: inferBarcodeType_(code), ativo: true, criado_em: now_(), atualizado_em: now_()};
    records.push(record); learned.push(record);
  });
  uow.append(TABLES.BARCODES, learned.filter(function (record) { return !record._row; }));
  return {barcodes: learned.map(publicBarcode_), conflicts: conflicts};
}
