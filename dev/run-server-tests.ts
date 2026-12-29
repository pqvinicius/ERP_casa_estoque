/**
 * Testes do servidor da Casa (`node --no-warnings dev/run-server-tests.ts`):
 *  1. a suíte do domínio (runRegressionTests, src/domain/Tests.js) contra o runtime REAL (SQLite em memória + serviços locais);
 *  2. o servidor HTTP: acesso só por loopback/Tailscale, Funnel recusado, proteção contra CSRF, funções internas fechadas,
 *     Morador registrado a partir dos cabeçalhos da Tailscale e persistência em arquivo depois de reiniciar.
 */
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import type {AddressInfo} from 'node:net';
import {createRuntime} from '../src/server/runtime.ts';
import {createHttpServer} from '../src/server/http.ts';
import {servesPort, autostartContent} from '../src/server/system.ts';

const runtime = createRuntime({dataDir: ':memory:', quiet: true});
const report = runtime.call('runRegressionTests') as {results: Array<{status: string; suite: string; teste: string; erro?: string}>; passed: number; failed: number};
report.results.forEach(r => console.log(`${r.status === 'PASSOU' ? 'PASSOU' : 'FALHOU'}  [${r.suite.split(' — ')[0]}] ${r.teste}${r.erro ? '  → ' + r.erro : ''}`));
console.log(`\nTotal (domínio no servidor + SQLite): ${report.passed} passaram, ${report.failed} falharam\n`);

const results: Array<[string, string, string]> = [];
async function check(name: string, fn: () => Promise<void>) { try { await fn(); results.push(['PASSOU', name, '']); } catch (error) { results.push(['FALHOU', name, (error as Error).message]); } }
function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }

const dir = mkdtempSync(path.join(tmpdir(), 'casa-http-'));
const webDir = path.join(import.meta.dirname, '..', 'src', 'web');
const start = async (rt: ReturnType<typeof createRuntime>) => {
  const APP = (rt.context as {APP: {NAME: string; VERSION: string; SCHEMA_VERSION: string}}).APP;
  const server = createHttpServer({runtime: rt, page: {webDir, app: {name: APP.NAME, version: APP.VERSION, schema: APP.SCHEMA_VERSION}}});
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return {server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`};
};
const api = (base: string, fn: string, args: unknown[] = [], headers: Record<string, string> = {}) =>
  fetch(`${base}/api/${fn}`, {method: 'POST', headers: Object.assign({'Content-Type': 'application/json', 'X-Casa-Request': '1'}, headers), body: JSON.stringify({args})}).then(async r => ({status: r.status, body: await r.json() as {value?: any; error?: string}}));

let http1 = await start(createRuntime({dataDir: dir, quiet: true}));
await check('H1. página e healthz respondem; página tem título e não pode ser embutida', async () => {
  const page = await fetch(http1.base + '/'), html = await page.text(), health = await (await fetch(http1.base + '/healthz')).json() as {ok: boolean};
  assert(page.status === 200 && /<title>Casa/.test(html) && page.headers.get('x-frame-options') === 'DENY' && health.ok, 'página/healthz');
});
await check('H2. CSRF: sem o cabeçalho próprio ou com origem de outro site → 403', async () => {
  const noHeader = await fetch(http1.base + '/api/getAppData', {method: 'POST', body: '{}'});
  const foreign = await api(http1.base, 'getAppData', [], {Origin: 'https://site-malicioso.example'});
  const same = await api(http1.base, 'getAppData', [], {Origin: http1.base});
  assert(noHeader.status === 403 && foreign.status === 403 && same.status === 200, `status ${noHeader.status}/${foreign.status}/${same.status}`);
});
await check('H3. Tailscale Funnel (internet pública) é recusado', async () => {
  const r = await api(http1.base, 'getAppData', [], {'Tailscale-Funnel-Request': '?1'});
  assert(r.status === 403 && /Funnel/.test(String(r.body.error)), JSON.stringify(r));
});
await check('H4. funções internas (com "_") e inexistentes ficam fechadas', async () => {
  const internal = await fetch(http1.base + '/api/readTable_', {method: 'POST', headers: {'X-Casa-Request': '1'}, body: '{"args":["PRODUTOS"]}'});
  const missing = await api(http1.base, 'naoExiste');
  assert(internal.status === 404 && missing.status === 404, `status ${internal.status}/${missing.status}`);
});
let productId = '';
await check('H5. Morador vem da Tailscale; ação acontece e o erro de regra volta como mensagem', async () => {
  const boot = await api(http1.base, 'getAppData', [], {'Tailscale-User-Login': 'ana@exemplo.com', 'Tailscale-User-Name': 'Ana'});
  const saved = await api(http1.base, 'saveProduct', [{produto: 'Feijão HTTP', categoria_id: boot.body.value.categories[0].categoria_id, estoque_atual: 1, estoque_minimo: 1, estoque_ideal: 3}], {'Tailscale-User-Login': 'ana@exemplo.com'});
  productId = saved.body.value.product.produto_id;
  const adjusted = await api(http1.base, 'adjustStock', [productId, 2, false]);
  const invalid = await api(http1.base, 'adjustStock', ['NAO_EXISTE', 1, false]);
  assert(boot.status === 200 && saved.status === 200 && adjusted.body.value.estoque_atual === 3 && invalid.status === 400 && invalid.body.error, JSON.stringify({a: adjusted.body, i: invalid.body}).slice(0, 200));
});
await check('H6. dados persistem em arquivo depois de reiniciar o servidor', async () => {
  http1.server.close(); http1 = await start(createRuntime({dataDir: dir, quiet: true}));
  const boot = await api(http1.base, 'getAppData');
  const product = boot.body.value.products.find((p: {produto_id: string}) => p.produto_id === productId);
  assert(product && product.estoque_atual === 3, 'estoque após reiniciar: ' + JSON.stringify(product));
});
await check('H7. acesso pelo celular: só o próprio computador vê e altera; Tailscale conectada → ativar publica a porta do app', async () => {
  const state = path.join(dir, 'fake-tailscale-state');
  process.env.CASA_TAILSCALE = path.join(import.meta.dirname, 'fake-tailscale.mjs'); process.env.FAKE_TAILSCALE_STATE = state;
  const local = await (await fetch(http1.base + '/sys/status')).json() as any;
  const remote = await (await fetch(http1.base + '/sys/status', {headers: {'Tailscale-User-Login': 'ana@exemplo.com'}})).json() as any;
  const remoteChange = await fetch(http1.base + '/sys/tailscale', {method: 'POST', headers: {'X-Casa-Request': '1', 'Tailscale-User-Login': 'ana@exemplo.com'}, body: '{"enabled":true}'});
  const noCsrf = await fetch(http1.base + '/sys/tailscale', {method: 'POST', body: '{"enabled":true}'});
  assert(local.local && local.tailscale.running && !local.tailscale.serving && remote.local === false && !remote.tailscale && remoteChange.status === 403 && noCsrf.status === 403, JSON.stringify({local: local.tailscale, remote, r: remoteChange.status, c: noCsrf.status}));
  const on = await (await fetch(http1.base + '/sys/tailscale', {method: 'POST', headers: {'X-Casa-Request': '1'}, body: '{"enabled":true}'})).json() as any;
  assert(on.tailscale.serving && on.tailscale.url === 'https://meu-pc.exemplo.ts.net', JSON.stringify(on));
  const off = await (await fetch(http1.base + '/sys/tailscale', {method: 'POST', headers: {'X-Casa-Request': '1'}, body: '{"enabled":false}'})).json() as any;
  process.env.FAKE_TAILSCALE_MODE = 'logged-out';
  const out = await (await fetch(http1.base + '/sys/status')).json() as any;
  delete process.env.FAKE_TAILSCALE_MODE; delete process.env.CASA_TAILSCALE;
  assert(!off.tailscale.serving && out.tailscale.installed && !out.tailscale.running && /entre/.test(out.tailscale.message), JSON.stringify({off: off.tailscale, out: out.tailscale}));
});
await check('H8. funções puras: porta publicada pelo serve e atalho de inicialização por sistema', async () => {
  const web = {Web: {'pc.ts.net:443': {Handlers: {'/': {Proxy: 'http://127.0.0.1:8787'}}}}};
  assert(servesPort(web, 8787) && !servesPort(web, 87) && !servesPort({}, 8787) && !servesPort(null, 8787), 'servesPort');
  const win = autostartContent('win32', 'C:\\Users\\Ana\\Casa "app".exe'), mac = autostartContent('darwin', '/Apps/Casa & Cia'), linux = autostartContent('linux', '/opt/casa');
  assert(/WScript\.Shell/.test(win) && /""--background|"" --background/.test(win) && /, 0, False/.test(win), win);
  assert(/<string>\/Apps\/Casa &amp; Cia<\/string>/.test(mac) && /RunAtLoad/.test(mac) && /Exec="\/opt\/casa" --background/.test(linux), mac + linux);
});
http1.server.close();
rmSync(dir, {recursive: true, force: true});

results.forEach(([status, name, error]) => console.log(`${status}  ${name}${error ? '  → ' + error : ''}`));
const httpFailed = results.filter(r => r[0] === 'FALHOU').length;
console.log(`\nTotal (HTTP): ${results.length - httpFailed} passaram, ${httpFailed} falharam`);
process.exit(report.failed || httpFailed ? 1 : 0);
