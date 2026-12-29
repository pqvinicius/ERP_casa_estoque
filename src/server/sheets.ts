/**
 * Motor de "planilha" em memória com a mesma semântica que o domínio (src/domain) espera do Google Sheets:
 * conversão de valores digitados, checkbox que guarda FALSE, limite de linhas, TextFinder.
 * É a mesma semântica validada pelo dev/gas-mock.js, sem a contagem de chamadas e com
 * registro do que mudou (linhas sujas), para o store gravar no SQLite apenas o necessário.
 */
import {randomUUID} from 'node:crypto';

export type Cell = string | number | boolean | Date;

export interface SheetExtra {
  checkbox: string[];
  textFmt: string[];
  validations: Record<string, unknown>;
}

export interface SheetSnapshot {
  name: string;
  maxRows: number;
  maxCols: number;
  rows: Map<number, Cell[]>;
  extra: SheetExtra;
}

/** Conversão de valores digitados como no Sheets ('123' → 123, 'TRUE' → true, '2026-01-02' → Date), exceto em células de texto ('@'). */
export function convertCell(value: unknown, textFormat: boolean): Cell {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return value instanceof Date ? new Date(value.getTime()) : (value as Cell);
  if (value.startsWith("'")) return value.slice(1);
  if (textFormat) return value;
  if (/^(TRUE|FALSE)$/i.test(value)) return value.toUpperCase() === 'TRUE';
  if (/^-?\d+(\.\d+)?$/.test(value) && value.length < 16 && !/^0\d/.test(value)) return Number(value);
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  return value;
}

export class Sheet {
  ss: Spreadsheet;
  name: string;
  maxRows: number;
  maxCols: number;
  rows = new Map<number, Cell[]>();
  checkbox = new Set<string>();
  textFmt = new Set<string>();
  validations: Record<string, unknown> = {};
  dirtyRows = new Set<number>();
  metaDirty = false;
  private lastRowCache: number | null = null;

  /** Checkboxes e validações também contam para getLastRow(): mudou, recalcula. */
  touchLayout(): void { this.lastRowCache = null; this.metaDirty = true; }

  constructor(ss: Spreadsheet, name: string, rows = 1000, cols = 26) {
    this.ss = ss; this.name = name; this.maxRows = rows; this.maxCols = cols;
  }

  key(r: number, c: number): string { return r + ',' + c; }

  get(r: number, c: number): Cell {
    const v = this.rows.get(r)?.[c - 1];
    if (v === undefined || v === '') return this.checkbox.has(this.key(r, c)) ? false : '';
    return v;
  }

  set(r: number, c: number, value: unknown): void {
    const k = this.key(r, c);
    let v = convertCell(value, this.textFmt.has(k));
    if (v === '' && this.checkbox.has(k)) v = false;
    const line = this.rows.get(r) || [];
    const before = line[c - 1];
    if (v === '') { if (before === undefined) return; delete line[c - 1]; }
    else line[c - 1] = v;
    if (line.some(cell => cell !== undefined)) this.rows.set(r, line); else this.rows.delete(r);
    this.dirtyRows.add(r); this.lastRowCache = null;
  }

  getName(): string { return this.name; }

  lastRowRaw(): number {
    if (this.lastRowCache !== null) return this.lastRowCache;
    let last = 0;
    for (const r of this.rows.keys()) if (r > last && r <= this.maxRows) last = r;
    for (const k of this.checkbox) { const r = Number(k.split(',')[0]); if (r > last && r <= this.maxRows) last = r; }
    this.lastRowCache = last;
    return last;
  }

  lastColRaw(): number {
    let last = 0;
    for (const line of this.rows.values()) for (let c = line.length; c > last; c--) if (line[c - 1] !== undefined && line[c - 1] !== '') { last = c; break; }
    for (const k of this.checkbox) { const c = Number(k.split(',')[1]); if (c > last) last = c; }
    return Math.min(last, this.maxCols);
  }

  getLastRow(): number { return this.lastRowRaw(); }
  getLastColumn(): number { return this.lastColRaw(); }
  getMaxRows(): number { return this.maxRows; }
  getMaxColumns(): number { return this.maxCols; }

  getRange(a: number | string, b?: number, c?: number, d?: number): Range {
    if (typeof a === 'string') {
      const m = a.match(/^(\d+):(\d+)$/);
      if (!m) throw new Error('Notação A1 não suportada: ' + a);
      return new Range(this, Number(m[1]), 1, Number(m[2]) - Number(m[1]) + 1, this.maxCols);
    }
    return new Range(this, a, b as number, c || 1, d || 1);
  }

  getDataRange(): Range { return new Range(this, 1, 1, Math.max(1, this.lastRowRaw()), Math.max(1, this.lastColRaw()), true); }
  insertRowsAfter(_after: number, n: number): void { this.maxRows += n; this.metaDirty = true; this.lastRowCache = null; }
  appendRow(values: unknown[]): void {
    const row = this.lastRowRaw() + 1;
    if (row > this.maxRows) { this.maxRows = row; this.metaDirty = true; }
    if (values.length > this.maxCols) { this.maxCols = values.length; this.metaDirty = true; }
    values.forEach((v, i) => this.set(row, i + 1, v));
  }
  setFrozenRows(): void {}
  autoResizeColumns(): void {}
  deleteRows(): never { throw new Error('deleteRows não deve ser usado'); }
  deleteRow(): never { throw new Error('deleteRow não deve ser usado'); }

  snapshot(): SheetSnapshot {
    return {name: this.name, maxRows: this.maxRows, maxCols: this.maxCols, rows: this.rows, extra: {checkbox: [...this.checkbox], textFmt: [...this.textFmt], validations: this.validations}};
  }
}

export class Range {
  sheet: Sheet; row: number; col: number; rows: number; cols: number;

  constructor(sheet: Sheet, row: number, col: number, rows: number, cols: number, lazy = false) {
    if (row < 1 || col < 1 || rows < 1 || cols < 1) throw new Error('Range inválido');
    if (row + rows - 1 > sheet.maxRows || col + cols - 1 > sheet.maxCols) {
      if (col + cols - 1 > sheet.maxCols && row + rows - 1 <= sheet.maxRows && !lazy) { sheet.maxCols = col + cols - 1; sheet.metaDirty = true; }
      else throw new Error('Exception: Those rows are out of bounds.');
    }
    this.sheet = sheet; this.row = row; this.col = col; this.rows = rows; this.cols = cols;
  }

  private each(fn: (r: number, c: number) => void): void { for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) fn(this.row + r, this.col + c); }

  getRow(): number { return this.row; }
  getNumRows(): number { return this.rows; }
  getValues(): Cell[][] {
    const out: Cell[][] = [];
    for (let r = 0; r < this.rows; r++) {
      const line: Cell[] = [];
      for (let c = 0; c < this.cols; c++) { const v = this.sheet.get(this.row + r, this.col + c); line.push(v instanceof Date ? new Date(v.getTime()) : v); }
      out.push(line);
    }
    return out;
  }
  getValue(): Cell { return this.getValues()[0][0]; }
  getFormulas(): string[][] { return Array.from({length: this.rows}, () => Array(this.cols).fill('')); }
  setValues(values: unknown[][]): Range {
    if (values.length !== this.rows || values.some(line => line.length !== this.cols)) throw new Error(`Dimensões incompatíveis: dados ${values.length}x${values[0] && values[0].length}, range ${this.rows}x${this.cols}`);
    values.forEach((line, r) => line.forEach((v, c) => this.sheet.set(this.row + r, this.col + c, v)));
    return this;
  }
  setValue(v: unknown): Range { this.sheet.set(this.row, this.col, v); return this; }
  clearContent(): Range { this.each((r, c) => this.sheet.set(r, c, '')); return this; }
  clearDataValidations(): Range {
    this.each((r, c) => { const k = this.sheet.key(r, c); this.sheet.checkbox.delete(k); delete this.sheet.validations[k]; this.sheet.dirtyRows.add(r); });
    this.sheet.touchLayout(); return this;
  }
  insertCheckboxes(): Range {
    this.each((r, c) => { const k = this.sheet.key(r, c); this.sheet.checkbox.add(k); if (this.sheet.get(r, c) === '') this.sheet.set(r, c, false); });
    this.sheet.touchLayout(); return this;
  }
  setDataValidation(rule: {checkbox?: boolean} | null): Range {
    this.each((r, c) => { this.sheet.validations[this.sheet.key(r, c)] = rule; });
    if (rule && rule.checkbox) this.insertCheckboxes();
    this.sheet.metaDirty = true; return this;
  }
  setNumberFormat(format: string): Range {
    this.each((r, c) => { const k = this.sheet.key(r, c); if (format === '@') this.sheet.textFmt.add(k); else this.sheet.textFmt.delete(k); });
    this.sheet.metaDirty = true; return this;
  }
  setFontWeight(): Range { return this; }
  setBackground(): Range { return this; }
  setFontColor(): Range { return this; }
  createTextFinder(text: string) {
    const range = this; let entire = false, matchCase = false;
    const finder = {
      matchEntireCell(v: boolean) { entire = v; return finder; },
      matchCase(v: boolean) { matchCase = v; return finder; },
      findNext(): Range | null {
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

export class Spreadsheet {
  id: string; name: string; sheets: Sheet[] = []; persistent: boolean;

  constructor(name: string, options: {id?: string; persistent?: boolean; empty?: boolean} = {}) {
    this.id = options.id || 'SS_' + randomUUID(); this.name = name; this.persistent = Boolean(options.persistent);
    if (!options.empty) this.sheets.push(new Sheet(this, 'Página1'));
  }
  getId(): string { return this.id; }
  getName(): string { return this.name; }
  getSheetByName(name: string): Sheet | null { return this.sheets.find(sheet => sheet.name === name) || null; }
  insertSheet(name: string): Sheet { const sheet = new Sheet(this, name); sheet.metaDirty = true; this.sheets.push(sheet); return sheet; }
  getSheets(): Sheet[] { return this.sheets.slice(); }
}
