/**
 * Mock mínimo e determinístico dos serviços do Google Apps Script usados pelo projeto.
 * Uso exclusivo de desenvolvimento (Node). NÃO é enviado ao Apps Script (ver .claspignore).
 *
 * Reproduz comportamentos relevantes para os bugs investigados:
 * - checkbox guarda FALSE em células "vazias" e conta para getLastRow()/getDataRange();
 * - clearContent() em célula com checkbox volta a FALSE (não vazio);
 * - getRange fora de getMaxRows() lança "out of bounds";
 * - strings numéricas/ISO/TRUE/FALSE são convertidas como no Sheets, exceto em células formatadas como texto ('@');
 * - cada chamada ao serviço Spreadsheet é contada (métrica de custo usada no benchmark).
 */
'use strict';
const crypto = require('crypto');

function createGas(options = {}) {
  const stats = {spreadsheet: 0, reads: 0, writes: 0, cellsRead: 0, cellsWritten: 0, cache: 0, properties: 0, lock: 0, byMethod: {}};
  const count = (method, kind, cells = 0) => {
    stats.spreadsheet++; stats.byMethod[method] = (stats.byMethod[method] || 0) + 1;
    if (kind === 'r') { stats.reads++; stats.cellsRead += cells; } else if (kind === 'w') { stats.writes++; stats.cellsWritten += cells; }
  };
  const spreadsheets = {};
  let activeId = null;

  function convert(value, textFormat) {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') return value instanceof Date ? new Date(value.getTime()) : value;
    if (value.startsWith("'")) return value.slice(1);
    if (textFormat) return value;
    if (/^(TRUE|FALSE)$/i.test(value)) return value.toUpperCase() === 'TRUE';
    if (/^-?\d+(\.\d+)?$/.test(value) && value.length < 16 && !/^0\d/.test(value)) return Number(value);
    const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return value;
  }

  class Sheet {
    constructor(ss, name, rows = 1000, cols = 26) { this.ss = ss; this.name = name; this.maxRows = rows; this.maxCols = cols; this.cells = {}; this.checkbox = new Set(); this.textFmt = new Set(); this.validations = {}; }
    key(r, c) { return r + ',' + c; }
    get(r, c) { const v = this.cells[this.key(r, c)]; if (v === undefined || v === '') return this.checkbox.has(this.key(r, c)) ? false : ''; return v; }
    set(r, c, v) { const k = this.key(r, c); v = convert(v, this.textFmt.has(k)); if (v === '' && this.checkbox.has(k)) v = false; if (v === '') delete this.cells[k]; else this.cells[k] = v; }
    getName() { return this.name; }
    lastRowRaw() { let last = 0; for (let r = 1; r <= this.maxRows; r++) for (let c = 1; c <= this.maxCols; c++) if (this.get(r, c) !== '') { last = r; break; } return last; }
    lastColRaw() { let last = 0; for (let r = 1; r <= this.maxRows; r++) for (let c = 1; c <= this.maxCols; c++) if (this.get(r, c) !== '' && c > last) last = c; return last; }
    getLastRow() { count('getLastRow', 'r'); return this.lastRowRaw(); }
    getLastColumn() { count('getLastColumn', 'r'); return this.lastColRaw(); }
    getMaxRows() { count('getMaxRows', 'r'); return this.maxRows; }
    getMaxColumns() { count('getMaxColumns', 'r'); return this.maxCols; }
    getRange(a, b, c, d) {
      if (typeof a === 'string') {
        const m = a.match(/^(\d+):(\d+)$/); if (!m) throw new Error('A1 não suportado no mock: ' + a);
        return new Range(this, Number(m[1]), 1, Number(m[2]) - Number(m[1]) + 1, this.maxCols);
      }
      return new Range(this, a, b, c || 1, d || 1);
    }
    getDataRange() { return new Range(this, 1, 1, Math.max(1, this.lastRowRaw()), Math.max(1, this.lastColRaw()), true); }
    insertRowsAfter(after, n) { count('insertRowsAfter', 'w'); this.maxRows += n; }
    appendRow(values) { count('appendRow', 'w', values.length); const row = this.lastRowRaw() + 1; if (row > this.maxRows) this.maxRows = row; values.forEach((v, i) => this.set(row, i + 1, v)); if (values.length > this.maxCols) this.maxCols = values.length; }
    setFrozenRows() { count('setFrozenRows', 'w'); }
    autoResizeColumns() { count('autoResizeColumns', 'w'); }
    deleteRows() { throw new Error('deleteRows não deve ser usado'); }
    deleteRow() { throw new Error('deleteRow não deve ser usado'); }
  }

  class Range {
    constructor(sheet, row, col, rows, cols, lazy) {
      if (row < 1 || col < 1 || rows < 1 || cols < 1) throw new Error('Range inválido');
      if (row + rows - 1 > sheet.maxRows || col + cols - 1 > sheet.maxCols) {
        if (col + cols - 1 > sheet.maxCols && row + rows - 1 <= sheet.maxRows && !lazy) sheet.maxCols = col + cols - 1;
        else throw new Error('Exception: Those rows are out of bounds.');
      }
      Object.assign(this, {sheet, row, col, rows, cols});
    }
    each(fn) { for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) fn(this.row + r, this.col + c, r, c); }
    getRow() { return this.row; }
    getNumRows() { return this.rows; }
    getValues() { count('getValues', 'r', this.rows * this.cols); const out = []; for (let r = 0; r < this.rows; r++) { const line = []; for (let c = 0; c < this.cols; c++) { const v = this.sheet.get(this.row + r, this.col + c); line.push(v instanceof Date ? new Date(v.getTime()) : v); } out.push(line); } return out; }
    getValue() { return this.getValues()[0][0]; }
    getFormulas() { count('getFormulas', 'r'); return Array.from({length: this.rows}, () => Array(this.cols).fill('')); }
    setValues(values) {
      if (values.length !== this.rows || values.some(line => line.length !== this.cols)) throw new Error(`Dimensões incompatíveis: dados ${values.length}x${values[0] && values[0].length}, range ${this.rows}x${this.cols}`);
      count('setValues', 'w', this.rows * this.cols); values.forEach((line, r) => line.forEach((v, c) => this.sheet.set(this.row + r, this.col + c, v))); return this;
    }
    setValue(v) { count('setValue', 'w', 1); this.sheet.set(this.row, this.col, v); return this; }
    clearContent() { count('clearContent', 'w', this.rows * this.cols); this.each((r, c) => this.sheet.set(r, c, '')); return this; }
    clearDataValidations() { count('clearDataValidations', 'w'); this.each((r, c) => { const k = this.sheet.key(r, c); this.sheet.checkbox.delete(k); delete this.sheet.validations[k]; }); return this; }
    insertCheckboxes() { count('insertCheckboxes', 'w'); this.each((r, c) => { const k = this.sheet.key(r, c); this.sheet.checkbox.add(k); if (this.sheet.cells[k] === undefined) this.sheet.cells[k] = false; }); return this; }
    setDataValidation(rule) { count('setDataValidation', 'w'); this.each((r, c) => { this.sheet.validations[this.sheet.key(r, c)] = rule; if (rule && rule.checkbox) this.insertCheckboxes(); }); return this; }
    setNumberFormat(format) { count('setNumberFormat', 'w'); this.each((r, c) => { const k = this.sheet.key(r, c); if (format === '@') this.sheet.textFmt.add(k); else this.sheet.textFmt.delete(k); }); return this; }
    setFontWeight() { return this; } setBackground() { return this; } setFontColor() { count('format', 'w'); return this; }
    createTextFinder(text) {
      const range = this; let entire = false, matchCase = false;
      const finder = {
        matchEntireCell(v) { entire = v; return finder; }, matchCase(v) { matchCase = v; return finder; },
        findNext() {
          count('findNext', 'r');
          for (let r = 0; r < range.rows; r++) for (let c = 0; c < range.cols; c++) {
            let v = String(range.sheet.get(range.row + r, range.col + c)), t = String(text);
            if (!matchCase) { v = v.toLowerCase(); t = t.toLowerCase(); }
            if (entire ? v === t : v.includes(t)) return new Range(range.sheet, range.row + r, range.col + c, 1, 1);
          }
          return null;
        }
      };
      return finder;
    }
  }

  class Spreadsheet {
    constructor(name) { this.id = 'SS_' + crypto.randomUUID(); this.name = name; this.sheets = [new Sheet(this, 'Página1')]; spreadsheets[this.id] = this; }
    getId() { return this.id; }
    getName() { return this.name; }
    getSheetByName(name) { count('getSheetByName'); return this.sheets.find(sheet => sheet.name === name) || null; }
    insertSheet(name) { count('insertSheet', 'w'); const sheet = new Sheet(this, name); this.sheets.push(sheet); return sheet; }
    getSheets() { return this.sheets.slice(); }
  }

  const cacheStore = {};
  const cache = {
    get(key) { stats.cache++; const item = cacheStore[key]; if (!item || item.expires < Date.now()) return null; return item.value; },
    getAll(keys) { stats.cache++; const out = {}; keys.forEach(key => { const v = cache.get(key); stats.cache--; if (v != null) out[key] = v; }); return out; },
    put(key, value, seconds = 600) { stats.cache++; if (String(value).length > 100000) throw new Error('Argument too large'); cacheStore[key] = {value: String(value), expires: Date.now() + seconds * 1000}; },
    remove(key) { stats.cache++; delete cacheStore[key]; },
    removeAll(keys) { stats.cache++; keys.forEach(key => delete cacheStore[key]); }
  };
  const propertyStore = {};
  const properties = {getProperty(key) { stats.properties++; return key in propertyStore ? propertyStore[key] : null; }, setProperty(key, value) { stats.properties++; propertyStore[key] = String(value); return properties; },
    getProperties() { stats.properties++; return Object.assign({}, propertyStore); }, deleteProperty(key) { stats.properties++; delete propertyStore[key]; return properties; }};
  let locked = false;
  const lock = {tryLock() { stats.lock++; if (locked && !options.reentrantLock) return false; locked = true; return true; }, waitLock() { stats.lock++; locked = true; }, releaseLock() { locked = false; }, hasLock() { return locked; }};

  const pad = n => String(n).padStart(2, '0');
  const globals = {
    SpreadsheetApp: {
      getActiveSpreadsheet() { return spreadsheets[activeId]; },
      openById(id) { const ss = spreadsheets[id]; if (!ss) throw new Error('Planilha não encontrada ' + id); return ss; },
      create(name) { return new Spreadsheet(name); },
      flush() { count('flush'); },
      newDataValidation() { const rule = {}; const builder = {requireValueInList(list) { rule.list = list; return builder; }, requireNumberGreaterThanOrEqualTo(n) { rule.min = n; return builder; }, requireCheckbox() { rule.checkbox = true; return builder; }, setAllowInvalid() { return builder; }, build() { return rule; }}; return builder; }
    },
    CacheService: {getScriptCache: () => cache, getDocumentCache: () => cache},
    PropertiesService: {getDocumentProperties: () => properties, getScriptProperties: () => properties},
    LockService: {getDocumentLock: () => lock, getScriptLock: () => lock},
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate(date, tz, pattern) { const d = new Date(date); return pattern.replace("'T'", 'T').replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate())).replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds())); },
      sleep() {},
      base64Decode: data => Array.from(Buffer.from(String(data), 'base64')),
      base64Encode: bytes => Buffer.from(typeof bytes === 'string' ? bytes : bytes).toString('base64'),
      newBlob(data, contentType, name) { const bytes = typeof data === 'string' ? Array.from(Buffer.from(data, 'utf8')) : Array.from(data || []); return {getBytes: () => bytes.slice(), getContentType: () => contentType || '', getName: () => name || '', getDataAsString: () => Buffer.from(bytes).toString('utf8')}; }
    },
    DriveApp: {getFileById: id => ({setTrashed() { delete spreadsheets[id]; }, makeCopy: name => ({getId: () => 'COPY', getName: () => name, getUrl: () => 'https://drive/copy'})}), getFolderById: () => ({})},
    ScriptApp: {getOAuthToken: () => 'TOKEN_MOCK', getProjectTriggers: () => [], newTrigger: () => ({timeBased: () => ({everyWeeks: () => ({atHour: () => ({create: () => ({getUniqueId: () => 'T1'})})})})}), deleteTrigger() {}},
    HtmlService: {createTemplateFromFile: () => ({evaluate: () => ({setTitle() { return this; }, addMetaTag() { return this; }, setXFrameOptionsMode() { return this; }})}), createHtmlOutputFromFile: () => ({getContent: () => ''}), createHtmlOutput: html => ({getContent: () => html, setTitle() { return this; }, addMetaTag() { return this; }}), XFrameOptionsMode: {ALLOWALL: 'ALLOWALL'}},
    Session: {getActiveUser: () => ({getEmail: () => ''})},
    UrlFetchApp: {fetch: options.urlFetch || (() => { throw new Error('UrlFetchApp indisponível no mock'); }), fetchAll(requests) { return requests.map(request => globals.UrlFetchApp.fetch(request.url, request)); }},
    console: options.quiet ? {log() {}, warn() {}, error() {}} : console
  };
  const main = new Spreadsheet('MAIN');
  activeId = main.id;
  return {globals, stats, main, spreadsheets, resetStats() { Object.keys(stats).forEach(key => { stats[key] = key === 'byMethod' ? {} : 0; }); }};
}

module.exports = {createGas};
