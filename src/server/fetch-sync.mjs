// Executado como processo filho por UrlFetchApp.fetch (gas-services.ts): faz UMA requisição HTTP e devolve o resultado.
// O domínio chama UrlFetchApp de forma síncrona (como no Apps Script); este processo curto mantém essa semântica.
// Entrada (stdin): {url, method, headers, payload, contentType, followRedirects, timeoutMs}. Saída (stdout): {code, text} ou {error}.
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => { input += chunk; });
process.stdin.on('end', async () => {
  try {
    const request = JSON.parse(input);
    const headers = Object.assign({}, request.headers || {});
    if (request.contentType && !Object.keys(headers).some(k => k.toLowerCase() === 'content-type')) headers['Content-Type'] = request.contentType;
    const response = await fetch(request.url, {
      method: String(request.method || 'get').toUpperCase(),
      headers,
      body: request.payload == null ? undefined : (typeof request.payload === 'string' ? request.payload : JSON.stringify(request.payload)),
      redirect: request.followRedirects === false ? 'manual' : 'follow',
      signal: AbortSignal.timeout(request.timeoutMs || 30000)
    });
    process.stdout.write(JSON.stringify({code: response.status, text: await response.text()}));
  } catch (error) {
    process.stdout.write(JSON.stringify({error: String(error && error.cause && error.cause.message || error && error.message || error)}));
  }
});
