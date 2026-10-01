var APP = Object.freeze({
  NAME: 'Casa — Estoque e Compras',
  VERSION: '3.2.9',
  SCHEMA_VERSION: '8',
  LOCK_TIMEOUT_MS: 20000,
  FAST_LOCK_TIMEOUT_MS: 10000,
  TIME_ZONE: 'America/Sao_Paulo'
});

var DEBUG_PERFORMANCE = getDefaultConfig_().DEBUG_PERFORMANCE;

var TABLES = Object.freeze({
  PRODUCTS: 'PRODUTOS', CATEGORIES: 'CATEGORIAS', LIST: 'LISTA_COMPRAS',
  PURCHASES: 'COMPRAS', SESSIONS: 'SESSOES_COMPRA', MOVEMENTS: 'MOVIMENTACOES',
  MARKETS: 'MERCADOS', CONFIG: 'CONFIG', ALIASES: 'ALIASES_PRODUTOS', IMPORTS: 'IMPORTACOES',
  BARCODES: 'PRODUTO_BARCODES'
});

var SCHEMAS = Object.freeze({
  PRODUTOS: ['produto_id','produto','categoria_id','estoque_atual','estoque_minimo','estoque_ideal','favorito','ativo','lista_auto','ultima_compra','ultimo_preco','preco_medio','unidade_padrao','observacao','recorrente','intervalo_dias','barcode','barcode_type','marca','descricao_embalagem','criado_em','atualizado_em','unidade_comparacao','conteudo_padrao','ultimo_preco_unidade'],
  CATEGORIAS: ['categoria_id','categoria','icone','ordem','ativo'],
  LISTA_COMPRAS: ['lista_id','produto_id','quantidade','origem','status','data_adicao','prioridade','observacao'],
  COMPRAS: ['compra_id','sessao_compra_id','data_compra','mercado_id','mercado_nome','produto_id','quantidade','preco_unitario','valor_total','preco_anterior','variacao_preco_pct','observacao','conteudo_embalagem','unidade_comparacao','preco_por_unidade'],
  SESSOES_COMPRA: ['sessao_compra_id','data_inicio','data_fim','mercado_id','mercado_nome','orcamento','valor_total','total_itens','status'],
  MOVIMENTACOES: ['movimentacao_id','data_hora','produto_id','tipo','quantidade','estoque_antes','estoque_depois','origem','referencia_id','observacao'],
  MERCADOS: ['mercado_id','mercado','ativo','favorito','observacao','criado_em','atualizado_em'],
  CONFIG: ['chave','valor','descricao'],
  ALIASES_PRODUTOS: ['alias_id','produto_id','texto_original','texto_normalizado','origem','confidence','vezes_utilizado','criado_em','atualizado_em'],
  IMPORTACOES: ['importacao_id','tipo','status','data_inicio','data_fim','estabelecimento','cnpj','texto_raw','itens_detectados','itens_associados','sessao_compra_id','erro','criado_em','origem','chave_acesso'],
  PRODUTO_BARCODES: ['barcode_id','produto_id','barcode','barcode_type','ativo','criado_em','atualizado_em']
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
  PRODUTO_BARCODES: {key:'barcode_id', flags:['ativo']}
});

/** Abas opcionais de agregados que o reset total também limpa quando existem. */
var AGGREGATE_SHEETS = Object.freeze(['AGGREGATES','PRODUCT_STATS','MARKET_STATS','CATEGORY_STATS','MONTHLY_STATS','APP_LOGS']);

var LIST_ORIGIN = Object.freeze({MANUAL:'MANUAL',LOW_STOCK:'ESTOQUE_BAIXO',RECURRENCE:'RECORRENCIA',FORECAST:'PREVISAO'});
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

/** Fonte única das configurações padrão. */
function getDefaultConfig_() {
  return {
    ORCAMENTO_MENSAL:1500,LISTA_AUTOMATICA:true,MERCADO_PADRAO:'',PROXIMA_COMPRA:'',
    MOSTRAR_PRECOS:true,MODO_DEMO:false,PREVISAO_ATIVA:false,DEBUG_PERFORMANCE:false,
    APP_VERSION:APP.VERSION,SCHEMA_VERSION:APP.SCHEMA_VERSION,BACKUP_FOLDER_ID:''
  };
}

/** Chaves que o usuário edita pela interface e que "Redefinir predefinições" restaura. */
var PREFERENCE_KEYS = Object.freeze(['ORCAMENTO_MENSAL','LISTA_AUTOMATICA','MERCADO_PADRAO','PROXIMA_COMPRA','MOSTRAR_PRECOS','PREVISAO_ATIVA','DEBUG_PERFORMANCE']);
/** Chaves de sistema preservadas pelo reset total. */
var VERSION_KEYS = Object.freeze(['APP_VERSION','SCHEMA_VERSION']);

var CONFIG_RULES = Object.freeze({
  ORCAMENTO_MENSAL:'number',LISTA_AUTOMATICA:'boolean',MERCADO_PADRAO:'string',PROXIMA_COMPRA:'date',
  MOSTRAR_PRECOS:'boolean',MODO_DEMO:'boolean',PREVISAO_ATIVA:'boolean',DEBUG_PERFORMANCE:'boolean',
  APP_VERSION:'string',SCHEMA_VERSION:'string',BACKUP_FOLDER_ID:'string'
});
var PUBLIC_CONFIG_KEYS = Object.freeze(['ORCAMENTO_MENSAL','LISTA_AUTOMATICA','MERCADO_PADRAO','PROXIMA_COMPRA','MOSTRAR_PRECOS','PREVISAO_ATIVA','DEBUG_PERFORMANCE']);

var CONFIG_DESCRIPTIONS = Object.freeze({
  ORCAMENTO_MENSAL:'Orçamento mensal de supermercado',LISTA_AUTOMATICA:'Adicionar produtos quando o estoque atingir o mínimo',
  MERCADO_PADRAO:'ID do mercado padrão',PROXIMA_COMPRA:'Data planejada para a próxima compra',MOSTRAR_PRECOS:'Exibir preços e valores no aplicativo',
  MODO_DEMO:'Identifica dados de demonstração',PREVISAO_ATIVA:'Ativar sugestões preditivas com histórico suficiente',
  DEBUG_PERFORMANCE:'Registrar duração das operações no log',APP_VERSION:'Versão atual da aplicação',
  SCHEMA_VERSION:'Versão atual do schema das abas',BACKUP_FOLDER_ID:'Pasta opcional para cópias de segurança'
});

function defaultConfigRows_() {
  var defaults=getDefaultConfig_();
  return Object.keys(defaults).map(function(key){return [key,defaults[key],CONFIG_DESCRIPTIONS[key]||''];});
}

var DEFAULT_CONFIG = Object.freeze(defaultConfigRows_());
