// ==UserScript==
// @name         Hacker News ohne Sog
// @namespace    julian.hackernews.ohne-sog
// @version      2.8
// @description  Hacker News als ruhige Auslese im Terminal-Look: zweimal am Tag eine feste Auswahl, Diskussionen ohne Punkte-Sog, Jobs nach Region.
// @match        https://news.ycombinator.com/*
// @match        https://raw.githubusercontent.com/Julian1612/lighthouse/*
// @match        https://julian1612.github.io/lighthouse/*
// @updateURL    https://raw.githubusercontent.com/Julian1612/lighthouse/main/hackernews.meta.js
// @downloadURL  https://raw.githubusercontent.com/Julian1612/lighthouse/main/hackernews.user.js
// @homepageURL  https://github.com/Julian1612/lighthouse
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @connect      raw.githubusercontent.com
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @connect      hn.algolia.com
// @connect      hacker-news.firebaseio.com
// @run-at       document-start
// @noframes
// ==/UserScript==

(() => {
  'use strict';
  // Nach „Neueste Fassung holen“ steht man auf der rohen Code-Seite: zurück zur App, sobald die neue Fassung drin ist
  if (location.hostname === 'raw.githubusercontent.com' || location.hostname === 'julian1612.github.io') {
    if (!location.pathname.endsWith('/hackernews.user.js') || typeof GM_getValue !== 'function') return;
    const back = GM_getValue('back', null);
    if (!back || !back.url || Date.now() - back.at > 30 * 60e3) return;
    // Die App an der Stelle wieder laden, an der man war
    const home = () => { GM_setValue('back', null); location.replace(back.url); };
    const look = () => {
      const m = /@version\s+([\d.]+)/.exec((document.body && document.body.textContent || '').slice(0, 4000));
      const mine = typeof GM_info === 'object' && GM_info && GM_info.script ? GM_info.script.version : '';
      if (m && mine && m[1] === mine) { home(); return; } // schon die neue Fassung: gleich zurück
      if (!document.body || document.getElementById('sog-back')) return;
      const b = document.createElement('button');
      b.id = 'sog-back';
      b.type = 'button';
      b.textContent = 'Fertig, zurück zur App';
      b.setAttribute('style', 'position:fixed;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:2147483647;min-height:56px;border:0;border-radius:18px;background:#1d1d1a;color:#f2ecdc;font:600 18px -apple-system,system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.3)');
      b.addEventListener('click', home);
      document.body.appendChild(b);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', look, { once: true }); else look();
    // Tampermonkey fragt in einem eigenen Fenster nach. Kommt man von dort zurück, ist das Update erledigt: gleich zur App
    let away = false;
    const gone = () => { away = true; };
    const backAgain = () => { if (away && document.visibilityState === 'visible') home(); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') gone(); else backAgain(); });
    window.addEventListener('pagehide', gone);
    window.addEventListener('blur', gone);
    window.addEventListener('focus', backAgain);
    window.addEventListener('pageshow', (e) => { if (e.persisted) { away = true; backAgain(); } });
    return;
  }

  // ───────────── Prüfstand: Klappt etwas nicht, steht oben ein Kasten mit Fehler und Ablauf ─────────────
  // Immer zu sehen mit #sogdebug am Ende der Adresse.
  const TRACE = [];
  const t0 = Date.now();
  const trace = (s) => { TRACE.push(((Date.now() - t0) / 1000).toFixed(2) + ' s  ' + s); };
  const errText = (e) => (e && e.message ? (e.name || 'Fehler') + ': ' + e.message + '\n' : '') + String((e && e.stack) || (e && e.message ? '' : e)).split('\n').slice(0, 5).join('\n');
  addEventListener('error', (e) => trace('Fehler: ' + (e.message || '?') + ' (' + String(e.filename || '').slice(-40) + ':' + e.lineno + ')'));
  addEventListener('unhandledrejection', (e) => trace('Abgelehnt: ' + errText(e.reason)));
  function report(title, e) {
    const show = () => {
      const root = document.documentElement;
      if (!root) { setTimeout(show, 100); return; }
      document.getElementById('sog-report')?.remove();
      let ver = '?';
      try { ver = GM_info.script.version; } catch (_) { /* ohne GM_info */ }
      const gm = `getValue:${typeof GM_getValue} setValue:${typeof GM_setValue} xmlhttpRequest:${typeof GM_xmlhttpRequest} addStyle:${typeof GM_addStyle}`;
      const text = `ohne Sog ${ver}: ${title}\n${e ? errText(e) + '\n' : ''}\nAdresse: ${location.href}\nBrowser: ${navigator.userAgent}\nGM: ${gm}\nhtml: ${!!document.documentElement} head: ${!!document.head} body: ${!!document.body} Stand: ${document.readyState}\nAnsicht: ${document.documentElement.dataset.sogPage || '–'}, Raum: ${!!document.querySelector('.sog-room')}, Leiste: ${!!document.querySelector('.sog-bar')}\n\nAblauf:\n${TRACE.join('\n')}`;
      const box = document.createElement('div');
      box.id = 'sog-report';
      box.setAttribute('style', 'position:fixed;left:8px;right:8px;top:calc(8px + env(safe-area-inset-top));z-index:2147483647;max-height:70vh;overflow:auto;padding:12px;border-radius:12px;background:#fff6d5;color:#1d1d1d;font:12px/1.45 ui-monospace,Menlo,monospace;box-shadow:0 6px 24px rgba(0,0,0,.35);white-space:pre-wrap;overflow-wrap:anywhere;-webkit-text-size-adjust:100%');
      const pre = document.createElement('div');
      pre.textContent = text;
      const row = document.createElement('div');
      row.setAttribute('style', 'display:flex;gap:8px;margin-top:10px');
      const mk = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.setAttribute('style', 'flex:1;min-height:44px;border:0;border-radius:10px;background:#1d1d1d;color:#fff6d5;font:600 15px system-ui'); b.addEventListener('click', fn); row.append(b); return b; };
      const c = mk('Kopieren', () => { navigator.clipboard?.writeText(text).then(() => { c.textContent = 'Kopiert'; }, () => { c.textContent = 'Ging nicht'; }); });
      mk('Schließen', () => box.remove());
      box.append(pre, row);
      root.append(box);
    };
    show();
  }
  trace('Skript läuft, html: ' + !!document.documentElement + ', Stand: ' + document.readyState);
  try {

  // ───────────── Stellschrauben ─────────────
  const EDITION_SIZE = 12;                                  // so viele Geschichten stehen in einer Ausgabe
  const SLOTS = [[6, 'Morgenausgabe'], [17, 'Abendausgabe']]; // dann erscheint eine neue Ausgabe
  const LIST_MAX = 20;                                      // Plätze auf der Merkliste
  const TOP_COMMENTS = 8;                                   // so viele Beiträge zeigt eine Diskussion zuerst
  const FIRST_REPLIES = 2;                                  // so viele Antworten stehen unter jedem Beitrag
  const ALGOLIA = 'https://hn.algolia.com/api/v1';
  const FIREBASE = 'https://hacker-news.firebaseio.com/v0';

  // ───────────── Speicher: fest in Tampermonkey, kurzlebiges im Browser ─────────────
  const KEY = 'hnSog.';
  const DURABLE = new Set(['list', 'days', 'seen', 'edition', 'printed', 'jobcfg', 'look', 'night', 'kompass', 'kq', 'kprof', 'kstate']);
  const hasGM = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  const loadLocal = (k, d) => { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? d; } catch { return d; } };
  // ───────────── Ruhezeit: die App fährt herunter, nur die Suche bleibt ─────────────
  // Auslese und Merkliste schlafen dann. Eine konkrete Frage darf man noch suchen, nach einer Rückfrage.
  const NIGHT0 = { on: true, from: '23:00', to: '08:30' };
  const nightCfg = () => ({ ...NIGHT0, ...load('night', {}) });
  const hm = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const late = () => { const h = new Date().getHours(); return h >= 21 || h < 6; }; // spätabends anders formuliert als tagsüber
  function isNight() {
    const c = nightCfg();
    if (!c.on) return false;
    const d = new Date(), n = d.getHours() * 60 + d.getMinutes(), a = hm(c.from), b = hm(c.to);
    return a === b ? false : a > b ? n >= a || n < b : n >= a && n < b;
  }
  const nightNote = () => el('p', { className: 'sog-hint' }, `Ruhezeit bis ${nightCfg().to} Uhr. Auslese und Merkliste machen Pause. Eine konkrete Frage kannst du noch suchen.`);
  const nightDoor = (form) => [el('h1', {}, 'Ruhezeit'), nightNote(), form];
  const nightPage = () => [el('h1', {}, 'Ruhezeit'), nightNote(), btn('Zum Eingang', goHome, true)];
  function nightAsk(then) {
    if (!isNight()) { then(); return; }
    openLayer(el('h2', {}, late() ? 'Es ist schon spät' : 'Gerade ist Ruhezeit'), el('p', {}, late() ? 'Schlaf dich lieber aus. Die Frage ist morgen auch noch da.' : 'Die Frage ist später auch noch da.'), el('p', {}, 'Willst du wirklich jetzt danach suchen?'),
      btn(late() ? 'Lieber schlafen' : 'Lieber nicht', closeLayer, true), btn('Ja, kurz suchen', () => { closeLayer(); then(); }));
  }
  function nightSection() {
    const c = nightCfg();
    const put = (x) => { save('night', { ...nightCfg(), ...x }); nightTick(); };
    const b = el('button', { type: 'button', 'aria-label': 'Ruhezeit', 'aria-pressed': String(c.on), onclick: () => { put({ on: !nightCfg().on }); b.setAttribute('aria-pressed', String(nightCfg().on)); b.textContent = nightCfg().on ? 'An' : 'Aus'; } }, c.on ? 'An' : 'Aus');
    const time = (label, k) => { const i = el('input', { type: 'time', value: c[k], 'aria-label': `Ruhezeit ${label.toLowerCase()}` }); i.addEventListener('change', () => { if (i.value) put({ [k]: i.value }); }); return el('label', { className: 'sog-row sog-night-time' }, el('span', {}, label), i); };
    return [el('h3', {}, 'Ruhezeit'), el('div', { className: 'sog-row' }, el('span', {}, 'Ruhezeit einschalten', el('small', {}, 'Auslese und Merkliste machen Pause, nur die Suche bleibt')), b), time('Ab', 'from'), time('Bis', 'to')];
  }
  // Safaris untere Leiste in der Hintergrundfarbe, sonst nimmt sie die Farbe des Fertig-Knopfs an
  function paintBar() {
    if (!document.head) return;
    // manche Seiten kommen ohne Handybreite, dann wäre alles winzig verkleinert
    if (!document.querySelector('meta[name="viewport"]')) { const v = document.createElement('meta'); v.name = 'viewport'; v.content = 'width=device-width, initial-scale=1'; document.head.append(v); }
    const c = getComputedStyle(document.documentElement).getPropertyValue('--sog-paper').trim();
    if (!c) return;
    for (const o of document.querySelectorAll('meta[name="theme-color"]:not([data-sog-bar])')) o.remove();
    let m = document.querySelector('meta[name="theme-color"][data-sog-bar]');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; m.setAttribute('data-sog-bar', ''); document.head.append(m); }
    if (m.content !== c) m.content = c;
  }
  setInterval(paintBar, 1500);
  paintBar(); document.addEventListener("DOMContentLoaded", paintBar);
  // Safari 26 färbt seine untere Leiste nach dem, was fest am unteren Rand steht (sonst manchmal nach der Pille):
  // ein unsichtbarer Streifen in der Hintergrundfarbe, über die ganze Breite, gibt immer dieselbe Farbe vor
  function edgeStrip() {
    if (!document.body) return;
    let s = document.getElementById('sog-edge');
    if (document.documentElement.dataset.sogPage === 'original') { if (s) s.remove(); return; }
    if (!s) {
      s = document.createElement('div');
      s.id = 'sog-edge';
      s.setAttribute('aria-hidden', 'true');
      s.setAttribute('style', 'position:fixed;left:0;right:0;bottom:0;height:3px;background:var(--sog-paper);pointer-events:none;z-index:2147483647');
    }
    if (s.parentNode !== document.body || s.nextSibling) document.body.appendChild(s);
  }
  setInterval(edgeStrip, 1500);
  let nightWas = null;
  function nightTick() {
    const n = isNight();
    document.documentElement.toggleAttribute('data-sog-sleep', n);
    if (nightWas !== null && n !== nightWas) route();
    nightWas = n;
  }
  setInterval(nightTick, 30000);
  setTimeout(nightTick, 0);

  function load(k, d) {
    if (hasGM && DURABLE.has(k)) {
      const v = GM_getValue(k);
      if (v !== undefined && v !== null) return v;
    }
    return loadLocal(k, d);
  }
  function save(k, v) {
    if (hasGM && DURABLE.has(k)) { GM_setValue(k, v); return; }
    try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* egal */ }
  }

  // ───────────── Wege: was die Auslese zeigt und was Hacker News selbst zeigt ─────────────
  function parse() {
    const p = location.pathname.replace(/\/+$/, '') || '/';
    const q = new URLSearchParams(location.search);
    if (p === '/item' && /^\d+$/.test(q.get('id') || '')) return { page: 'item', id: q.get('id') };
    if (p === '/jobs' || q.get('ansicht') === 'jobs') return { page: 'jobs' };
    if (/^\/(news|front|best|newest|ask|show|active)?$/.test(p) || p === '/') {
      const a = q.get('ansicht');
      if (a === 'auslese') return { page: 'edition' };
      if (a === 'merkliste') return { page: 'list' };
      if (a === 'suche' && q.get('q')) return { page: 'search', q: q.get('q') };
      return { page: 'home' };
    }
    return { page: 'original' }; // Anmelden, Schreiben, Profile, Antworten
  }
  let view = parse();
  const room = () => document.querySelector('.sog-room');
  function go(path) {
    history.pushState(null, '', path);
    route();
  }
  const goHome = () => go('/');

  // ───────────── Bausteine ─────────────
  // ───────────── Kompass: still mitlernen und das Profil mit den anderen Apps teilen ─────────────
  // Verbunden wird über einen Link aus dem Kompass (…#lighthouse=…). Ohne Verbindung wird nichts gesammelt und nichts verschickt.
  // Geschickt wird nur: Kennung, Titel, Quelle, Lesezeit, Daumen, Merkliste, Teilen und Suchbegriffe.
  const KOMPASS_APP = 'hackernews';
  const kompass = () => load('kompass', null);
  (function kPair() {
    const m = /[#&]lighthouse=([\w-]+)/.exec(location.hash || '');
    if (!m) return;
    try {
      const x = JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (x && /^https:\/\/script\.google\.com\//.test(x.u) && x.k) { save('kompass', { u: x.u, k: x.k }); save('kprof', null); sessionStorage.setItem(KEY + 'paired', '1'); }
    } catch { /* kaputter Link */ }
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* egal */ }
  })();
  const kq = () => load('kq', []);
  function kNote(a, v, extra) {
    if (!kompass() || !v || !v.id) return;
    save('kq', [...kq(), { t: Date.now(), a, id: String(v.id), ti: v.title || '', q: v.channel || '', ...(extra || {}) }].slice(-400));
  }
  let kSending = false;
  let kMemo = null;
  function kSend(force) {
    const c = kompass();
    if (!c || kSending || typeof GM_xmlhttpRequest !== 'function') return;
    const q = kq();
    const prof = load('kprof', null);
    if (!q.length && !force && prof && Date.now() - prof.got < 6 * 3600e3) return;
    kSending = true;
    const batch = q.slice(0, 200);
    const done = (err) => { kSending = false; save('kstate', { at: Date.now(), err }); };
    GM_xmlhttpRequest({
      method: 'POST', url: c.u, timeout: 25000,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      data: JSON.stringify({ k: c.k, app: KOMPASS_APP, ev: batch }),
      onload: (r) => {
        let x = null;
        try { x = JSON.parse(r.responseText); } catch { /* keine Antwort in JSON */ }
        if (!x || !x.ok) { done(x?.error || (r.status === 200 ? 'freigabe' : String(r.status))); return; }
        const sent = new Set(batch.map((e) => `${e.t}${e.a}${e.id}`));
        save('kq', kq().filter((e) => !sent.has(`${e.t}${e.a}${e.id}`)));
        if (x.profile) { save('kprof', { ...x.profile, got: Date.now() }); kMemo = null; }
        done('');
      },
      onerror: () => done('netz'),
      ontimeout: () => done('zeit'),
    });
  }
  // Lesezeit: nur Sekunden, in denen die Seite sichtbar ist und du in den letzten anderthalb Minuten etwas getan hast
  let kLast = Date.now();
  for (const t of ['touchstart', 'pointerdown', 'keydown', 'wheel', 'scroll']) window.addEventListener(t, () => { kLast = Date.now(); }, { capture: true, passive: true });
  let kReading = null;
  function kRead(v, need) {
    if (kReading && kReading.id === String(v?.id)) return;
    kReadDone();
    if (!kompass() || !v || !v.id) return;
    kReading = { id: String(v.id), title: v.title || '', channel: v.channel || '', need: need || 180, sec: 0, depth: 0 };
    kNote('öffnen', kReading);
  }
  function kReadDone() {
    const r = kReading;
    kReading = null;
    if (!r || r.sec < 5) return;
    kNote('lesen', r, { v: Math.round(Math.max(r.depth, Math.min(1, r.sec / r.need)) * 100) / 100, s: Math.round(r.sec) });
  }
  setInterval(() => {
    if (!kReading || document.hidden || Date.now() - kLast > 90e3) return;
    kReading.sec += 1;
    const box = document.querySelector('.sog-room, .sog-read') || document.scrollingElement || document.documentElement;
    const d = (box.scrollTop + box.clientHeight) / Math.max(1, box.scrollHeight);
    if (box.scrollHeight > box.clientHeight * 1.5) kReading.depth = Math.max(kReading.depth, Math.min(1, d));
  }, 1000);
  let kLastSearch = '';
  function kSearch(q) {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    if (!q || q === kLastSearch) return;
    kLastSearch = q;
    kNote('suche', { id: 'suche:' + q.toLowerCase().slice(0, 70), title: q, channel: '' });
  }
  window.addEventListener('pagehide', () => { kReadDone(); kSend(false); }, true);
  setInterval(() => kSend(false), 60e3);
  setTimeout(() => kSend(false), 8000);
  // Nach dem Verbinden einmal bestätigen, sobald die Seite steht
  const kPairedTimer = setInterval(() => {
    if (!document.body) return;
    clearInterval(kPairedTimer);
    if (!sessionStorage.getItem(KEY + 'paired')) return;
    sessionStorage.removeItem(KEY + 'paired');
    setTimeout(() => { openLayer(el('h2', {}, 'Mit dem Kompass verbunden'), el('p', {}, 'Ab jetzt lernt diese App still mit und bekommt dein Profil aus allen Apps zurück. Unter dem Zahnrad kannst du die Verbindung jederzeit trennen.'), btn('Fertig', closeLayer, true)); kSend(true); }, 1500);
  }, 500);
  // Das geteilte Profil, zwischen -1 und 1: Stichworte aus dem Titel und die Quelle
  const kWords = (t) => [...new Set((String(t || '').match(/[\p{L}][\p{L}\d-]{3,}|\b[A-Z][A-Z\d]{2,}\b/gu) || []).map((x) => x.toLowerCase()))];
  function kShared(v) {
    if (kMemo === null) kMemo = load('kprof', null) || false;
    const p = kMemo;
    if (!p || !p.words || !v) return 0;
    const ws = kWords(v.title).map((t) => p.words[t] || 0).filter(Boolean).sort((a, b) => Math.abs(b) - Math.abs(a)).slice(0, 3);
    const w = ws.length ? ws.reduce((a, b) => a + b, 0) / Math.sqrt(ws.length) : 0;
    const s = (p.sources || {})[`${KOMPASS_APP}:${String(v.channel || '').toLowerCase()}`] || 0;
    return Math.max(-1, Math.min(1, 0.6 * w + 0.5 * s));
  }
  // Daumen in allen Apps gleich: klein an jeder Karte, groß und beschriftet am Ende eines Beitrags.
  // Apps mit eigenem Geschmack geben ihr rate/rated mit, die anderen merken sich die Daumen hier.
  const kLiked = () => load('kliking', {}) || {};
  const kRated = (id) => kLiked()[String(id)] || 0;
  function kRate(v, r) {
    const m = kLiked();
    if (r) m[String(v.id)] = r; else delete m[String(v.id)];
    const keys = Object.keys(m);
    if (keys.length > 800) delete m[keys[0]];
    save('kliking', m);
    kNote('daumen', v, { v: r });
  }
  const K_UP = 'M7 10.5V20H4.6A1.6 1.6 0 0 1 3 18.4v-6.3A1.6 1.6 0 0 1 4.6 10.5zM7 10.5l3.5-7a2 2 0 0 1 3.6 1.4l-.7 3.6h5a2 2 0 0 1 2 2.4l-1.3 7A2.4 2.4 0 0 1 16.7 20H7';
  function kThumb(r) {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', K_UP);
    if (r < 0) p.setAttribute('transform', 'rotate(180 12 12)');
    s.append(p);
    return s;
  }
  function kThumbs(v, big, opts = {}) {
    const rate = opts.rate || kRate;
    const rated = opts.rated || kRated;
    const box = el('span', { className: big ? 'sog-kverdict' : 'sog-kthumbs', role: 'group', 'aria-label': 'War das interessant?' });
    const b = [1, -1].map((r) => {
      const x = el('button', { type: 'button', 'aria-label': `${r > 0 ? 'Interessant' : 'Nicht so interessant'}: ${v.title || ''}` }, kThumb(r), ...(big ? [r > 0 ? 'Interessant' : 'Nicht so'] : []));
      x.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); rate(v, rated(v.id) === r ? 0 : r); paint(); opts.after?.(rated(v.id)); });
      return x;
    });
    const paint = () => { const now = rated(v.id); b.forEach((x, i) => x.setAttribute('aria-pressed', String(now === [1, -1][i]))); };
    paint();
    box.append(...b);
    return box;
  }
  const kAsk = (v, opts, question) => el('div', { className: 'sog-kask' }, el('p', {}, question || 'War das interessant?'), kThumbs(v, true, opts));
  const K_CSS = `
  .sog-kthumbs{display:inline-flex!important;flex:none!important;align-items:center;margin:0 2px}
  .sog-ui .sog-kthumbs button{width:42px!important;min-width:0!important;min-height:44px!important;padding:0!important;margin:0!important;display:flex!important;align-items:center;justify-content:center;background:none!important;border:0!important;box-shadow:none!important;color:var(--sog-soft)!important}
  .sog-ui .sog-kthumbs button[aria-pressed="true"]{color:var(--sog-link,var(--sog-accent,var(--sog-ink)))!important}
  .sog-kthumbs svg,.sog-kverdict svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transition:transform .3s cubic-bezier(.3,1.8,.5,1)}
  :is(.sog-kthumbs,.sog-kverdict) button[aria-pressed="true"] svg{fill:currentColor;fill-opacity:.22;transform:scale(1.12)}
  .sog-kask{margin:26px 0!important;padding:0!important;background:none!important;box-shadow:none!important;display:block!important}
  .sog-ui .sog-kask > p{margin:0 0 12px!important;font-size:19px!important;font-weight:600!important;color:var(--sog-ink)!important;text-align:left!important}
  .sog-kverdict{display:grid!important;grid-template-columns:1fr 1fr;gap:10px}
  .sog-ui .sog-kverdict button{min-height:56px!important;margin:0!important;border:0!important;border-radius:28px!important;display:flex!important;align-items:center;justify-content:center;gap:9px;font-size:17px!important;font-weight:600!important;background:transparent!important;color:var(--sog-ink)!important;box-shadow:inset 0 0 0 1.5px var(--sog-line,currentColor)!important;width:auto!important}
  .sog-ui .sog-kverdict button[aria-pressed="true"]{background:var(--sog-ink)!important;color:var(--sog-paper)!important;box-shadow:none!important}
  @media (max-width:360px){.sog-ui .sog-kthumbs button{width:34px!important}}
  @media (prefers-reduced-motion:reduce){.sog-kthumbs svg,.sog-kverdict svg{transition:none}}`;
  const kCssTimer = setInterval(() => {
    if (!document.head && !document.documentElement) return;
    clearInterval(kCssTimer);
    const s = document.createElement('style');
    s.id = 'sog-kcss';
    s.textContent = K_CSS;
    (document.head || document.documentElement).append(s);
  }, 50);
  function kompassSection(again) {
    const c = kompass();
    if (!c) return [el('h3', {}, 'Kompass'), el('p', {}, 'Noch nicht verbunden. Öffne den Kompass und tipp dort auf diese App. Dann lernt sie still mit und teilt dein Profil mit den anderen Apps.')];
    const st = load('kstate', null);
    const p = load('kprof', null);
    const hm = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    const line = !st ? 'Verbunden, noch nichts geschickt' : st.err === 'freigabe' ? 'Verbunden, aber der Kompass ist noch nicht freigegeben. Öffne ihn einmal und erlaube den Zugriff.' : st.err ? `Verbunden, zuletzt nicht erreichbar (${st.err})` : `Verbunden, zuletzt ${hm(st.at)} Uhr`;
    const n = p ? Object.keys(p.words || {}).length : 0;
    return [el('h3', {}, 'Kompass'),
      el('div', { className: 'sog-row' }, el('span', {}, line, el('small', {}, `${kq().length} warten aufs Senden${p ? `, Profil mit ${n} ${n === 1 ? 'Stichwort' : 'Stichworten'}` : ''}`))),
      el('a', { className: 'sog-alt', href: `${c.u}?k=${encodeURIComponent(c.k)}`, target: '_blank', rel: 'noopener' }, 'Kompass öffnen', el('small', {}, 'Deine Karte der Interessen')),
      btn(['Trennen', el('small', {}, 'Nichts mehr senden, Profil hier vergessen')], () => { save('kompass', null); save('kq', []); save('kprof', null); kMemo = null; again?.(); })];
  }

  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') n.className = v;
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k in n && typeof v !== 'string') n[k] = v;
      else n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      // Manche Safari-Erweiterungen hängen sich in append() und scheitern dort. Dann der alte Weg.
      try { n.append(kid); } catch (e) { trace('append ersetzt: ' + (e && e.message)); n.appendChild(typeof kid === 'object' ? kid : document.createTextNode(String(kid))); }
    }
    return n;
  }
  const btn = (text, onclick, main) => el('button', { type: 'button', className: main ? 'sog-main' : 'sog-alt', onclick }, ...[text].flat());
  const svgOf = (paths, cls) => {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    for (const d of paths) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p); }
    return s;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const domainOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
  function ago(t) {
    if (!t) return '';
    const h = (Date.now() - t) / 36e5;
    if (h < 1) return 'gerade eben';
    if (h < 24) return `vor ${Math.floor(h)} Std.`;
    if (h < 24 * 30) return `vor ${Math.floor(h / 24)} ${Math.floor(h / 24) === 1 ? 'Tag' : 'Tagen'}`;
    return `vor ${Math.floor(h / 720)} Mon.`;
  }
  const mins = (s) => { const m = Math.round(s / 60); return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)} Std. ${m % 60} Min.`; };
  const shortMins = (s) => { const m = Math.round(s / 60); return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)}:${pad(m % 60)} Std.`; };

  // Was Hacker News als HTML schickt, wird hier Stück für Stück neu gebaut. Nur Absätze, Kursives, Code und sichere Links überleben.
  function rich(html) {
    if (!html) return [];
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const conv = (n) => {
      if (n.nodeType === 3) return [document.createTextNode(n.nodeValue)];
      if (n.nodeType !== 1) return [];
      const kids = [...n.childNodes].flatMap(conv);
      const tag = n.tagName.toLowerCase();
      if (tag === 'p') return [el('p', {}, kids)];
      if (tag === 'i' || tag === 'em') return [el('i', {}, kids)];
      if (tag === 'b' || tag === 'strong') return [el('b', {}, kids)];
      if (tag === 'pre') return [el('pre', {}, kids)];
      if (tag === 'code') return [el('code', {}, kids)];
      if (tag === 'br') return [el('br')];
      if (tag === 'a') {
        const href = n.getAttribute('href') || '';
        return /^https?:\/\//i.test(href) ? [el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, kids)] : kids;
      }
      return kids;
    };
    const top = doc.body.firstChild;
    const out = top ? [...top.childNodes].flatMap(conv) : [];
    // Der erste Absatz kommt bei Hacker News ohne <p>. Damit alles gleich aussieht, bekommt er eins.
    const lead = [];
    while (out.length && !(out[0] instanceof HTMLParagraphElement) && !(out[0] instanceof HTMLPreElement)) lead.push(out.shift());
    return lead.length ? [el('p', {}, lead), ...out] : out;
  }

  // ───────────── Daten ─────────────
  const getJSON = (url) => new Promise((ok, no) => {
    if (typeof GM_xmlhttpRequest !== 'function') { fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then(ok, no); return; }
    GM_xmlhttpRequest({ method: 'GET', url, timeout: 15000, onerror: () => no(new Error('netz')), ontimeout: () => no(new Error('zeit')),
      onload: (r) => { try { if (r.status !== 200) throw new Error(String(r.status)); ok(JSON.parse(r.responseText)); } catch (e) { no(e); } } });
  });
  const KINDS = [[/^Ask HN\b/i, 'Frage an alle'], [/^Show HN\b/i, 'Selbst gebaut'], [/^Launch HN\b/i, 'Neues Startup'], [/^Tell HN\b/i, 'Erzählt']];
  const kindOf = (title) => KINDS.find(([re]) => re.test(title))?.[1] || '';
  const story = (h) => ({ id: String(h.objectID ?? h.id), title: (h.title || '').trim(), url: h.url || '', domain: domainOf(h.url || ''), by: h.author || '', at: (h.created_at_i || 0) * 1000, talk: h.num_comments || 0 });

  // Die Ausgabe: zweimal am Tag eine feste Auswahl. Was schon einmal drin stand, kommt nicht wieder.
  function slotNow(d = new Date()) {
    const h = d.getHours();
    let i = SLOTS.length - 1;
    while (i >= 0 && h < SLOTS[i][0]) i -= 1;
    if (i < 0) { const y = new Date(d); y.setDate(y.getDate() - 1); return { key: `${dayKey(y)}-${SLOTS.length - 1}`, name: SLOTS[SLOTS.length - 1][1], i: SLOTS.length - 1 }; }
    return { key: `${dayKey(d)}-${i}`, name: SLOTS[i][1], i };
  }
  const nextSlot = () => { const s = slotNow(); const n = SLOTS[(s.i + 1) % SLOTS.length]; return `${n[1]} um ${n[0]} Uhr`; };
  const edition = () => load('edition', null);
  const isCurrent = (e) => !!e && e.key === slotNow().key && e.items?.length;
  async function printEdition() {
    if (isCurrent(edition())) return;
    const r = await getJSON(`${ALGOLIA}/search?tags=front_page&hitsPerPage=60`);
    const old = new Set(load('printed', []));
    // Punkte von Hacker News, gewichtet mit deinem Profil aus dem Kompass
    const all = (r.hits || []).map((h) => ({ ...story(h), pts: h.points || 0 })).filter((v) => v.title).map((v) => ({ ...v, fit: v.pts * (1 + 0.7 * kShared({ title: v.title, channel: v.domain })) })).sort((a, b) => b.fit - a.fit);
    // Zuerst Neues. Reicht das nicht, füllen ungelesene Geschichten aus früheren Ausgaben auf.
    const read = seen();
    const items = [...all.filter((v) => !old.has(v.id)), ...all.filter((v) => old.has(v.id) && !read.has(v.id))]
      .slice(0, EDITION_SIZE).map(({ pts, fit, ...v }) => v);
    if (!items.length) throw new Error('leer');
    const s = slotNow();
    save('edition', { key: s.key, name: s.name, no: (edition()?.no || 0) + 1, items });
    save('printed', [...old, ...items.map((v) => v.id)].slice(-600));
    for (const v of items) kNote('zeigen', { id: v.id, title: v.title, channel: v.domain });
  }
  const seen = () => new Set(load('seen', []));
  const markSeen = (id) => { const all = load('seen', []); if (!all.includes(id)) save('seen', [...all, id].slice(-2000)); };

  // Eine Diskussion: der Baum von Algolia, die Reihenfolge der Beiträge wie bei Hacker News selbst
  const items = new Map();
  async function loadItem(id) {
    if (items.has(id)) return items.get(id);
    const [tree, ranked] = await Promise.all([getJSON(`${ALGOLIA}/items/${id}`), getJSON(`${FIREBASE}/item/${id}.json`).catch(() => null)]);
    const rank = new Map((ranked?.kids || []).map((k, i) => [k, i]));
    tree.children = (tree.children || []).sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
    items.set(id, tree);
    return tree;
  }
  let hits = null;
  async function search(q) {
    if (hits?.q === q) return;
    const r = await getJSON(`${ALGOLIA}/search?tags=story&hitsPerPage=20&query=${encodeURIComponent(q)}`);
    hits = { q, items: (r.hits || []).map(story).filter((v) => v.title) };
  }

  // ───────────── Merkliste ─────────────
  const list = () => load('list', []);
  const onList = (id) => list().some((x) => x.id === id);
  const drop = (id) => save('list', list().filter((x) => x.id !== id));
  function toggleList(v, then) {
    if (onList(v.id)) { drop(v.id); then?.(); updateBar(); return; }
    const add = () => { save('list', [...list(), { id: v.id, title: v.title, url: v.url, domain: v.domain, by: v.by, at: v.at, kept: Date.now() }]); kNote('merken', { id: v.id, title: v.title, channel: v.domain }); then?.(); updateBar(); };
    if (list().length < LIST_MAX) { add(); return; }
    openLayer(el('h2', {}, 'Deine Merkliste ist voll.'), el('p', {}, 'Welche Geschichte soll dafür raus?'),
      ...list().map((x) => btn([x.title, el('small', {}, x.domain || 'Text')], () => { drop(x.id); closeLayer(); add(); })), btn('Keine, dann eben nicht', closeLayer, true));
  }
  const burst = (b) => { b.classList.remove('sog-burst'); void b.offsetWidth; b.classList.add('sog-burst'); setTimeout(() => b.classList.remove('sog-burst'), 700); };
  function saveButton(v) {
    const b = el('button', { type: 'button', className: 'sog-save' }, svgOf(['M18.500 21 12 16.300 5.500 21V5A2.300 2.300 0 0 1 7.800 2.700h8.400A2.300 2.300 0 0 1 18.500 5z']));
    const paint = () => { const on = onList(v.id); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? 'Vorgemerkt, antippen zum Entfernen' : 'Vormerken'); };
    paint();
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); burst(b); toggleList(v, paint); });
    return b;
  }
  // Teilen: das gewohnte iPhone-Symbol, ruft navigator.share direkt im Tipp auf, sonst Link kopieren
  function shareButton(title, url) {
    const kId = (/[?&]id=(\d+)/.exec(url) || [])[1];
    const BOX = 'M8.500 9.500H7.300A2.300 2.300 0 0 0 5 11.800v6.900A2.300 2.300 0 0 0 7.300 21h9.400A2.300 2.300 0 0 0 19 18.700v-6.900a2.300 2.300 0 0 0-2.300-2.300h-1.200';
    const ARROW = 'M12 14.500V2.800M8.300 6.400 12 2.700l3.700 3.700';
    const s = svgOf([BOX, ARROW]);
    const [box, arrow] = s.children;
    const b = el('button', { type: 'button', className: 'sog-save sog-share', 'aria-label': 'Teilen' }, s);
    const copied = () => { b.setAttribute('aria-label', 'Link kopiert'); box.setAttribute('d', 'M5.500 12.500 10 17l8.500-9'); arrow.setAttribute('d', ''); setTimeout(() => { b.setAttribute('aria-label', 'Teilen'); box.setAttribute('d', BOX); arrow.setAttribute('d', ARROW); }, 1600); };
    const copy = () => navigator.clipboard?.writeText(url).then(copied, () => {});
    b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation(); burst(b);
      if (kId) kNote('teilen', { id: kId, title, channel: '' });
      if (typeof navigator.share !== 'function') { copy(); return; }
      navigator.share({ title, url }).catch((err) => { if (err?.name !== 'AbortError') copy(); });
    });
    return b;
  }
  const hnUrl = (id) => `https://news.ycombinator.com/item?id=${id}`;

  // ───────────── Ebene über allem: Einstellungen, Rückfragen ─────────────
  let layer = null;
  function openLayer(...kids) {
    closeLayer();
    layer = el('div', { className: 'sog-ui sog-layer', role: 'dialog', 'aria-modal': 'true' }, el('div', { className: 'sog-box' }, ...kids));
    document.documentElement.appendChild(layer);
    layer.querySelector('button')?.focus({ preventScroll: true });
  }
  function closeLayer() { layer?.remove(); layer = null; }

  // ───────────── Neue Fassung ─────────────
  const VERSION = '2.8';
  const SOURCE = 'https://raw.githubusercontent.com/Julian1612/lighthouse/main/hackernews';
  const newer = (a, b) => { const x = a.split('.').map(Number); const y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  const readVersion = (t) => /@version\s+([\d.]+)/.exec(t)?.[1] || '';
  const latest = () => new Promise((ok, no) => {
    if (typeof GM_xmlhttpRequest !== 'function') { no(new Error('ohne')); return; }
    GM_xmlhttpRequest({ method: 'GET', url: `${SOURCE}.meta.js?t=${Math.floor(Date.now() / 6e4)}`, timeout: 12000, onerror: () => no(new Error('netz')), ontimeout: () => no(new Error('zeit')),
      onload: (r) => { const v = r.status === 200 ? readVersion(r.responseText) : ''; if (v) ok(v); else no(new Error('leer')); } });
  });
  // Im selben Tab. Die Datei kommt von GitHub Pages: Dort darf das Skript laufen und nach dem Update zurückspringen
  // (auf raw.githubusercontent.com blockt GitHub jedes Skript, darum blieb man dort auf dem Code hängen)
  const PAGES = 'https://julian1612.github.io/lighthouse/hackernews';
  const install = () => {
    if (hasGM) GM_setValue('back', { url: location.href, at: Date.now() });
    location.assign(`${PAGES}.user.js`);
  };
  // Zurück aus dem Update-Tab: einmal neu laden, dann läuft gleich die neue Fassung
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !hasGM) return;
    const b = GM_getValue('back', null);
    if (!b || b.url !== location.href || Date.now() - b.at < 2000 || Date.now() - b.at > 30 * 60e3) return;
    GM_setValue('back', null);
    location.reload();
  });
  function freshCard() {
    const box = el('div', { className: 'sog-fresh' });
    latest().then((v) => { if (newer(v, VERSION)) box.replaceChildren(el('button', { type: 'button', className: 'sog-main', onclick: install }, 'Neue Fassung da', el('small', {}, `Tippen, um ${v} zu installieren`))); }).catch(() => {});
    return box;
  }
  function freshButton() {
    const note = el('small', {}, `Du hast Fassung ${VERSION}`);
    return el('button', { type: 'button', className: 'sog-alt', onclick: async () => {
      note.textContent = 'Ich schaue nach';
      try { const v = await latest(); if (newer(v, VERSION)) { note.textContent = `Fassung ${v} wird geöffnet`; install(); } else { note.textContent = `Du hast schon die neueste, ${VERSION}`; } } catch { note.textContent = 'Gerade nicht erreichbar, versuch es gleich noch mal'; }
    } }, 'Neueste Fassung holen', note);
  }
  // ───────────── Darstellung und Einstellungsseite: in allen Apps gleich ─────────────
  // Textgröße, Theme, Akzentfarbe, Schrift, Kontrast und Bewegung gelten für die ganze App und bleiben gespeichert.
  const LOOK0 = { size: 0, theme: 'auto', accent: '', font: 'app', contrast: false, calm: false, dim: true };
  const ACCENTS = [['', 'Wie die App', ''], ['moos', 'Moos', '#3f6b52'], ['ozean', 'Ozean', '#2a6496'], ['pflaume', 'Pflaume', '#7d4a7b'], ['ziegel', 'Ziegel', '#b0532c'], ['graphit', 'Graphit', '#45494e']];
  const look = () => ({ ...LOOK0, ...(load('look', {}) || {}) });
  const darkWanted = (auto) => { const t = look().theme; return t === 'hell' ? false : t === 'dunkel' ? true : t === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : auto; };
  function applyLook() {
    setTimeout(paintBar, 0);
    const l = look();
    const r = document.documentElement;
    if (!r) return;
    const set = (k, v) => { if (v === null || v === false || v === '') { if (r.hasAttribute(k)) r.removeAttribute(k); } else if (r.getAttribute(k) !== String(v)) r.setAttribute(k, String(v)); };
    set('data-sog-size', l.size || null);
    set('data-sog-theme', l.theme);
    set('data-sog-accent', l.accent || null);
    set('data-sog-font', l.font === 'app' ? null : l.font);
    set('data-sog-contrast', l.contrast ? 'an' : null);
    set('data-sog-calm', l.calm ? 'an' : null);
  }
  // Abschnitt „Darstellung“ für die Einstellungen. changed() lässt die App ihre Farben neu berechnen.
  function lookSection(changed, opts = {}) {
    const put = (x) => { save('look', { ...look(), ...x }); applyLook(); changed?.(); };
    const seg = (label, key, options) => {
      const box = el('div', { className: 'sog-seg', role: 'group', 'aria-label': label });
      const paint = () => { for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(look()[key]))); };
      for (const [v, text] of options) box.append(el('button', { type: 'button', 'data-v': String(v), onclick: () => { put({ [key]: typeof LOOK0[key] === 'number' ? Number(v) : v }); paint(); } }, text));
      paint();
      return el('div', { className: 'sog-row sog-stack' }, el('span', {}, label), box);
    };
    const swatches = el('div', { className: 'sog-swatches', role: 'group', 'aria-label': 'Akzentfarbe' });
    const paintSw = () => { for (const b of swatches.children) b.setAttribute('aria-pressed', String(b.dataset.v === look().accent)); };
    for (const [v, name, color] of ACCENTS) {
      const b = el('button', { type: 'button', 'data-v': v, 'aria-label': name, title: name, onclick: () => { put({ accent: v }); paintSw(); } });
      if (color) b.style.setProperty('--c', color); else b.classList.add('sog-sw-app');
      swatches.append(b);
    }
    paintSw();
    const flip = (label, key, hint) => {
      const b = el('button', { type: 'button', 'aria-label': label, 'aria-pressed': String(!!look()[key]), onclick: () => { put({ [key]: !look()[key] }); b.setAttribute('aria-pressed', String(!!look()[key])); } }, look()[key] ? 'An' : 'Aus');
      return el('div', { className: 'sog-row' }, el('span', {}, label, hint ? el('small', {}, hint) : ''), b);
    };
    return [el('h3', {}, 'Darstellung'),
      seg('Textgröße', 'size', [[0, 'Normal'], [1, 'Groß'], [2, 'Sehr groß']]),
      seg('Farben', 'theme', [['auto', opts.autoLabel || 'Automatisch'], ['hell', 'Hell'], ['dunkel', 'Dunkel']]),
      el('div', { className: 'sog-row sog-stack' }, el('span', {}, 'Akzentfarbe'), swatches),
      seg('Schrift', 'font', [['app', 'Standard'], ['schlicht', 'Schlicht'], ['buch', 'Buch']]),
      flip('Mehr Kontrast', 'contrast', 'Graue Schrift wird dunkler, Linien deutlicher'),
      flip('Weniger Bewegung', 'calm', 'Keine Animationen'),
      ...(opts.dim ? [flip('Abends dunkler werden', 'dim', 'Das Licht wird mit der Zeit schwächer')] : [])];
  }
  // Ordnet eine Einstellungsseite in Gruppen: Überschrift, darunter eine Karte mit Zeilen. „Fertig“ bleibt unten stehen.
  function tidySettings(lay) {
    const box = lay?.querySelector('.sog-box');
    if (!box) return;
    box.classList.add('sog-settings');
    const kids = [...box.children];
    const done = kids.reverse().find((n) => n.matches('button.sog-main'));
    kids.reverse();
    let card = null;
    let lead = null;
    const leads = {};
    const out = [];
    const fresh = [];
    for (const n of kids) {
      if (n === done) continue;
      if (n.matches('h2')) { out.push(n); continue; }
      if (n.matches('h3')) {
        if (!n.textContent.trim()) { card = null; continue; }
        const sec = el('section', { className: 'sog-set' }, n);
        card = el('div', { className: 'sog-group' });
        sec.append(card);
        out.push(sec);
        continue;
      }
      if (n.matches('.sog-fresh, .sog-fresh *')) { out.push(n); continue; }
      if (n.matches('button') && /Neueste Fassung/.test(n.textContent)) { fresh.push(n); continue; }
      if (!card) {
        // Alles vor der ersten Überschrift: Knöpfe kommen in „Mehr“, Zahlenregler in „Rhythmus“
        const name = n.matches('.sog-row') ? 'Rhythmus' : 'Mehr';
        if (!lead || lead.name !== name) { const c = el('div', { className: 'sog-group' }); lead = { name, card: c }; const sec = el('section', { className: 'sog-set' }, el('h3', {}, name), c); leads[name] = sec; out.push(sec); }
        lead.card.append(n);
        continue;
      }
      card.append(n);
    }
    // Regler zuerst, Verweise danach
    if (leads.Rhythmus && leads.Mehr && out.indexOf(leads.Mehr) < out.indexOf(leads.Rhythmus)) { out.splice(out.indexOf(leads.Rhythmus), 1); out.splice(out.indexOf(leads.Mehr), 0, leads.Rhythmus); }
    // „Neueste Fassung holen“ gehört ans Ende, zu „Über“
    const rest = out;
    if (fresh.length) rest.push(el('section', { className: 'sog-set' }, el('h3', {}, 'Über diese App'), el('div', { className: 'sog-group' }, ...fresh)));
    for (const s of rest) for (const c of s.querySelectorAll?.('.sog-group') || []) if (!c.children.length) s.remove();
    if (done) rest.push(el('div', { className: 'sog-done' }, done));
    box.replaceChildren(...rest);
  }
  const LOOK_CSS = `
  html[data-sog-size="1"] :is(.sog-room,.sog-layer) > .sog-box{zoom:1.15}
  html[data-sog-size="2"] :is(.sog-room,.sog-layer) > .sog-box{zoom:1.3}
  html[data-sog-size="1"] .sog-bar{zoom:1.06}
  html[data-sog-size="2"] .sog-bar{zoom:1.12}
  ${ACCENTS.filter((a) => a[2]).map(([v, , c]) => `html[data-sog-accent="${v}"]{--sog-accent:${c}!important;--sog-on-accent:#ffffff!important;--sog-link:${c}!important}html[data-sog-accent="${v}"]:is([data-sog-night="1"],[data-sog-dark]){--sog-link:color-mix(in srgb,${c} 55%,#fff)!important}`).join('\n  ')}
  html[data-sog-font="schlicht"] .sog-ui,html[data-sog-font="schlicht"] .sog-ui *{font-family:system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif!important}
  html[data-sog-font="buch"] .sog-ui,html[data-sog-font="buch"] .sog-ui *{font-family:Charter,'Iowan Old Style',Georgia,serif!important}
  html[data-sog-contrast]{--sog-soft:var(--sog-ink)!important;--sog-line:color-mix(in srgb,var(--sog-ink) 40%,transparent)!important}
  html[data-sog-calm] .sog-ui,html[data-sog-calm] .sog-ui *{animation:none!important;transition:none!important;scroll-behavior:auto!important}
  /* Einstellungen: Gruppen mit Überschrift und Karte */
  .sog-settings{text-align:left!important}
  .sog-settings > h2{text-align:left!important;margin-bottom:6px!important}
  .sog-set{margin:26px 0 0}
  .sog-set > h3{margin:0 0 8px 14px!important;padding:0!important;font-size:13px!important;line-height:1.3!important;letter-spacing:.07em!important;text-transform:uppercase!important;font-weight:600!important;color:var(--sog-soft)!important;text-align:left!important;border:0!important}
  .sog-group{background:var(--sog-card);border-radius:18px;overflow:hidden;box-shadow:0 0 0 1px color-mix(in srgb,var(--sog-line) 70%,transparent)}
  .sog-group > *{margin:0!important;border-radius:0!important;box-shadow:none!important}
  .sog-settings .sog-group > :is(select,input[type="text"],input[type="search"]){width:calc(100% - 32px)!important;margin:12px 16px!important;border-radius:12px!important}
  .sog-settings .sog-group > .sog-chips{padding:12px 16px!important;margin:0!important}
  .sog-group > * + *{border-top:1px solid var(--sog-line)!important}
  .sog-group .sog-row{min-height:58px;padding:10px 16px!important;border-bottom:0!important;gap:12px;text-align:left}
  .sog-group .sog-row > span{display:flex;flex-direction:column;gap:2px;font-size:17px}
  .sog-group .sog-row > span small{font-size:14px;color:var(--sog-soft);line-height:1.35}
  .sog-group .sog-row.sog-stack{flex-direction:column;align-items:stretch;gap:10px;padding:14px 16px!important}
  .sog-group > p,.sog-group > .sog-count{padding:14px 16px!important;font-size:16px!important;line-height:1.45!important;color:var(--sog-soft)!important;text-align:left!important}
  .sog-group > :is(button.sog-alt,button.sog-main){display:flex!important;flex-direction:column;align-items:flex-start;justify-content:center;width:100%!important;min-height:56px!important;padding:10px 40px 10px 16px!important;border:0!important;background:transparent!important;color:var(--sog-ink)!important;text-align:left!important;font-size:17px!important;font-weight:500!important;position:relative}
  .sog-group > :is(button.sog-alt,button.sog-main)::after{content:'›';position:absolute;right:16px;top:50%;transform:translateY(-52%);font-size:24px;color:var(--sog-soft)}
  .sog-group > :is(button.sog-alt,button.sog-main) small{font-size:14px!important;color:var(--sog-soft)!important;opacity:1!important}
  .sog-group label{display:flex;flex-direction:column;gap:8px;padding:12px 16px;font-size:15px;color:var(--sog-soft);text-align:left}
  .sog-group :is(input[type="text"],input[type="search"],select){box-sizing:border-box;width:100%;height:48px!important;min-height:48px!important;margin:0!important;padding:0 14px!important;border-radius:12px!important;border:1px solid var(--sog-line)!important;background:var(--sog-paper)!important;color:var(--sog-ink)!important;font-size:17px!important}
  .sog-group > select{width:calc(100% - 32px)!important;margin:12px 16px!important}
  .sog-group form{display:flex!important;gap:8px!important;align-items:center;padding:12px 16px!important;flex-direction:row!important}
  .sog-group form input{flex:1;min-width:0}
  .sog-settings .sog-group form{display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;gap:8px!important;align-items:center!important}
  .sog-settings .sog-group form > input{width:100%!important;min-width:0!important}
  .sog-settings .sog-group form > button{position:static!important;width:auto!important;min-width:0!important;height:48px!important;min-height:48px!important;margin:0!important;padding:0 16px!important;border-radius:12px!important;border:0!important;background:var(--sog-accent)!important;color:var(--sog-on-accent,#fff)!important;font-size:16px!important;font-weight:600!important;box-shadow:none!important}
  .sog-group form button{flex:none;height:48px!important;min-height:48px!important;padding:0 16px!important;border-radius:12px!important;border:0!important;background:var(--sog-accent)!important;color:var(--sog-on-accent,#fff)!important;font-size:16px!important;font-weight:600!important}
  .sog-group .sog-step{gap:6px}
  .sog-group .sog-step button{width:40px!important;height:40px!important;min-height:40px!important;padding:0!important;border-radius:50%!important;border:0!important;background:color-mix(in srgb,var(--sog-ink) 8%,transparent)!important;color:var(--sog-ink)!important;font-size:22px!important}
  .sog-group .sog-step output{min-width:70px;text-align:center;font-weight:600;font-size:16px}
  .sog-group :is(.sog-row,.sog-pair) > button:not([aria-pressed]){min-height:38px!important;padding:0 14px!important;border-radius:19px!important;border:0!important;background:color-mix(in srgb,var(--sog-ink) 8%,transparent)!important;color:var(--sog-ink)!important;font-size:15px!important;font-weight:600}
  /* Schalter: jeder Knopf mit an/aus in einer Zeile */
  .sog-group .sog-row > button[aria-pressed]{flex:none;position:relative;width:52px!important;min-width:52px!important;height:32px!important;min-height:32px!important;padding:0!important;border:0!important;border-radius:16px!important;background:color-mix(in srgb,var(--sog-ink) 22%,transparent)!important;font-size:0!important;color:transparent!important;transition:background .2s}
  .sog-group .sog-row > button[aria-pressed]::after{content:'';position:absolute;left:3px;top:3px;width:26px;height:26px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s}
  .sog-group .sog-row > button[aria-pressed="true"]{background:var(--sog-accent)!important}
  .sog-group .sog-row > button[aria-pressed="true"]::after{transform:translateX(20px)}
  /* Auswahl in Stufen */
  .sog-seg{display:flex;gap:4px;padding:4px;border-radius:14px;background:color-mix(in srgb,var(--sog-ink) 7%,transparent)}
  .sog-seg button{flex:1;min-width:0;min-height:40px!important;padding:0 6px!important;border:0!important;border-radius:10px!important;background:transparent!important;color:var(--sog-ink)!important;font-size:15px!important;font-weight:500}
  .sog-seg button[aria-pressed="true"]{background:color-mix(in srgb,var(--sog-ink) 13%,var(--sog-card))!important;font-weight:700;box-shadow:0 1px 4px rgba(0,0,0,.18)}
  .sog-swatches{display:flex;flex-wrap:wrap;gap:12px}
  .sog-swatches button{width:40px!important;height:40px!important;min-height:40px!important;padding:0!important;border-radius:50%!important;border:0!important;background:var(--c)!important;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}
  .sog-swatches button.sog-sw-app{background:conic-gradient(from 90deg,#3f6b52,#2a6496,#7d4a7b,#b0532c,#3f6b52)!important}
  .sog-swatches button[aria-pressed="true"]{box-shadow:0 0 0 3px var(--sog-card),0 0 0 5px var(--sog-ink)!important}
  .sog-done{position:sticky;bottom:-30px;margin:24px -4px 0;padding:10px 4px calc(32px + env(safe-area-inset-bottom));background:var(--sog-paper);box-shadow:0 -18px 14px -6px var(--sog-paper)}
  .sog-done > button{width:100%!important;margin:0!important}
  html[data-sog-accent] .sog-ui button.sog-main{color:#fff!important}
  `;

  function settings() {
    const marked = list().map((v) => { const row = el('div', { className: 'sog-row' }, el('span', {}, v.title)); row.append(el('button', { type: 'button', 'aria-label': `${v.title} entfernen`, onclick: () => { drop(v.id); row.remove(); updateBar(); } }, 'Entfernen')); return row; });
    const today = load('days', {})[dayKey()] || 0;
    openLayer(el('h2', {}, 'Einstellungen'), freshButton(),
      el('h3', {}, 'Heute'), el('p', {}, `Du warst heute ${mins(today)} hier.`),
      el('h3', {}, `Merkliste, ${list().length} von ${LIST_MAX}`), ...(marked.length ? marked : [el('p', {}, 'Noch leer.')]),
      ...kompassSection(settings),
      ...nightSection(),
      ...lookSection(null, { autoLabel: 'Terminal' }),
      el('h3', {}, ''), btn('Fertig', () => { closeLayer(); render(); }, true));
    tidySettings(layer);
  }

  // ───────────── Ansichten ─────────────
  const prompt = (path) => el('p', { className: 'sog-prompt', 'aria-hidden': 'true' }, el('b', {}, 'hn'), `:~/${path} $`);
  const termArt = (t) => el('span', { className: 'sog-art sog-term', 'aria-hidden': 'true' }, t);
  const shelfArt = () => el('span', { className: 'sog-art' }, svgOf(['M18.500 21 12 16.300 5.500 21V5A2.300 2.300 0 0 1 7.800 2.700h8.400A2.300 2.300 0 0 1 18.500 5z']));
  function editionState() {
    const e = edition();
    if (!isCurrent(e)) return 'Wird gerade zusammengestellt';
    const read = e.items.filter((v) => seen().has(v.id)).length;
    return read === e.items.length ? `Gelesen. Die ${nextSlot()}` : read ? `${read} von ${e.items.length} gelesen` : `${e.name}, ${e.items.length} Geschichten`;
  }
  function door() {
    const input = el('input', { type: 'search', autocapitalize: 'none', autocomplete: 'off', autocorrect: 'off', spellcheck: false, placeholder: 'grep …', 'aria-label': 'Suche', enterkeyhint: 'search' });
    const form = el('form', {}, input, el('button', { type: 'submit' }, 'Suchen'));
    form.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.replace(/\s+/g, ' ').trim(); if (q) nightAsk(() => go('/?ansicht=suche&q=' + encodeURIComponent(q))); });
    const n = list().length;
    if (isNight()) return nightDoor(form);
    return [prompt(''), el('h1', { className: 'sog-cursor' }, 'Was willst du wissen?'), freshCard(), form,
      el('button', { type: 'button', className: 'sog-ticket', onclick: () => go('/?ansicht=auslese') }, termArt('>_'), el('span', {}, 'Heutige Auslese', el('small', {}, editionState()))),
      el('button', { type: 'button', className: 'sog-ticket', onclick: () => go('/?ansicht=merkliste') }, shelfArt(), el('span', {}, 'Deine Merkliste', el('small', {}, !n ? 'Noch leer' : n === 1 ? 'Eine Geschichte' : `${n} Geschichten`))),
      el('button', { type: 'button', className: 'sog-ticket', onclick: () => go('/jobs') }, el('span', { className: 'sog-art' }, svgOf(['M3.800 8.500h16.400v11H3.800z', 'M9 8.500V6.300A1.300 1.300 0 0 1 10.300 5h3.400A1.300 1.300 0 0 1 15 6.300v2.200', 'M3.800 13.300h16.400'])),
        el('span', {}, 'Jobs', el('small', {}, jobCfg().region ? `In ${jobCfg().region}` : 'Nach Region und Stichwort filtern')))];
  }
  function card(v, read) {
    const kind = kindOf(v.title);
    const a = el('a', { href: `/item?id=${v.id}` },
      el('span', { className: 'sog-k' }, kind || v.domain || 'Text'),
      el('span', { className: 'sog-t' }, v.title.replace(/^(Ask|Show|Launch|Tell) HN:\s*/i, '')));
    return el('article', { className: 'sog-news', 'data-read': String(read) }, a,
      el('div', { className: 'sog-foot' }, el('span', {}, read ? '✓ Gelesen' : [v.by && `von ${v.by}`, ago(v.at)].filter(Boolean).join(', ')),
        kThumbs({ id: v.id, title: v.title, channel: v.domain }, false), shareButton(v.title, hnUrl(v.id)), saveButton(v)));
  }
  function editionView() {
    const e = edition();
    const s = seen();
    return [prompt('auslese'), el('h1', {}, e.name), el('p', { className: 'sog-count' }, `Ausgabe ${e.no}, ${e.items.length} Geschichten, ohne Punkte und Zähler`),
      ...e.items.map((v) => card(v, s.has(v.id))),
      el('div', { className: 'sog-end' }, el('p', {}, '-- EOF --'), el('p', {}, `Das war die ${e.name}. Die ${nextSlot()}.`)),
      btn('Zur Merkliste', () => go('/?ansicht=merkliste')), btn('Zurück zum Eingang', goHome)];
  }
  function listView() {
    const s = seen();
    const l = list().slice().reverse();
    return [prompt('merkliste'), el('h1', {}, 'Deine Merkliste'), el('p', { className: 'sog-count' }, `${l.length} von ${LIST_MAX} Plätzen belegt`),
      ...(l.length ? l.map((v) => card(v, s.has(v.id))) : [el('p', {}, 'Hier sammelst du Geschichten, die du in Ruhe lesen willst. Tipp in der Auslese auf das Lesezeichen.')]),
      btn('Zurück zum Eingang', goHome)];
  }
  function searchView() {
    const s = seen();
    return [prompt(`grep "${hits.q}"`), el('h1', {}, hits.q),
      ...(hits.items.length ? hits.items.map((v) => card(v, s.has(v.id))) : [el('p', {}, 'Dazu gibt es nichts.')]), btn('Zurück zum Eingang', goHome)];
  }
  // Ein Beitrag mit seinen Antworten. Lange Stränge bleiben zu, bis du sie öffnest.
  const alive = (c) => c && c.text && c.author;
  const total = (c) => (c.children || []).filter(alive).reduce((n, k) => n + 1 + total(k), 0);
  function comment(c, depth, open) {
    const kids = (c.children || []).filter(alive);
    const box = el('div', { className: 'sog-c', 'data-depth': String(Math.min(depth, 4)) },
      el('p', { className: 'sog-cm' }, el('b', {}, c.author), ` · ${ago(c.created_at_i * 1000)}`), el('div', { className: 'sog-ct' }, rich(c.text)));
    const shown = open ? kids : depth === 0 ? kids.slice(0, FIRST_REPLIES) : [];
    if (shown.length) box.append(el('div', { className: 'sog-kids' }, ...shown.map((k) => comment(k, depth + 1, open))));
    const hidden = total(c) - shown.reduce((n, k) => n + 1 + (open ? total(k) : 0), 0);
    if (!open && hidden > 0) box.append(el('button', { type: 'button', className: 'sog-thread', onclick: () => box.replaceWith(comment(c, depth, true)) }, `+ ${hidden} ${hidden === 1 ? 'weitere Antwort' : 'weitere Antworten'}`));
    return box;
  }
  function itemView() {
    const t = items.get(view.id);
    const v = { ...story(t), talk: total(t) };
    const top = (t.children || []).filter(alive);
    const shownTop = el('div', { className: 'sog-talk' }, ...top.slice(0, TOP_COMMENTS).map((c) => comment(c, 0, false)));
    const more = top.length > TOP_COMMENTS ? el('button', { type: 'button', className: 'sog-alt', onclick: () => { shownTop.append(...top.slice(TOP_COMMENTS).map((c) => comment(c, 0, false))); more.remove(); } }, `Alle ${top.length} Beiträge zeigen`) : null;
    const kind = kindOf(v.title);
    return [prompt(`item/${v.id}`), el('p', { className: 'sog-k' }, kind || v.domain || 'Text'), el('h1', { className: 'sog-head' }, v.title),
      el('p', { className: 'sog-by' }, [v.by && `von ${v.by}`, ago(v.at)].filter(Boolean).join(', ')),
      ...(v.url ? [el('a', { className: 'sog-main', href: v.url, target: '_blank', rel: 'noopener noreferrer' }, 'Artikel lesen ↗', el('small', {}, v.domain))] : []),
      ...(t.text ? [el('div', { className: 'sog-text' }, rich(t.text))] : []),
      kAsk({ id: v.id, title: v.title, channel: v.domain }),
      el('h2', {}, top.length ? 'Diskussion' : 'Noch keine Diskussion'),
      ...(top.length ? [el('p', { className: 'sog-count' }, top.length > TOP_COMMENTS ? `Die ${TOP_COMMENTS} besten von ${top.length} Beiträgen, so wie Hacker News sie ordnet` : 'So wie Hacker News sie ordnet'), shownTop] : []), more,
      el('div', { className: 'sog-end' }, el('p', {}, '-- EOF --')),
      ...(isCurrent(edition()) ? [btn('Zurück zur Auslese', () => go('/?ansicht=auslese'))] : []), btn('Zum Eingang', goHome)];
  }

  // ───────────── Jobs: „Who is hiring?“ und die Stellen der YC-Firmen, nach deiner Region gefiltert ─────────────
  // Die Anzeigen sind englisch. Wer deutsch sucht, findet trotzdem: „Deutschland“ sucht auch nach „Germany“.
  const ALIAS = { deutschland: ['germany'], 'münchen': ['munich'], muenchen: ['munich'], 'köln': ['cologne'], koeln: ['cologne'], wien: ['vienna'], 'zürich': ['zurich'], zuerich: ['zurich'],
    schweiz: ['switzerland'], 'österreich': ['austria'], oesterreich: ['austria'], europa: ['europe', 'eu', 'emea'], niederlande: ['netherlands'], frankreich: ['france'], spanien: ['spain'],
    italien: ['italy'], england: ['uk', 'united kingdom'], 'großbritannien': ['uk', 'united kingdom'], grossbritannien: ['uk', 'united kingdom'], usa: ['united states'], kanada: ['canada'], 'dänemark': ['denmark'], schweden: ['sweden'], polen: ['poland'] };
  const textOf = (html) => (new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();
  let jobs = null;
  async function loadJobs() {
    if (jobs && Date.now() - jobs.at < 30 * 60e3) return;
    const [threads, yc] = await Promise.all([getJSON(`${ALGOLIA}/search_by_date?tags=story,author_whoishiring&hitsPerPage=6`), getJSON(`${ALGOLIA}/search_by_date?tags=job&hitsPerPage=40`).catch(() => ({ hits: [] }))]);
    const t = (threads.hits || []).find((h) => /who is hiring/i.test(h.title || ''));
    const tree = t ? await getJSON(`${ALGOLIA}/items/${t.objectID}`) : { children: [] };
    const posts = (tree.children || []).filter(alive).map((c) => {
      const head = textOf(c.text.split(/<p>/i)[0]);
      const parts = head.split('|').map((x) => x.trim()).filter(Boolean);
      return { id: String(c.id), company: (parts[0] || head).slice(0, 80), rest: parts.slice(1), head, html: c.text, text: textOf(c.text), by: c.author, at: c.created_at_i * 1000, remote: /remote/i.test(head), yc: false };
    });
    const ads = (yc.hits || []).filter((h) => h.title).map((h) => ({ id: String(h.objectID), company: h.title.replace(/\s+is hiring.*$/i, '').trim() || h.title, rest: [h.title.replace(/^.*?\bis hiring\b\s*/i, '')].filter(Boolean),
      head: h.title, html: h.story_text || '', text: textOf(h.story_text), url: h.url || '', by: h.author, at: h.created_at_i * 1000, remote: /remote/i.test(h.title), yc: true }));
    jobs = { at: Date.now(), month: t ? (/\(([^)]+)\)/.exec(t.title)?.[1] || '') : '', posts: [...ads, ...posts] };
  }
  const jobCfg = () => ({ region: '', word: '', world: true, ...load('jobcfg', {}) });
  const terms = (text) => text.toLowerCase().split(/[,;/]+/).map((x) => x.trim()).filter(Boolean).flatMap((x) => [x, ...(ALIAS[x] || [])]);
  const has = (hay, t) => new RegExp(`(^|[^\\p{L}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'iu').test(hay);
  function fits(p, c) {
    const where = terms(c.region);
    const okWhere = !where.length || where.some((t) => has(p.head, t)) || (c.world && p.remote && /worldwide|anywhere|global/i.test(p.head));
    const word = c.word.trim().toLowerCase();
    return okWhere && (!word || `${p.head} ${p.text}`.toLowerCase().includes(word));
  }
  function jobCard(p) {
    const body = el('div', { className: 'sog-ct', hidden: true }, rich(p.html), ...(p.url ? [el('a', { className: 'sog-main', href: p.url, target: '_blank', rel: 'noopener noreferrer' }, 'Zur Stelle ↗')] : []));
    const more = el('button', { type: 'button', className: 'sog-thread', onclick: () => { body.hidden = !body.hidden; more.textContent = body.hidden ? '+ Ganze Anzeige' : '− Weniger'; } }, '+ Ganze Anzeige');
    const v = { id: p.id, title: `${p.company}${p.rest[0] ? ` – ${p.rest[0]}` : ''}`, url: p.url || '', domain: p.yc ? 'YC-Firma' : 'Who is hiring', by: p.by, at: p.at };
    return el('article', { className: 'sog-news sog-job' }, el('span', { className: 'sog-k' }, p.yc ? 'YC-Firma' : p.remote ? 'Remote möglich' : 'Vor Ort'), el('span', { className: 'sog-t' }, p.company),
      ...(p.rest.length ? [el('p', { className: 'sog-tags' }, ...p.rest.slice(0, 5).map((x) => el('span', {}, x)))] : []), body,
      el('div', { className: 'sog-foot' }, more, shareButton(v.title, hnUrl(p.id)), saveButton(v)));
  }
  function jobsView() {
    const c = jobCfg();
    const field = (value, placeholder, label) => el('input', { type: 'search', value, placeholder, 'aria-label': label, enterkeyhint: 'search', autocapitalize: 'none', autocorrect: 'off', autocomplete: 'off' });
    const region = field(c.region, 'Region, z. B. Berlin, Deutschland, Europa', 'Region');
    const word = field(c.word, 'Stichwort, z. B. Rust oder Backend', 'Stichwort');
    const world = el('button', { type: 'button', className: 'sog-chip', 'aria-pressed': String(c.world) }, 'Remote weltweit mit');
    const out = el('div', {});
    const count = el('p', { className: 'sog-count', 'aria-live': 'polite' });
    const draw = () => {
      const now = { region: region.value, word: word.value, world: world.getAttribute('aria-pressed') === 'true' };
      save('jobcfg', now);
      const hit = jobs.posts.filter((p) => fits(p, now));
      count.textContent = `${hit.length} von ${jobs.posts.length} Stellen passen`;
      out.replaceChildren(...hit.slice(0, 60).map(jobCard), ...(hit.length > 60 ? [el('p', { className: 'sog-count' }, 'Grenz die Suche weiter ein, dann siehst du den Rest.')] : []));
    };
    let wait = 0;
    const soon = () => { clearTimeout(wait); wait = setTimeout(draw, 250); };
    region.addEventListener('input', soon);
    word.addEventListener('input', soon);
    world.addEventListener('click', () => { world.setAttribute('aria-pressed', String(world.getAttribute('aria-pressed') !== 'true')); draw(); });
    draw();
    return [prompt('jobs'), el('h1', {}, 'Jobs'), el('p', { className: 'sog-count' }, jobs.month ? `Aus „Who is hiring?“ (${jobs.month}) und von YC-Firmen` : 'Von YC-Firmen'),
      el('div', { className: 'sog-filter' }, region, word, world), count, out, btn('Zurück zum Eingang', goHome)];
  }

  // ───────────── Anzeigen ─────────────
  let loading = false;
  let problem = null;
  let ticket = 0;
  let lastShown = '';
  let shownRoom = null;
  function content() {
    if (isNight() && (view.page === 'edition' || view.page === 'list')) return nightPage();
    if (problem) return [prompt('fehler'), el('h1', {}, 'Das hat gerade nicht geklappt.'), el('p', {}, `Hacker News oder die Suche antworten nicht (${problem.message}).`), btn('Nochmal versuchen', route, true), btn('Zum Eingang', goHome)];
    if (loading) return [prompt('lädt'), el('h1', { className: 'sog-cursor' }, view.page === 'edition' ? 'Die Auslese wird gedruckt' : view.page === 'jobs' ? 'Ich sammle die Stellen' : 'Einen Moment'), el('p', {}, 'Ich hole die Daten.')];
    if (view.page === 'edition') return editionView();
    if (view.page === 'list') return listView();
    if (view.page === 'search') return searchView();
    if (view.page === 'item') return itemView();
    if (view.page === 'jobs') return jobsView();
    return door();
  }
  function render() {
    if (view.page === 'original') { room()?.remove(); bar?.remove(); shownRoom = null; return; }
    const key = location.href;
    const next = el('main', { className: 'sog-ui sog-room', 'data-page': view.page }, el('div', { className: 'sog-box' }, ...content()));
    if (key !== lastShown && !loading) next.classList.add('sog-in');
    if (!loading) lastShown = key;
    const old = shownRoom?.isConnected ? shownRoom : room();
    if (old) { try { old.replaceWith(next); } catch (e) { trace('replaceWith ersetzt: ' + (e && e.message)); old.parentNode.replaceChild(next, old); } } else document.documentElement.appendChild(next);
    shownRoom = next;
    trace('Ansicht gezeichnet: ' + view.page + (loading ? ' (lädt)' : ''));
    if (!old || old.dataset.href !== key) next.scrollTop = 0;
    next.dataset.href = key;
    mountBar();
  }
  async function route() {
    view = parse();
    document.documentElement.dataset.sogPage = view.page;
    if (view.page === 'original') { render(); return; }
    document.title = 'Hacker News ohne Sog';
    closeLayer();
    problem = null;
    const mine = ++ticket;
    const ready = view.page === 'home' || view.page === 'list' || (view.page === 'edition' && isCurrent(edition())) || (view.page === 'item' && items.has(view.id)) || (view.page === 'search' && hits?.q === view.q) || (view.page === 'jobs' && jobs && Date.now() - jobs.at < 30 * 60e3);
    loading = !ready;
    render();
    if (view.page === 'item') markSeen(view.id);
    if (ready) return;
    try {
      if (view.page === 'edition') await printEdition();
      else if (view.page === 'item') await loadItem(view.id);
      else if (view.page === 'search') await search(view.q);
      else if (view.page === 'jobs') await loadJobs();
    } catch (e) { if (mine === ticket) problem = e; }
    if (mine !== ticket) return;
    loading = false;
    render();
  }

  // ───────────── Leiste unten ─────────────
  const gear = () => svgOf(['M10.15 4.89L10.40 2.38L13.60 2.38L13.85 4.89L15.72 5.66L17.67 4.07L19.93 6.33L18.34 8.28L19.11 10.15L21.62 10.40L21.62 13.60L19.11 13.85L18.34 15.72L19.93 17.67L17.67 19.93L15.72 18.34L13.85 19.11L13.60 21.62L10.40 21.62L10.15 19.11L8.28 18.34L6.33 19.93L4.07 17.67L5.66 15.72L4.89 13.85L2.38 13.60L2.38 10.40L4.89 10.15L5.66 8.28L4.07 6.33L6.33 4.07L8.28 5.66Z', 'M12 8.700a3.300 3.300 0 1 0 0 6.600a3.300 3.300 0 1 0 0-6.600Z'], 'sog-gear');
  const homeIcon = () => svgOf(['M3.500 11 12 3.800 20.500 11', 'M5.800 9.300V20.200h4.400v-5.600h3.600v5.600h4.400V9.300']);
  let bar = null;
  let clock = null;
  let mark = null;
  function mountBar() {
    if (!bar) {
      clock = el('span', { className: 'sog-clock' });
      mark = el('span', { className: 'sog-mark' });
      bar = el('nav', { className: 'sog-ui sog-bar', 'aria-label': 'Auslese' },
        el('div', { className: 'sog-strip' }, el('button', { type: 'button', className: 'sog-home', 'aria-label': 'Eingang', onclick: goHome }, homeIcon()), clock, mark,
          el('button', { type: 'button', 'aria-label': 'Einstellungen', onclick: settings }, gear())));
    }
    if (!bar.isConnected) document.documentElement.appendChild(bar);
    updateBar();
  }
  function updateBar() {
    if (!bar) return;
    const open = view.page === 'item' && items.has(view.id) && !loading;
    const t = load('days', {})[dayKey()] || 0;
    bar.dataset.open = open ? '1' : '';
    clock.textContent = open ? shortMins(t) : `Heute ${mins(t)}`;
    const shown = open ? view.id + onList(view.id) : '';
    if (mark.dataset.for !== shown) {
      mark.dataset.for = shown;
      const v = open ? story(items.get(view.id)) : null;
      mark.replaceChildren(...(v ? [shareButton(v.title, hnUrl(v.id)), saveButton(v)] : []));
    }
  }

  // Kompass: was du öffnest, wie lange du liest, wonach du suchst und welche Artikel du anklickst
  setInterval(() => {
    const t = view.page === 'item' ? items.get(view.id) : null;
    if (t) { const v = story(t); kRead({ id: v.id, title: v.title, channel: v.domain }, Math.min(600, 60 + total(t) * 4)); } else kReadDone();
    if (view.page === 'search') kSearch(view.q);
  }, 1000);
  window.addEventListener('click', (e) => {
    const a = e.target.closest?.('.sog-ui a[href][target="_blank"]');
    const t = a && view.page === 'item' ? items.get(view.id) : null;
    if (t) { const v = story(t); kNote('klick', { id: v.id, title: v.title, channel: v.domain }); }
  }, true);
  // Zeit zählt nur, solange die Seite vorne liegt
  setInterval(() => {
    if (document.hidden || view.page === 'original') return;
    const days = load('days', {});
    days[dayKey()] = (days[dayKey()] || 0) + 15;
    const keep = Object.keys(days).sort().slice(-60);
    save('days', Object.fromEntries(keep.map((k) => [k, days[k]])));
    updateBar();
  }, 15000);

  // Links innerhalb von Hacker News bleiben in der Auslese
  window.addEventListener('click', (e) => {
    const a = e.target.closest?.('.sog-ui a[href]');
    if (!a || e.defaultPrevented || a.target === '_blank') return;
    const u = new URL(a.href, location.href);
    if (u.hostname !== location.hostname) return;
    e.preventDefault();
    go(u.pathname + u.search);
  }, true);
  window.addEventListener('popstate', () => route().catch(giveUp));

  // ───────────── Aussehen: ein ruhiges Terminal, Bedienung wie in allen Apps ─────────────
  const CSS = `

  html[data-sog-sleep] .sog-save{display:none!important}
  .sog-night-time{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:space-between!important;text-align:left!important}
  .sog-night-time > span{font-size:17px;text-align:left}
  .sog-night-time input{flex:none!important;width:auto!important;min-width:0!important;min-height:36px!important;margin:0!important;padding:4px 12px!important;border-radius:10px!important;border:0!important;background:color-mix(in srgb,var(--sog-ink) 10%,transparent)!important;color:var(--sog-ink)!important;font:inherit;font-size:17px!important;font-variant-numeric:tabular-nums;text-align:center}
  html[data-sog-page]:not([data-sog-page="original"]){background:#0b0f0d!important}
  html[data-sog-page]:not([data-sog-page="original"]) body{display:none!important}
  html{--sog-paper:#0b0f0d;--sog-card:#121915;--sog-ink:#dcefe2;--sog-soft:#86a08f;--sog-line:#22302a;--sog-accent:#ff6600;--sog-link:#ff8f45;--sog-green:#45d483;
  html[data-sog-theme="hell"]{--sog-paper:#f3f5f0!important;--sog-card:#ffffff!important;--sog-ink:#16211b!important;--sog-soft:#4e5f55!important;--sog-line:#d5ddd6!important;--sog-link:#b84a00!important;--sog-green:#1f8a4c!important}
  html[data-sog-theme="hell"] .sog-ui{text-shadow:none!important}
    --mono:ui-monospace,'SF Mono',SFMono-Regular,Menlo,'Roboto Mono',monospace}
  .sog-ui,.sog-ui *{box-sizing:border-box;font-family:var(--mono);letter-spacing:0;text-transform:none;-webkit-tap-highlight-color:transparent}
  .sog-ui button,.sog-ui a{font-size:17px;border:0;cursor:pointer;color:inherit;background:none;text-decoration:none}
  .sog-ui :is(button,a,input):focus-visible{outline:2px solid var(--sog-accent);outline-offset:2px}
  .sog-room,.sog-layer{position:fixed;inset:0;background:var(--sog-paper);color:var(--sog-ink);overflow:auto;-webkit-overflow-scrolling:touch;display:flex;justify-content:center;
    padding:calc(18px + env(safe-area-inset-top)) 20px 30px;font-size:17px;line-height:1.55;-webkit-font-smoothing:antialiased;
    background-image:repeating-linear-gradient(0deg,rgba(255,255,255,.018) 0 1px,transparent 1px 3px)}
  .sog-room{z-index:2147482000;align-items:flex-start;padding-bottom:calc(120px + env(safe-area-inset-bottom))}
  .sog-layer{z-index:2147483100;align-items:flex-start}
  .sog-box{width:100%;max-width:640px;margin:0 auto}
  .sog-box h1{font-size:clamp(27px,7.6vw,38px);font-weight:700;line-height:1.15;letter-spacing:-.02em;margin:4px 0 18px;overflow-wrap:anywhere}
  .sog-box h2{font-size:22px;font-weight:700;margin:36px 0 10px;color:var(--sog-green)}
  .sog-box h2::before{content:'## ';color:var(--sog-soft)}
  .sog-box h3{font-size:16px;font-weight:700;margin:26px 0 8px;color:var(--sog-soft);text-transform:uppercase}
  .sog-box p{margin:0 0 12px}
  .sog-prompt{margin:0 0 6px!important;font-size:14px;color:var(--sog-soft)}
  .sog-prompt b{color:var(--sog-green);font-weight:700}
  .sog-cursor::after{content:'▌';color:var(--sog-accent);margin-left:4px}
  .sog-count{color:var(--sog-soft);font-size:15px}
  .sog-box form{display:flex;gap:8px;margin:0 0 18px}
  .sog-box input{flex:1;min-width:0;min-height:52px;border-radius:14px;border:1px solid var(--sog-line);background:var(--sog-card);color:var(--sog-ink);font:inherit;font-size:17px;padding:0 16px;-webkit-appearance:none;appearance:none}
  .sog-box input::placeholder{color:var(--sog-soft)}
  .sog-box form button{min-height:52px;padding:0 18px;border-radius:14px;background:var(--sog-accent);color:var(--sog-on-accent,#120800);font-weight:700}
  .sog-ui :is(.sog-main,.sog-alt){display:block;width:100%;text-align:left;min-height:56px;padding:14px 18px;margin:0 0 10px;border-radius:16px;font-size:17px;font-weight:600;line-height:1.3}
  .sog-ui .sog-main{background:var(--sog-accent);color:var(--sog-on-accent,#120800)}
  .sog-ui .sog-alt{background:var(--sog-card);border:1px solid var(--sog-line)}
  .sog-ui :is(.sog-main,.sog-alt) small{display:block;font-size:14px;font-weight:400;opacity:.8;margin-top:2px}
  .sog-fresh:empty{display:none}
  .sog-ui button.sog-ticket{display:grid;grid-template-columns:104px 1fr;width:100%;min-height:116px;padding:0;margin:0 0 10px;border:1px solid var(--sog-line);border-radius:22px;overflow:hidden;background:var(--sog-card);color:var(--sog-ink);text-align:left;transition:transform .15s}
  .sog-ticket:active{transform:scale(.985)}
  .sog-ticket .sog-art{display:flex;align-items:center;justify-content:center;background:var(--sog-accent);color:var(--sog-on-accent,#120800)}
  .sog-ticket .sog-art svg{width:44px;height:44px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round}
  .sog-term{font-size:38px;font-weight:800;letter-spacing:-.04em}
  .sog-ticket > span:last-child{align-self:center;min-width:0;padding:16px 20px;font-size:20px;font-weight:700;line-height:1.2;overflow-wrap:anywhere}
  .sog-ticket small{display:block;margin-top:5px;font-size:15px;font-weight:400;line-height:1.35;color:var(--sog-soft)}
  .sog-news{border:1px solid var(--sog-line);border-radius:18px;background:var(--sog-card);margin:0 0 10px;padding:14px 16px 4px}
  .sog-news > a{display:block;color:var(--sog-ink)}
  .sog-k{display:block;font-size:14px;color:var(--sog-accent);margin:0 0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sog-k::before{content:'▸ '}
  .sog-t{display:block;font-size:19px;font-weight:700;line-height:1.3;overflow-wrap:anywhere}
  .sog-news[data-read="true"] .sog-t{color:var(--sog-soft)}
  .sog-foot{display:flex;align-items:center;min-height:48px;font-size:14px;color:var(--sog-soft)}
  .sog-foot > span:first-child{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sog-foot .sog-share{margin-right:-6px}.sog-foot .sog-save:last-child{margin-right:-12px}
  .sog-ui button.sog-save{position:relative;flex:none;width:46px;min-width:46px;min-height:46px;padding:0;display:flex;align-items:center;justify-content:center;color:var(--sog-soft)}
  .sog-save svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round;stroke-linecap:round;transition:transform .3s cubic-bezier(.3,1.8,.5,1)}
  .sog-ui button.sog-save[aria-pressed="true"]{color:var(--sog-accent)}
  .sog-save[aria-pressed="true"] svg{fill:currentColor;transform:scale(1.08)}
  .sog-head{margin-bottom:8px!important}
  .sog-by{color:var(--sog-soft);font-size:15px;margin-bottom:18px!important}
  .sog-ui a.sog-main{margin:0 0 18px}
  .sog-text,.sog-ct{overflow-wrap:anywhere}
  .sog-text{border-left:2px solid var(--sog-accent);padding-left:14px;margin:0 0 10px}
  .sog-box :is(.sog-text,.sog-ct) a{color:var(--sog-link);text-decoration:underline;text-underline-offset:3px;font-size:inherit}
  .sog-box pre{white-space:pre-wrap;background:#070a08;border:1px solid var(--sog-line);border-radius:10px;padding:10px 12px;font-size:14px;overflow-x:auto}
  .sog-box code{font-size:.92em}
  .sog-c{padding:12px 0 2px;border-top:1px solid var(--sog-line)}
  .sog-kids .sog-c{border-top:0;padding-top:8px}
  .sog-cm{font-size:14px;color:var(--sog-soft);margin:0 0 4px!important}
  .sog-cm b{color:var(--sog-green)}
  .sog-ct{font-size:16px}.sog-ct p{margin:0 0 10px}
  .sog-kids{margin:0 0 0 4px;padding-left:14px;border-left:1px solid var(--sog-line)}
  .sog-c[data-depth="4"] .sog-kids{margin:0;padding-left:0;border:0}
  .sog-ui button.sog-thread{min-height:44px;padding:0;font-size:15px;color:var(--sog-link);margin:0 0 6px}
  .sog-filter{display:grid;gap:8px;margin:0 0 12px}
  .sog-ui button.sog-chip{justify-self:start;min-height:44px;padding:0 16px;border-radius:22px;border:1px solid var(--sog-line);font-size:15px;color:var(--sog-soft)}
  .sog-ui button.sog-chip[aria-pressed="true"]{background:var(--sog-accent);border-color:var(--sog-accent);color:var(--sog-on-accent,#120800)}
  .sog-tags{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0!important}
  .sog-tags span{max-width:100%;padding:3px 8px;border-radius:8px;font-size:13px;color:var(--sog-green);background:color-mix(in srgb,var(--sog-green) 12%,transparent);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sog-job .sog-ct{margin-top:12px}
  .sog-foot > .sog-thread{flex:1;text-align:left;margin:0!important}
  .sog-end{text-align:center;color:var(--sog-soft);margin:34px 0 22px}
  .sog-end p:first-child{color:var(--sog-accent);font-weight:700;letter-spacing:.1em}
  .sog-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid var(--sog-line);font-size:15px}
  .sog-row span{min-width:0;overflow-wrap:anywhere}
  .sog-row button{flex:none;min-height:44px;color:var(--sog-link);font-size:15px}
  .sog-layer .sog-box h2{color:var(--sog-ink)}.sog-layer .sog-box h2::before{content:'$ '}
  /* Leiste: in allen Apps gleich */
  .sog-bar{position:fixed;z-index:2147483000;left:12px;right:12px;bottom:calc(10px + env(safe-area-inset-bottom));display:flex;align-items:center;padding:0 8px;border-radius:30px;overflow:hidden;max-width:480px;margin:0 auto;
    background:color-mix(in srgb,var(--sog-card) 88%,var(--sog-ink));color:var(--sog-ink);box-shadow:0 10px 30px rgba(0,0,0,.35),0 0 0 1px var(--sog-line)}
  html[data-sog-typing] .sog-bar{display:none!important}
  @media (orientation:landscape) and (max-height:500px){.sog-bar{display:none}}
  .sog-ui.sog-bar,.sog-ui.sog-bar *{font-family:system-ui,-apple-system,'SF Pro Text','Helvetica Neue',sans-serif}
  .sog-strip{flex:1 1 100%;min-width:0;display:flex;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:4px}
  .sog-strip > button,.sog-mark{flex:none}.sog-mark{display:flex;align-items:center}
  .sog-ui.sog-bar button{min-height:60px;min-width:44px;padding:0 12px;font-size:16px;font-weight:600;color:inherit;white-space:nowrap}
  .sog-ui.sog-bar span.sog-clock{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px}
  .sog-ui.sog-bar button.sog-home{display:flex;align-items:center;justify-content:center;min-width:52px;padding:0}
  .sog-ui.sog-bar button[aria-label="Einstellungen"]{display:flex;align-items:center;justify-content:center;min-width:56px;padding:0}
  .sog-home svg,.sog-gear{display:block;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round;stroke-linecap:round}
  .sog-home svg{width:28px;height:28px}.sog-gear{width:30px;height:30px}
  .sog-ui.sog-bar .sog-mark button.sog-save{width:46px;min-width:46px;color:inherit}
  .sog-ui.sog-bar[data-open="1"] .sog-strip{gap:2px}
  .sog-ui.sog-bar[data-open="1"] .sog-mark button.sog-save{width:42px;min-width:42px}
  .sog-ui.sog-bar .sog-mark button.sog-save svg{width:25px;height:25px}
  .sog-ui.sog-bar .sog-mark button.sog-save[aria-pressed="true"]{color:var(--sog-accent)}
  /* Bewegung: frisch, aber ruhig. Wer am iPhone „Bewegung reduzieren“ eingestellt hat, sieht nichts davon. */
  @media (prefers-reduced-motion:no-preference){
    .sog-cursor::after{animation:sog-blink 1.1s steps(1) infinite}
    @keyframes sog-blink{50%{opacity:0}}
    .sog-ui button,.sog-ui a.sog-main,.sog-ui a.sog-alt{transition:transform .18s cubic-bezier(.3,1.6,.5,1),background-color .2s,color .2s}
    .sog-ui :is(button:not(.sog-ticket):not(:disabled),a.sog-main,a.sog-alt):active{transform:scale(.95)}
    .sog-bar{animation:sog-bar-in .65s cubic-bezier(.2,1.25,.3,1) both}
    @keyframes sog-bar-in{from{transform:translateY(150%);opacity:0}}
    .sog-ui.sog-bar button{border-radius:24px}
    .sog-ui.sog-bar button:active:not(:disabled){background:color-mix(in srgb,currentColor 15%,transparent);transform:scale(.9)}
    .sog-burst svg{animation:sog-pop .5s cubic-bezier(.3,1.8,.5,1)}
    @keyframes sog-pop{35%{transform:scale(.7)}}
    .sog-burst.sog-share svg{animation:sog-lift .5s cubic-bezier(.3,1.6,.5,1)}
    @keyframes sog-lift{40%{transform:translateY(-5px)}}
    .sog-burst[aria-pressed="true"]::after{content:'';position:absolute;left:50%;top:50%;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;border:2px solid currentColor;pointer-events:none;animation:sog-ring .6s ease-out forwards}
    @keyframes sog-ring{from{transform:scale(.4);opacity:.9}to{transform:scale(1.6);opacity:0}}
    .sog-ticket .sog-art > *{transition:transform .5s cubic-bezier(.2,1.4,.4,1)}
    .sog-ticket:active .sog-art > *{transform:scale(1.14) rotate(-7deg)}
    .sog-in .sog-box > *{animation:sog-in .5s cubic-bezier(.2,.8,.2,1) both}
    .sog-in .sog-box > :nth-child(2){animation-delay:.05s}.sog-in .sog-box > :nth-child(3){animation-delay:.1s}.sog-in .sog-box > :nth-child(4){animation-delay:.15s}
    .sog-in .sog-box > :nth-child(5){animation-delay:.2s}.sog-in .sog-box > :nth-child(n+6){animation-delay:.25s}
    @keyframes sog-in{from{opacity:0;transform:translateY(14px)}}
    @supports (animation-timeline:view()){
      .sog-room .sog-news{animation:sog-reveal linear both;animation-timeline:view();animation-range:entry 0% entry 35%}
      @keyframes sog-reveal{from{opacity:0;transform:translateY(24px) scale(.97)}}
    }
  }`;

  // Safari und die Seite selbst werfen beim Laden gern wieder raus, was wir eingehängt haben. Dieser Wächter hängt es zurück, wie bei Reddit und Wikipedia.
  let styleEl = null;
  try { styleEl = document.createElement('style'); styleEl.id = 'sog-style'; styleEl.textContent = CSS + LOOK_CSS; } catch (e) { trace('Stil-Element ging nicht: ' + (e && e.message)); styleEl = null; }
  let gmStyled = false;
  function hold() {
    if (styleEl && !styleEl.isConnected) {
      try { (document.head || document.documentElement).appendChild(styleEl); } catch (e) { trace('Stil einhängen ging nicht: ' + (e && e.message)); styleEl = null; }
    }
    if (!styleEl && !gmStyled && typeof GM_addStyle === 'function') { gmStyled = true; try { GM_addStyle(CSS + LOOK_CSS); trace('Stil über GM_addStyle'); } catch (e) { trace('GM_addStyle ging nicht: ' + (e && e.message)); } }
    if (view.page === 'original') return;
    if (document.documentElement.dataset.sogPage !== view.page) document.documentElement.dataset.sogPage = view.page;
    if (document.body && document.body.style.getPropertyValue('display') !== 'none') document.body.style.setProperty('display', 'none', 'important');
    if (shownRoom && !shownRoom.isConnected) document.documentElement.appendChild(shownRoom);
    if (bar && !bar.isConnected) document.documentElement.appendChild(bar);
  }

  // Beim Tippen in die Suche verschwindet die Leiste, damit sie nicht über der Tastatur klebt
  document.addEventListener('focusin', (e) => { if (e.target.matches?.('.sog-ui input')) document.documentElement.dataset.sogTyping = ''; });
  document.addEventListener('focusout', () => { delete document.documentElement.dataset.sogTyping; });

  // Sicherung: Klappt etwas nicht, zeigen wir lieber die Originalseite als eine schwarze Fläche.
  function giveUp(e) {
    try { console.error('[ohne Sog]', e); } catch (_) {}
    trace('Aufgegeben: ' + errText(e));
    report('Ansicht ließ sich nicht aufbauen, darum die Originalseite', typeof e === 'string' ? null : e);
    view = { page: 'original' };
    delete document.documentElement.dataset.sogPage;
    document.body?.style.removeProperty('display');
    room()?.remove(); bar?.remove(); shownRoom = null;
  }
  // Safari ruft uns so früh auf, dass es noch nicht einmal <html> gibt. Erst wenn es da ist, legen wir los (wie bei Reddit).
  function start() {
    applyLook();
    trace('Start, Ansicht: ' + view.page);
    hold();
    new MutationObserver(hold).observe(document.documentElement, { childList: true });
    document.addEventListener('DOMContentLoaded', hold);
    window.addEventListener('load', hold);
    setInterval(hold, 1000);
    setTimeout(() => { if (view.page !== 'original' && !shownRoom?.isConnected && !room()) giveUp('kein Inhalt'); }, 4000);
    Promise.resolve().then(route).catch(giveUp);
  }
  if (document.documentElement) start();
  else { trace('warte auf html'); new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); start(); } }).observe(document, { childList: true }); }
  if (/sogdebug/.test(location.hash)) setTimeout(() => report('Prüfbericht'), 5000);
  } catch (e) { trace('Absturz beim Laden'); report('Absturz beim Laden', e); }
})();
