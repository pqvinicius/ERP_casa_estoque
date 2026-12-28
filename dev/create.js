/**
 * Cria a SUA planilha + projeto Apps Script vinculado (clasp create --type sheets) e grava .clasp.json.
 * O clasp costuma trocar o appsscript.json pelo padrão dele: este script guarda o do repositório e o devolve.
 * Uso: npm run create   (antes: npm run login)
 */
'use strict';
const fs = require('fs'), path = require('path');
const {clasp} = require('./clasp-run');
const root = path.join(__dirname, '..'), manifest = path.join(root, 'appsscript.json'), backup = path.join(root, '.appsscript.json.bak');
if (fs.existsSync(path.join(root, '.clasp.json'))) { console.error('Já existe .clasp.json: este repositório já está ligado a um projeto. Use "npm run push".'); process.exit(1); }
fs.copyFileSync(manifest, backup);
let ok = false;
try { ok = clasp(['create', '--type', 'sheets', '--title', 'Casa — Estoque e Compras', '--rootDir', '.']); }
finally { fs.copyFileSync(backup, manifest); fs.unlinkSync(backup); }
if (!ok) { console.error('\nO clasp não criou o projeto. Confira se rodou "npm run login" e ativou a API do Apps Script em https://script.google.com/home/usersettings'); process.exit(1); }
console.log('\nPlanilha e projeto criados. Próximo passo: npm run push   (ou "npm run push:familia" para o modo família).');
