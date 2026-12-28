/** Executa o clasp 3 via npx (sem instalação global). Compartilhado por create.js e push.js. */
'use strict';
const {spawnSync} = require('child_process');
function clasp(args) {
  const result = spawnSync('npx', ['--yes', '@google/clasp@3', ...args], {stdio: 'inherit', shell: process.platform === 'win32'});
  if (result.error) throw result.error;
  return result.status === 0;
}
module.exports = {clasp};
