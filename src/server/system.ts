/**
 * Integração com o computador, para a pessoa não precisar de terminal (Configurações › Acesso pelo celular):
 *  - Tailscale: detectar, ver se está conectada, ligar/desligar o `tailscale serve` para a porta do app;
 *  - iniciar junto com o computador (só no executável, que tem caminho fixo).
 * Só o próprio computador pode chamar essas ações (ver http.ts).
 */
import {spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {isPackaged} from './resources.ts';

const TAILSCALE_PATHS: Record<string, string[]> = {
  win32: ['C:\\Program Files\\Tailscale\\tailscale.exe', 'C:\\Program Files (x86)\\Tailscale\\tailscale.exe'],
  darwin: ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/usr/local/bin/tailscale', '/opt/homebrew/bin/tailscale'],
  linux: ['/usr/bin/tailscale', '/usr/sbin/tailscale', '/usr/local/bin/tailscale', '/snap/bin/tailscale']
};

export function tailscaleBinary(): string | null {
  if (process.env.CASA_TAILSCALE) return process.env.CASA_TAILSCALE;
  for (const candidate of TAILSCALE_PATHS[process.platform] || []) if (existsSync(candidate)) return candidate;
  const found = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['tailscale'], {encoding: 'utf8', windowsHide: true});
  const first = String(found.stdout || '').split(/\r?\n/).find(Boolean);
  return found.status === 0 && first ? first.trim() : null;
}

function run(bin: string, args: string[]): {ok: boolean; out: string} {
  const result = spawnSync(bin, args, {encoding: 'utf8', timeout: 20000, windowsHide: true});
  const out = String(result.stdout || '') + String(result.stderr || '') + (result.error ? result.error.message : '');
  return {ok: result.status === 0, out: out.trim()};
}

export interface TailscaleState {
  installed: boolean;
  running: boolean;          // conectada à tailnet
  dnsName: string;           // ex.: meu-pc.exemplo.ts.net
  serving: boolean;          // `tailscale serve` aponta para a porta do app
  url: string;               // endereço para abrir no celular
  message: string;           // o que fazer agora, em linguagem simples
  detail?: string;           // saída técnica, para o Diagnóstico
}

/** O `tailscale serve status --json` aponta algum endereço para esta porta? */
export function servesPort(serveJson: unknown, port: number): boolean {
  const web = (serveJson && typeof serveJson === 'object' ? (serveJson as {Web?: Record<string, {Handlers?: Record<string, {Proxy?: string}>}>}).Web : null) || {};
  return Object.values(web).some(site => Object.values(site.Handlers || {}).some(h => new RegExp(`:(${port})(/|$)`).test(String(h.Proxy || ''))));
}

export function tailscaleState(port: number): TailscaleState {
  const bin = tailscaleBinary();
  const base: TailscaleState = {installed: false, running: false, dnsName: '', serving: false, url: '', message: ''};
  if (!bin) return {...base, message: 'Instale a Tailscale neste computador (tailscale.com/download) e entre com a sua conta.'};
  const status = run(bin, ['status', '--json']);
  let parsed: {BackendState?: string; Self?: {DNSName?: string}} = {};
  try { parsed = JSON.parse(status.out.slice(status.out.indexOf('{'))); } catch { /* saída não JSON */ }
  const running = parsed.BackendState === 'Running', dnsName = String(parsed.Self?.DNSName || '').replace(/\.$/, '');
  if (!running) return {...base, installed: true, message: 'Abra a Tailscale neste computador e entre com a sua conta.', detail: status.out.slice(0, 400)};
  const serve = run(bin, ['serve', 'status', '--json']);
  let serving = false;
  try { serving = servesPort(JSON.parse(serve.out.slice(serve.out.indexOf('{')) || '{}'), port); } catch { serving = false; }
  return {
    installed: true, running: true, dnsName, serving, url: serving && dnsName ? `https://${dnsName}` : '',
    message: serving ? 'Pronto: abra este endereço no celular, com a Tailscale ligada.' : 'Toque em "Ativar acesso pelo celular".',
    detail: serving ? undefined : serve.out.slice(0, 400)
  };
}

export function setTailscaleServe(port: number, enabled: boolean): TailscaleState {
  const bin = tailscaleBinary();
  if (!bin) return tailscaleState(port);
  const result = run(bin, enabled ? ['serve', '--bg', String(port)] : ['serve', '--https=443', 'off']);
  const state = tailscaleState(port);
  if (!result.ok && state.serving !== enabled) {
    const permission = /access denied|permission|operator|sudo|elevat/i.test(result.out);
    return {...state, message: permission
      ? (process.platform === 'linux' ? 'A Tailscale pediu permissão. Rode uma vez no terminal: sudo tailscale set --operator=$USER' : 'A Tailscale recusou a permissão. Abra a Tailscale como administrador e tente de novo.')
      : 'Não foi possível mudar o acesso pela Tailscale.', detail: result.out.slice(0, 400)};
  }
  return state;
}

/* ------------------------------ Iniciar com o computador ------------------------------ */

function autostartFile(): string | null {
  const home = os.homedir();
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Casa.vbs');
  if (process.platform === 'darwin') return path.join(home, 'Library', 'LaunchAgents', 'br.casa.estoque.plist');
  if (process.platform === 'linux') return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'autostart', 'casa-estoque.desktop');
  return null;
}

/** Conteúdo do arquivo de inicialização: roda o executável em segundo plano (sem abrir o navegador). */
export function autostartContent(platform: string, exe: string): string {
  if (platform === 'win32') return `CreateObject("WScript.Shell").Run """${exe.replace(/"/g, '""')}"" --background", 0, False\r\n`;
  if (platform === 'darwin') return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>Label</key><string>br.casa.estoque</string><key>ProgramArguments</key><array><string>${exe.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</string><string>--background</string></array><key>RunAtLoad</key><true/></dict></plist>\n`;
  return `[Desktop Entry]\nType=Application\nName=Casa — Estoque e Compras\nExec="${exe.replace(/"/g, '\\"')}" --background\nX-GNOME-Autostart-enabled=true\n`;
}

export function autostartState(): {supported: boolean; enabled: boolean; reason?: string} {
  const file = autostartFile();
  if (!isPackaged()) return {supported: false, enabled: false, reason: 'Disponível no executável. Com npm start, configure pelo sistema.'};
  if (!file) return {supported: false, enabled: false, reason: 'Sistema não suportado.'};
  return {supported: true, enabled: existsSync(file)};
}

export function setAutostart(enabled: boolean): {supported: boolean; enabled: boolean; reason?: string} {
  const file = autostartFile(), state = autostartState();
  if (!state.supported || !file) return state;
  if (enabled) { mkdirSync(path.dirname(file), {recursive: true}); writeFileSync(file, autostartContent(process.platform, process.execPath)); }
  else rmSync(file, {force: true});
  return autostartState();
}
