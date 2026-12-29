/**
 * Monta a página do app a partir de src/web/Index.html, resolvendo os parciais (<?!= include('X'); ?>)
 * e os dados de versão. Feito uma vez na inicialização (os arquivos não mudam com o servidor rodando).
 */
import {readFileSync, existsSync} from 'node:fs';
import path from 'node:path';

export interface PageOptions {
  webDir: string;
  app: {version: string; schema: string; name?: string};
  headExtra?: string;       // ex.: ganchos de teste do E2E
  dropIncludes?: string[];  // E2E: simula parcial ausente
  missingIncludes?: string[];
}

export function renderPage(options: PageOptions): string {
  let html = readFileSync(path.join(options.webDir, 'Index.html'), 'utf8');
  html = html.replace(/<\?!= include\('([^']+)'\); \?>/g, (_m, name: string) => {
    if ((options.dropIncludes || []).includes(name)) return '';
    const file = path.join(options.webDir, name + '.html');
    if ((options.missingIncludes || []).includes(name) || !existsSync(file)) return `<script>(window.__missingPartials=window.__missingPartials||[]).push(${JSON.stringify(name)});</script>`;
    return readFileSync(file, 'utf8');
  });
  html = html.replace(/<\?!= JSON\.stringify\(\{version: APP\.VERSION, schema: APP\.SCHEMA_VERSION\}\) \?>/, JSON.stringify(options.app));
  if (/<\?/.test(html)) throw new Error('Index.html tem scriptlet não suportado pelo servidor local.');
  const title = `<title>${String(options.app.name || 'Casa').replace(/[<&]/g, '')}</title>`;
  return html.replace('<head>', '<head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' + title + (options.headExtra || ''));
}
