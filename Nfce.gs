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

function isAllowedNfceUrl_(url) {
  var match = String(url || '').match(/^https:\/\/([^\/?#:]+)(?::\d+)?(?:[\/?#]|$)/i);
  if (!match) return false;
  var host = match[1].toLowerCase();
  return /\.gov\.br$/.test(host) && /(sefaz|fazenda|nfce|nfe|sef|set|sefa|sefin|sat)/.test(host);
}

/** Uma chamada gratuita à página pública. Retorna {status: OK|TEXT|CAPTCHA|UNAVAILABLE|NOT_ALLOWED|NO_ITEMS}. */
function fetchNfcePublic_(url) {
  var info = parseNfceQr_(url);
  if (!info.url || !isAllowedNfceUrl_(info.url)) return {status: 'NOT_ALLOWED', info: info, message: 'Endereço não reconhecido como portal público da SEFAZ (https://*.gov.br).'};
  var response;
  try {
    response = UrlFetchApp.fetch(info.url, {muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: true, headers: {'Accept': 'text/html', 'User-Agent': 'Mozilla/5.0 (compatible; CasaEstoque/' + APP.VERSION + '; uso domestico)'}});
  } catch (error) { return {status: 'UNAVAILABLE', info: info, message: 'Portal indisponível: ' + error.message}; }
  var code = response.getResponseCode();
  if (code === 401 || code === 403 || code === 429) return {status: 'CAPTCHA', info: info, http_status: code, message: 'O portal restringiu o acesso automatizado. Nenhuma tentativa de contorno foi feita.'};
  if (code < 200 || code >= 300) return {status: 'UNAVAILABLE', info: info, http_status: code, message: 'Portal respondeu HTTP ' + code + '.'};
  var html = response.getContentText('UTF-8');
  if (/\uFFFD/.test(html)) html = response.getContentText('ISO-8859-1');
  if (/captcha|g-recaptcha|h-captcha|hcaptcha|cf-challenge|turnstile|challenge-platform/i.test(html)) return {status: 'CAPTCHA', info: info, message: 'O portal exige CAPTCHA. Use a foto do cupom ou a entrada manual.'};
  var parsed = parseNfceHtml_(html);
  if (parsed.items.length) { parsed.cnpj = parsed.cnpj || info.cnpj || ''; return {status: 'OK', info: info, purchase: parsed}; }
  var textContent = htmlToText_(html);
  if (textContent.length > 80) return {status: 'TEXT', info: info, text: textContent.slice(0, 45000)};
  return {status: 'NO_ITEMS', info: info, message: 'A página pública não trouxe itens estruturados.'};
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
