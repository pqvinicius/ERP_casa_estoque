/**
 * OCR gratuito do Google Drive (fallback do Tesseract local).
 * A foto do cupom vira um Google Docs TEMPORÁRIO no Drive de quem implantou o app, o texto é exportado e o arquivo é
 * EXCLUÍDO permanentemente no mesmo pedido (finally). Nada é gravado na planilha além do texto que vai para a revisão.
 * Usa o serviço avançado "Drive API" quando ativo; senão, a API REST do Drive com o token do próprio script.
 */

var DRIVE_OCR_MAX_BASE64_ = 8 * 1024 * 1024;
var DRIVE_DOC_MIME_ = 'application/vnd.google-apps.document';

function ocrImageWithDrive_(payload) {
  payload = payload || {};
  assert_(featureEnabled_('DRIVE_OCR'), 'O OCR do Google Drive está desligado em Configurações › Recursos.');
  var mime = text_(payload.mimeType) || 'image/jpeg', data = text_(payload.data).replace(/^data:[^,]+,/, '');
  assert_(/^image\/(jpeg|png|webp|gif)$/.test(mime), 'Formato de imagem não suportado para OCR.');
  assert_(data.length > 100, 'Imagem não recebida.');
  assert_(data.length <= DRIVE_OCR_MAX_BASE64_, 'Imagem grande demais para o OCR do Drive (máx. ~6 MB).');
  var started = Date.now(), blob = Utilities.newBlob(Utilities.base64Decode(data), mime, 'casa-estoque-ocr-temporario'), fileId = '';
  try {
    fileId = driveCreateOcrDocument_(blob);
    var textContent = driveExportPlainText_(fileId).replace(/\r/g, '').replace(/^﻿/, '');
    return {text: textContent.slice(0, 45000), engine: 'GOOGLE_DRIVE', ms: Date.now() - started};
  } catch (error) {
    throw new Error(driveOcrHint_(error));
  } finally {
    if (fileId) driveDeleteFile_(fileId);
  }
}

function driveOcrHint_(error) {
  var message = String(error && error.message || error);
  if (/has not been used|is disabled|accessNotConfigured|SERVICE_DISABLED/i.test(message)) return 'Ative o serviço avançado "Drive API" no editor do Apps Script (Serviços → Drive API) e tente novamente.';
  if (/permiss|insufficient|scope|authoriz/i.test(message)) return 'O script ainda não tem permissão de Drive. Execute migrateToLatestVersion() no editor e autorize.';
  return 'OCR do Google Drive indisponível: ' + message.slice(0, 200);
}

function driveAuthHeaders_() { return {Authorization: 'Bearer ' + ScriptApp.getOAuthToken()}; }

function driveCreateOcrDocument_(blob) {
  if (typeof Drive !== 'undefined' && Drive && Drive.Files) {
    if (typeof Drive.Files.create === 'function') return Drive.Files.create({name: blob.getName(), mimeType: DRIVE_DOC_MIME_}, blob, {ocrLanguage: 'pt', fields: 'id'}).id;
    if (typeof Drive.Files.insert === 'function') return Drive.Files.insert({title: blob.getName(), mimeType: blob.getContentType()}, blob, {ocr: true, ocrLanguage: 'pt'}).id;
  }
  var boundary = 'casaestoque' + Date.now(), metadata = JSON.stringify({name: blob.getName(), mimeType: DRIVE_DOC_MIME_});
  var head = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + metadata + '\r\n--' + boundary + '\r\nContent-Type: ' + blob.getContentType() + '\r\n\r\n';
  var body = Utilities.newBlob(head).getBytes().concat(blob.getBytes()).concat(Utilities.newBlob('\r\n--' + boundary + '--').getBytes());
  var response = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ocrLanguage=pt&fields=id', {method: 'post', contentType: 'multipart/related; boundary=' + boundary, payload: body, headers: driveAuthHeaders_(), muteHttpExceptions: true});
  var status = response.getResponseCode(), textBody = response.getContentText();
  if (status < 200 || status >= 300) throw new Error('HTTP ' + status + ' ' + textBody.slice(0, 300));
  return JSON.parse(textBody).id;
}

function driveExportPlainText_(fileId) {
  var response = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '/export?mimeType=text/plain', {headers: driveAuthHeaders_(), muteHttpExceptions: true});
  var status = response.getResponseCode();
  if (status < 200 || status >= 300) throw new Error('Exportação HTTP ' + status + ' ' + response.getContentText().slice(0, 300));
  return response.getContentText('UTF-8');
}

/** Exclusão permanente (não vai para a lixeira). Se falhar, envia para a lixeira como última tentativa. */
function driveDeleteFile_(fileId) {
  try {
    if (typeof Drive !== 'undefined' && Drive && Drive.Files && typeof Drive.Files.remove === 'function') { Drive.Files.remove(fileId); return true; }
    var response = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId), {method: 'delete', headers: driveAuthHeaders_(), muteHttpExceptions: true});
    if (response.getResponseCode() < 300) return true;
    throw new Error('HTTP ' + response.getResponseCode());
  } catch (error) {
    console.warn('OCR: falha ao excluir arquivo temporário ' + fileId + ': ' + error.message);
    try { DriveApp.getFileById(fileId).setTrashed(true); return true; } catch (inner) { console.error('OCR: arquivo temporário não removido: ' + fileId); return false; }
  }
}
