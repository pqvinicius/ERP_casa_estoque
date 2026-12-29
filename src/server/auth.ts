/**
 * Quem está acessando (ver docs/adr/0001). O servidor escuta só em 127.0.0.1; o celular chega pelo `tailscale serve`,
 * que repassa a requisição localmente e informa o Morador nos cabeçalhos Tailscale-User-Login / Tailscale-User-Name.
 *  - com esses cabeçalhos: o Morador é a pessoa da tailnet;
 *  - sem eles: acesso feito no próprio PC (navegador local), Morador "Este computador";
 *  - Tailscale Funnel (internet pública): sempre recusado.
 * Proteção contra CSRF: a API exige o cabeçalho X-Casa-Request (força preflight, que o servidor nunca libera)
 * e, se houver Origin, que ele seja o próprio endereço do app.
 */
import type {IncomingMessage} from 'node:http';
import type {Morador} from './runtime.ts';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const header = (req: IncomingMessage, name: string): string => { const v = req.headers[name.toLowerCase()]; return Array.isArray(v) ? v[0] : (v || ''); };

export type Identity = {ok: true; morador: Morador} | {ok: false; status: number; message: string};

export function identify(req: IncomingMessage): Identity {
  if (!LOOPBACK.has(String(req.socket.remoteAddress))) return {ok: false, status: 403, message: 'Acesso permitido apenas pela Tailscale ou pelo próprio computador.'};
  if (header(req, 'Tailscale-Funnel-Request')) return {ok: false, status: 403, message: 'Este app não pode ser publicado na internet (Tailscale Funnel). Use apenas "tailscale serve".'};
  const login = header(req, 'Tailscale-User-Login').trim();
  if (login) {
    let name = header(req, 'Tailscale-User-Name').trim();
    try { name = decodeURIComponent(escape(name)); } catch { /* nome já em UTF-8 */ }
    return {ok: true, morador: {login, name: name || login}};
  }
  return {ok: true, morador: {login: 'local', name: 'Este computador'}};
}

/** Pedidos de API precisam vir do próprio app (mesma origem) e com o cabeçalho próprio. */
export function sameOriginApiRequest(req: IncomingMessage): boolean {
  if (header(req, 'X-Casa-Request') !== '1') return false;
  const origin = header(req, 'Origin');
  if (!origin) return true;
  try { return new URL(origin).host === header(req, 'Host'); } catch { return false; }
}
