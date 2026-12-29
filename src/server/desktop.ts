/**
 * Comportamento de aplicativo de computador (o executável e o `npm start`):
 *  - pasta de dados: CASA_DATA_DIR, ou a pasta do usuário no executável, ou ./data em desenvolvimento;
 *  - uma instância só: se o app já está rodando nessa porta, só abre o navegador;
 *  - abre o navegador depois de iniciar (exceto com --background ou CASA_NO_BROWSER).
 */
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {isPackaged, SOURCE_ROOT} from './resources.ts';

export function defaultDataDir(): string {
  if (process.env.CASA_DATA_DIR) return path.resolve(process.env.CASA_DATA_DIR);
  if (!isPackaged()) return path.join(SOURCE_ROOT, 'data');
  const home = os.homedir();
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Casa');
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Casa');
  return path.join(process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'casa');
}

export function openBrowser(url: string): void {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd as string, args as string[], {detached: true, stdio: 'ignore', windowsHide: true}).on('error', () => {}).unref(); } catch { /* sem navegador: o endereço aparece na janela */ }
}

/** O app já responde nesta porta? (outra janela aberta, ou iniciado com o computador) */
export async function alreadyRunning(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/healthz`, {signal: AbortSignal.timeout(1500)});
    const body = await response.json() as {ok?: boolean; app?: string};
    return Boolean(body && body.ok && body.app === 'casa');
  } catch { return false; }
}

/** No executável, a janela não pode sumir antes de a pessoa ler o erro. */
export function waitBeforeClosing(message: string): void {
  console.error('\n' + message);
  if (!isPackaged() || !process.stdin.isTTY) { process.exit(1); return; }
  console.error('\nPressione Enter para fechar.');
  process.stdin.resume(); process.stdin.once('data', () => process.exit(1));
}
