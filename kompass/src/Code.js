// Lighthouse Kompass: hier laufen die Fäden der Apps zusammen.
// Die Apps schicken, was du schaust, liest, merkst und bewertest. Daraus entsteht ein Interessenprofil,
// das alle Apps zum Sortieren nutzen. Alles liegt in einer Tabelle in deinem eigenen Google Drive.
//
// Zugang nur mit Schlüssel: Der erste Aufruf mit ?k=… legt ihn fest, danach gilt nur noch dieser.

var SHEET = 'Ereignisse';
var COLS = ['Zeit', 'App', 'Art', 'ID', 'Titel', 'Quelle', 'Wert', 'Sekunden'];
var MAX_ROWS = 40000;

function props_() { return PropertiesService.getScriptProperties(); }

function book_() {
  var id = props_().getProperty('SHEET_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { /* neu anlegen */ } }
  var ss = SpreadsheetApp.create('Lighthouse Kompass');
  var sh = ss.getSheets()[0];
  sh.setName(SHEET);
  sh.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold');
  sh.setFrozenRows(1);
  props_().setProperty('SHEET_ID', ss.getId());
  return ss;
}
function sheet_() {
  var ss = book_();
  return ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
}

// Trust on first use: der erste Schlüssel gewinnt
function allowed_(k) {
  k = String(k || '');
  if (k.length < 24) return false;
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var have = props_().getProperty('KEY');
    if (!have) { props_().setProperty('KEY', k); return true; }
    return have === k;
  } finally { lock.releaseLock(); }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function readEvents_() {
  var sh = sheet_();
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var rows = sh.getRange(2, 1, n, COLS.length).getValues();
  return rows.map(function (r) {
    return { t: r[0] instanceof Date ? r[0].getTime() : Number(r[0]) || 0, app: String(r[1]), a: String(r[2]), id: String(r[3]), ti: String(r[4]), q: String(r[5]), v: Number(r[6]) || 0, s: Number(r[7]) || 0 };
  });
}

// Das Profil wird höchstens alle zehn Minuten neu gerechnet, sonst kommt es aus dem Zwischenspeicher
function profile_(fresh) {
  var cache = CacheService.getScriptCache();
  if (!fresh) {
    var hit = cache.get('profile');
    if (hit) return JSON.parse(hit);
  }
  var ev = readEvents_();
  var p = kompassProfile(ev, Date.now());
  p.weeks = weeks_(ev);
  try { cache.put('profile', JSON.stringify(p), 600); } catch (e) { /* zu groß, dann eben ohne */ }
  return p;
}

// Minuten pro App und Woche, für die Grafik
function weeks_(ev) {
  var out = {};
  ev.forEach(function (e) {
    if (!e.s) return;
    var d = new Date(e.t);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    var k = Utilities.formatDate(d, 'Europe/Berlin', 'yyyy-MM-dd');
    var w = out[k] || (out[k] = {});
    w[e.app] = (w[e.app] || 0) + e.s / 60;
  });
  return Object.keys(out).sort().slice(-12).map(function (k) { return { week: k, apps: out[k] }; });
}

function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, error: 'kaputt' }); }
  if (!allowed_(body.k)) return json_({ ok: false, error: 'schlüssel' });
  var app = String(body.app || '').slice(0, 20);
  var ev = Array.isArray(body.ev) ? body.ev.slice(0, 500) : [];
  var rows = ev.filter(function (x) { return x && x.id && x.a; }).map(function (x) {
    return [new Date(Number(x.t) || Date.now()), app, String(x.a).slice(0, 12), String(x.id).slice(0, 80), String(x.ti || '').slice(0, 300), String(x.q || '').slice(0, 120), Number(x.v) || 0, Math.round(Number(x.s) || 0)];
  });
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = sheet_();
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, COLS.length).setValues(rows);
    var extra = sh.getLastRow() - 1 - MAX_ROWS;
    if (extra > 0) sh.deleteRows(2, extra);
  } finally { lock.releaseLock(); }
  var p = profile_(rows.length > 0 && Math.random() < 0.25);
  return json_({ ok: true, got: rows.length, profile: withAi_(kompassCompact(p)) });
}

function doGet(e) {
  var q = (e && e.parameter) || {};
  if (!allowed_(q.k)) return HtmlService.createHtmlOutput('<p style="font:18px Georgia,serif;padding:40px">Dieser Kompass braucht seinen Schlüssel im Link.</p>').setTitle('Kompass');
  if (q.p === 'profil') return json_({ ok: true, profile: withAi_(kompassCompact(profile_(false))) });
  var t = HtmlService.createTemplateFromFile('Kompass');
  var ev = readEvents_();
  var counts = {};
  ev.forEach(function (x) { var c = counts[x.app] || (counts[x.app] = {}); c[x.a] = (c[x.a] || 0) + 1; });
  t.data = JSON.stringify({ recent: ev.slice(-40).reverse(), total: ev.length, counts: counts, profile: profile_(q.neu === '1'), url: ScriptApp.getService().getUrl(), k: q.k, sheet: book_().getUrl(), ai: ai_(), aiState: aiState_(), hasKey: !!props_().getProperty('GEMINI_KEY') });
  return t.evaluate().setTitle('Kompass').addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}
