/** Extrai o <script> de um parcial HTML e o avalia em um contexto VM (lógica pura do frontend). */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
function loadHtmlScript(file, extraGlobals = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'web', file), 'utf8');
  const code = (source.match(/<script>([\s\S]*)<\/script>/) || [])[1];
  if (!code) throw new Error('Nenhum <script> em ' + file);
  const module = {exports: {}};
  const context = vm.createContext(Object.assign({module, console}, extraGlobals));
  vm.runInContext(code, context, {filename: file});
  return module.exports;
}
module.exports = {loadHtmlScript};
