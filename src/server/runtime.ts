/**
 * Runtime da Casa: carrega o domínio (src/domain/*.js) num contexto isolado, com os serviços locais
 * (gas-services.ts) e a "planilha" persistida em SQLite (store.ts).
 *  - call(fn, args, morador): executa UMA função pública (sem "_" no fim) e grava o que mudou;
 *  - o domínio é síncrono e o Node processa uma chamada por vez, então cada chamada é atômica para as demais.
 */
import vm from 'node:vm';
import {readdirSync, readFileSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import {Spreadsheet} from './sheets.ts';
import {Store} from './store.ts';
import {createServices, type UrlFetcher} from './gas-services.ts';

export interface Morador { login: string; name: string }

export interface RuntimeOptions {
  dataDir?: string;          // pasta do banco e dos backups; ':memory:' para testes
  domainDir?: string;
  urlFetch?: UrlFetcher;
  quiet?: boolean;
  setup?: boolean;           // roda setupApp() quando o banco está vazio (padrão: true)
}

const ROOT = path.join(import.meta.dirname, '..', '..');

export function createRuntime(options: RuntimeOptions = {}) {
  // O domínio lê e grava datas no fuso da Casa sem fuso explícito (como o Apps Script, que roda no fuso do projeto).
  // O servidor precisa rodar nesse fuso, qualquer que seja o do PC. CASA_TZ permite trocar.
  process.env.TZ = process.env.CASA_TZ || 'America/Sao_Paulo';
  const memory = options.dataDir === ':memory:' || !options.dataDir;
  const dataDir = memory ? '' : path.resolve(options.dataDir as string);
  if (!memory) mkdirSync(dataDir, {recursive: true});
  const store = new Store(memory ? ':memory:' : path.join(dataDir, 'casa.sqlite'), memory ? ':memory:' : path.join(dataDir, 'segredos.sqlite'));
  const main = new Spreadsheet('Casa', {id: 'MAIN', persistent: true, empty: true});
  store.load(main);

  let current: Morador | null = null;
  const services = createServices({
    store, main, quiet: options.quiet, urlFetch: options.urlFetch,
    backupDir: memory ? path.join(ROOT, 'data', 'backups') : path.join(dataDir, 'backups'),
    currentUser: () => current
  });
  const {ephemeral, ...globals} = services;

  const context = vm.createContext(Object.assign({Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, TypeError, RangeError, Map, Set, Promise, Symbol, isFinite, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent, escape, unescape}, globals));
  const domainDir = options.domainDir || path.join(ROOT, 'src', 'domain');
  const files = readdirSync(domainDir).filter(f => f.endsWith('.js')).sort((a, b) => (a === 'Config.js' ? -1 : b === 'Config.js' ? 1 : a.localeCompare(b)));
  files.forEach(file => vm.runInContext(readFileSync(path.join(domainDir, file), 'utf8'), context, {filename: path.join(domainDir, file)}));

  const isPublic = (name: string): boolean => /^[A-Za-z][A-Za-z0-9]*$/.test(name) && typeof context[name] === 'function' && !['include', 'doGet'].includes(name);

  /** Executa uma função pública do domínio como o Morador informado e persiste as mudanças. */
  function call(fn: string, args: unknown[] = [], morador: Morador | null = null): unknown {
    if (!isPublic(fn)) throw new Error('Endpoint inexistente: ' + fn);
    current = morador;
    try { return context[fn](...args); }
    finally { current = null; store.flush(main); }
  }

  if (options.setup !== false && !main.getSheetByName('CONFIG')) call('setupApp');

  /** Gatilhos semanais (ex.: backup): roda os vencidos. Chamado pelo servidor a cada hora. */
  function runDueTriggers(now = new Date()): string[] {
    const ran: string[] = [];
    for (const t of store.triggers()) {
      const last = t.last_run ? new Date(t.last_run) : null, due = !last || now.getTime() - last.getTime() >= Number(t.every_weeks || 1) * 7 * 86400000;
      if (!due || now.getHours() < Number(t.at_hour || 0)) continue;
      try { call(t.handler); ran.push(t.handler); } catch (error) { console.error('Gatilho falhou:', t.handler, (error as Error).message); }
      store.markTriggerRun(t.id, now.toISOString());
    }
    return ran;
  }

  return {context, call, isPublic, store, main, ephemeral, runDueTriggers, dataDir, close: () => { store.flush(main); store.close(); }};
}

export type Runtime = ReturnType<typeof createRuntime>;
