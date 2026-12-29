/**
 * Arquivos do app (domínio em src/domain e telas em src/web):
 *  - em desenvolvimento, lidos do disco;
 *  - no executável (Node SEA), embutidos nele como "assets" (ver dev/build-exe.mjs).
 * O resto do servidor lê sempre por aqui, sem saber de onde vêm.
 */
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

interface SeaApi { isSea(): boolean; getAsset(key: string, encoding: string): string }
let sea: SeaApi | null = null;
// No executável o código é CommonJS (require existe); em desenvolvimento é ESM (createRequire).
declare const require: NodeRequire | undefined;
try { sea = (typeof require === 'function' ? require : createRequire(import.meta.url))('node:sea') as SeaApi; } catch { sea = null; }

/** Raiz do repositório em desenvolvimento (no executável não é usada para ler arquivos do app). */
export const SOURCE_ROOT = path.join(import.meta.dirname, '..', '..');

export function isPackaged(): boolean { return Boolean(sea && sea.isSea()); }

let manifest: {domain: string[]; web: string[]} | null = null;
function packagedManifest(): {domain: string[]; web: string[]} {
  if (!manifest) manifest = JSON.parse((sea as SeaApi).getAsset('manifest.json', 'utf8'));
  return manifest as {domain: string[]; web: string[]};
}

/** Nomes dos arquivos de domínio (Config.js primeiro: os demais dependem dele). */
export function listDomainFiles(domainDir = path.join(SOURCE_ROOT, 'src', 'domain')): string[] {
  const names = isPackaged() ? packagedManifest().domain : readdirSync(domainDir).filter(f => f.endsWith('.js'));
  return names.slice().sort((a, b) => (a === 'Config.js' ? -1 : b === 'Config.js' ? 1 : a.localeCompare(b)));
}

export function readDomainFile(name: string, domainDir = path.join(SOURCE_ROOT, 'src', 'domain')): string {
  return isPackaged() ? (sea as SeaApi).getAsset('domain/' + name, 'utf8') : readFileSync(path.join(domainDir, name), 'utf8');
}

/** Conteúdo de um arquivo de tela, ou null se não existir. */
export function readWebFile(name: string, webDir = path.join(SOURCE_ROOT, 'src', 'web')): string | null {
  if (isPackaged()) return packagedManifest().web.includes(name) ? (sea as SeaApi).getAsset('web/' + name, 'utf8') : null;
  const file = path.join(webDir, name);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}
