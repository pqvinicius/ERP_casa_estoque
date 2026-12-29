/**
 * Local-first (v4): o frontend abre com o snapshot do IndexedDB e sincroniza em seguida.
 * - getChangesSince(since): mesmo payload do boot, mas com PRODUTOS somente alterados desde `since` (atualizado_em)
 *   + ids arquivados/removidos. Tabelas pequenas (lista pendente, categorias, mercados, config, sessões recentes,
 *   barcodes) seguem completas — mais simples e corretas que deltas para poucas linhas.
 * - `since` é sempre um carimbo do SERVIDOR (generated_at da resposta anterior), com margem para relógio/latência.
 * - Snapshot muito antigo (> 7 dias) ou de outra versão/schema → resposta completa (mode: 'full').
 */
var SYNC_MARGIN_MS_ = 2 * 60 * 1000;
var SYNC_MAX_AGE_DAYS_ = 7;

function changesSince_(payload) {
  payload = payload || {};
  var since = safeDate_(payload.since), sameShape = text_(payload.version) === APP.VERSION && text_(payload.schema_version) === APP.SCHEMA_VERSION;
  var tooOld = !since || now_().getTime() - since.getTime() > SYNC_MAX_AGE_DAYS_ * DAY_MS_;
  if (!sameShape || tooOld) { var full = buildAppData_(); full.mode = 'full'; full.reason = !sameShape ? 'versao' : 'antigo'; return full; }
  var data = buildAppData_({productsSince: new Date(since.getTime() - SYNC_MARGIN_MS_)});
  data.mode = 'delta';
  return data;
}
