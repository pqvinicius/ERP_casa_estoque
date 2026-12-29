/**
 * Ponto de entrada do servidor da Casa: o executável (dois cliques) e o `npm start`.
 *  - inicia o servidor em 127.0.0.1:8787 e abre o navegador;
 *  - se já estiver rodando, só abre o navegador;
 *  - --background (ou CASA_NO_BROWSER=1): não abre o navegador (usado ao iniciar com o computador).
 * Variáveis: CASA_DATA_DIR, CASA_PORT (8787), CASA_HOST (127.0.0.1), CASA_TZ (America/Sao_Paulo), CASA_LOG.
 * O acesso pelo celular (tailscale serve) é ligado em Configurações › Acesso pelo celular, ou com: tailscale serve --bg 8787
 */
import {createRuntime} from './runtime.ts';
import {createHttpServer} from './http.ts';
import {defaultDataDir, openBrowser, alreadyRunning, waitBeforeClosing} from './desktop.ts';
import {isPackaged} from './resources.ts';

const port = Number(process.env.CASA_PORT || 8787);
const host = process.env.CASA_HOST || '127.0.0.1';
const background = process.argv.includes('--background') || Boolean(process.env.CASA_NO_BROWSER);
const localUrl = `http://127.0.0.1:${port}`;

async function start(): Promise<void> {
  if (await alreadyRunning(port)) {
    console.log(`A Casa já está aberta neste computador: ${localUrl}`);
    if (!background) openBrowser(localUrl);
    return;
  }
  const dataDir = defaultDataDir();
  const runtime = createRuntime({dataDir});
  const APP = (runtime.context as {APP: {NAME: string; VERSION: string; SCHEMA_VERSION: string}}).APP;
  const server = createHttpServer({
    runtime, port,
    page: {app: {name: APP.NAME, version: APP.VERSION, schema: APP.SCHEMA_VERSION}},
    log: process.env.CASA_LOG ? line => console.log(new Date().toISOString(), line) : undefined
  });
  server.on('error', (error: NodeJS.ErrnoException) => {
    waitBeforeClosing(error.code === 'EADDRINUSE'
      ? `A porta ${port} já está em uso por outro programa. Feche-o ou defina outra porta (CASA_PORT).`
      : 'Não foi possível iniciar o servidor: ' + error.message);
  });
  server.listen(port, host, () => {
    console.log(`\n  Casa — Estoque e Compras ${APP.VERSION}`);
    console.log(`  Aberto em: ${localUrl}`);
    console.log(`  Seus dados: ${dataDir}`);
    console.log(isPackaged()
      ? '\n  Deixe esta janela aberta enquanto usa o app (ou ative "Iniciar com o computador" em Configurações).'
      : `\n  Para abrir no celular: Configurações › Acesso pelo celular (ou: tailscale serve --bg ${port})`);
    if (!background) openBrowser(localUrl);
  });

  const timer = setInterval(() => { try { runtime.runDueTriggers(); } catch (error) { console.error(error); } }, 60 * 60 * 1000);
  const stop = () => { clearInterval(timer); server.close(); runtime.close(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

start().catch(error => waitBeforeClosing('Não foi possível iniciar a Casa: ' + ((error as Error)?.stack || error)));
