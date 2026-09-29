function withDocumentLock_(callback, timeoutMs) {
  var lock = LockService.getDocumentLock();
  lock.waitLock(timeoutMs || APP.LOCK_TIMEOUT_MS);
  try { return callback(); } finally { lock.releaseLock(); }
}

function uid_(prefix) { return prefix + '_' + Utilities.getUuid().replace(/-/g,'').slice(0,16).toUpperCase(); }
function now_() { return new Date(); }
function truthy_(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  return ['TRUE','1','SIM','YES'].indexOf(String(value || '').trim().toUpperCase()) >= 0;
}
function number_(value, fallback) { var n = Number(value); return isFinite(n) ? n : Number(fallback || 0); }
function integer_(value, fallback) { return Math.floor(number_(value, fallback)); }
function text_(value) { return String(value == null ? '' : value).trim(); }
function upper_(value) { return text_(value).toUpperCase(); }
function normalizeName_(value) { return text_(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' '); }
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

function measureExecution_(name, callback) {
  var started=Date.now();
  try { return callback(); }
  finally { if(DEBUG_PERFORMANCE) console.log(name+': '+(Date.now()-started)+' ms'); }
}

function percentile_(values, percentile) {
  var sorted=(values||[]).map(Number).filter(function(value){return isFinite(value);}).sort(function(a,b){return a-b;});
  if(!sorted.length) return 0;
  var index=(sorted.length-1)*percentile,lower=Math.floor(index),upper=Math.ceil(index);
  return lower===upper?sorted[lower]:sorted[lower]+(sorted[upper]-sorted[lower])*(index-lower);
}
