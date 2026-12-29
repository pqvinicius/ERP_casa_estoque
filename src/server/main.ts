/**
 * Ponto de entrada: `node src/server/main.ts` (ou `npm start`).
 * Variáveis: CASA_DATA_DIR (padrão ./data), CASA_PORT (8787), CASA_HOST (127.0.0.1), CASA_TZ (America/Sao_Paulo).
 * Depois de iniciar, publique para os celulares da Casa com:  tailscale serve --bg 8787
 */
import path from 'node:path';
import {createRuntime} from './runtime.ts';
import {createHttpServer} from './http.ts';

const ROOT = path.join(import.meta.dirname, '..', '..');
const dataDir = path.resolve(process.env.CASA_DATA_DIR || path.join(ROOT, 'data'));
const port = Number(process.env.CASA_PORT || 8787);
const host = process.env.CASA_HOST || '127.0.0.1';

const runtime = createRuntime({dataDir});
const APP = (runtime.context as {APP: {NAME: string; VERSION: string; SCHEMA_VERSION: string}}).APP;
const server = createHttpServer({
  runtime,
  page: {webDir: path.join(ROOT, 'src', 'web'), app: {name: APP.NAME, version: APP.VERSION, schema: APP.SCHEMA_VERSION}},
  log: process.env.CASA_LOG ? line => console.log(new Date().toISOString(), line) : undefined
});

server.listen(port, host, () => {
  console.log(`Casa ${APP.VERSION} rodando em http://${host}:${port}  (dados: ${dataDir})`);
  console.log(`Para abrir no celular pela Tailscale: tailscale serve --bg ${port}`);
});

const timer = setInterval(() => { try { runtime.runDueTriggers(); } catch (error) { console.error(error); } }, 60 * 60 * 1000);
const stop = () => { clearInterval(timer); server.close(); runtime.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
