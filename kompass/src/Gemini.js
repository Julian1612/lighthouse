// Gemini als zweite Meinung: einmal am Tag liest es, was du in allen Apps angeschaut, gelesen, gemerkt und gesucht hast,
// und fasst das zu echten Interessen zusammen. Dazu kommt eine ehrliche Einschätzung, was dich weiterbringt und was nur Zeit frisst.
// Der Schlüssel liegt nur hier in den Skript-Eigenschaften, nie in den Apps und nie im Code.

var GEMINI_MODELS = ['gemini-flash-latest', 'gemini-2.5-flash'];

function geminiCall_(key, prompt) {
  var last = '';
  for (var i = 0; i < GEMINI_MODELS.length; i++) {
    var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODELS[i] + ':generateContent', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-goog-api-key': key },
      payload: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.4 } }),
    });
    var code = res.getResponseCode();
    if (code === 200) {
      var d = JSON.parse(res.getContentText());
      var text = (((d.candidates || [])[0] || {}).content || {}).parts;
      text = (text || []).map(function (p) { return p.text || ''; }).join('');
      return JSON.parse(text);
    }
    last = code + ' ' + res.getContentText().slice(0, 200);
    if (code === 400 || code === 401 || code === 403) break; // Schlüssel falsch: anderes Modell hilft nicht
  }
  throw new Error(last || 'keine Antwort');
}

// Pro Beitrag eine Zeile: App, Titel, Quelle und was du damit gemacht hast
function geminiDigest_(events) {
  var since = Date.now() - 90 * 864e5;
  var items = {};
  events.forEach(function (e) {
    if (!e.id || e.t < since) return;
    var k = e.app + ':' + e.id;
    var it = items[k] || (items[k] = { app: e.app, ti: '', q: '', at: 0, did: {} });
    if (e.ti) it.ti = e.ti;
    if (e.q) it.q = e.q;
    it.at = Math.max(it.at, e.t);
    var a = e.a;
    if (a === 'daumen' || a === 'like') a += e.v > 0 ? '+' : e.v < 0 ? '-' : '0';
    if (a === 'schauen' || a === 'lesen') a += ' ' + Math.round((e.v || 0) * 100) + '% ' + Math.round((e.s || 0) / 60) + 'min';
    it.did[a] = true;
  });
  var list = Object.keys(items).map(function (k) { return items[k]; }).filter(function (x) { return x.ti; });
  list.sort(function (a, b) { return b.at - a.at; });
  return list.slice(0, 300).map(function (x) {
    return [x.app, x.ti.slice(0, 140), x.q ? 'Quelle: ' + x.q.slice(0, 40) : '', Object.keys(x.did).join(', ')].filter(Boolean).join(' | ');
  }).join('\n');
}

function geminiPrompt_(digest) {
  return [
    'Du bist der Kompass in „Lighthouse“, einer Sammlung ruhiger Apps (YouTube, Reddit, Wikipedia, Hacker News, arXiv).',
    'Lighthouse soll Menschen mit dem versorgen, was sie wirklich interessiert und weiterbringt, in begrenzter Menge. Es soll niemanden am Bildschirm festhalten.',
    'Unten steht, was diese Person in den letzten Wochen angeschaut, gelesen, gemerkt, geteilt, bewertet und gesucht hat.',
    'Bedeutung: daumen+/like+ = gefiel, daumen-/like- = gefiel nicht, merken = für später vorgemerkt, suche = selbst danach gesucht,',
    'schauen/lesen mit Prozent = wie weit angeschaut oder gelesen, zeigen = nur vorgeschlagen, nicht geöffnet.',
    '',
    'Leite daraus ab, auf Deutsch:',
    '1. interests: 4 bis 10 echte Interessen. Nicht einzelne Videos, sondern Themen. weight 0 bis 1. words: 3 bis 8 Stichworte, klein geschrieben, so wie sie in Titeln vorkommen (Deutsch und Englisch gemischt ist gut).',
    '2. avoid: bis zu 5 Dinge, die nur Zeit fressen oder nicht gefallen (Empörung, Klatsch, Klickköder, Wiederholung). words wie oben.',
    '3. grow: 3 bis 5 Vorschläge, die an die Interessen anschließen und die Person wirklich weiterbringen: tiefer, grundlegender, praktischer. Für jeden je einen kurzen Suchbegriff pro App (youtube, wikipedia, arxiv, reddit, hackernews). Leer lassen, wo eine App nicht passt.',
    '4. summary: zwei ruhige Sätze in der Du-Form, wohin die Neugier gerade zeigt. Kein Lob, keine Ausrufezeichen.',
    '',
    'Antworte nur mit JSON in genau dieser Form:',
    '{"interests":[{"name":"","weight":0.8,"words":[""],"why":""}],"avoid":[{"name":"","words":[""],"why":""}],"grow":[{"topic":"","why":"","search":{"youtube":"","wikipedia":"","arxiv":"","reddit":"","hackernews":""}}],"summary":""}',
    '',
    'Verlauf:',
    digest,
  ].join('\n');
}

function geminiRun_() {
  var key = props_().getProperty('GEMINI_KEY');
  if (!key) return null;
  var digest = geminiDigest_(readEvents_());
  if (!digest) { props_().setProperty('AI_STATE', JSON.stringify({ at: Date.now(), err: 'Noch zu wenig gesammelt' })); return null; }
  try {
    var out = geminiCall_(key, geminiPrompt_(digest));
    var keep = { at: Date.now(), interests: (out.interests || []).slice(0, 10), avoid: (out.avoid || []).slice(0, 5), grow: (out.grow || []).slice(0, 5), summary: String(out.summary || '').slice(0, 400) };
    props_().setProperty('AI', JSON.stringify(keep));
    props_().setProperty('AI_STATE', JSON.stringify({ at: Date.now(), err: '' }));
    CacheService.getScriptCache().remove('profile');
    return keep;
  } catch (e) {
    props_().setProperty('AI_STATE', JSON.stringify({ at: Date.now(), err: String(e.message || e).slice(0, 200) }));
    return null;
  }
}

// Läuft einmal am Tag von selbst
function geminiDaily() { geminiRun_(); }

function ai_() { try { return JSON.parse(props_().getProperty('AI') || 'null'); } catch (e) { return null; } }
function aiState_() { try { return JSON.parse(props_().getProperty('AI_STATE') || 'null'); } catch (e) { return null; } }

// Die Einschätzung fließt ins Profil, das die Apps bekommen: Interessen heben, Zeitfresser senken
function withAi_(compact) {
  var ai = ai_();
  if (!ai) return compact;
  var w = compact.words;
  (ai.interests || []).forEach(function (x) {
    var lift = Math.round(Math.max(0.2, Math.min(1, Number(x.weight) || 0.5)) * 60) / 100;
    (x.words || []).forEach(function (t) { t = String(t).toLowerCase().trim(); if (t) w[t] = Math.max(w[t] || 0, lift); });
  });
  (ai.avoid || []).forEach(function (x) { (x.words || []).forEach(function (t) { t = String(t).toLowerCase().trim(); if (t) w[t] = Math.min(w[t] || 0, -0.5); }); });
  compact.ai = ai.at;
  return compact;
}

function setTrigger_(on) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'geminiDaily') ScriptApp.deleteTrigger(t); });
  if (on) ScriptApp.newTrigger('geminiDaily').timeBased().everyDays(1).atHour(5).create();
}

// Von der Kompass-Seite aus: Schlüssel speichern, gleich einmal auswerten
function saveGemini(k, key) {
  if (!allowed_(k)) return { ok: false, msg: 'Kein Zugang' };
  key = String(key || '').trim();
  if (key.length < 20) return { ok: false, msg: 'Das sieht nicht wie ein Gemini-Schlüssel aus.' };
  try { geminiCall_(key, 'Antworte nur mit {"ok":true}'); } catch (e) { return { ok: false, msg: 'Gemini lehnt den Schlüssel ab: ' + String(e.message || e).slice(0, 120) }; }
  props_().setProperty('GEMINI_KEY', key);
  setTrigger_(true);
  var r = geminiRun_();
  return { ok: true, msg: r ? 'Gespeichert und gleich ausgewertet.' : 'Gespeichert. ' + ((aiState_() || {}).err || '') };
}
function runGemini(k) {
  if (!allowed_(k)) return { ok: false, msg: 'Kein Zugang' };
  var r = geminiRun_();
  return { ok: !!r, msg: r ? 'Neu ausgewertet.' : ((aiState_() || {}).err || 'Kein Schlüssel hinterlegt') };
}
function forgetGemini(k) {
  if (!allowed_(k)) return { ok: false, msg: 'Kein Zugang' };
  props_().deleteProperty('GEMINI_KEY');
  props_().deleteProperty('AI');
  props_().deleteProperty('AI_STATE');
  setTrigger_(false);
  CacheService.getScriptCache().remove('profile');
  return { ok: true, msg: 'Schlüssel gelöscht.' };
}
