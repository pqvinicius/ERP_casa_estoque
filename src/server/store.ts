/**
 * Persistência da "planilha" da Casa em SQLite (node:sqlite, sem dependências nativas).
 *  - cada aba vira a tabela "sheet:<ABA>" com _row (linha da aba), c1..cN (colunas) e _types (datas/booleanos da linha);
 *  - cada aba ganha uma view com os nomes do cabeçalho, para consultas em SQL: SELECT * FROM "produtos";
 *  - propriedades (tokens das fontes gratuitas, ambiente) ficam num ARQUIVO SEPARADO (fora dos backups);
 *  - gatilhos ficam numa tabela própria;
 *  - flush() grava só as linhas alteradas, numa transação.
 */
import {DatabaseSync} from 'node:sqlite';
import {Sheet, Spreadsheet, type Cell} from './sheets.ts';

const q = (name: string): string => '"' + String(name).replace(/"/g, '""') + '"';
const dataTable = (sheet: string): string => 'sheet:' + sheet;

function encode(value: Cell | undefined): {value: string | number | null; type?: 'd' | 'b'} {
  if (value === undefined || value === '') return {value: null};
  if (value instanceof Date) return {value: isNaN(value.getTime()) ? null : value.toISOString(), type: 'd'};
  if (typeof value === 'boolean') return {value: value ? 1 : 0, type: 'b'};
  return {value: value as string | number};
}

function decode(value: unknown, type: string | undefined): Cell | undefined {
  if (value === null || value === undefined) return undefined;
  if (type === 'd') return new Date(String(value));
  if (type === 'b') return Number(value) === 1;
  if (typeof value === 'bigint') return Number(value);
  return value as Cell;
}

export class Store {
  db: DatabaseSync;
  secrets: DatabaseSync;
  private columns = new Map<string, number>();

  /** file: banco da Casa; secretsFile: propriedades (tokens), que não entram no backup. */
  constructor(file: string, secretsFile = ':memory:') {
    this.db = new DatabaseSync(file);
    this.secrets = new DatabaseSync(secretsFile);
    this.secrets.exec('CREATE TABLE IF NOT EXISTS app_properties (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (scope, key))');
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS app_sheets (name TEXT PRIMARY KEY, position INTEGER NOT NULL, max_rows INTEGER NOT NULL, max_cols INTEGER NOT NULL, extra TEXT NOT NULL DEFAULT '{}');
      CREATE TABLE IF NOT EXISTS app_triggers (id TEXT PRIMARY KEY, handler TEXT NOT NULL, every_weeks INTEGER, at_hour INTEGER, last_run TEXT);
    `);
  }

  /** Carrega todas as abas na planilha principal. */
  load(ss: Spreadsheet): void {
    const sheets = this.db.prepare('SELECT name, max_rows, max_cols, extra FROM app_sheets ORDER BY position').all() as Array<{name: string; max_rows: number; max_cols: number; extra: string}>;
    ss.sheets = [];
    for (const meta of sheets) {
      const sheet = new Sheet(ss, meta.name, Number(meta.max_rows), Number(meta.max_cols));
      const extra = JSON.parse(meta.extra || '{}');
      (extra.checkbox || []).forEach((k: string) => sheet.checkbox.add(k));
      (extra.textFmt || []).forEach((k: string) => sheet.textFmt.add(k));
      sheet.validations = extra.validations || {};
      this.ensureTable(meta.name, sheet.maxCols);
      const cols = this.columns.get(meta.name) || 0;
      const rows = this.db.prepare(`SELECT * FROM ${q(dataTable(meta.name))}`).all() as Array<Record<string, unknown>>;
      for (const row of rows) {
        const types = JSON.parse(String(row._types || '{}'));
        const line: Cell[] = [];
        for (let c = 1; c <= cols; c++) { const v = decode(row['c' + c], types[c]); if (v !== undefined) line[c - 1] = v; }
        if (line.length) sheet.rows.set(Number(row._row), line);
      }
      ss.sheets.push(sheet);
    }
    if (!ss.sheets.length) { const first = new Sheet(ss, 'Página1'); first.metaDirty = true; ss.sheets.push(first); }
  }

  private ensureTable(name: string, maxCols: number): void {
    const table = q(dataTable(name));
    if (!this.columns.has(name)) {
      this.db.exec(`CREATE TABLE IF NOT EXISTS ${table} (_row INTEGER PRIMARY KEY, _types TEXT)`);
      const existing = (this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{name: string}>).filter(col => /^c\d+$/.test(col.name)).length;
      this.columns.set(name, existing);
    }
    let have = this.columns.get(name) || 0;
    while (have < maxCols) { have++; this.db.exec(`ALTER TABLE ${table} ADD COLUMN c${have}`); }
    this.columns.set(name, have);
  }

  /** View com os nomes do cabeçalho (linha 1), em minúsculas: SELECT * FROM "produtos". */
  private refreshView(sheet: Sheet): void {
    const headers = (sheet.rows.get(1) || []).map((h, i) => ({name: String(h ?? '').trim(), col: i + 1})).filter(h => h.name && !/^_/.test(h.name));
    const seen = new Set<string>(), cols = headers.filter(h => { const k = h.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
    const view = q(sheet.name.toLowerCase());
    this.db.exec(`DROP VIEW IF EXISTS ${view}`);
    if (!cols.length) return;
    this.db.exec(`CREATE VIEW ${view} AS SELECT ${cols.map(h => `c${h.col} AS ${q(h.name)}`).join(', ')} FROM ${q(dataTable(sheet.name))} WHERE _row > 1`);
  }

  /** Grava abas novas, metadados e linhas alteradas, numa transação. */
  flush(ss: Spreadsheet): number {
    const dirty = ss.sheets.filter(sheet => sheet.metaDirty || sheet.dirtyRows.size);
    if (!dirty.length) return 0;
    let written = 0;
    this.db.exec('BEGIN');
    try {
      ss.sheets.forEach((sheet, position) => {
        if (!sheet.metaDirty && !sheet.dirtyRows.size) return;
        this.ensureTable(sheet.name, sheet.maxCols);
        const snap = sheet.snapshot();
        this.db.prepare('INSERT INTO app_sheets (name, position, max_rows, max_cols, extra) VALUES (?, ?, ?, ?, ?) ON CONFLICT(name) DO UPDATE SET position = excluded.position, max_rows = excluded.max_rows, max_cols = excluded.max_cols, extra = excluded.extra')
          .run(sheet.name, position, sheet.maxRows, sheet.maxCols, JSON.stringify(snap.extra));
        const cols = this.columns.get(sheet.name) || 0, table = q(dataTable(sheet.name));
        const upsert = this.db.prepare(`INSERT OR REPLACE INTO ${table} (_row, _types${Array.from({length: cols}, (_, i) => ', c' + (i + 1)).join('')}) VALUES (?, ?${', ?'.repeat(cols)})`);
        const remove = this.db.prepare(`DELETE FROM ${table} WHERE _row = ?`);
        for (const r of sheet.dirtyRows) {
          const line = sheet.rows.get(r);
          if (!line) { remove.run(r); written++; continue; }
          const types: Record<number, string> = {}, values: Array<string | number | null> = [];
          for (let c = 1; c <= cols; c++) { const e = encode(line[c - 1]); values.push(e.value); if (e.type) types[c] = e.type; }
          upsert.run(r, Object.keys(types).length ? JSON.stringify(types) : null, ...values);
          written++;
        }
        if (sheet.metaDirty || sheet.dirtyRows.has(1)) this.refreshView(sheet);
        sheet.dirtyRows.clear(); sheet.metaDirty = false;
      });
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return written;
  }

  getProperty(scope: string, key: string): string | null {
    const row = this.secrets.prepare('SELECT value FROM app_properties WHERE scope = ? AND key = ?').get(scope, key) as {value: string} | undefined;
    return row ? row.value : null;
  }
  setProperty(scope: string, key: string, value: string): void { this.secrets.prepare('INSERT OR REPLACE INTO app_properties (scope, key, value) VALUES (?, ?, ?)').run(scope, key, value); }
  deleteProperty(scope: string, key: string): void { this.secrets.prepare('DELETE FROM app_properties WHERE scope = ? AND key = ?').run(scope, key); }
  getProperties(scope: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const row of this.secrets.prepare('SELECT key, value FROM app_properties WHERE scope = ?').all(scope) as Array<{key: string; value: string}>) out[row.key] = row.value;
    return out;
  }

  triggers(): Array<{id: string; handler: string; every_weeks: number; at_hour: number; last_run: string | null}> { return this.db.prepare('SELECT * FROM app_triggers').all() as never; }
  addTrigger(id: string, handler: string, everyWeeks: number, atHour: number): void { this.db.prepare('INSERT INTO app_triggers (id, handler, every_weeks, at_hour) VALUES (?, ?, ?, ?)').run(id, handler, everyWeeks, atHour); }
  deleteTrigger(id: string): void { this.db.prepare('DELETE FROM app_triggers WHERE id = ?').run(id); }
  markTriggerRun(id: string, when: string): void { this.db.prepare('UPDATE app_triggers SET last_run = ? WHERE id = ?').run(when, id); }

  /** Cópia consistente do banco (backup), sem parar o app. */
  backupTo(file: string): void { this.db.exec(`VACUUM INTO ${"'" + file.replace(/'/g, "''") + "'"}`); }
  close(): void { this.db.close(); this.secrets.close(); }
}
