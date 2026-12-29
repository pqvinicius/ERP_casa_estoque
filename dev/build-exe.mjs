/**
 * Gera o executável da Casa (Node SEA: o Node + o app num arquivo só, sem instalar nada).
 * Uso: node dev/build-exe.mjs [alvo]        (npm run build:exe)
 *   alvo: linux-x64 | win-x64 | darwin-arm64 | darwin-x64   (padrão: o sistema atual)
 * Saída: dist/casa-<alvo>(.exe)
 *
 * Passos: esbuild (servidor TS → um .cjs) → assets (src/domain, src/web) → blob SEA → injeção (postject)
 * num Node da MESMA versão, para a plataforma-alvo (baixado de nodejs.org e conferido pelo SHA-256).
 * macOS: o binário precisa ser assinado (ad-hoc) num Mac; por isso o build oficial roda no GitHub Actions
 * em cada sistema (.github/workflows/release.yml).
 */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, chmodSync, existsSync} from 'node:fs';
import path from 'node:path';
import {build} from 'esbuild';

const ROOT = path.join(import.meta.dirname, '..');
const BUILD = path.join(ROOT, 'build'), DIST = path.join(ROOT, 'dist');
const current = `${process.platform === 'win32' ? 'win' : process.platform}-${process.arch}`;
const target = process.argv[2] || current;
const TARGETS = ['linux-x64', 'win-x64', 'darwin-arm64', 'darwin-x64'];
if (!TARGETS.includes(target)) { console.error(`Alvo inválido: ${target}. Use: ${TARGETS.join(', ')}`); process.exit(2); }
const version = process.version; // o blob SEA só roda num Node da mesma versão que o gerou
const step = message => console.log('•', message);

rmSync(BUILD, {recursive: true, force: true}); mkdirSync(BUILD, {recursive: true}); mkdirSync(DIST, {recursive: true});

// 1. Servidor → um único CommonJS (o SEA exige CommonJS).
step('empacotando o servidor (esbuild)');
await build({
  entryPoints: [path.join(ROOT, 'src', 'server', 'main.ts')], outfile: path.join(BUILD, 'casa.cjs'),
  bundle: true, platform: 'node', format: 'cjs', target: 'node22', legalComments: 'none',
  define: {'import.meta.dirname': '__dirname', 'import.meta.url': '"file:///casa.cjs"'},
  // O SQLite nativo do Node 22 avisa que é experimental: no executável, o aviso só confunde quem usa.
  banner: {js: "const __casaEmit=process.emitWarning;process.emitWarning=function(w,...a){const t=String(a[0]&&a[0].type||a[0]||'');if(/ExperimentalWarning/.test(t)&&/SQLite/i.test(String(w&&w.message||w)))return;return __casaEmit.call(process,w,...a);};"}
});

// 2. Assets: domínio, telas e o índice deles.
step('embutindo src/domain e src/web');
const domain = readdirSync(path.join(ROOT, 'src', 'domain')).filter(f => f.endsWith('.js'));
const web = readdirSync(path.join(ROOT, 'src', 'web')).filter(f => f.endsWith('.html'));
const assets = {'manifest.json': path.join(BUILD, 'manifest.json')};
writeFileSync(assets['manifest.json'], JSON.stringify({domain, web}));
domain.forEach(f => { assets['domain/' + f] = path.join(ROOT, 'src', 'domain', f); });
web.forEach(f => { assets['web/' + f] = path.join(ROOT, 'src', 'web', f); });

// 3. Blob SEA (sem snapshot nem code cache: o mesmo blob serve para qualquer sistema).
step(`gerando o blob SEA (Node ${version})`);
const seaConfig = path.join(BUILD, 'sea-config.json'), blob = path.join(BUILD, 'casa.blob');
writeFileSync(seaConfig, JSON.stringify({main: path.join(BUILD, 'casa.cjs'), output: blob, disableExperimentalSEAWarning: true, useSnapshot: false, useCodeCache: false, assets}));
execFileSync(process.execPath, ['--experimental-sea-config', seaConfig], {stdio: 'inherit'});

// 4. Node da plataforma-alvo, na mesma versão.
async function nodeBinary() {
  if (target === current) return process.execPath;
  const base = `https://nodejs.org/dist/${version}/`, name = target.startsWith('win') ? `node-${version}-${target}.zip` : `node-${version}-${target}.tar.gz`;
  const archive = path.join(BUILD, name);
  step(`baixando ${name} de nodejs.org`);
  const [sums, data] = await Promise.all([fetch(base + 'SHASUMS256.txt').then(r => r.text()), fetch(base + name).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status} ao baixar ${name}`); return r.arrayBuffer(); })]);
  const expected = (sums.split('\n').find(line => line.endsWith('  ' + name)) || '').split(/\s+/)[0];
  const actual = createHash('sha256').update(Buffer.from(data)).digest('hex');
  if (!expected || expected !== actual) throw new Error(`SHA-256 não confere para ${name}`);
  writeFileSync(archive, Buffer.from(data));
  const inner = target.startsWith('win') ? `node-${version}-${target}/node.exe` : `node-${version}-${target}/bin/node`;
  const out = path.join(BUILD, target.startsWith('win') ? 'node.exe' : 'node');
  if (target.startsWith('win')) writeFileSync(out, execFileSync('unzip', ['-p', archive, inner], {maxBuffer: 1 << 30}));
  else { execFileSync('tar', ['-xzf', archive, '-C', BUILD, inner]); copyFileSync(path.join(BUILD, inner), out); }
  return out;
}

const exe = path.join(DIST, `casa-${target}${target.startsWith('win') ? '.exe' : ''}`);
copyFileSync(await nodeBinary(), exe);
chmodSync(exe, 0o755);
const mac = target.startsWith('darwin');
if (mac && process.platform === 'darwin') execFileSync('codesign', ['--remove-signature', exe]);

// 5. Injeção do app no binário.
step('injetando o app no binário (postject)');
const postject = path.join(ROOT, 'node_modules', 'postject', 'dist', 'cli.js');
if (!existsSync(postject)) throw new Error('postject não encontrado: rode npm install');
execFileSync(process.execPath, [postject, exe, 'NODE_SEA_BLOB', blob, '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', ...(mac ? ['--macho-segment-name', 'NODE_SEA'] : [])], {stdio: 'inherit'});
if (mac) {
  if (process.platform === 'darwin') execFileSync('codesign', ['--sign', '-', exe]);
  else console.warn('! macOS: assine num Mac antes de distribuir (codesign --sign - ' + path.basename(exe) + '); sem isso o Apple Silicon não executa.');
}

const size = (readFileSync(exe).length / 1024 / 1024).toFixed(1);
console.log(`\nPronto: ${path.relative(ROOT, exe)} (${size} MB)`);
