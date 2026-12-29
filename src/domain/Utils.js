/**
 * Lock somente para a seção crítica. Ao obter o lock, o memo de leitura é descartado:
 * tudo o que for lido dentro do callback reflete o estado confirmado mais recente.
 */
function withDocumentLock_(callback, timeoutMs, perf) {
  var lock = LockService.getDocumentLock(), started = Date.now();
  if (!lock.tryLock(timeoutMs || APP.LOCK_TIMEOUT_MS)) throw new Error('Outra alteração está sendo salva. Tente novamente em alguns segundos.');
  if (perf) perf.mark('lockWait', Date.now() - started);
  resetRepositoryMemo_();
  try { return callback(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}

function uid_(prefix) { return prefix + '_' + Utilities.getUuid().replace(/-/g,'').slice(0,16).toUpperCase(); }
function now_() { return new Date(); }
function truthy_(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  return ['TRUE','1','SIM','YES','VERDADEIRO'].indexOf(String(value || '').trim().toUpperCase()) >= 0;
}
function number_(value, fallback) { if (value === '' || value == null) return Number(fallback || 0); var n = Number(value); return isFinite(n) ? n : Number(fallback || 0); }
function integer_(value, fallback) { return Math.floor(number_(value, fallback)); }
function text_(value) { return String(value == null ? '' : value).trim(); }
function upper_(value) { return text_(value).toUpperCase(); }
function normalizeName_(value) { return text_(value).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/\s+/g,' '); }
function assert_(condition, message) { if (!condition) throw new Error(message); }
function assertId_(value, label) { assert_(text_(value), (label || 'ID') + ' não informado.'); return text_(value); }
function safeDate_(value) { if (!value) return null; var d = value instanceof Date ? value : new Date(value); return isNaN(d.getTime()) ? null : d; }
function inputDate_(value) { var match=text_(value).match(/^(\d{4})-(\d{2})-(\d{2})$/); if(!match)return safeDate_(value); var d=new Date(Number(match[1]),Number(match[2])-1,Number(match[3]),12,0,0,0); return d.getFullYear()===Number(match[1])&&d.getMonth()===Number(match[2])-1&&d.getDate()===Number(match[3])?d:null; }
function isoDate_(value) { var d = safeDate_(value); return d ? Utilities.formatDate(d,APP.TIME_ZONE,'yyyy-MM-dd') : ''; }
function isoDateTime_(value) { var d = safeDate_(value); return d ? Utilities.formatDate(d,APP.TIME_ZONE,"yyyy-MM-dd'T'HH:mm:ss") : ''; }
function monthKey_(value) { var d = safeDate_(value); return d ? Utilities.formatDate(d,APP.TIME_ZONE,'yyyy-MM') : ''; }
function daysBetween_(older, newer) { var a=safeDate_(older), b=safeDate_(newer); return (!a || !b) ? 0 : Math.max(0,Math.floor((b-a)/86400000)); }
function serializeValue_(value) { return value instanceof Date ? isoDateTime_(value) : value; }
function publicObject_(record) { var out={}; Object.keys(record || {}).forEach(function(k){ if(k !== '_row') out[k]=serializeValue_(record[k]); }); return out; }
function roundMoney_(value) { return Math.round((number_(value,0)+Number.EPSILON)*100)/100; }
function mean_(values) { var a=(values||[]).map(Number).filter(function(v){return isFinite(v);}); return a.length ? a.reduce(function(s,v){return s+v;},0)/a.length : 0; }
/**
 * low: estoque <= mínimo E abaixo do ideal (com mínimo = ideal, estar no mínimo é estar no ideal: estoque OK).
 * warning ("próximo do mínimo"): abaixo do ideal e até mínimo + faixa, onde faixa = max(1, ceil(25% de (ideal − mínimo))).
 * Estoque no ideal ou acima é sempre "healthy". Mesma regra de isLowStock()/stockStatus() no frontend.
 */
function stockNum_(value) { return Math.round(number_(value, 0) * 1000) / 1000; }
function isLowStock_(stock, minimum, ideal) { stock=stockNum_(stock); minimum=Math.max(0,stockNum_(minimum)); ideal=Math.max(minimum,ideal===''||ideal==null?minimum:stockNum_(ideal)); return stock<=minimum && stock<ideal; }
/** Faixa "próximo do mínimo": max(passo, 25% de (ideal − mínimo) arredondado para cima no passo). Passo 1 = regra anterior. */
function nearMinimumLimit_(minimum, ideal, step) { step=number_(step,1)>0?number_(step,1):1; minimum=stockNum_(minimum); ideal=Math.max(minimum,ideal===''||ideal==null?minimum:stockNum_(ideal)); var band=Math.max(step,Math.ceil((ideal-minimum)*0.25/step-1e-9)*step); return stockNum_(minimum+band); }
function stockStatus_(stock, minimum, ideal, step) { stock=stockNum_(stock); minimum=Math.max(0,stockNum_(minimum)); ideal=Math.max(minimum,ideal===''||ideal==null?minimum:stockNum_(ideal)); return isLowStock_(stock,minimum,ideal)?'low':stock<ideal&&stock<=nearMinimumLimit_(minimum,ideal,step)?'warning':'healthy'; }
/** Status usando o passo do perfil de estoque do produto. */
function productStockStatus_(product, stock) { return stockStatus_(stock == null ? product.estoque_atual : stock, product.estoque_minimo, product.estoque_ideal, stockProfile_(product).passo); }

function measureExecution_(name, callback) {
  var started=Date.now();
  try { return callback(); }
  finally { if(DEBUG_PERFORMANCE) console.log(name+': '+(Date.now()-started)+' ms'); }
}

/**
 * Perfil por etapa. Exemplo de saída:
 * {op:'adjustStock', total_ms:640, steps:{lockWait:3, readProduct:210, writeStock:120, ...}}
 */
function perf_(operation) {
  var started = Date.now(), last = started, steps = {};
  return {
    mark: function (step, elapsed) { var now = Date.now(); steps[step] = (steps[step] || 0) + (elapsed == null ? now - last : elapsed); last = now; },
    done: function () {
      var result = {op: operation, total_ms: Date.now() - started, steps: steps};
      recordPerfSample_(result);
      return result;
    }
  };
}

/** Guarda as últimas 40 amostras por operação no ScriptCache (diagnóstico de P50/P95 reais). */
function recordPerfSample_(sample) {
  try {
    var cache = CacheService.getScriptCache(), key = 'PERF_' + spreadsheetKey_() + '_' + sample.op, list = [];
    try { list = JSON.parse(cache.get(key) || '[]'); } catch (error) { list = []; }
    list.push(sample.total_ms); if (list.length > 40) list = list.slice(-40);
    cache.put(key, JSON.stringify(list), 21600);
    if (DEBUG_PERFORMANCE || truthy_(configMap_().DEBUG_PERFORMANCE)) console.log(JSON.stringify(sample));
  } catch (error) { /* diagnóstico nunca interrompe a operação */ }
}

function percentile_(values, percentile) {
  var sorted=(values||[]).map(Number).filter(function(value){return isFinite(value);}).sort(function(a,b){return a-b;});
  if(!sorted.length) return 0;
  var index=(sorted.length-1)*percentile,lower=Math.floor(index),upper=Math.ceil(index);
  return lower===upper?sorted[lower]:sorted[lower]+(sorted[upper]-sorted[lower])*(index-lower);
}
