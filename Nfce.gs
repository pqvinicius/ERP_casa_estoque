/**
 * NFC-e gratuita.
 * 1) O QR é interpretado localmente (URL, chave de 44 dígitos, UF, CNPJ, modelo).
 * 2) Opcionalmente, UMA consulta à página pública da SEFAZ via UrlFetchApp (sem custo, sem login),
 *    somente em https://*.gov.br. Se a página exigir CAPTCHA, autenticação ou bloquear, NÃO há tentativa de contorno:
 *    o frontend oferece foto do cupom (OCR) ou entrada manual.
 */

var NFCE_UF_ = {'11':'RO','12':'AC','13':'AM','14':'RR','15':'PA','16':'AP','17':'TO','21':'MA','22':'PI','23':'CE','24':'RN','25':'PB','26':'PE','27':'AL','28':'SE','29':'BA','31':'MG','32':'ES','33':'RJ','35':'SP','41':'PR','42':'SC','43':'RS','50':'MS','51':'MT','52':'GO','53':'DF'};

function parseNfceQr_(raw) {
  raw = text_(raw);
  var url = /^https?:\/\//i.test(raw) ? raw : '', params = {}, key = '';
  if (url) {
    var query = (url.split('?')[1] || '').split('#')[0];
    query.split('&').forEach(function (pair) { if (!pair) return; var parts = pair.split('='); try { params[decodeURIComponent(parts[0]).toLowerCase()] = decodeURIComponent((parts.slice(1).join('=') || '').replace(/\+/g, ' ')); } catch (error) {} });
    var p = params.p || params.chnfe || params.chave || '';
    key = (String(p).match(/\d{44}/) || [])[0] || '';
  }
  if (!key) key = (raw.replace(/\s+/g, '').match(/\d{44}/) || [])[0] || '';
  var info = {is_nfce: false, url: url, chave: key, parametros: params};
  if (key) {
    info.uf = NFCE_UF_[key.slice(0, 2)] || ''; info.ano_mes = '20' + key.slice(2, 4) + '-' + key.slice(4, 6);
    info.cnpj = key.slice(6, 20); info.modelo = key.slice(20, 22); info.serie = key.slice(22, 25); info.numero = String(Number(key.slice(25, 34)));
    info.is_nfce = info.modelo === '65' || info.modelo === '59' || (!!url && /nfce|sefaz|fazenda/i.test(url));
  }
  if (!key && url && /nfce|sefaz|fazenda/i.test(url)) info.is_nfce = true;
  return info;
}

/** Somente portais públicos de governo (*.gov.br) com nome de SEFAZ/NFC-e. http é aceito: vários QRs de NFC-e usam http. */
function isAllowedNfceUrl_(url) {
  var match = String(url || '').match(/^https?:\/\/([^\/?#:]+)(?::\d+)?(?:[\/?#]|$)/i);
  if (!match) return false;
  var host = match[1].toLowerCase();
  return /\.gov\.br$/.test(host) && /(sefaz|fazenda|nfce|nfe|sef|set|sefa|sefin|sat)/.test(host);
}

/**
 * Tentativas em ordem, todas GET simples de página pública (sem login, sem CAPTCHA, sem contorno):
 * 1) URL original com validação de certificado;
 * 2) se o erro for de certificado (portais .gov.br com cadeia ICP-Brasil não reconhecida pelo Google), repete sem validação
 *    — risco aceito: página pública, nada é enviado, e o resultado SEMPRE passa pela revisão do usuário;
 * 3) se falhar por rede, tenta o outro esquema (http ↔ https).
 */
function fetchNfcePage_(url) {
  var attempts = [], alternate = /^https:/i.test(url) ? url.replace(/^https:/i, 'http:') : url.replace(/^http:/i, 'https:');
  var plan = [{url: url, validate: true}, {url: url, validate: false, onlyIf: 'cert'}, {url: alternate, validate: false, onlyIf: 'network'}];
  var lastKind = '';
  for (var index = 0; index < plan.length; index++) {
    var step = plan[index];
    if (step.onlyIf && step.onlyIf !== lastKind) continue;
    try {
      var response = UrlFetchApp.fetch(step.url, {muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: step.validate, headers: {'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'pt-BR,pt;q=0.9', 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36'}});
      attempts.push({url: step.url.split('?')[0], validate: step.validate, http_status: response.getResponseCode()});
      return {response: response, attempts: attempts};
    } catch (error) {
      var message = String(error && error.message || error);
      lastKind = /certificate|ssl|handshake|pkix|certificado/i.test(message) ? 'cert' : /permiss|authoriz|autoriza|external_request/i.test(message) ? 'permission' : 'network';
      attempts.push({url: step.url.split('?')[0], validate: step.validate, error: message.slice(0, 240), kind: lastKind});
      if (lastKind === 'permission') break;
    }
  }
  return {response: null, attempts: attempts, kind: lastKind};
}

/** Uma consulta gratuita à página pública. Retorna {status: OK|TEXT|CAPTCHA|UNAVAILABLE|NOT_ALLOWED|NO_ITEMS, message, attempts}. */
function fetchNfcePublic_(url) {
  var info = parseNfceQr_(url);
  if (!info.url || !isAllowedNfceUrl_(info.url)) return {status: 'NOT_ALLOWED', info: info, message: 'Endereço não reconhecido como portal público da SEFAZ (*.gov.br).'};
  var fetched = fetchNfcePage_(info.url), response = fetched.response;
  if (!response) {
    var last = fetched.attempts[fetched.attempts.length - 1] || {};
    var hint = fetched.kind === 'permission' ? 'O script ainda não tem a permissão "Conectar-se a um serviço externo". Execute migrateToLatestVersion() no editor e autorize.' : fetched.kind === 'cert' ? 'Falha de certificado do portal.' : 'O portal não respondeu ao servidor do Google (pode bloquear acessos de fora do Brasil).';
    return {status: 'UNAVAILABLE', info: info, attempts: fetched.attempts, message: hint + ' Detalhe: ' + (last.error || 'sem resposta')};
  }
  var code = response.getResponseCode();
  if (code === 401 || code === 403 || code === 429) return {status: 'CAPTCHA', info: info, http_status: code, attempts: fetched.attempts, message: 'O portal recusou o acesso automatizado (HTTP ' + code + '). Nenhuma tentativa de contorno foi feita.'};
  if (code < 200 || code >= 300) return {status: 'UNAVAILABLE', info: info, http_status: code, attempts: fetched.attempts, message: 'O portal respondeu HTTP ' + code + '.'};
  var html = response.getContentText('UTF-8');
  if (/\uFFFD/.test(html)) html = response.getContentText('ISO-8859-1');
  if (/g-recaptcha|h-captcha|hcaptcha|cf-challenge|turnstile|challenge-platform|captcha/i.test(html) && !/txtTit|Qtde|Vl\. Total|Valor total/i.test(html)) return {status: 'CAPTCHA', info: info, attempts: fetched.attempts, message: 'O portal exige CAPTCHA. Use a foto do cupom ou a entrada manual.'};
  var parsed = parseNfceHtml_(html);
  if (!parsed.items.length) { var fromText = parseNfceText_(htmlToText_(html)); if (fromText.items.length) { fromText.establishment = fromText.establishment || parsed.establishment; fromText.cnpj = fromText.cnpj || parsed.cnpj; fromText.date = fromText.date || parsed.date; fromText.total = fromText.total || parsed.total; parsed = fromText; } }
  if (parsed.items.length) { parsed.cnpj = parsed.cnpj || info.cnpj || ''; return {status: 'OK', info: info, attempts: fetched.attempts, purchase: parsed}; }
  var textContent = htmlToText_(html);
  if (textContent.length > 80) return {status: 'TEXT', info: info, attempts: fetched.attempts, text: textContent.slice(0, 45000)};
  return {status: 'NO_ITEMS', info: info, attempts: fetched.attempts, message: 'A página pública não trouxe itens (' + html.length + ' bytes).'};
}

/**
 * Fallback por TEXTO da página (independe do HTML de cada estado). Cobre, entre outros:
 * SVRS/SP: "DESCRIÇÃO (Código: 123) Qtde.:2 UN: UN Vl. Unit.: 18,90 Vl. Total 37,80"
 * MG:      "DESCRIÇÃO (Código: 123) Qtde total de ítens: 1.0000 UN: UN Valor total R$: R$ 24,90"
 */
function parseNfceText_(text) {
  var flat = String(text || '').replace(/[ \t]+/g, ' ');
  var pattern = /([A-Za-zÀ-ÿ0-9][^()\n]{1,90}?)\s*\(\s*C[óo]d(?:igo|\.)?\s*:?\s*([0-9A-Za-z]*)\s*\)\s*Qtd?e?\.?(?:\s*total\s*de\s*[ií]tens)?\s*:?\s*([\d.,]+)\s*(?:UN\s*:?\s*([A-Za-z]{1,4}))?\s*(?:Vl\.?\s*Unit\.?\s*:?\s*(?:R\$\s*)?([\d.,]+))?\s*(?:Vl\.?\s*Total|Valor\s*total(?:\s*R\$)?)\s*:?\s*(?:R\$\s*)?([\d.,]+)/gi;
  var items = [], match;
  while ((match = pattern.exec(flat))) {
    var description = match[1].replace(/^.*\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\s*/, '').replace(/^(?:\d+\s+)?/, '').replace(/\s+/g, ' ').trim(), quantity = parseNfceQuantity_(match[3]), unit = parseBrNumber_(match[5] || ''), total = parseBrNumber_(match[6]);
    if (!description || !(total > 0)) continue;
    var code = match[2] || '';
    items.push({raw_text: match[0].trim(), description: description, quantity: quantity || 1, unit: match[4] || '', unit_price: unit || (quantity ? Math.round(total / quantity * 100) / 100 : total), total_price: total, code: code, barcode: /^\d{8,14}$/.test(code) && isValidGs1_(code) ? code : '', confidence: 0.95});
  }
  flat = flat.replace(/\s+/g, ' ');
  var cnpj = ((flat.match(/CNPJ:?\s*([\d.\/-]{14,18})/i) || [])[1] || '').replace(/\D/g, '');
  var emission = flat.match(/(?:Emiss[ãa]o|Data\s*de\s*Emiss[ãa]o)\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})\s*(\d{2}:\d{2}(?::\d{2})?)?/i);
  var totalMatch = flat.match(/Valor\s*a\s*pagar\s*R?\$?\s*:?\s*(?:R\$\s*)?([\d.]+,\d{2})/i) || flat.match(/Valor\s*total\s*(?:da\s*nota|R\$)?\s*:?\s*(?:R\$\s*)?([\d.]+,\d{2})\s*$/i);
  return {source: 'NFCE', establishment: '', cnpj: cnpj, date: emission ? emission[3] + '-' + emission[2] + '-' + emission[1] : '', time: emission && emission[4] ? emission[4] : '', total: totalMatch ? parseBrNumber_(totalMatch[1]) : Math.round(items.reduce(function (sum, item) { return sum + item.total_price; }, 0) * 100) / 100, items: items};
}

/**
 * Fallback sem rede: o usuário abre a nota no PRÓPRIO navegador (IP brasileiro), copia o conteúdo e cola no app.
 * Aceita texto copiado da página ou o HTML dela. Nada é consultado; o resultado segue para a revisão obrigatória.
 */
function parsePastedNfce_(content) {
  var raw = String(content == null ? '' : content);
  assert_(raw.replace(/\s+/g, '').length >= 20, 'Cole o conteúdo da página da nota (itens, quantidades e valores).');
  assert_(raw.length <= 200000, 'Conteúdo grande demais. Copie somente a página da nota.');
  var isHtml = /<(?:tr|td|span|div|table)\b/i.test(raw), parsed = isHtml ? parseNfceHtml_(raw) : {items: []};
  var textContent = isHtml ? htmlToText_(raw) : raw;
  if (!parsed.items.length) {
    var fromText = parseNfceText_(textContent);
    if (isHtml) ['establishment', 'cnpj', 'date', 'total'].forEach(function (key) { fromText[key] = fromText[key] || parsed[key]; });
    parsed = fromText;
  }
  if (!parsed.establishment) parsed.establishment = pastedEstablishment_(textContent);
  var key = (textContent.replace(/\s+/g, '').match(/\d{44}/) || [])[0] || '';
  if (!parsed.cnpj && key) parsed.cnpj = key.slice(6, 20);
  return {status: parsed.items.length ? 'OK' : 'NO_ITEMS', purchase: parsed, chave: key, text: textContent.slice(0, 45000)};
}

/** Primeira linha "com cara" de razão social (LTDA, S/A, SUPERMERCADO...) antes do CNPJ. */
function pastedEstablishment_(textContent) {
  var lines = String(textContent || '').split(/\n/).map(function (line) { return line.trim(); }).filter(Boolean).slice(0, 25);
  var hit = lines.filter(function (line) { return /\b(LTDA|S\/?A|EIRELI|ME|EPP|SUPERMERCADO|MERCADO|ATACAD|HIPER|DROGARIA|PADARIA|COMERCIO)\b/i.test(line) && !/CNPJ|Consulta|Documento|Nota Fiscal/i.test(line); })[0];
  return hit ? hit.slice(0, 120) : '';
}

/** Quantidade: "2", "0,532" (BR) ou "1.0000" (MG usa ponto com 4 casas). */
function parseNfceQuantity_(value) {
  var textValue = String(value || '').trim();
  if (/^\d+\.\d{3,4}$/.test(textValue)) return Number(textValue);
  return parseBrNumber_(textValue);
}

/**
 * Diagnóstico para rodar no editor: consulta a última NFC-e lida e mostra o que o portal devolveu.
 * Copie o log e envie para análise. Nada é gravado.
 */
function diagnoseLastNfce() {
  var last = readTable_(TABLES.IMPORTS, {skipIncomplete: true}).filter(function (item) { return normalizeImportType_(item.tipo) === 'NFCE' && /^https?:/i.test(text_(item.origem) || text_(item.texto_raw)); }).pop();
  assert_(last, 'Nenhuma NFC-e lida ainda. Leia o QR pelo app e rode novamente.');
  var url = /^https?:/i.test(text_(last.origem)) ? text_(last.origem) : text_(last.texto_raw).split('\n')[0];
  var info = parseNfceQr_(url), fetched = isAllowedNfceUrl_(info.url) ? fetchNfcePage_(info.url) : {attempts: [], response: null};
  var report = {host: (url.match(/^https?:\/\/([^\/?#]+)/i) || [])[1], permitido: isAllowedNfceUrl_(info.url), tentativas: fetched.attempts};
  if (fetched.response) {
    var html = fetched.response.getContentText('UTF-8'), textContent = htmlToText_(html);
    report.http_status = fetched.response.getResponseCode(); report.bytes = html.length;
    report.itens_html = parseNfceHtml_(html).items.length; report.itens_texto = parseNfceText_(textContent).items.length;
    report.parece_captcha = /captcha|recaptcha|turnstile/i.test(html);
    report.amostra_texto = textContent.replace(/\d{44}/g, '[chave]').slice(0, 1500);
  }
  console.log(JSON.stringify(report, null, 2));
  return report;
}

function decodeHtmlEntities_(value) {
  var named = {nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", aacute: 'á', agrave: 'à', acirc: 'â', atilde: 'ã', eacute: 'é', ecirc: 'ê', iacute: 'í', oacute: 'ó', ocirc: 'ô', otilde: 'õ', uacute: 'ú', ccedil: 'ç', Aacute: 'Á', Agrave: 'À', Acirc: 'Â', Atilde: 'Ã', Eacute: 'É', Ecirc: 'Ê', Iacute: 'Í', Oacute: 'Ó', Ocirc: 'Ô', Otilde: 'Õ', Uacute: 'Ú', Ccedil: 'Ç', ordm: 'º', ordf: 'ª'};
  return String(value || '').replace(/&#x([0-9a-f]+);/gi, function (m, hex) { return String.fromCharCode(parseInt(hex, 16)); })
    .replace(/&#(\d+);/g, function (m, dec) { return String.fromCharCode(Number(dec)); })
    .replace(/&([a-z]+);/gi, function (m, name) { return Object.prototype.hasOwnProperty.call(named, name) ? named[name] : m; });
}

function htmlToText_(html) {
  return decodeHtmlEntities_(String(html || '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .split('\n').map(function (line) { return line.replace(/\s+/g, ' ').trim(); }).filter(Boolean).join('\n');
}

function parseBrNumber_(value) {
  var textValue = String(value == null ? '' : value).replace(/R\$/gi, '').replace(/\s/g, '');
  if (!textValue) return 0;
  if (textValue.indexOf(',') >= 0) textValue = textValue.replace(/\./g, '').replace(',', '.');
  var parsed = Number(textValue); return isFinite(parsed) ? parsed : 0;
}

/** Layout público padrão (SVRS e portais derivados): tabela #tabResult com spans txtTit/Rqtd/RvlUnit/valor. */
function parseNfceHtml_(html) {
  html = String(html || '');
  var clean = function (fragment) { return decodeHtmlEntities_(String(fragment || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); };
  var spanValue = function (block, cls) { var match = block.match(new RegExp('<span[^>]*class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/span>', 'i')); return match ? clean(match[1].replace(/<strong[\s\S]*?<\/strong>/i, '')) : ''; };
  var items = [], rowPattern = /<tr[^>]*id="Item\s*\+?\s*\d+"[^>]*>([\s\S]*?)<\/tr>/gi, match;
  while ((match = rowPattern.exec(html))) {
    var block = match[1], description = spanValue(block, 'txtTit2') || spanValue(block, 'txtTit');
    if (!description) continue;
    var quantity = parseBrNumber_(spanValue(block, 'Rqtd')), unit = parseBrNumber_(spanValue(block, 'RvlUnit')), total = parseBrNumber_(spanValue(block, 'valor'));
    var code = (spanValue(block, 'RCod').match(/[\d]+/) || [])[0] || '';
    items.push({raw_text: clean(block), description: description, quantity: quantity || 1, unit: spanValue(block, 'RUN'), unit_price: unit || (quantity ? Math.round(total / quantity * 100) / 100 : total), total_price: total || Math.round((quantity || 1) * unit * 100) / 100, code: code, barcode: /^\d{8,14}$/.test(code) && isValidGs1_(code) ? code : '', confidence: 0.99});
  }
  var establishment = clean((html.match(/<div[^>]*(?:id="u20"|class="txtTopo")[^>]*>([\s\S]*?)<\/div>/i) || [])[1]);
  var cnpj = ((clean(html.match(/CNPJ:?\s*(?:<[^>]+>\s*)*([\d.\/-]{14,18})/i) ? html.match(/CNPJ:?\s*(?:<[^>]+>\s*)*([\d.\/-]{14,18})/i)[1] : '')).replace(/\D/g, ''));
  var emission = htmlToText_(html).match(/Emiss[ãa]o:?\s*(\d{2})\/(\d{2})\/(\d{4})\s*(\d{2}:\d{2}(?::\d{2})?)?/i);
  var totalMatch = html.match(/class="[^"]*totalNumb[^"]*txtMax[^"]*"[^>]*>([\d.,]+)</i) || html.match(/Valor a pagar R\$:?[\s\S]{0,200}?([\d.]+,\d{2})/i);
  var total = totalMatch ? parseBrNumber_(totalMatch[1]) : items.reduce(function (sum, item) { return sum + item.total_price; }, 0);
  return {source: 'NFCE', establishment: establishment, cnpj: cnpj, date: emission ? emission[3] + '-' + emission[2] + '-' + emission[1] : '', time: emission && emission[4] ? emission[4] : '', total: Math.round(total * 100) / 100, items: items};
}
