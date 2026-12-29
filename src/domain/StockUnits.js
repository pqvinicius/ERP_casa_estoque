/**
 * Unidade de estoque (v4.4): separa COMO COMPRA, COMO CONTROLA O ESTOQUE e COMO CONVERTE.
 *
 *   tipo_estoque   compra (unidade_compra)   estoque (unidade_estoque)   conversão (fator_conversao)
 *   UNIDADE        1 unidade                 1 unidade                   direta (fator 1)        — detergente, shampoo
 *   CONTAGEM       bandeja / pacote          ovo / rolo                  EXATA: 1 bandeja = 30   — ovos, papel, cápsulas
 *   ESTIMADA       kg                        unidade                     APROXIMADA: 1 kg ≈ 6     — maçã, cebola, tomate
 *   MEDIDA         kg / L                    kg / L                      direta (fator 1), decimal — carne, queijo, granel
 *
 * A conversão é derivada do tipo (não é gravada à parte: evita combinações inválidas).
 * Mínimo, ideal, estoque, consumo e descarte ficam em UNIDADE DE ESTOQUE; lista e compras em UNIDADE DE COMPRA.
 * Mesma regra de Scripts_StockUnits.html no frontend.
 */
var STOCK_TYPES = Object.freeze(['UNIDADE', 'CONTAGEM', 'ESTIMADA', 'MEDIDA']);
var MEASURE_UNITS_ = Object.freeze(['kg', 'L']);

/** Quantidade genérica com até 3 casas (evita 0.1 + 0.2 = 0.30000000000000004). */
function qty_(value, fallback) { return Math.round(number_(value, fallback || 0) * 1000) / 1000; }

function stockProfile_(product) {
  product = product || {};
  var type = STOCK_TYPES.indexOf(upper_(product.tipo_estoque)) >= 0 ? upper_(product.tipo_estoque) : 'UNIDADE';
  var factor = number_(product.fator_conversao, 0);
  if (type === 'UNIDADE' || type === 'MEDIDA' || !(factor > 0)) factor = 1;
  var legacyUnit = text_(product.unidade_padrao) || 'unidade';
  var stockUnit = text_(product.unidade_estoque) || (type === 'MEDIDA' ? 'kg' : type === 'ESTIMADA' ? 'un' : legacyUnit);
  if (type === 'MEDIDA' && MEASURE_UNITS_.indexOf(stockUnit) < 0) stockUnit = 'kg';
  var buyUnit = type === 'ESTIMADA' ? 'kg' : type === 'MEDIDA' ? stockUnit : (text_(product.unidade_compra) || legacyUnit);
  var decimals = type === 'MEDIDA' ? Math.min(3, Math.max(0, integer_(product.decimais_estoque, 2))) : 0;
  var step = number_(product.passo_estoque, 0);
  if (!(step > 0)) step = type === 'MEDIDA' ? 0.1 : 1;
  if (type !== 'MEDIDA') step = Math.max(1, Math.round(step));
  return {tipo: type, unidade_estoque: stockUnit, unidade_compra: buyUnit, fator: factor, passo: step, decimais: decimals,
    conversao: type === 'CONTAGEM' ? 'EXATA' : type === 'ESTIMADA' ? 'APROXIMADA' : 'DIRETA', compra_fracionada: type === 'ESTIMADA' || type === 'MEDIDA'};
}

function roundStock_(profile, value) { var f = Math.pow(10, profile.decimais); return Math.max(0, Math.round(number_(value, 0) * f) / f); }

/** Quantidade comprada (unidade de compra) → quantidade de estoque. ESTIMADA arredonda para unidade inteira. */
function toStockQuantity_(product, purchased) {
  var profile = stockProfile_(product);
  return roundStock_(profile, qty_(purchased) * profile.fator);
}

/** Necessidade em unidade de estoque → quanto comprar (unidade de compra). Embalagem: arredonda para cima; kg/L: décimos para cima. */
function toPurchaseQuantity_(product, stockNeeded) {
  var profile = stockProfile_(product), need = qty_(stockNeeded);
  if (!(need > 0)) return 0;
  if (!profile.compra_fracionada) return Math.max(1, Math.ceil(need / profile.fator - 1e-9));
  return Math.max(0.1, Math.ceil(need / profile.fator * 10 - 1e-9) / 10);
}

/** Preço de 1 unidade de estoque (para estimar perdas): último preço pago ÷ fator. */
function stockUnitPrice_(product) { var profile = stockProfile_(product); return number_(product.ultimo_preco, 0) / profile.fator; }

/**
 * Valida o perfil vindo do formulário. Para CONTAGEM e ESTIMADA o fator é obrigatório; MEDIDA aceita kg ou L.
 * Devolve os campos a gravar em PRODUTOS.
 */
function normalizeStockProfile_(payload) {
  payload = payload || {};
  var type = upper_(payload.tipo_estoque) || 'UNIDADE';
  assert_(STOCK_TYPES.indexOf(type) >= 0, 'Tipo de estoque inválido.');
  var factor = number_(payload.fator_conversao, 0), step = number_(payload.passo_estoque, 0), stockUnit = text_(payload.unidade_estoque).slice(0, 20), buyUnit = text_(payload.unidade_compra).slice(0, 20);
  if (type === 'CONTAGEM') {
    assert_(factor >= 1 && factor <= 100000 && Math.round(factor) === factor, 'Informe quantas unidades vêm na embalagem (número inteiro, ex.: 30 ovos).');
    assert_(stockUnit, 'Informe o nome da unidade de estoque (ex.: ovo, rolo, cápsula).');
    assert_(buyUnit, 'Informe a embalagem de compra (ex.: bandeja, pacote, caixa).');
  }
  if (type === 'ESTIMADA') { assert_(factor > 0 && factor <= 1000, 'Informe quantas unidades há, aproximadamente, em 1 kg (ex.: 6 maçãs).'); stockUnit = stockUnit || 'un'; buyUnit = 'kg'; }
  if (type === 'MEDIDA') { stockUnit = MEASURE_UNITS_.indexOf(stockUnit) >= 0 ? stockUnit : 'kg'; buyUnit = stockUnit; factor = 1; }
  if (type === 'UNIDADE') { factor = 1; stockUnit = ''; buyUnit = ''; }
  assert_(!(step < 0) && step <= 1000, 'Passo inválido.');
  var profile = stockProfile_({tipo_estoque: type, fator_conversao: factor, passo_estoque: step, unidade_estoque: stockUnit, unidade_compra: buyUnit, decimais_estoque: payload.decimais_estoque});
  return {tipo_estoque: type, unidade_estoque: stockUnit, unidade_compra: buyUnit, fator_conversao: type === 'UNIDADE' ? '' : profile.fator, passo_estoque: profile.passo, decimais_estoque: profile.decimais, _profile: profile};
}

/**
 * Comparação de preço automática a partir do perfil, quando o usuário não definiu embalagem de comparação:
 * CONTAGEM → R$/un com conteúdo = fator (R$ 0,80/ovo); ESTIMADA/MEDIDA → R$/kg ou R$/L (compra já é por kg/L).
 */
function autoComparisonFromProfile_(profile) {
  if (profile.tipo === 'CONTAGEM') return {unit: 'un', amount: profile.fator};
  if (profile.tipo === 'ESTIMADA') return {unit: 'kg', amount: 1};
  if (profile.tipo === 'MEDIDA') return {unit: profile.unidade_estoque, amount: 1};
  return null;
}

/** Campos públicos do perfil para o frontend. */
function publicStockProfile_(product) {
  var profile = stockProfile_(product);
  return {tipo_estoque: profile.tipo, unidade_estoque: profile.unidade_estoque, unidade_compra: profile.unidade_compra, fator_conversao: profile.fator, passo_estoque: profile.passo, decimais_estoque: profile.decimais, conversao: profile.conversao};
}
