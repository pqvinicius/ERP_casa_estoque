/**
 * Integrações externas OPCIONAIS e gratuitas, usadas somente como fallback.
 * Segredos (token do Cosmos, chave do Gemini) ficam em Script Properties: nunca na planilha, nunca no frontend.
 * O frontend recebe apenas o status (configurado?, uso do dia, limite).
 * Cotas diárias são contadas aqui para parar ANTES do limite gratuito de cada serviço.
 */

var INTEGRATION_PROPS_ = Object.freeze({
  COSMOS_TOKEN: 'INT_COSMOS_TOKEN', UPCITEMDB_ENABLED: 'INT_UPCITEMDB_ENABLED',
  GEMINI_KEY: 'INT_GEMINI_KEY', GEMINI_ENABLED: 'INT_GEMINI_ENABLED', GEMINI_MODEL: 'INT_GEMINI_MODEL'
});
/** Limites próprios, abaixo dos gratuitos: Cosmos 25/dia (429 relatado a partir de ~24), UPCitemdb 100/dia, Gemini varia por conta. */
var INTEGRATION_LIMITS_ = Object.freeze({COSMOS: 23, UPCITEMDB: 90, GEMINI: 40});
var GEMINI_DEFAULT_MODEL_ = 'gemini-flash-lite-latest';
var QUOTA_PREFIX_ = 'INT_QUOTA_';

function integrationProps_() { return PropertiesService.getScriptProperties(); }

function integrationSettings_() {
  var all = {};
  try { all = integrationProps_().getProperties() || {}; } catch (error) { all = {}; }
  return {
    cosmosToken: text_(all[INTEGRATION_PROPS_.COSMOS_TOKEN]),
    upcEnabled: all[INTEGRATION_PROPS_.UPCITEMDB_ENABLED] !== 'false',
    geminiKey: text_(all[INTEGRATION_PROPS_.GEMINI_KEY]),
    geminiEnabled: all[INTEGRATION_PROPS_.GEMINI_ENABLED] === 'true',
    geminiModel: text_(all[INTEGRATION_PROPS_.GEMINI_MODEL]) || GEMINI_DEFAULT_MODEL_,
    quotas: all
  };
}

function quotaKey_(name) { return QUOTA_PREFIX_ + name + '_' + Utilities.formatDate(now_(), APP.TIME_ZONE, 'yyyy-MM-dd'); }

function quotaUsed_(name, all) {
  var value = all ? all[quotaKey_(name)] : integrationProps_().getProperty(quotaKey_(name));
  return Math.max(0, integer_(value, 0));
}

/** Reserva 1 unidade da cota do dia. Retorna false quando o limite próprio foi atingido (nenhuma chamada deve ser feita). */
function consumeQuota_(name) {
  var props = integrationProps_(), key = quotaKey_(name), used = Math.max(0, integer_(props.getProperty(key), 0));
  if (used >= INTEGRATION_LIMITS_[name]) return false;
  props.setProperty(key, String(used + 1));
  if (!used) cleanupOldQuotas_(props, key);
  return true;
}

/** Na primeira chamada do dia, remove os contadores de dias anteriores. */
function cleanupOldQuotas_(props, currentKey) {
  try {
    var all = props.getProperties() || {};
    Object.keys(all).forEach(function (key) {
      if (key.indexOf(QUOTA_PREFIX_) === 0 && key !== currentKey && key.slice(-10) !== currentKey.slice(-10)) props.deleteProperty(key);
    });
  } catch (error) { console.warn('Limpeza de cotas: ' + error.message); }
}

/** Status público: nunca inclui token ou chave. */
function integrationStatus_() {
  var settings = integrationSettings_(), all = settings.quotas;
  return {
    cosmos: {configured: !!settings.cosmosToken, used: quotaUsed_('COSMOS', all), limit: INTEGRATION_LIMITS_.COSMOS},
    upcitemdb: {enabled: settings.upcEnabled, used: quotaUsed_('UPCITEMDB', all), limit: INTEGRATION_LIMITS_.UPCITEMDB},
    gemini: {configured: !!settings.geminiKey, enabled: settings.geminiEnabled && !!settings.geminiKey, model: settings.geminiModel, used: quotaUsed_('GEMINI', all), limit: INTEGRATION_LIMITS_.GEMINI},
    drive_ocr: {available: true}
  };
}

/**
 * payload: {cosmos_token?, clear_cosmos?, upcitemdb_enabled?, gemini_key?, clear_gemini?, gemini_enabled?, gemini_model?}
 * Campo de segredo vazio = manter o valor atual.
 */
function saveIntegrationSettings_(payload) {
  payload = payload || {};
  var props = integrationProps_(), current = integrationSettings_(), token = text_(payload.cosmos_token), key = text_(payload.gemini_key), model = text_(payload.gemini_model);
  var clearCosmos = truthy_(payload.clear_cosmos), clearGemini = truthy_(payload.clear_gemini);
  var enableGemini = payload.gemini_enabled == null ? null : truthy_(payload.gemini_enabled) && !clearGemini;
  // Valida TUDO antes de gravar qualquer coisa (sem gravação parcial).
  if (token) assert_(/^[A-Za-z0-9_\-.]{8,200}$/.test(token), 'Token do Cosmos inválido.');
  if (key) assert_(/^[A-Za-z0-9_\-]{20,200}$/.test(key), 'Chave do Gemini inválida.');
  if (model) assert_(/^[a-z0-9][a-z0-9.\-]{2,60}$/.test(model), 'Nome de modelo inválido.');
  if (enableGemini) assert_(key || current.geminiKey, 'Informe a chave do Gemini antes de ativar a leitura por IA.');
  if (clearCosmos) props.deleteProperty(INTEGRATION_PROPS_.COSMOS_TOKEN); else if (token) props.setProperty(INTEGRATION_PROPS_.COSMOS_TOKEN, token);
  if (clearGemini) { props.deleteProperty(INTEGRATION_PROPS_.GEMINI_KEY); props.setProperty(INTEGRATION_PROPS_.GEMINI_ENABLED, 'false'); }
  else if (key) props.setProperty(INTEGRATION_PROPS_.GEMINI_KEY, key);
  if (payload.upcitemdb_enabled != null) props.setProperty(INTEGRATION_PROPS_.UPCITEMDB_ENABLED, truthy_(payload.upcitemdb_enabled) ? 'true' : 'false');
  if (model) props.setProperty(INTEGRATION_PROPS_.GEMINI_MODEL, model);
  if (enableGemini != null) props.setProperty(INTEGRATION_PROPS_.GEMINI_ENABLED, enableGemini ? 'true' : 'false');
  return integrationStatus_();
}
