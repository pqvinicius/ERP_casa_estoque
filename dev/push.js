/**
 * Envia o código para o SEU projeto Apps Script com o modo de acesso escolhido.
 * Uso: node dev/push.js [eu|familia]   (npm run push / npm run push:familia)
 *   Sem argumento: usa o arquivo .webapp-mode (fora do git), se existir; senão "eu".
 *   Antes de enviar roda a verificação estática e os testes; o appsscript.json volta ao padrão do repositório no final.
 */
'use strict';
const fs = require('fs'), path = require('path'), {execFileSync} = require('child_process');
const {clasp} = require('./clasp-run');
const root = path.join(__dirname, '..'), manifest = path.join(root, 'appsscript.json'), backup = path.join(root, '.appsscript.json.bak');
const read = file => { try { return fs.readFileSync(file, 'utf8').trim(); } catch (error) { return ''; } };
const mode = process.argv[2] || read(path.join(root, '.webapp-mode')) || 'eu';
if (!fs.existsSync(path.join(root, '.clasp.json'))) { console.error('Falta .clasp.json. Rode antes: npm run login  e  npm run create'); process.exit(1); }
const node = (file, args = [], stdio = 'inherit') => execFileSync(process.execPath, [path.join(__dirname, file), ...args], {stdio});
try { node('static-check.js'); node('run-gas-tests.js', [], 'ignore'); }
catch (error) { console.error('Verificação ou testes falharam: nada foi enviado. Rode "npm test" para ver o motivo.'); process.exit(1); }
fs.copyFileSync(manifest, backup);
let ok = false;
try { node('webapp-mode.js', [mode]); ok = clasp(['push', '--force']); }
finally { fs.copyFileSync(backup, manifest); fs.unlinkSync(backup); }
if (!ok) process.exit(1);
console.log(`\nCódigo enviado (acesso: ${mode}). Agora publique: Implantar › Nova implantação (1ª vez) ou Gerenciar implantações › Editar › Nova versão.`);
