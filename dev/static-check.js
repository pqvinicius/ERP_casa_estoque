/**
 * Verificações estáticas exigidas pelo AGENTS.md:
 * includes existem; toda chamada server('x') tem endpoint público; toda data-action tem handler;
 * IDs referenciados existem; sintaxe JS válida; sem funções globais duplicadas; sem texto corrompido.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..'), problems = [];
const domainDir = path.join(root, 'src', 'domain'), webDir = path.join(root, 'src', 'web');
const gs = fs.readdirSync(domainDir).filter(f => f.endsWith('.js')), html = fs.readdirSync(webDir).filter(f => f.endsWith('.html'));
const files = gs.concat(html);
/** Lógica de domínio em src/domain, telas em src/web, documentação na raiz. */
const read = f => fs.readFileSync(path.join(html.includes(f) ? webDir : gs.includes(f) ? domainDir : root, f), 'utf8');

const index = read('Index.html');
const includes = [...index.matchAll(/include\('([^']+)'\)/g)].map(m => m[1]);
includes.forEach(name => { if (!fs.existsSync(path.join(webDir, name + '.html'))) problems.push('include ausente: ' + name); });
html.filter(f => f !== 'Index.html').forEach(f => { if (!includes.includes(f.replace('.html', ''))) problems.push('parcial não incluído no Index: ' + f); });

const scripts = {}, markup = {};
html.forEach(f => { const src = read(f).replace(/<\?!?=[\s\S]*?\?>/g, 'null'); scripts[f] = [...src.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n'); markup[f] = src.replace(/<script>[\s\S]*?<\/script>/g, ''); });
Object.entries(scripts).forEach(([f, code]) => { if (!code) return; try { new vm.Script(code, {filename: f}); } catch (e) { problems.push(`sintaxe JS em ${f}: ${e.message}`); } });
gs.forEach(f => { try { new vm.Script(read(f), {filename: f}); } catch (e) { problems.push(`sintaxe em ${f}: ${e.message}`); } });

const gsSource = gs.map(read).join('\n');
const gsFunctions = [...gsSource.matchAll(/^function\s+([A-Za-z0-9_$]+)\s*\(/gm)].map(m => m[1]);
const dupGs = gsFunctions.filter((n, i) => gsFunctions.indexOf(n) !== i); if (dupGs.length) problems.push('funções de domínio duplicadas: ' + [...new Set(dupGs)].join(', '));
const publicGs = new Set(gsFunctions.filter(n => !n.endsWith('_')));
const allJs = Object.values(scripts).join('\n');
const serverCalls = new Set([...allJs.matchAll(/server\('([A-Za-z0-9_]+)'/g)].map(m => m[1]).concat([...allJs.matchAll(/runMutation\([^,]+,'([A-Za-z0-9_]+)'/g)].map(m => m[1])));
const methodMaps = [...allJs.matchAll(/methods=\{([^}]+)\}/g)].flatMap(m => [...m[1].matchAll(/'([A-Za-z0-9_]+)'/g)].map(x => x[1]));
methodMaps.forEach(m => serverCalls.add(m));
[...serverCalls].forEach(name => { if (!publicGs.has(name)) problems.push('frontend chama endpoint inexistente: ' + name); });

const jsFunctions = [...allJs.matchAll(/^(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm)].map(m => m[1]);
const dupJs = jsFunctions.filter((n, i) => jsFunctions.indexOf(n) !== i); if (dupJs.length) problems.push('funções JS globais duplicadas: ' + [...new Set(dupJs)].join(', '));
const jsConsts = [...allJs.matchAll(/^(?:const|let)\s+([A-Za-z0-9_$]+)\s*=/gm)].map(m => m[1]);
const dupConst = jsConsts.filter((n, i) => jsConsts.indexOf(n) !== i); if (dupConst.length) problems.push('const/let globais duplicadas: ' + [...new Set(dupConst)].join(', '));

const allMarkup = Object.values(markup).join('\n') + allJs;
const actions = new Set([...allMarkup.matchAll(/data-action="([a-z0-9-]+)"/g)].map(m => m[1]));
const handled = new Set([...allJs.matchAll(/action===?'([a-z0-9-]+)'/g)].map(m => m[1]));
[...actions].forEach(a => { if (!handled.has(a)) problems.push('data-action sem handler: ' + a); });
const ids = new Set([...allMarkup.matchAll(/\bid="([A-Za-z0-9_-]+)"/g)].map(m => m[1]));
const referenced = new Set([...allJs.matchAll(/\$\('#([A-Za-z0-9_-]+)[' \[]/g)].map(m => m[1]).concat([...allJs.matchAll(/(?:openDialog|closeDialog|showFormError)\('([A-Za-z0-9_-]+)'/g)].map(m => m[1])));
[...referenced].forEach(id => { if (!ids.has(id)) problems.push('ID referenciado inexistente: #' + id); });
const closeTargets = [...allMarkup.matchAll(/data-close-dialog="([A-Za-z0-9_-]+)"/g)].map(m => m[1]);
closeTargets.forEach(id => { if (!ids.has(id)) problems.push('data-close-dialog para ID inexistente: ' + id); });

const startupScripts = scripts['Scripts_Init.html'] + markup['Index.html'];
if (/tesseract|zxing/i.test(markup['Index.html'] + Object.values(markup).join(''))) problems.push('ZXing/Tesseract referenciado na marcação (deveria ser lazy).');
if (/getUserMedia/.test(scripts['Scripts_Init.html'])) problems.push('getUserMedia no startup.');
const appDataCalls = [...allJs.matchAll(/server\('getAppData'/g)].length;
if (appDataCalls !== 1 || !/server\('getAppData'/.test(scripts['Scripts_Init.html'])) problems.push('getAppData deve ser chamado somente no boot (encontradas ' + appDataCalls + ' chamadas).');
if (/googleapis\.com\/v1\/images|vision\.googleapis|amazonaws|azure|openai|api\.anthropic/i.test(allJs + gsSource)) problems.push('Referência a API paga.');

// Governança: documentação alinhada com APP.VERSION e com a contagem REAL de testes (fonte única: o código).
const appVersion = (read('Config.js').match(/VERSION: '([^']+)'/) || [])[1];
const gasTests = (read('Tests.js').match(/\btest\('/g) || []).length;
const e2eTests = (fs.readFileSync(path.join(__dirname, 'e2e.js'), 'utf8').match(/await test\('/g) || []).length;
const frontTests = (fs.readFileSync(path.join(__dirname, 'run-frontend-tests.js'), 'utf8').match(/^test\('/gm) || []).length;
const docRules = [
  ['README.md', `APP_VERSION ${appVersion}`], ['README.md', `| ${gasTests} casos`], ['README.md', `| ${e2eTests} cenários`], ['README.md', `| ${frontTests} casos de lógica pura`],
  ['TEST_CHECKLIST.md', `(v${appVersion})`], ['TEST_CHECKLIST.md', `(${gasTests} casos`],
  ['CHANGELOG.md', `| ${appVersion} |`], ['CHANGELOG.md', `## [${appVersion}]`], ['ROADMAP.md', `Versão atual: \`${appVersion}\``]
];
docRules.forEach(([file, needle]) => { if (!read(file).includes(needle)) problems.push(`documentação desatualizada: ${file} deveria conter "${needle}"`); });
const firstRow = (read('CHANGELOG.md').match(/^\| (\d+\.\d+\.\d+) \|/m) || [])[1];
if (firstRow !== appVersion) problems.push(`CHANGELOG: primeira linha da tabela (${firstRow}) ≠ APP.VERSION (${appVersion})`);

files.concat(['README.md','AGENTS.md']).forEach(f => { const text = read(f); if (/Ã[\u0080-¿]|â€|�/.test(text)) problems.push('texto corrompido (mojibake) em ' + f); });

console.log(`Versão ${appVersion} · testes: ${gasTests} backend, ${frontTests} frontend, ${e2eTests} E2E`);
console.log(`Arquivos: ${gs.length} de domínio (.js), ${html.length} de interface (.html) · endpoints chamados: ${serverCalls.size} · data-actions: ${actions.size} · IDs: ${referenced.size}`);
if (problems.length) { console.log('PROBLEMAS:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('Verificação estática: OK');
