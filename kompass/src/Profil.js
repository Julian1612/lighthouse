// Lighthouse Kompass: aus den Ereignissen aller Apps ein Interessenprofil rechnen.
// Reine Rechnung ohne Google-Dienste, damit sie sich auch lokal mit node prüfen lässt.

var KOMPASS_STOP = new Set(('aber alle allem allen alles also andere anderen beim bist dabei damit dann darf dass dein deine deinen dem denn deren dich dies diese diesem diesen dieser dieses doch dort durch eine einem einen einer eines erst etwas euch euer für ganz gegen geht gibt habe haben hast hatte hier hinter ihre ihren immer jede jeden jeder jetzt kann kein keine keinen könnte machen macht mehr mein meine meinen meiner mich nach neue neuen neuer nicht nichts noch nur oder ohne über schon sehr seid sein seine seinen seit selbst sich sind solche soll sollte sondern teil unser unsere unter viel viele wann warum wegen weil welche wenn werden wieder will wird wirklich wurde zwei zwischen jahr jahre tage heute video folge teil episode official trailer live stream shorts erklärt explained warum wieso weshalb einfach '
  + 'about after again against been before being best could does doing done down each ever every from getting going good have here into itself just know like made make many more most much need never only other over people really same should some someone something still such than that their them then there these they thing things think this those through today under until very want week well were what when where which while will with without would year years your youre anyone first finally guys help question').split(' '));

// Grobe Themen, gleich für alle Apps. Ein Titel kann mehrere haben.
var KOMPASS_TOPICS = [
  ['Geld', /aktie|börse|boerse|etf|dividend|invest|sparen|geld|finanz|vermögen|rente|zins|krypto|bitcoin|depot|stock|market|money|finance|wealth|portfolio|inflation|immobilie|steuer|ökonom|econom/i],
  ['Technik', /\b(ki|ai|llm)\b|künstliche|gpt|claude|iphone|apple|android|software|programm|code|coding|linux|computer|\bpc\b|chip|laptop|tech|robot|neural|machine learning|deep learning|transformer|algorithm/i],
  ['Wissenschaft', /wissenschaft|science|physik|physics|chemie|chemistry|biolog|forschung|research|mathe|math|evolution|quant|theorem|experiment/i],
  ['Weltraum', /universum|universe|space|weltraum|nasa|esa|planet|galax|stern|star\b|stars|kosmo|cosmo|astro|mond|moon|mars|rakete|rocket|black hole|schwarze[sn]? l[oö]ch|teleskop|telescope|webb\b/i],
  ['Geschichte', /geschichte|history|histor|krieg|\bwar\b|antike|mittelalter|römer|roman empire|empire|\breich\b|dynastie|weltkrieg/i],
  ['Politik', /politik|politic|\bwahl|election|regierung|kanzler|präsident|president|trump|merz|afd|cdu|spd|grüne|bundestag|nato|ukraine|russland|china|\busa\b|demokratie|democracy/i],
  ['Sport', /\brad\b|radsport|bike|cycling|tour de|fußball|fussball|football|\blauf|marathon|training|workout|fitness|sport|triathlon|peloton|ftp\b|vo2/i],
  ['Gesundheit', /gesund|health|schlaf|sleep|ernährung|nutrition|abnehmen|diät|arzt|doctor|krank|medizin|medicine|hormon|testosteron/i],
  ['Psyche', /psych|stress|angst|anxiety|depress|achtsam|mindful|meditat|gewohnheit|habit|motivation|dopamin|dopamine|fokus|focus/i],
  ['Essen', /koch|rezept|recipe|cook|essen|food|backen|baking|küche|kitchen|kaffee|coffee/i],
  ['Reise', /reise|travel|urlaub|trip|wander|hiking|camping|vanlife|städtetrip/i],
  ['Musik', /musik|music|song|album|gitarre|guitar|piano|klavier|konzert|band\b/i],
  ['Philosophie', /philosoph|ethik|ethics|stoic|stoa|bewusstsein|consciousness|moral|sinn des lebens|meaning of life/i],
  ['Natur', /natur|nature|tier|animal|wald|forest|ozean|ocean|klima|climate|umwelt|environment|vogel|bird/i],
  ['Gestaltung', /design|architektur|architecture|kunst|\bart\b|typograf|typograph|fotograf|photograph|film\b|kino|cinema/i],
];

function kompassWords(t) {
  var m = String(t || '').match(/[\p{L}][\p{L}\d-]{3,}|\b[A-Z][A-Z\d]{2,}\b/gu) || [];
  var seen = {};
  var out = [];
  for (var i = 0; i < m.length; i++) {
    var w = m[i].toLowerCase();
    if (KOMPASS_STOP.has(w) || seen[w]) continue;
    seen[w] = true;
    out.push(m[i]);
  }
  return out;
}
function kompassTopicsOf(t) {
  var out = [];
  for (var i = 0; i < KOMPASS_TOPICS.length; i++) if (KOMPASS_TOPICS[i][1].test(String(t || ''))) out.push(KOMPASS_TOPICS[i][0]);
  return out;
}

// Wie stark ein einzelnes Ereignis zählt. Daumen zählen am meisten, still Mitgelerntes weniger.
function kompassSignal(e) {
  var v = Number(e.v) || 0;
  switch (e.a) {
    case 'daumen': return v > 0 ? 2 : v < 0 ? -2 : 0;
    case 'like': return v > 0 ? 1.5 : v < 0 ? -1.5 : 0; // Like-Knopf der Plattform selbst
    case 'teilen': return 1;
    case 'suche': return 0.6; // wonach du von dir aus fragst, zählt als echtes Interesse
    case 'klick': return 0.3;
    case 'merken': return 0.8;
    case 'öffnen': return 0.3;
    case 'schauen': case 'lesen': {
      var sec = Number(e.s) || 0;
      if (v >= 0.7) return 1;
      if (v < 0.15 && sec < 60) return -0.4; // gleich wieder weg: eher nicht
      return 0.2 + 0.8 * v;
    }
    default: return 0; // zeigen und Unbekanntes zählen erst in der Summe
  }
}

var KOMPASS_HALF_DAYS = 60;

// events: [{t (ms), app, a (Art), id, ti (Titel), q (Quelle), v (Wert), s (Sekunden)}]
function kompassProfile(events, now) {
  now = now || Date.now();
  // Erst pro Beitrag zusammenfassen: beim Daumen zählt nur der letzte, beim Schauen der beste Wert
  var items = {};
  for (var i = 0; i < events.length; i++) {
    var e = events[i];
    if (!e || !e.id) continue;
    var key = e.app + ':' + e.id;
    var it = items[key] || (items[key] = { app: e.app, id: e.id, ti: '', q: '', at: 0, thumb: null, like: null, watch: null, list: false, open: false, share: false, search: false, shown: 0 });
    if (e.ti) it.ti = e.ti;
    if (e.q) it.q = e.q;
    it.at = Math.max(it.at, Number(e.t) || 0);
    if (e.a === 'daumen') { if (!it.thumb || e.t >= it.thumb.t) it.thumb = e; }
    else if (e.a === 'schauen' || e.a === 'lesen') { var s = kompassSignal(e); if (!it.watch || s > it.watch.s) it.watch = { s: s, sec: Number(e.s) || 0 }; it.watchSec = (it.watchSec || 0) + (Number(e.s) || 0); }
    else if (e.a === 'merken') it.list = true;
    else if (e.a === 'öffnen' || e.a === 'klick') it.open = true;
    else if (e.a === 'like') { if (!it.like || e.t >= it.like.t) it.like = e; }
    else if (e.a === 'teilen') it.share = true;
    else if (e.a === 'suche') it.search = true;
    else if (e.a === 'zeigen') it.shown += 1;
  }
  var words = {};
  var topics = {};
  var sources = {};
  var pairs = {};
  var apps = {};
  var list = Object.keys(items).map(function (k) { return items[k]; });
  for (var j = 0; j < list.length; j++) {
    var x = list[j];
    var score = (x.thumb ? kompassSignal(x.thumb) : 0) + (x.like ? kompassSignal(x.like) : 0) + (x.watch ? x.watch.s : x.open ? 0.3 : 0) + (x.list ? 0.8 : 0) + (x.share ? 1 : 0) + (x.search ? 0.6 : 0);
    // Oft gezeigt und nie angetippt: leise weniger davon
    if (!score && x.shown && now - x.at > 864e5) score = -0.12 * Math.min(3, x.shown);
    var ap = apps[x.app] || (apps[x.app] = { items: 0, sec: 0 });
    ap.items += 1;
    ap.sec += x.watchSec || 0;
    if (!score) continue;
    var w = Math.pow(0.5, (now - x.at) / 864e5 / KOMPASS_HALF_DAYS);
    score *= w;
    var ws = kompassWords(x.ti);
    var tp = kompassTopicsOf(x.ti);
    var share = ws.length ? 1 / Math.sqrt(ws.length) : 0;
    for (var a = 0; a < ws.length; a++) {
      var lw = ws[a].toLowerCase();
      var o = words[lw] || (words[lw] = { name: ws[a], sum: 0, n: 0, w: 0, topics: {}, apps: {} });
      o.sum += score * share; o.w += w; o.n += 1;
      o.apps[x.app] = (o.apps[x.app] || 0) + 1;
      for (var b = 0; b < tp.length; b++) o.topics[tp[b]] = (o.topics[tp[b]] || 0) + 1;
      for (var c = a + 1; c < ws.length; c++) {
        var pk = [lw, ws[c].toLowerCase()].sort().join('|');
        pairs[pk] = (pairs[pk] || 0) + Math.abs(score);
      }
    }
    for (var d = 0; d < tp.length; d++) {
      var t = topics[tp[d]] || (topics[tp[d]] = { name: tp[d], sum: 0, n: 0, w: 0, apps: {} });
      t.sum += score; t.w += w; t.n += 1;
      t.apps[x.app] = (t.apps[x.app] || 0) + 1;
    }
    if (x.q) {
      var sk = x.app + ':' + x.q.toLowerCase();
      var so = sources[sk] || (sources[sk] = { name: x.q, app: x.app, sum: 0, n: 0, w: 0 });
      so.sum += score; so.w += w; so.n += 1;
    }
  }
  // Wenige Belege ziehen zur Mitte: so springt nichts nach einem einzigen Klick ganz nach oben
  var lean = function (o, calm) { return Math.tanh(o.sum / (o.w + calm)); };
  var pickTopic = function (o) { var best = ''; var n = 0; for (var k in o.topics) if (o.topics[k] > n) { n = o.topics[k]; best = k; } return best; };
  var wordList = Object.keys(words).map(function (k) { var o = words[k]; return { k: k, name: o.name, score: lean(o, 1.5), n: o.n, topic: pickTopic(o), apps: Object.keys(o.apps) }; })
    .filter(function (o) { return o.n > 1 || Math.abs(o.score) > 0.12; })
    .sort(function (p, q) { return Math.abs(q.score) * Math.sqrt(q.n) - Math.abs(p.score) * Math.sqrt(p.n); }).slice(0, 400);
  var topicList = Object.keys(topics).map(function (k) { var o = topics[k]; return { name: o.name, score: lean(o, 2), n: o.n, apps: Object.keys(o.apps) }; })
    .sort(function (p, q) { return q.score * Math.sqrt(q.n) - p.score * Math.sqrt(p.n); });
  var sourceList = Object.keys(sources).map(function (k) { var o = sources[k]; return { name: o.name, app: o.app, score: lean(o, 1.2), n: o.n }; })
    .sort(function (p, q) { return q.score * Math.sqrt(q.n) - p.score * Math.sqrt(p.n); }).slice(0, 200);
  var keep = {};
  wordList.forEach(function (o) { keep[o.k] = true; });
  var links = Object.keys(pairs).map(function (k) { var ab = k.split('|'); return { a: ab[0], b: ab[1], w: pairs[k] }; })
    .filter(function (l) { return keep[l.a] && keep[l.b] && l.w > 0.5; })
    .sort(function (p, q) { return q.w - p.w; }).slice(0, 120);
  return { at: now, items: list.length, apps: apps, words: wordList, topics: topicList, sources: sourceList, links: links };
}

// Für die Apps: nur, was sie zum Sortieren brauchen, klein gehalten
function kompassCompact(p) {
  var w = {};
  p.words.forEach(function (o) { if (Math.abs(o.score) >= 0.05) w[o.k] = Math.round(o.score * 100) / 100; });
  var t = {};
  p.topics.forEach(function (o) { t[o.name] = Math.round(o.score * 100) / 100; });
  var s = {};
  p.sources.forEach(function (o) { s[o.app + ':' + o.name.toLowerCase()] = Math.round(o.score * 100) / 100; });
  return { at: p.at, words: w, topics: t, sources: s };
}

if (typeof module !== 'undefined') module.exports = { kompassProfile: kompassProfile, kompassCompact: kompassCompact, kompassWords: kompassWords, kompassTopicsOf: kompassTopicsOf, KOMPASS_TOPICS: KOMPASS_TOPICS };
