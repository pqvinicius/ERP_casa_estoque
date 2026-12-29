/**
 * Servidor do E2E: o servidor REAL da Casa (src/server: runtime + SQLite em memória + HTTP),
 * com respostas externas simuladas (NFC-e, bases de produtos) e ganchos de teste no navegador:
 *  - latência simulada por chamada (__rpcDelay, __delayFor[método]);
 *  - rede caída (__networkDown) → fetch rejeita como o navegador ("Failed to fetch");
 *  - falha forçada (__failNext = 'método') → erro de backend sem executar;
 *  - registro das chamadas (__rpcLog).
 * Uso: node dev/e2e-server.js [porta]
 */
'use strict';
const path = require('path');
const {createRuntime} = require('../src/server/runtime.ts');
const {createHttpServer} = require('../src/server/http.ts');

const webDir = path.join(__dirname, '..', 'src', 'web');

function createApp(options = {}) {
  const pages = options.nfcePages || {};
  const runtime = createRuntime({dataDir: ':memory:', quiet: true, urlFetch: url => {
    const page = Object.keys(pages).find(prefix => url.startsWith(prefix));
    if (!page) throw new Error('Exception: DNS error: ' + url);
    return {code: pages[page].code || 200, text: pages[page].html};
  }});
  if (options.seed !== false) runtime.call('seedDemoData');
  const hooks = `<script>
window.__rpcLog=[];window.__rpcDelay=${options.delay || 700};window.__failNext=null;window.__delayFor={};
(function(){const realFetch=window.fetch.bind(window);
window.fetch=function(input,init){const url=String(input&&input.url||input),m=url.match(/(?:^|\\/)api\\/([A-Za-z0-9]+)$/);if(!m)return realFetch(input,init);
  const method=m[1];let args=[];try{args=JSON.parse(init&&init.body||'{}').args||[];}catch(e){}
  if(window.__networkDown){window.__rpcLog.push({method,args,at:performance.now(),offline:true});return new Promise((_,reject)=>setTimeout(()=>reject(new TypeError('Failed to fetch')),50));}
  const shouldFail=window.__failNext===method;if(shouldFail)window.__failNext=null;window.__rpcLog.push({method,args,at:performance.now()});
  const delay=window.__delayFor[method]??window.__rpcDelay;
  const response=shouldFail?Promise.resolve(new Response(JSON.stringify({error:'Falha simulada do backend'}),{status:400,headers:{'content-type':'application/json'}})):realFetch(input,init);
  return response.then(res=>new Promise(resolve=>setTimeout(()=>resolve(res),delay)));};
})();
</script>`;
  const APP = runtime.context.APP;
  const server = createHttpServer({
    runtime, port: 8787, frameAncestors: '*', // T17 embute o app num iframe de outra origem (sem permissão de câmera)
    page: {webDir, app: {name: APP.NAME, version: APP.VERSION, schema: APP.SCHEMA_VERSION}, headExtra: hooks, dropIncludes: options.dropIncludes, missingIncludes: options.missingFiles},
    extraRoutes(req, res) {
      if (req.method !== 'GET' || !req.url.startsWith('/frame')) return false;
      res.writeHead(200, {'content-type': 'text/html'});
      res.end('<!doctype html><body style="margin:0"><iframe id="app" src="http://127.0.0.1:' + req.socket.localPort + '/" style="border:0;width:100vw;height:100vh"></iframe></body>');
      return true;
    }
  });
  return {server, context: runtime.context, runtime};
}

if (require.main === module) { const {server} = createApp(); const port = Number(process.argv[2] || 8787); server.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port)); }
module.exports = {createApp};
