/**
 * Benchmark de CUSTO (não de tempo): conta chamadas ao serviço Spreadsheet e células lidas por operação,
 * para o código atual e para uma versão anterior (diretório passado como argumento).
 * Tempo real só pode ser medido no Apps Script implantado (Configurações > Diagnóstico mostra P50/P95).
 * Uso: node dev/benchmark.js [diretorio_versao_anterior]
 */
'use strict';
const path = require('path');
const {loadGas} = require('./load-gas');

function seed(c, legacy) {
  if (legacy) c.setupApp(); else { c.setupApp(); }
  const put = (table, objects) => {
    const sh = c.sheet_(table), headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const rows = objects.map(o => headers.map(h => (o[h] == null ? '' : o[h])));
    sh.getRange(2, 1, rows.length, headers.length).setValues(rows);
  };
  const products = Array.from({length: 40}, (_, i) => ({produto_id: 'PRD_' + i, produto: 'Produto ' + i, categoria_id: 'CAT00' + (1 + (i % 9)), estoque_atual: 5, estoque_minimo: 1, estoque_ideal: 6, favorito: i < 4, ativo: true, lista_auto: true, ultimo_preco: 9.9, criado_em: new Date()}));
  put('PRODUTOS', products);
  put('MOVIMENTACOES', Array.from({length: 400}, (_, i) => ({movimentacao_id: 'MOV_' + i, data_hora: new Date(), produto_id: 'PRD_' + (i % 40), tipo: 'ENTRADA', quantidade: 1, estoque_antes: 4, estoque_depois: 5, origem: 'AJUSTE_APP'})));
  put('SESSOES_COMPRA', Array.from({length: 30}, (_, i) => ({sessao_compra_id: 'SES_' + i, data_inicio: new Date(), data_fim: new Date(), mercado_id: '', mercado_nome: 'M', orcamento: 0, valor_total: 50, total_itens: 3, status: 'FINALIZADA'})));
  put('COMPRAS', Array.from({length: 90}, (_, i) => ({compra_id: 'CMP_' + i, sessao_compra_id: 'SES_' + (i % 30), data_compra: new Date(), produto_id: 'PRD_' + (i % 40), quantidade: 1, preco_unitario: 9.9, valor_total: 9.9})));
  put('LISTA_COMPRAS', Array.from({length: 60}, (_, i) => ({lista_id: 'LST_' + i, produto_id: 'PRD_' + (i % 40), quantidade: 1, origem: 'MANUAL', status: i < 55 ? 'COMPRADO' : 'PENDENTE', data_adicao: new Date(), prioridade: 'NORMAL'})));
  c.resetRepositoryMemo_ && c.resetRepositoryMemo_();
  c.invalidateReferenceCache_ && c.invalidateReferenceCache_();
}

function run(dir, label, options = {}) {
  const {context: c, gas} = loadGas(dir, {quiet: true});
  seed(c, true);
  if (options.migrate) c.migrateToLatestVersion();
  const isNew = typeof c.adjustStockFast_ === 'function' && typeof c.syncSmartListForProduct_ === 'function';
  let marketId = '';
  const ops = [
    ['getAppData (startup)', () => { c.getAppData(); }],
    ['getAppData (2º boot, mesmo dia)', () => { c.resetRepositoryMemo_ && c.resetRepositoryMemo_(); c.getAppData(); }],
    ['criar mercado', () => { marketId = c.saveMarket({mercado: 'Mercado A', favorito: false, usar_como_padrao: false}).mercado_id; }],
    ['mercado favorito', () => { c.saveMarket({mercado: 'Mercado B', favorito: true, usar_como_padrao: false}); }],
    ['mercado padrão', () => { c.saveMarket({mercado_id: marketId, mercado: 'Mercado A', favorito: false, usar_como_padrao: true}); }],
    ['estoque +1', () => { c.adjustStock('PRD_1', 1, false); }],
    ['estoque -1', () => { c.adjustStock('PRD_1', -1, false); }],
    ['5 incrementos rápidos', () => { if (isNew) c.adjustStock('PRD_2', 5, false); else for (let i = 0; i < 5; i++) c.adjustStock('PRD_2', 1, false); }],
    ['+/- alternado (8 cliques)', () => { if (!isNew) for (let i = 0; i < 8; i++) c.adjustStock('PRD_3', i % 2 ? -1 : 1, false); }],
    ['saveSettings', () => { c.saveSettings({ORCAMENTO_MENSAL: 1234}); }],
    ['cancelar compra', () => { const s = c.startPurchaseSession({mercado_id: marketId, orcamento: 10}).session; gas.resetStats(); c.cancelPurchaseSession(s.sessao_compra_id); }],
    ['healthCheck', () => { c.healthCheck(); }]
  ];
  const results = {};
  ops.forEach(([name, fn]) => {
    c.resetRepositoryMemo_ && c.resetRepositoryMemo_();
    gas.resetStats();
    try { fn(); results[name] = {calls: gas.stats.spreadsheet, cells: gas.stats.cellsRead + gas.stats.cellsWritten}; }
    catch (error) { results[name] = {error: error.message.slice(0, 80)}; }
  });
  return {label, results};
}

const previous = process.argv[2];
const current = run(path.join(__dirname, '..', 'src', 'domain'), 'atual (após migrateToLatestVersion)', {migrate: true});
const runs = [current];
if (previous) runs.unshift(run(previous, 'anterior'));
const names = Object.keys(current.results);
console.log('| operação | ' + runs.map(r => r.label + ' (chamadas / células)').join(' | ') + ' |');
console.log('|---|' + runs.map(() => '---').join('|') + '|');
names.forEach(name => console.log(`| ${name} | ` + runs.map(r => { const v = r.results[name]; return v.error ? 'ERRO: ' + v.error : `${v.calls} / ${v.cells}`; }).join(' | ') + ' |'));
