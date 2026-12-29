/**
 * Preço por unidade de comparação (R$/kg, R$/L, R$/un) para benchmarking entre embalagens diferentes.
 * Unidades base: 'kg' (massa), 'L' (volume), 'un' (contagem: rolos, unidades, pacotes internos).
 * O algoritmo de parsePackageSize_ é o mesmo de parsePackageSize() no frontend (Scripts_ImportCore).
 */
var COMPARISON_UNITS = Object.freeze(['kg', 'L', 'un']);

/** Converte quantidade + unidade digitada (g, kg, ml, L, un) para a unidade base. */
function toBaseUnit_(amount, unit) {
  amount = number_(amount, 0); unit = text_(unit).toLowerCase();
  if (!(amount > 0)) return null;
  if (unit === 'g' || unit === 'gr') return {amount: amount / 1000, unit: 'kg'};
  if (unit === 'mg') return {amount: amount / 1000000, unit: 'kg'};
  if (unit === 'kg') return {amount: amount, unit: 'kg'};
  if (unit === 'ml') return {amount: amount / 1000, unit: 'L'};
  if (unit === 'l' || unit === 'lt') return {amount: amount, unit: 'L'};
  if (unit === 'un') return {amount: amount, unit: 'un'};
  return null;
}

/**
 * Lê o conteúdo da embalagem em textos como "ARROZ 5KG", "CAFE 500G", "LEITE 1L", "6X1L",
 * "PAPEL 12 ROLOS", "C/12", "L12P11". Devolve {amount, unit} na unidade base ou null.
 */
function parsePackageSize_(text) {
  var value = normalizeName_(text).replace(/,/g, '.');
  if (!value) return null;
  var multi = value.match(/(\d+)\s*x\s*(\d+(?:\.\d+)?)\s*(kg|gr|g|mg|ml|lt|l)\b/);
  if (multi) { var inner = toBaseUnit_(multi[2], multi[3]); if (inner) return {amount: Math.round(inner.amount * Number(multi[1]) * 10000) / 10000, unit: inner.unit}; }
  var measure = value.match(/(\d+(?:\.\d+)?)\s*(kg|gr|g|mg|ml|lt|l)\b/);
  if (measure) return toBaseUnit_(measure[1], measure[2]);
  var count = value.match(/\bl\s*(\d+)\s*p\s*\d+\b/) || value.match(/\b(\d+)\s*(?:un|und|unid|unidades|rolos?|rl|folhas|sachês?|saches?|cápsulas|capsulas|caps)\b/) || value.match(/\bc\s*\/\s*(\d+)\b/) || value.match(/\b(?:cx|pct|pc|fd|leve)\s*(\d+)\b/);
  if (count && Number(count[1]) > 0) return {amount: Number(count[1]), unit: 'un'};
  return null;
}

/** Valida unidade/conteúdo padrão do produto. Campos vazios = produto sem comparação por unidade. */
function normalizeProductUnit_(unit, amount) {
  unit = text_(unit); amount = number_(amount, 0);
  if (!unit && !(amount > 0)) return {unit: '', amount: ''};
  assert_(COMPARISON_UNITS.indexOf(unit) >= 0, 'Unidade de comparação inválida: use kg, L ou un.');
  assert_(amount > 0 && amount < 100000, 'Informe o conteúdo da embalagem (maior que zero).');
  return {unit: unit, amount: Math.round(amount * 10000) / 10000};
}

/** R$ por unidade base; null quando não há conteúdo conhecido. */
function unitPrice_(total, quantity, content) {
  total = number_(total, 0); quantity = number_(quantity, 0); content = number_(content, 0);
  if (!(total > 0) || !(quantity > 0) || !(content > 0)) return null;
  return Math.round(total / (quantity * content) * 100) / 100;
}

/**
 * Preço por unidade de uma compra: usa o conteúdo gravado na compra; em compras antigas (sem conteúdo)
 * estima com a embalagem padrão atual do produto e marca como estimado.
 */
function purchaseUnitPrice_(purchase, product) {
  var unit = text_(purchase.unidade_comparacao) || text_(product && product.unidade_comparacao);
  if (!unit) return null;
  var stored = number_(purchase.preco_por_unidade, 0);
  if (stored > 0 && text_(purchase.unidade_comparacao)) return {value: stored, unit: unit, content: number_(purchase.conteudo_embalagem, 0), estimated: false};
  var content = number_(product && product.conteudo_padrao, 0), value = unitPrice_(purchase.valor_total || number_(purchase.preco_unitario) * number_(purchase.quantidade), purchase.quantidade, content);
  return value == null ? null : {value: value, unit: unit, content: content, estimated: true};
}
