/**
 * Leitura de cupom por IA (Gemini, plano GRATUITO do Google AI Studio, sem billing). OPCIONAL e DESLIGADA por padrão.
 * Privacidade: no plano gratuito o Google pode usar o conteúdo enviado para melhorar seus produtos. Por isso só roda
 * quando o usuário ativa em Configurações e aciona o botão; a foto não é armazenada. O resultado é tratado como
 * sugestão de baixa confiança e SEMPRE passa pela revisão obrigatória.
 */

var GEMINI_ENDPOINT_ = 'https://generativelanguage.googleapis.com/v1beta/models/';

var RECEIPT_SCHEMA_ = {
  type: 'OBJECT',
  properties: {
    estabelecimento: {type: 'STRING'}, cnpj: {type: 'STRING'}, data: {type: 'STRING', description: 'AAAA-MM-DD'}, total: {type: 'NUMBER'},
    itens: {type: 'ARRAY', items: {type: 'OBJECT', properties: {
      descricao: {type: 'STRING'}, codigo: {type: 'STRING'}, quantidade: {type: 'NUMBER'}, unidade: {type: 'STRING'},
      preco_unitario: {type: 'NUMBER'}, valor_total: {type: 'NUMBER'}
    }, required: ['descricao', 'valor_total']}}
  },
  required: ['itens']
};

var RECEIPT_PROMPT_ = 'Você extrai itens de cupons fiscais brasileiros (NFC-e, SAT, cupom de supermercado). ' +
  'Responda somente com o JSON do esquema. Regras: não invente nada; campo ilegível fica vazio ou 0. ' +
  'Um item por produto comprado, com a descrição como impressa. quantidade usa ponto decimal (0.532 para peso). ' +
  'Valores em reais com ponto decimal. codigo é o código/EAN do item se impresso. Não inclua como item: ' +
  'descontos, acréscimos, subtotal, total, troco, forma de pagamento, tributos, sacolas somente se não forem cobradas. ' +
  'data no formato AAAA-MM-DD. total é o valor a pagar.';

function extractReceiptWithAi_(payload) {
  payload = payload || {};
  var settings = integrationSettings_();
  assert_(featureEnabled_('AI_OCR'), 'A leitura por IA está desligada em Configurações › Recursos.');
  assert_(settings.geminiEnabled && settings.geminiKey, 'A leitura por IA está desativada. Ative em Configurações → Fontes gratuitas.');
  var mime = text_(payload.mimeType) || 'image/jpeg', data = text_(payload.data).replace(/^data:[^,]+,/, ''), textInput = text_(payload.text).slice(0, 30000);
  assert_(data || textInput, 'Envie a foto ou o texto do cupom.');
  if (data) { assert_(/^image\/(jpeg|png|webp)$/.test(mime), 'Formato de imagem não suportado.'); assert_(data.length <= 8 * 1024 * 1024, 'Imagem grande demais (máx. ~6 MB).'); }
  assert_(consumeQuota_('GEMINI'), 'Limite diário da leitura por IA atingido (' + INTEGRATION_LIMITS_.GEMINI + '). Use o OCR local ou do Drive.');
  var parts = [{text: RECEIPT_PROMPT_}];
  if (data) parts.push({inline_data: {mime_type: mime, data: data}});
  if (textInput) parts.push({text: 'Texto do cupom:\n' + textInput});
  var body = {contents: [{role: 'user', parts: parts}], generationConfig: {temperature: 0, responseMimeType: 'application/json', responseSchema: RECEIPT_SCHEMA_}};
  var started = Date.now(), response;
  try {
    response = UrlFetchApp.fetch(GEMINI_ENDPOINT_ + encodeURIComponent(settings.geminiModel) + ':generateContent', {method: 'post', contentType: 'application/json', payload: JSON.stringify(body), headers: {'x-goog-api-key': settings.geminiKey}, muteHttpExceptions: true});
  } catch (error) { throw new Error('Leitura por IA indisponível: ' + String(error.message).slice(0, 200)); }
  var status = response.getResponseCode(), json = null;
  try { json = JSON.parse(response.getContentText('UTF-8')); } catch (error) { json = null; }
  if (status === 429) throw new Error('Cota gratuita do Gemini esgotada no momento. Tente mais tarde ou use o OCR local/Drive.');
  if (status === 404) throw new Error('Modelo "' + settings.geminiModel + '" não encontrado. Ajuste o modelo em Configurações.');
  if (status < 200 || status >= 300) throw new Error('Gemini HTTP ' + status + ': ' + text_(json && json.error && json.error.message).slice(0, 200));
  var candidate = json && json.candidates && json.candidates[0], textOut = candidate && candidate.content && candidate.content.parts ? candidate.content.parts.map(function (part) { return part.text || ''; }).join('') : '';
  assert_(textOut, 'A IA não devolveu itens (' + text_(candidate && candidate.finishReason || 'sem resposta') + ').');
  var parsed;
  try { parsed = JSON.parse(textOut.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (error) { throw new Error('Resposta da IA em formato inesperado.'); }
  return {purchase: sanitizeAiPurchase_(parsed), model: settings.geminiModel, ms: Date.now() - started};
}

/** Nunca confia na IA: normaliza tipos, limita tamanhos e descarta itens sem valor. */
function sanitizeAiPurchase_(raw) {
  raw = raw || {};
  var money = function (value) { var n = typeof value === 'number' ? value : parseBrNumber_(value); return isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : 0; };
  var items = (Array.isArray(raw.itens) ? raw.itens : []).slice(0, 300).map(function (item) {
    item = item || {};
    var description = text_(item.descricao).replace(/\s+/g, ' ').slice(0, 200), quantity = Number(item.quantidade), total = money(item.valor_total), unit = money(item.preco_unitario);
    if (!(quantity > 0 && quantity < 10000)) quantity = unit > 0 && total > 0 ? Math.round(total / unit * 1000) / 1000 : 1;
    var code = normalizeBarcode_(item.codigo);
    return {raw_text: description, description: description, quantity: quantity, unit: text_(item.unidade).slice(0, 4), unit_price: unit || (quantity ? Math.round(total / quantity * 100) / 100 : total), total_price: total || Math.round(quantity * unit * 100) / 100, barcode: /^\d{8,14}$/.test(code) && isValidGs1_(code) ? code : '', confidence: 0.75};
  }).filter(function (item) { return item.description && item.total_price > 0; });
  var date = text_(raw.data), cnpj = text_(raw.cnpj).replace(/\D/g, '');
  return {source: 'AI', establishment: text_(raw.estabelecimento).slice(0, 200), cnpj: cnpj.length === 14 ? cnpj : '', date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '', time: '', total: money(raw.total), items: items};
}
