/** Carrega os arquivos de domínio (src/domain/*.js) de um diretório em um contexto VM com os serviços simulados. Uso: desenvolvimento. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const {createGas} = require('./gas-mock');

function loadGas(dir, options = {}) {
  const gas = createGas(options);
  const context = vm.createContext(Object.assign({Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, isFinite, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent}, gas.globals));
  const files = fs.readdirSync(dir).filter(file => /\.js$/i.test(file)).sort((a, b) => (a === 'Config.js' ? -1 : b === 'Config.js' ? 1 : a.localeCompare(b)));
  files.forEach(file => vm.runInContext(fs.readFileSync(path.join(dir, file), 'utf8'), context, {filename: file}));
  return {context, gas};
}

module.exports = {loadGas};
