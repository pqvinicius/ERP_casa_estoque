/**
 * Servidor HTTP da Casa.
 *  GET  /          → o app (página montada a partir de src/web)
 *  GET  /healthz   → {ok, app: 'casa', version}
 *  GET  /sys/status, POST /sys/tailscale, POST /sys/autostart → acesso pelo celular e inicialização (só no próprio computador)
 *  POST /api/<fn>  → executa a função pública <fn> do domínio com {args: [...]} e devolve {value} ou {error}
 * Sem dependências: node:http. Uma requisição de API por vez chega ao domínio (o domínio é síncrono).
 */
import http from 'node:http';
import {identify, sameOriginApiRequest} from './auth.ts';
import {renderPage, type PageOptions} from './page.ts';
import type {Runtime} from './runtime.ts';
import {tailscaleState, setTailscaleServe, autostartState, setAutostart} from './system.ts';
import {isPackaged} from './resources.ts';

export interface HttpOptions {
  runtime: Runtime;
  page: PageOptions;
  maxBodyBytes?: number;
  log?: (line: string) => void;
  frameAncestors?: string;   // padrão 'none' (o app não pode ser embutido em outra página)
  extraRoutes?: (req: http.IncomingMessage, res: http.ServerResponse) => boolean;
  port?: number;             // porta publicada pelo tailscale serve (padrão 8787)
}

export function createHttpServer(options: HttpOptions): http.Server {
  const {runtime} = options;
  const maxBody = options.maxBodyBytes || 25 * 1024 * 1024;
  const html = renderPage(options.page);
  const version = String((runtime.context as {APP: {VERSION: string}}).APP.VERSION);
  const ancestors = options.frameAncestors || "'none'";
  const securityHeaders: Record<string, string> = {'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': 'frame-ancestors ' + ancestors};
  if (ancestors === "'none'") securityHeaders['X-Frame-Options'] = 'DENY';
  const send = (res: http.ServerResponse, status: number, body: string, type: string): void => {
    res.writeHead(status, Object.assign({'Content-Type': type, 'Cache-Control': 'no-store'}, securityHeaders));
    res.end(body);
  };
  const json = (res: http.ServerResponse, status: number, value: unknown) => send(res, status, JSON.stringify(value), 'application/json; charset=utf-8');

  return http.createServer((req, res) => {
    const who = identify(req);
    if (!who.ok) return json(res, who.status, {error: who.message});
    const url = new URL(req.url || '/', 'http://local');
    if (options.extraRoutes && options.extraRoutes(req, res)) return;

    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, html, 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/healthz') return json(res, 200, {ok: true, app: 'casa', version});

    // Integração com o computador: só quem está no próprio PC (sem identidade da Tailscale).
    if (url.pathname.startsWith('/sys/')) {
      const local = who.morador.login === 'local', port = options.port || 8787;
      if (req.method === 'GET' && url.pathname === '/sys/status') {
        if (!local) return json(res, 200, {local: false, version});
        return json(res, 200, {local: true, packaged: isPackaged(), version, port, dataDir: runtime.dataDir, tailscale: tailscaleState(port), autostart: autostartState()});
      }
      if (req.method === 'POST' && (url.pathname === '/sys/tailscale' || url.pathname === '/sys/autostart')) {
        if (!local) return json(res, 403, {error: 'Só pode ser alterado no próprio computador da Casa.'});
        if (!sameOriginApiRequest(req)) return json(res, 403, {error: 'Requisição recusada (origem inválida).'});
        let body = ''; req.on('data', (c: Buffer) => { body += c; if (body.length > 10000) req.destroy(); });
        req.on('end', () => {
          let enabled = false; try { enabled = Boolean(JSON.parse(body || '{}').enabled); } catch { return json(res, 400, {error: 'JSON inválido.'}); }
          try { json(res, 200, url.pathname === '/sys/tailscale' ? {tailscale: setTailscaleServe(port, enabled)} : {autostart: setAutostart(enabled)}); }
          catch (error) { json(res, 400, {error: (error as Error).message}); }
        });
        return;
      }
      return json(res, 404, {error: 'Não encontrado.'});
    }

    const api = url.pathname.match(/^\/api\/([A-Za-z][A-Za-z0-9]*)$/);
    if (api && req.method === 'POST') {
      if (!sameOriginApiRequest(req)) return json(res, 403, {error: 'Requisição recusada (origem inválida).'});
      const chunks: Buffer[] = []; let size = 0, aborted = false;
      req.on('data', (chunk: Buffer) => { size += chunk.length; if (size > maxBody) { aborted = true; json(res, 413, {error: 'Envio grande demais.'}); req.destroy(); } else chunks.push(chunk); });
      req.on('end', () => {
        if (aborted) return;
        let args: unknown[] = [];
        try { const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); args = Array.isArray(body.args) ? body.args : []; }
        catch { return json(res, 400, {error: 'JSON inválido.'}); }
        const started = Date.now();
        try {
          const value = runtime.call(api[1], args, who.morador);
          json(res, 200, {value: value === undefined ? null : value});
          options.log?.(`${api[1]} ok ${Date.now() - started}ms ${who.morador.login}`);
        } catch (error) {
          const message = (error as Error)?.message || String(error);
          json(res, /^Endpoint inexistente/.test(message) ? 404 : 400, {error: message});
          options.log?.(`${api[1]} erro ${Date.now() - started}ms ${who.morador.login}: ${message.slice(0, 120)}`);
        }
      });
      return;
    }
    json(res, 404, {error: 'Não encontrado.'});
  });
}
