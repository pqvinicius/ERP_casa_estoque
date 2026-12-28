/**
 * Define quem pode abrir o Web App, reescrevendo só a seção "webapp" do appsscript.json.
 * Uso: node dev/webapp-mode.js eu|familia [arquivo]   (padrão do repositório: eu)
 *   eu      → executeAs USER_DEPLOYING + access MYSELF  (só a conta que publicou)
 *   familia → executeAs USER_ACCESSING + access ANYONE  (cada pessoa com a própria conta; só entra quem recebeu a planilha)
 * Também confere se o manifesto não foi trocado pelo padrão do clasp (que perde o fuso e o serviço Drive).
 */
'use strict';
const fs = require('fs'), path = require('path');
const MODES = {
  eu: {executeAs: 'USER_DEPLOYING', access: 'MYSELF'},
  familia: {executeAs: 'USER_ACCESSING', access: 'ANYONE'}
};
const mode = String(process.argv[2] || 'eu').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const file = process.argv[3] || path.join(__dirname, '..', 'appsscript.json');
if (!MODES[mode]) { console.error(`Modo inválido: "${process.argv[2]}". Use "eu" ou "familia".`); process.exit(2); }
const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
const drive = ((manifest.dependencies || {}).enabledAdvancedServices || []).some(service => service.serviceId === 'drive');
if (manifest.timeZone !== 'America/Sao_Paulo' || !drive || manifest.runtimeVersion !== 'V8') {
  console.error('appsscript.json não é o deste repositório (o "clasp create" costuma sobrescrevê-lo).\nRestaure com: git checkout appsscript.json   (ou baixe o arquivo do repositório de novo)');
  process.exit(3);
}
manifest.webapp = MODES[mode];
fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
console.log(`Acesso ao app: ${mode === 'eu' ? 'somente a sua conta' : 'família (contas com a planilha compartilhada)'} → ${JSON.stringify(manifest.webapp)}`);
