var APP = Object.freeze({
  NAME: 'Casa — Estoque e Compras',
  VERSION: '4.4.0',
  SCHEMA_VERSION: '16',
  LOCK_TIMEOUT_MS: 20000,
  FAST_LOCK_TIMEOUT_MS: 10000,
  TIME_ZONE: 'America/Sao_Paulo'
});

var DEBUG_PERFORMANCE = false; // padrão; o valor efetivo vem de CONFIG.DEBUG_PERFORMANCE

var TABLES = Object.freeze({
  PRODUCTS: 'PRODUTOS', CATEGORIES: 'CATEGORIAS', LIST: 'LISTA_COMPRAS',
  PURCHASES: 'COMPRAS', SESSIONS: 'SESSOES_COMPRA', MOVEMENTS: 'MOVIMENTACOES',
  MARKETS: 'MERCADOS', CONFIG: 'CONFIG', ALIASES: 'ALIASES_PRODUTOS', IMPORTS: 'IMPORTACOES',
  BARCODES: 'PRODUTO_BARCODES', WASTE: 'DESCARTES', BASKETS: 'CESTAS', PRODUCT_STATS: 'PRODUCT_STATS', MONTHLY_STATS: 'MONTHLY_STATS', CATEGORY_STATS: 'CATEGORY_STATS', MARKET_STATS: 'MARKET_STATS'
});

var SCHEMAS = Object.freeze({
  PRODUTOS: ['produto_id','produto','categoria_id','estoque_atual','estoque_minimo','estoque_ideal','favorito','ativo','lista_auto','ultima_compra','ultimo_preco','preco_medio','unidade_padrao','observacao','recorrente','intervalo_dias','barcode','barcode_type','marca','descricao_embalagem','criado_em','atualizado_em','unidade_comparacao','conteudo_padrao','ultimo_preco_unidade','local_estoque','versao','tipo_estoque','unidade_estoque','unidade_compra','fator_conversao','passo_estoque','decimais_estoque'],
  CATEGORIAS: ['categoria_id','categoria','icone','ordem','ativo','orcamento_mensal'],
  LISTA_COMPRAS: ['lista_id','produto_id','quantidade','origem','status','data_adicao','prioridade','observacao','motivos'],
  COMPRAS: ['compra_id','sessao_compra_id','data_compra','mercado_id','mercado_nome','produto_id','quantidade','preco_unitario','valor_total','preco_anterior','variacao_preco_pct','observacao','conteudo_embalagem','unidade_comparacao','preco_por_unidade','quantidade_estoque','unidade_estoque'],
  SESSOES_COMPRA: ['sessao_compra_id','data_inicio','data_fim','mercado_id','mercado_nome','orcamento','valor_total','total_itens','status'],
  MOVIMENTACOES: ['movimentacao_id','data_hora','produto_id','tipo','quantidade','estoque_antes','estoque_depois','origem','referencia_id','observacao','natureza'],
  MERCADOS: ['mercado_id','mercado','ativo','favorito','observacao','criado_em','atualizado_em'],
  CONFIG: ['chave','valor','descricao'],
  ALIASES_PRODUTOS: ['alias_id','produto_id','texto_original','texto_normalizado','origem','confidence','vezes_utilizado','criado_em','atualizado_em','mercado_key'],
  IMPORTACOES: ['importacao_id','tipo','status','data_inicio','data_fim','estabelecimento','cnpj','texto_raw','itens_detectados','itens_associados','sessao_compra_id','erro','criado_em','origem','chave_acesso','resumo_json'],
  PRODUTO_BARCODES: ['barcode_id','produto_id','barcode','barcode_type','ativo','criado_em','atualizado_em'],
  DESCARTES: ['descarte_id','data_hora','produto_id','quantidade','motivo','observacao','valor_estimado','movimentacao_id'],
  CESTAS: ['cesta_id','nome','icone','itens_json','ativo','criado_em','atualizado_em'],
  // Abas DERIVADAS (Stats.gs): reconstruídas a partir de COMPRAS/SESSOES_COMPRA; nunca editar à mão.
  PRODUCT_STATS: ['produto_id','purchase_count','total_quantity','last_purchase','last_price','previous_price','price_change_pct','avg_price','median_price','p25_price','p75_price','min_price','max_price','comparison_unit','last_unit_price','reference_price','median_unit_price','median_unit_price_3m','median_unit_price_12m','p25_unit_price','p75_unit_price','min_unit_price_3m','observations_6m','price_band','avg_interval_days','median_interval_days','median_quantity','estimated_daily_consumption','updated_at'],
  MONTHLY_STATS: ['month','total_spent','purchase_count','items_count','avg_ticket','median_ticket','max_ticket','cumulative_by_day','waste_value','waste_count','updated_at'],
  CATEGORY_STATS: ['stat_id','month','categoria_id','categoria','total_spent','items_count','purchase_count','median_session_spent_12m','updated_at'],
  MARKET_STATS: ['stat_id','mercado_key','mercado_nome','produto_id','comparison_unit','observations_total','observations_6m','median_price_6m','median_paid_6m','last_price','last_date','updated_at']
});

/**
 * Metadados usados pela definição única de "linha real".
 * key: chave primária. flags: colunas booleanas que, isoladas, NÃO tornam uma linha significativa
 * (checkboxes antigos gravavam FALSE em ~1000 linhas vazias).
 */
var TABLE_META = Object.freeze({
  PRODUTOS: {key:'produto_id', flags:['favorito','ativo','lista_auto','recorrente']},
  CATEGORIAS: {key:'categoria_id', flags:['ativo']},
  LISTA_COMPRAS: {key:'lista_id', flags:[]},
  COMPRAS: {key:'compra_id', flags:[]},
  SESSOES_COMPRA: {key:'sessao_compra_id', flags:[]},
  MOVIMENTACOES: {key:'movimentacao_id', flags:[]},
  MERCADOS: {key:'mercado_id', flags:['ativo','favorito']},
  CONFIG: {key:'chave', flags:[]},
  ALIASES_PRODUTOS: {key:'alias_id', flags:[]},
  IMPORTACOES: {key:'importacao_id', flags:[]},
  PRODUTO_BARCODES: {key:'barcode_id', flags:['ativo']},
  DESCARTES: {key:'descarte_id', flags:[]}, CESTAS: {key:'cesta_id', flags:['ativo']},
  PRODUCT_STATS: {key:'produto_id', flags:[]}, MONTHLY_STATS: {key:'month', flags:[]},
  CATEGORY_STATS: {key:'stat_id', flags:[]}, MARKET_STATS: {key:'stat_id', flags:[]}
});

/** Abas opcionais de agregados que o reset total também limpa quando existem. */
var AGGREGATE_SHEETS = Object.freeze(['AGGREGATES','PRODUCT_STATS','MARKET_STATS','CATEGORY_STATS','MONTHLY_STATS','APP_LOGS']);

var LIST_ORIGIN = Object.freeze({MANUAL:'MANUAL',BASKET:'CESTA',LOW_STOCK:'ESTOQUE_BAIXO',RECURRENCE:'RECORRENCIA',FORECAST:'PREVISAO'});
/** Natureza da movimentação: separa comprado × consumido × descartado (analytics de consumo e desperdício). */
var MOVEMENT_NATURES = Object.freeze(['COMPRA','CONSUMO','PERDA','AJUSTE','CORRECAO']);
/** Locais físicos sugeridos (texto livre também é aceito). */
var STORAGE_LOCATIONS = Object.freeze(['Despensa','Geladeira','Freezer','Banheiro','Lavanderia','Quarto','Área de serviço','Outro']);
var WASTE_REASONS = Object.freeze(['Estragou','Venceu','Quebrou/derramou','Sobrou','Outro']);
var LIST_STATUS = Object.freeze({PENDING:'PENDENTE',PURCHASED:'COMPRADO',REMOVED:'REMOVIDO'});
var SESSION_STATUS = Object.freeze({OPEN:'ABERTA',FINISHED:'FINALIZADA',CANCELLED:'CANCELADA'});
var IMPORT_TYPES = Object.freeze(['BARCODE','OCR','NFCE','MANUAL','CUPOM_OCR','NFCE_QR']);
var IMPORT_STATUS = Object.freeze(['PROCESSANDO','REVISAO','IMPORTADO','CANCELADO','ERRO']);

var DEFAULT_CATEGORIES = Object.freeze([
  ['CAT001','Hortifruti','nutrition',1,true],['CAT002','Carnes','kebab_dining',2,true],
  ['CAT003','Laticínios','water_drop',3,true],['CAT004','Padaria','bakery_dining',4,true],
  ['CAT005','Mercearia','grocery',5,true],['CAT006','Bebidas','local_drink',6,true],
  ['CAT007','Congelados','ac_unit',7,true],['CAT008','Limpeza','cleaning_services',8,true],
  ['CAT009','Higiene pessoal','health_and_beauty',9,true],['CAT010','Pet','pets',10,true],
  ['CAT011','Farmácia','medication',11,true],['CAT012','Casa','home',12,true],
  ['CAT013','Outros','category',13,true]
]);

/**
 * Feature flags (CONFIG, editáveis em Configurações › Recursos). Permitem desligar um recurso sem nova implantação.
 * Fonte única dos defaults; o frontend usa feature(NOME) e o backend featureEnabled_(NOME).
 */
var FEATURE_FLAGS = Object.freeze({
  FF_DRIVE_OCR: {default: true, label: 'OCR do Google Drive', description: 'Botão de OCR do Drive na foto do cupom'},
  FF_AI_OCR: {default: true, label: 'Leitura por IA', description: 'Botão "Ler com IA" (exige chave do Gemini)'},
  FF_PRICE_INTEL: {default: true, label: 'Inteligência de preço', description: 'Faixa de preço, medianas e comparação por mercado'},
  FF_CATEGORY_BUDGET: {default: true, label: 'Orçamento por categoria', description: 'Limites por categoria e projeção do mês'},
  FF_BASKET_COMPARE: {default: true, label: 'Comparar mercados', description: 'Estimativa da lista em cada mercado'},
  FF_CONSUMPTION: {default: true, label: 'Consumo e cobertura', description: 'Consumo aparente, cobertura e risco de faltar'},
  FF_HOME_INSIGHTS: {default: true, label: 'Home inteligente', description: 'Até 5 avisos do que precisa de atenção hoje'},
  FF_UNDO: {default: true, label: 'Desfazer', description: 'Botão Desfazer após ajustes de estoque e remoções'},
  FF_LOCAL_CACHE: {default: true, label: 'Abrir com dados locais', description: 'Mostra os dados salvos no aparelho enquanto sincroniza'},
  FF_OUTBOX: {default: true, label: 'Fila offline', description: 'Guarda ajustes de estoque feitos sem conexão e envia depois'}
});

/** Fonte única das configurações padrão. */
function getDefaultConfig_() {
  var defaults = {
    ORCAMENTO_MENSAL:1500,LISTA_AUTOMATICA:true,MERCADO_PADRAO:'',PROXIMA_COMPRA:'',
    MOSTRAR_PRECOS:true,MODO_DEMO:false,PREVISAO_ATIVA:false,DEBUG_PERFORMANCE:false,
    APP_VERSION:APP.VERSION,SCHEMA_VERSION:APP.SCHEMA_VERSION,BACKUP_FOLDER_ID:''
  };
  Object.keys(FEATURE_FLAGS).forEach(function (key) { defaults[key] = FEATURE_FLAGS[key].default; });
  return defaults;
}

/** Chaves que o usuário edita pela interface e que "Redefinir predefinições" restaura. */
var PREFERENCE_KEYS = Object.freeze(['ORCAMENTO_MENSAL','LISTA_AUTOMATICA','MERCADO_PADRAO','PROXIMA_COMPRA','MOSTRAR_PRECOS','PREVISAO_ATIVA','DEBUG_PERFORMANCE'].concat(Object.keys(FEATURE_FLAGS)));
/** Chaves de sistema preservadas pelo reset total. */
var VERSION_KEYS = Object.freeze(['APP_VERSION','SCHEMA_VERSION']);

var CONFIG_RULES = Object.freeze(Object.assign({
  ORCAMENTO_MENSAL:'number',LISTA_AUTOMATICA:'boolean',MERCADO_PADRAO:'string',PROXIMA_COMPRA:'date',
  MOSTRAR_PRECOS:'boolean',MODO_DEMO:'boolean',PREVISAO_ATIVA:'boolean',DEBUG_PERFORMANCE:'boolean',
  APP_VERSION:'string',SCHEMA_VERSION:'string',BACKUP_FOLDER_ID:'string'
}, flagRules_()));
var PUBLIC_CONFIG_KEYS = Object.freeze(['ORCAMENTO_MENSAL','LISTA_AUTOMATICA','MERCADO_PADRAO','PROXIMA_COMPRA','MOSTRAR_PRECOS','PREVISAO_ATIVA','DEBUG_PERFORMANCE'].concat(Object.keys(FEATURE_FLAGS)));
function flagRules_() { var rules = {}; Object.keys(FEATURE_FLAGS).forEach(function (key) { rules[key] = 'boolean'; }); return rules; }
function flagDescriptions_() { var out = {}; Object.keys(FEATURE_FLAGS).forEach(function (key) { out[key] = 'Recurso: ' + FEATURE_FLAGS[key].description; }); return out; }

var CONFIG_DESCRIPTIONS = Object.freeze(Object.assign({
  ORCAMENTO_MENSAL:'Orçamento mensal de supermercado',LISTA_AUTOMATICA:'Adicionar produtos quando o estoque atingir o mínimo',
  MERCADO_PADRAO:'ID do mercado padrão',PROXIMA_COMPRA:'Data planejada para a próxima compra',MOSTRAR_PRECOS:'Exibir preços e valores no aplicativo',
  MODO_DEMO:'Identifica dados de demonstração',PREVISAO_ATIVA:'Ativar sugestões preditivas com histórico suficiente',
  DEBUG_PERFORMANCE:'Registrar duração das operações no log',APP_VERSION:'Versão atual da aplicação',
  SCHEMA_VERSION:'Versão atual do schema das abas',BACKUP_FOLDER_ID:'Pasta opcional para cópias de segurança'
}, flagDescriptions_()));

function defaultConfigRows_() {
  var defaults=getDefaultConfig_();
  return Object.keys(defaults).map(function(key){return [key,defaults[key],CONFIG_DESCRIPTIONS[key]||''];});
}

var DEFAULT_CONFIG = Object.freeze(defaultConfigRows_());
