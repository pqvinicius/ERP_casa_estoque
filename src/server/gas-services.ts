/**
 * Implementação local dos serviços que o domínio (src/domain) usa com os nomes do Apps Script
 * (SpreadsheetApp, CacheService, PropertiesService, LockService, Utilities, Session, UrlFetchApp, ScriptApp, DriveApp).
 * Assim a lógica de negócio roda no servidor da Casa sem alterações, e o que é do Google fica isolado aqui.
 */
import {randomUUID} from 'node:crypto';
import {Worker, MessageChannel, receiveMessageOnPort} from 'node:worker_threads';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {Spreadsheet} from './sheets.ts';
import type {Store} from './store.ts';

export interface HttpResponse { code: number; text: string }
export type UrlFetcher = (url: string, options: Record<string, unknown>) => HttpResponse;

export interface ServiceOptions {
  store: Store;
  main: Spreadsheet;
  backupDir: string;
  currentUser: () => {login: string; name: string} | null;
  urlFetch?: UrlFetcher;
  quiet?: boolean;
}

// Uma thread de trabalho faz o fetch; a principal espera (Atomics.wait) e lê a resposta (receiveMessageOnPort).
// Mantém a semântica síncrona do UrlFetchApp e funciona dentro do executável (sem processo filho).
const FETCH_WORKER_CODE = `
const {parentPort} = require('node:worker_threads');
parentPort.on('message', async ({request, port, signal}) => {
  let result;
  try {
    const headers = Object.assign({}, request.headers || {});
    if (request.contentType && !Object.keys(headers).some(k => k.toLowerCase() === 'content-type')) headers['Content-Type'] = request.contentType;
    const body = request.payload == null ? undefined : (typeof request.payload === 'string' ? request.payload : JSON.stringify(request.payload));
    const response = await fetch(request.url, {method: String(request.method || 'get').toUpperCase(), headers, body,
      redirect: request.followRedirects === false ? 'manual' : 'follow', signal: AbortSignal.timeout(request.timeoutMs)});
    result = {code: response.status, text: await response.text()};
  } catch (error) {
    result = {error: String((error && error.cause && error.cause.message) || (error && error.message) || error)};
  }
  port.postMessage(result); port.close();
  Atomics.store(signal, 0, 1); Atomics.notify(signal, 0);
});`;
let fetchWorker: Worker | null = null;
function worker(): Worker {
  if (!fetchWorker) {
    fetchWorker = new Worker(FETCH_WORKER_CODE, {eval: true, env: Object.assign({NODE_USE_ENV_PROXY: '1'}, process.env)});
    fetchWorker.unref();
    fetchWorker.on('error', () => { fetchWorker = null; });
  }
  return fetchWorker;
}

/** HTTP síncrono (como o UrlFetchApp). */
export function fetchSync(url: string, options: Record<string, unknown>): HttpResponse {
  const timeoutMs = 30000, signal = new Int32Array(new SharedArrayBuffer(4)), {port1, port2} = new MessageChannel();
  const request = {url, method: options.method, headers: options.headers, payload: options.payload, contentType: options.contentType, followRedirects: options.followRedirects, timeoutMs};
  worker().postMessage({request, port: port2, signal}, [port2]);
  const waited = Atomics.wait(signal, 0, 0, timeoutMs + 5000);
  const message = receiveMessageOnPort(port1);
  port1.close();
  if (waited === 'timed-out' || !message) throw new Error('Exception: Timeout: ' + url);
  const out = message.message as {code?: number; text?: string; error?: string};
  if (out.error) throw new Error('Exception: ' + out.error);
  return {code: Number(out.code), text: String(out.text ?? '')};
}

/** Datas no fuso pedido (o domínio usa America/Sao_Paulo), independentemente do fuso do PC. */
export function formatDate(date: Date | string | number, timeZone: string, pattern: string): string {
  const d = new Date(date);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'}).formatToParts(d).map(p => [p.type, p.value]));
  const tokens: Record<string, string> = {yyyy: parts.year, yy: parts.year.slice(-2), MM: parts.month, dd: parts.day, HH: parts.hour, mm: parts.minute, ss: parts.second};
  return pattern.replace(/'([^']*)'|yyyy|yy|MM|dd|HH|mm|ss/g, (token, literal) => literal !== undefined ? literal : tokens[token]);
}

export function createServices(options: ServiceOptions) {
  const {store, main} = options;
  const ephemeral: Record<string, Spreadsheet> = {};

  const cacheStore = new Map<string, {value: string; expires: number}>();
  const cache = {
    get(key: string) { const item = cacheStore.get(key); if (!item || item.expires < Date.now()) { cacheStore.delete(key); return null; } return item.value; },
    getAll(keys: string[]) { const out: Record<string, string> = {}; keys.forEach(key => { const v = cache.get(key); if (v != null) out[key] = v; }); return out; },
    put(key: string, value: unknown, seconds = 600) { if (String(value).length > 100000) throw new Error('Argument too large'); cacheStore.set(key, {value: String(value), expires: Date.now() + Math.min(21600, seconds) * 1000}); },
    putAll(values: Record<string, unknown>, seconds = 600) { Object.entries(values).forEach(([k, v]) => cache.put(k, v, seconds)); },
    remove(key: string) { cacheStore.delete(key); },
    removeAll(keys: string[]) { keys.forEach(key => cacheStore.delete(key)); }
  };

  const properties = (scope: string) => {
    const api = {
      getProperty: (key: string) => store.getProperty(scope, key),
      setProperty: (key: string, value: unknown) => { store.setProperty(scope, key, String(value)); return api; },
      deleteProperty: (key: string) => { store.deleteProperty(scope, key); return api; },
      getProperties: () => store.getProperties(scope),
      setProperties: (values: Record<string, unknown>) => { Object.entries(values).forEach(([k, v]) => store.setProperty(scope, k, String(v))); return api; }
    };
    return api;
  };

  // O servidor processa uma requisição por vez (domínio síncrono): a trava existe só para manter a mesma API.
  let locked = false;
  const lock = {tryLock() { locked = true; return true; }, waitLock() { locked = true; }, releaseLock() { locked = false; }, hasLock() { return locked; }};

  const triggerApi = (row: {id: string; handler: string}) => ({getUniqueId: () => row.id, getHandlerFunction: () => row.handler});

  const SpreadsheetApp = {
    getActiveSpreadsheet: () => main,
    getActive: () => main,
    openById(id: string) { if (id === main.id) return main; const ss = ephemeral[id]; if (!ss) throw new Error('Planilha não encontrada ' + id); return ss; },
    create(name: string) { const ss = new Spreadsheet(name); ephemeral[ss.id] = ss; return ss; },
    flush() { store.flush(main); },
    newDataValidation() {
      const rule: Record<string, unknown> = {};
      const builder = {requireValueInList(list: unknown) { rule.list = list; return builder; }, requireNumberGreaterThanOrEqualTo(n: number) { rule.min = n; return builder; }, requireCheckbox() { rule.checkbox = true; return builder; }, setAllowInvalid() { return builder; }, build() { return rule; }};
      return builder;
    }
  };

  const Utilities = {
    getUuid: () => randomUUID(),
    formatDate,
    sleep(ms: number) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(0, Math.min(5000, Number(ms) || 0))); },
    base64Decode: (data: string) => Array.from(Buffer.from(String(data), 'base64')),
    base64Encode: (bytes: string | number[]) => Buffer.from(typeof bytes === 'string' ? bytes : Uint8Array.from(bytes)).toString('base64'),
    newBlob(data: string | number[], contentType?: string, name?: string) {
      const bytes = typeof data === 'string' ? Array.from(Buffer.from(data, 'utf8')) : Array.from(data || []);
      return {getBytes: () => bytes.slice(), getContentType: () => contentType || '', getName: () => name || '', getDataAsString: () => Buffer.from(Uint8Array.from(bytes)).toString('utf8')};
    }
  };

  const fetcher = options.urlFetch || fetchSync;
  const UrlFetchApp = {
    fetch(url: string, opts: Record<string, unknown> = {}) {
      const res = fetcher(url, opts);
      if (res.code >= 400 && !opts.muteHttpExceptions) throw new Error(`Request failed for ${url} returned code ${res.code}. Truncated server response: ${res.text.slice(0, 200)}`);
      return {getResponseCode: () => res.code, getContentText: () => res.text, getHeaders: () => ({}), getAllHeaders: () => ({})};
    },
    fetchAll(requests: Array<Record<string, unknown> & {url: string}>) { return requests.map(request => UrlFetchApp.fetch(request.url, request)); }
  };

  const ScriptApp = {
    getOAuthToken() { throw new Error('Recurso do Google indisponível na versão local.'); },
    getProjectTriggers: () => store.triggers().map(triggerApi),
    deleteTrigger(trigger: {getUniqueId: () => string}) { store.deleteTrigger(trigger.getUniqueId()); },
    newTrigger(handler: string) {
      let everyWeeks = 1, atHour = 3;
      const builder = {timeBased: () => builder, everyWeeks(n: number) { everyWeeks = n; return builder; }, atHour(h: number) { atHour = h; return builder; },
        create() { const id = 'TRG_' + randomUUID(); store.addTrigger(id, handler, everyWeeks, atHour); return triggerApi({id, handler}); }};
      return builder;
    }
  };

  /** Backup: "cópia da planilha" vira cópia consistente do banco SQLite numa pasta (a configurada, ou a padrão). */
  const DriveApp = {
    getFileById(id: string) {
      if (ephemeral[id]) return {setTrashed() { delete ephemeral[id]; }, getId: () => id};
      if (id !== main.id) throw new Error('Arquivo não encontrado: ' + id);
      return {
        getId: () => id,
        setTrashed() { throw new Error('O banco da Casa não pode ser apagado.'); },
        makeCopy(name: string, folder?: {path: string}) {
          const dir = folder && folder.path ? folder.path : options.backupDir;
          mkdirSync(dir, {recursive: true});
          const file = path.join(dir, String(name).replace(/[\\/:*?"<>|]+/g, '-') + '.sqlite');
          store.flush(main); store.backupTo(file);
          return {getId: () => file, getName: () => path.basename(file), getUrl: () => file};
        }
      };
    },
    getFolderById(id: string) { return {path: path.isAbsolute(String(id)) ? String(id) : path.join(options.backupDir, String(id))}; }
  };

  const Session = {
    getActiveUser: () => ({getEmail: () => options.currentUser()?.login || ''}),
    getEffectiveUser: () => ({getEmail: () => options.currentUser()?.login || ''})
  };

  const HtmlService = {
    createTemplateFromFile: () => ({evaluate: () => { const out = {setTitle: () => out, addMetaTag: () => out, setXFrameOptionsMode: () => out, getContent: () => ''}; return out; }}),
    createHtmlOutputFromFile: () => ({getContent: () => ''}),
    createHtmlOutput: (html: string) => { const out = {getContent: () => html, setTitle: () => out, addMetaTag: () => out}; return out; },
    XFrameOptionsMode: {ALLOWALL: 'ALLOWALL'}
  };

  const quiet = {log() {}, warn() {}, error() {}, info() {}};
  return {
    SpreadsheetApp, Utilities, UrlFetchApp, ScriptApp, DriveApp, Session, HtmlService,
    CacheService: {getScriptCache: () => cache, getDocumentCache: () => cache, getUserCache: () => cache},
    PropertiesService: {getScriptProperties: () => properties('script'), getDocumentProperties: () => properties('document'), getUserProperties: () => properties('user:' + (options.currentUser()?.login || 'local'))},
    LockService: {getDocumentLock: () => lock, getScriptLock: () => lock, getUserLock: () => lock},
    console: options.quiet ? quiet : console,
    ephemeral
  };
}
