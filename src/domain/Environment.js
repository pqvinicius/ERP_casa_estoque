/**
 * Ambiente (DEV | PROD) e feature flags.
 * - APP_ENV fica em Script Properties (cada projeto Apps Script tem o seu): a cópia de testes usa DEV, a real PROD.
 *   Em DEV o app mostra um selo "DEV" e as rotinas destrutivas de teste não pedem cautela extra.
 * - Flags ficam em CONFIG (FEATURE_FLAGS em Config.gs); desligar uma flag não exige nova implantação.
 */
var APP_ENVIRONMENTS_ = ['DEV', 'PROD'];

function appEnvironment_() {
  var value = '';
  try { value = upper_(PropertiesService.getScriptProperties().getProperty('APP_ENV')); } catch (error) {}
  return APP_ENVIRONMENTS_.indexOf(value) >= 0 ? value : 'PROD';
}

/**
 * No editor do Apps Script, o botão "Executar" não passa argumentos: use setEnvironmentProd() (planilha real)
 * ou setEnvironmentDev() (cópia de testes). setEnvironment('DEV'|'PROD') serve para chamadas com argumento.
 */
function setEnvironmentProd() { return setEnvironment('PROD'); }
function setEnvironmentDev() { return setEnvironment('DEV'); }

function setEnvironment(env) {
  assert_(text_(env), 'Nenhum ambiente informado. No editor, execute setEnvironmentProd (planilha real) ou setEnvironmentDev (cópia de testes).');
  env = upper_(env);
  assert_(APP_ENVIRONMENTS_.indexOf(env) >= 0, 'Ambiente inválido: ' + env + '. Use DEV ou PROD.');
  PropertiesService.getScriptProperties().setProperty('APP_ENV', env);
  console.log('APP_ENV = ' + env + ' (planilha ' + spreadsheet_().getName() + ')');
  return {env: env, spreadsheet: spreadsheet_().getName()};
}

/** true quando a flag está ligada (default de FEATURE_FLAGS se a chave ainda não existir em CONFIG). */
function featureEnabled_(name) {
  var key = name.indexOf('FF_') === 0 ? name : 'FF_' + name, config = configMap_();
  if (!Object.prototype.hasOwnProperty.call(FEATURE_FLAGS, key)) return false;
  return key in config ? truthy_(config[key]) : FEATURE_FLAGS[key].default;
}

function publicFeatureFlags_() {
  return Object.keys(FEATURE_FLAGS).map(function (key) { return {key: key, label: FEATURE_FLAGS[key].label, description: FEATURE_FLAGS[key].description, enabled: featureEnabled_(key)}; });
}
