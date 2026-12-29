/**
 * Servidor de desenvolvimento: renderiza Index.html (resolvendo include()) e expõe o backend .gs (mock)
 * via POST /rpc/:método, emulando google.script.run com latência configurável no navegador.
 * Uso: node dev/e2e-server.js [porta]
 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const {loadGas} = require('./load-gas');
const root = path.join(__dirname, '..', 'src', 'web');

function createApp(options = {}) {
  const nfcePages = options.nfcePages || {};
  const {context, gas} = loadGas(path.join(__dirname, '..', 'src', 'domain'), {quiet: true, urlFetch: (url) => {
    const page = Object.keys(nfcePages).find(prefix => url.startsWith(prefix));
    if (!page) throw new Error('DNS error');
    const body = nfcePages[page];
    return {getResponseCode: () => body.code || 200, getContentText: () => body.html};
  }});
  context.setupApp();
  if (options.seed !== false) context.seedDemoData();
  const shim = `<script>
window.__rpcLog=[];window.__rpcDelay=${options.delay || 700};window.__failNext=null;window.__delayFor={};
(function(){function runner(){let ok=()=>{},fail=()=>{};const proxy=new Proxy({},{get(_,prop){
  if(prop==='withSuccessHandler')return fn=>{ok=fn;return proxy;};if(prop==='withFailureHandler')return fn=>{fail=fn;return proxy;};
  return (...args)=>{if(window.__networkDown){window.__rpcLog.push({method:prop,args,at:performance.now(),offline:true});setTimeout(()=>fail({message:'NetworkError: falha de conexão (simulada)'}),50);return;}const shouldFail=window.__failNext===prop;if(shouldFail)window.__failNext=null;window.__rpcLog.push({method:prop,args,at:performance.now()});
    const delay=window.__delayFor[prop]??window.__rpcDelay;
    fetch('/rpc/'+prop,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({args,fail:shouldFail})}).then(r=>r.json()).then(res=>setTimeout(()=>res.error?fail({message:res.error}):ok(res.value),delay));};
}});return proxy;}
window.google={script:{get run(){return runner();}}};})();
</script>`;
  function page() {
    let htmlText = fs.readFileSync(path.join(root, 'Index.html'), 'utf8');
    htmlText = htmlText.replace(/<\?!= include\('([^']+)'\); \?>/g, (m, name) => {
      if ((options.dropIncludes || []).includes(name)) return '';
      if ((options.missingFiles || []).includes(name)) return `<script>(window.__missingPartials=window.__missingPartials||[]).push(${JSON.stringify(name)});</script>`;
      return fs.readFileSync(path.join(root, name + '.html'), 'utf8');
    });
    htmlText = htmlText.replace(/<\?!= JSON\.stringify\(\{version: APP\.VERSION, schema: APP\.SCHEMA_VERSION\}\) \?>/, JSON.stringify({version: context.APP.VERSION, schema: context.APP.SCHEMA_VERSION}));
    return htmlText.replace('<head>', '<head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' + shim);
  }
  function hasDate(value) { if (value instanceof Date) return true; if (value && typeof value === 'object') return Object.values(value).some(hasDate); return false; }
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) { res.writeHead(200, {'content-type': 'text/html; charset=utf-8'}); return res.end(page()); }
    if (req.method === 'GET' && req.url.startsWith('/frame')) { res.writeHead(200, {'content-type': 'text/html'}); return res.end('<!doctype html><body style="margin:0"><iframe id="app" src="' + 'http://127.0.0.1:' + req.socket.localPort + '/" style="border:0;width:100vw;height:100vh"></iframe></body>'); }
    const rpc = req.url.match(/^\/rpc\/([A-Za-z0-9_]+)$/);
    if (req.method === 'POST' && rpc) {
      let body = ''; req.on('data', chunk => body += chunk); req.on('end', () => {
        const {args, fail} = JSON.parse(body || '{}'); let payload;
        try {
          if (fail) throw new Error('Falha simulada do backend');
          if (rpc[1].endsWith('_') || typeof context[rpc[1]] !== 'function') throw new Error('Endpoint inexistente: ' + rpc[1]);
          const value = context[rpc[1]](...(args || []));
          if (hasDate(value)) throw new Error('Resposta contém Date (google.script.run não serializa Date): ' + rpc[1]);
          payload = {value: JSON.parse(JSON.stringify(value === undefined ? null : value))};
        } catch (error) { payload = {error: error.message}; }
        res.writeHead(200, {'content-type': 'application/json'}); res.end(JSON.stringify(payload));
      });
      return;
    }
    res.writeHead(404); res.end();
  });
  return {server, context, gas};
}

if (require.main === module) { const {server} = createApp(); const port = Number(process.argv[2] || 8787); server.listen(port, () => console.log('http://localhost:' + port)); }
module.exports = {createApp};
