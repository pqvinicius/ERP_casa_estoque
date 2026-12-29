/**
 * Quem pode abrir o app (v4.8). O controle é do Google, definido na implantação (appsscript.json → "webapp"):
 *  - Somente eu (padrão do repositório): executeAs USER_DEPLOYING + access MYSELF.
 *  - Família: executeAs USER_ACCESSING + access ANYONE. Cada pessoa entra com a própria conta Google e o app roda
 *    com as permissões dela: só funciona se a planilha foi compartilhada com essa conta (Editor).
 *    Quem não tem acesso vê uma página explicando o que fazer, em vez de um erro técnico.
 * Nunca use executeAs USER_DEPLOYING com access ANYONE: qualquer conta Google com a URL lê e altera os seus dados.
 * Para trocar de modo sem editar o manifesto à mão, use "npm run push:familia" (ver README › Self-hosting).
 */

/**
 * '' = acesso normal · 'NO_PERMISSION' = a conta atual não tem acesso à planilha · 'NO_SPREADSHEET' = script não vinculado.
 * Erros que não são de permissão retornam '' (o fluxo normal segue e mostra o erro real, como antes).
 * getter é injetável para teste; por padrão, SpreadsheetApp.getActiveSpreadsheet.
 */
function spreadsheetAccessError_(getter) {
  try {
    var ss = (getter || function () { return SpreadsheetApp.getActiveSpreadsheet(); })();
    if (!ss) return 'NO_SPREADSHEET';
    ss.getId();
    return '';
  } catch (error) {
    return /permiss|access|acesso|autoriza/i.test(String(error && error.message)) ? 'NO_PERMISSION' : '';
  }
}

/** E-mail da conta que abriu o app (vazio quando o Google não informa). */
function accessingEmail_() {
  try { return text_(Session.getActiveUser().getEmail()); } catch (error) { return ''; }
}

/** HTML da página de acesso negado (puro, testável). */
function accessDeniedHtml_(reason, email) {
  var safe = function (value) { return String(value || '').replace(/[&<>"']/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'}[c]; }); };
  var title, body;
  if (reason === 'NO_SPREADSHEET') {
    title = 'Instalação incompleta';
    body = '<p>Este script não está vinculado a uma planilha. Crie o projeto a partir da planilha (<b>Extensões › Apps Script</b>) ou com <code>clasp create --type sheets</code>, como no guia de instalação.</p>';
  } else {
    title = 'Você ainda não tem acesso';
    body = '<p>Este app guarda os dados numa planilha do Google que <b>não foi compartilhada com a sua conta</b>.</p>' +
      (email ? '<p>Você entrou como <b>' + safe(email) + '</b>. Se usa mais de uma conta Google, confira se é a conta certa.</p>' : '') +
      '<p>Peça a quem instalou o app para compartilhar a planilha com o seu e-mail como <b>Editor</b> e depois abra este link de novo.</p>';
  }
  return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>' + safe(APP.NAME) + '</title>' +
    '<style>body{font-family:system-ui,-apple-system,sans-serif;background:#f4f7f5;color:#16201c;margin:0;padding:24px;display:grid;place-items:center;min-height:100vh;box-sizing:border-box}' +
    'main{max-width:440px;background:#fff;border:1px solid #dfe7e2;border-radius:20px;padding:24px;line-height:1.55}h1{font-size:20px;margin:0 0 12px;color:#0b6e4f}code{background:#e7f5ef;padding:1px 5px;border-radius:6px}</style></head>' +
    '<body><main><h1>' + safe(title) + '</h1>' + body + '</main></body></html>';
}

/** Página servida pelo doGet quando a conta não pode usar a planilha. */
function accessDeniedPage_(reason) {
  return HtmlService.createHtmlOutput(accessDeniedHtml_(reason, accessingEmail_()))
    .setTitle(APP.NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
