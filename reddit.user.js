// ==UserScript==
// @name         Reddit ohne Sog
// @namespace    julian.reddit.ohne-sog
// @version      5.15
// @updateURL    https://raw.githubusercontent.com/Julian1612/lighthouse/main/reddit.meta.js
// @downloadURL  https://raw.githubusercontent.com/Julian1612/lighthouse/main/reddit.user.js
// @homepageURL  https://github.com/Julian1612/lighthouse
// @description  Reddit als Tageszeitung: eine feste Ausgabe am Morgen, dazu Suche und Merkliste. Kein Feed, kein Nachladen.
// @match        https://www.reddit.com/*
// @match        https://reddit.com/*
// @match        https://raw.githubusercontent.com/Julian1612/lighthouse/*
// @match        https://julian1612.github.io/lighthouse/*
// @exclude      https://www.reddit.com/svc/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @connect      api.reddit.com
// @connect      old.reddit.com
// @connect      raw.githubusercontent.com
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @run-at       document-start
// @noframes
// ==/UserScript==

(function () {
  'use strict';
  // Nach „Neueste Fassung holen“ steht man auf der rohen Code-Seite: zurück zur App, sobald die neue Fassung drin ist
  if (location.hostname === 'raw.githubusercontent.com' || location.hostname === 'julian1612.github.io') {
    if (!location.pathname.endsWith('/reddit.user.js') || typeof GM_getValue !== 'function') return;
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
  if (window.top !== window.self) return; // nie in der versteckten Suchseite mitlaufen
  if (window.__redditSog) return;
  window.__redditSog = true;

  // ───────────── Einstellungen (über das Zahnrad änderbar) ─────────────
  const FIELDS = [
    // Schlüssel, Beschriftung, Einheit, Standard, Min, Max, Schritt
    ['browseMin', 'Atempause beim Stöbern alle', 'Min.', 5, 1, 15, 1],
    ['watchMin', 'Atempause beim Lesen alle', 'Min.', 15, 5, 45, 5],
    ['breathSec', 'Dauer der Atempause', 'Sek.', 10, 5, 60, 5],
    ['edition', 'Beiträge pro Ausgabe', '', 15, 5, 25, 5],
    ['feedMax', 'Beiträge auf Community-Seiten', '', 20, 10, 50, 5],
    ['perSub', 'Höchstens pro Community', '', 3, 1, 5, 1],
    ['delayH', 'Neue Beiträge erst nach', 'Std.', 24, 12, 48, 12],
    ['commentMax', 'Gespräche pro Beitrag', '', 15, 5, 50, 5],
    ['dimFrom', 'Licht wird schwächer ab (tagsüber halb so spät)', 'Min.', 20, 5, 60, 5],
    ['nightFrom', 'Abendbibliothek ab', 'Uhr', 19, 16, 23, 1],
  ];
  const DAY_FROM = 7;
  const DIM_SPAN = 40;
  const LIST_MAX = 15;
  const OLDER_AM = 3;           // so oft geht „Ältere laden“ vor 12 Uhr
  const OLDER_PM = 1;           // und so oft ab 12 Uhr
  const EDITION_HOUR = 6;       // dann erscheint die neue Ausgabe
  const INTENT_GAP = 30 * 60e3;
  const RESET_GAP = 15 * 60e3;
  const KEEP_CAPS = new Set(['NASA', 'HTML', 'HTTP', 'HTTPS', 'JSON', 'YAML', 'CKAD', 'CKA', 'CKS', 'CNCF', 'AWS',
    'GCP', 'API', 'CPU', 'GPU', 'USB', 'SSD', 'RAM', 'DIY', 'USA', 'EU', 'UK', 'UN', 'KI', 'AI', 'TV', 'PC', 'VfB',
    'BMW', 'VW', 'ARD', 'ZDF', 'SWR', 'WDR', 'NDR', 'ARTE', 'FTP', 'VO2', 'UCI', 'ADHS', 'ADHD', 'DNA', 'II', 'III', 'IV']);



  const KEY = 'redditSog.';
  // Was du behalten willst, liegt fest in Tampermonkey (alte Browser-Daten werden beim ersten Speichern übernommen). Nur kurzlebige Zähler und Zwischenspeicher bleiben im Browser.
  const DURABLE = new Set(['cfg', 'days', 'seen', 'reviewed', 'deskLater', 'list', 'channels', 'offline', 'luck', 'stats', 'subs', 'older', 'surprise', 'edition', 'printed', 'look', 'night', 'blocked', 'allowed', 'authors', 'liking', 'desk', 'kompass', 'kq', 'kprof', 'kstate']);
  const hasGM = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  const loadLocal = (k, d) => { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? d; } catch { return d; } };
  // ───────────── Ruhezeit: die App fährt herunter, nur die Suche bleibt ─────────────
  // Ausgabe, Zufall und Merkliste schlafen dann. Eine konkrete Frage darf man noch suchen, nach einer Rückfrage.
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
  const nightNote = () => el('p', { className: 'sog-hint' }, `Ruhezeit bis ${nightCfg().to} Uhr. Ausgabe, Zufall und Merkliste machen Pause. Eine konkrete Frage kannst du noch suchen.`);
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
    return [el('h3', {}, 'Ruhezeit'), el('div', { className: 'sog-row' }, el('span', {}, 'Ruhezeit einschalten', el('small', {}, 'Ausgabe, Zufall und Merkliste machen Pause, nur die Suche bleibt')), b), time('Ab', 'from'), time('Bis', 'to')];
  }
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

  const cfg = {};
  const stored = load('cfg', {});
  for (const [k, , , def, min, max] of FIELDS) {
    const n = Number(stored[k]);
    cfg[k] = n >= min && n <= max ? n : def;
  }


  // ───────────── Wege: was die Bibliothek zeigt und was Reddit selbst zeigt ─────────────
  const NAME = '[A-Za-z0-9_]{2,24}';
  function parse() {
    const p = location.pathname.replace(/\/+$/, '') || '/';
    const q = new URLSearchParams(location.search);
    let m;
    if (p === '/' && q.get('ansicht') === 'abos') return { page: 'subs' };
    if (p === '/' && q.get('ansicht') === 'ueberraschung') return { page: 'subs' };
    if (p === '/' && q.get('ansicht') === 'aufraeumen') return { page: 'tidy' };
    if (/^\/(best|hot|new|top|rising|explore|popular|news|feed|t|topics?)?(\/.*)?$/.test(p) || /^\/r\/(popular|all)(\/|$)/i.test(p)) return { page: 'home' };
    if ((m = new RegExp(`^/r/(${NAME})/comments/([a-z0-9]+)`, 'i').exec(p)) || (m = /^\/()comments\/([a-z0-9]+)/i.exec(p))) return { page: 'post', sub: m[1], id: m[2].toLowerCase() };
    if (p === '/search' || (m = new RegExp(`^/r/(${NAME})/search$`, 'i').exec(p))) return q.get('q') ? { page: 'search', q: q.get('q'), sub: m ? m[1] : '' } : { page: 'home' };
    if ((m = new RegExp(`^/r/(${NAME})(/(hot|new|top|best|rising|controversial))?$`, 'i').exec(p))) return { page: 'sub', sub: m[1] };
    return { page: 'original' }; // Anmelden, Schreiben, Nachrichten, Einstellungen, Profile
  }
  const ORIG = KEY + 'original';
  // Gilt genau einen Aufruf lang. Beim nächsten Laden ist wieder die Leseansicht da.
  function wantsOriginal() {
    try {
      const want = sessionStorage.getItem(ORIG);
      sessionStorage.removeItem(ORIG);
      return want === location.href;
    } catch { return false; }
  }
  let view = parse();
  // Reddits Originalseite gibt es nur für Beiträge, einzelne Communitys und die Suche, nie für einen Feed
  if (wantsOriginal() && (view.page === 'post' || view.page === 'sub' || view.page === 'search')) view = { page: 'original' };

  // ───────────── Licht: Tageszeit und Abendlicht ─────────────
  // Es ändern sich nur Farben, kein Filter liegt über der Seite. So bleibt das Video unberührt.
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  const css = (c) => `rgb(${c.map(Math.round).join(',')})`;
  const lum = (c) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  // Schrift so blass wie erlaubt, aber nie unter dem Zielkontrast
  function inkOn(bg, target) {
    const poles = [rgb('#000000'), rgb('#ffffff')];
    let pole = contrast(poles[0], bg) >= contrast(poles[1], bg) ? poles[0] : poles[1];
    if (contrast(pole, bg) < 4.6) pole = lum(pole) < 0.5 ? [0, 0, 0] : [255, 255, 255];
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const m = (lo + hi) / 2;
      if (contrast(mix(pole, bg, m), bg) >= target) lo = m; else hi = m;
    }
    return mix(pole, bg, lo);
  }
  // ───────────── Darstellung und Einstellungsseite: in allen Apps gleich ─────────────
  // Textgröße, Theme, Akzentfarbe, Schrift, Kontrast und Bewegung gelten für die ganze App und bleiben gespeichert.
  const LOOK0 = { size: 0, theme: 'auto', accent: '', font: 'app', contrast: false, calm: false, dim: true };
  const ACCENTS = [['', 'Wie die App', ''], ['moos', 'Moos', '#3f6b52'], ['ozean', 'Ozean', '#2a6496'], ['pflaume', 'Pflaume', '#7d4a7b'], ['ziegel', 'Ziegel', '#b0532c'], ['graphit', 'Graphit', '#45494e']];
  const look = () => ({ ...LOOK0, ...(load('look', {}) || {}) });
  const darkWanted = (auto) => { const t = look().theme; return t === 'hell' ? false : t === 'dunkel' ? true : t === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : auto; };
  function applyLook() {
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
  .sog-done{position:sticky;bottom:calc(-24px - env(safe-area-inset-bottom));margin:24px -4px 0;padding:10px 4px calc(32px + env(safe-area-inset-bottom));background:var(--sog-paper);box-shadow:0 -18px 14px -6px var(--sog-paper)}
  .sog-done > button{width:100%!important;margin:0!important}
  html[data-sog-accent] .sog-ui button.sog-main{color:#fff!important}
  `;

  function updateLight() {
    applyLook();
    const h = new Date().getHours();
    const night = darkWanted(h >= cfg.nightFrom || h < DAY_FROM);
    const t = today();
    const dim = !look().dim || document.documentElement.hasAttribute('data-sog-stamm') ? 0 : Math.min(1, Math.max(0, ((t.watch + t.browse) / 60 - (night ? cfg.dimFrom : cfg.dimFrom / 2)) / DIM_SPAN));
    const paper = mix(rgb(night ? '#000000' : '#ffffff'), rgb(night ? '#000000' : '#38383a'), dim);
    const card = mix(paper, night || dim > 0.7 ? [255, 255, 255] : [20, 20, 40], night || dim > 0.7 ? 0.085 : 0.045);
    const strong = 20 - 14.5 * dim;
    // Schrift muss auf Papier und auf Karte lesbar sein
    const inkFor = (target) => {
      const worst = (c) => Math.min(contrast(c, paper), contrast(c, card));
      const [a, b] = [inkOn(paper, target), inkOn(card, target)];
      return worst(a) >= worst(b) ? a : b;
    };
    let accent = mix(rgb(night ? '#5aa9ff' : '#0060c7'), paper, 0.35 * dim);
    if (contrast(accent, paper) < 2) accent = mix(paper, inkFor(11), 0.4);
    const vars = {
      paper: css(paper), card: css(card), line: css(mix(paper, inkOn(paper, 5), 0.25)),
      ink: css(inkFor(strong)), soft: css(inkFor(Math.max(4.6, strong * 0.38))),
      link: css(contrast(accent, card) >= 4.5 ? accent : inkFor(strong)),
      accent: css(accent), 'on-accent': css(inkOn(accent, 9)), dim: dim.toFixed(2),
    };
    const root = document.documentElement;
    if (root.dataset.sogNight !== (night ? '1' : '0')) root.dataset.sogNight = night ? '1' : '0';
    for (const [k, v] of Object.entries(vars)) {
      if (root.style.getPropertyValue('--sog-' + k) !== v) root.style.setProperty('--sog-' + k, v);
    }
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) if (m.content !== vars.paper) m.content = vars.paper;
  }

  // ───────────── Aussehen ─────────────
  const CSS = `

  html[data-sog-sleep] .sog-save{display:none!important}
  .sog-night-time{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:space-between!important;text-align:left!important}
  .sog-night-time > span{font-size:17px;text-align:left}
  .sog-night-time input{flex:none!important;width:auto!important;min-width:0!important;min-height:36px!important;margin:0!important;padding:4px 12px!important;border-radius:10px!important;border:0!important;background:color-mix(in srgb,var(--sog-ink) 10%,transparent)!important;color:var(--sog-ink)!important;font:inherit;font-size:17px!important;font-variant-numeric:tabular-nums;text-align:center}
  html[data-sog-page]:not([data-sog-page="original"]){background:var(--sog-paper)!important}
  html[data-sog-page]:not([data-sog-page="original"]) body{display:none!important}
  /* Reddits eigene Seiten: nur die Verführer weg */
  html[data-sog-page="original"] shreddit-post:not([view-context="CommentsPage"]) :is([slot="post-media-container"],[slot="thumbnail"],shreddit-player,shreddit-player-2,gallery-carousel,shreddit-aspect-ratio){display:none!important}
  html[data-sog-page="original"] :is(#right-sidebar-container,
    pdp-right-rail,shreddit-ad-post,shreddit-comments-page-ad,shreddit-comment-tree-ad,games-section-badge-controller,xpromo-nsfw-blocking-container,
    shreddit-gallery-carousel-ad,[bundlename*="app_selector"],[bundlename*="xpromo"],[bundlename*="app_banner"],[bundlename*="related"],
    [bundlename*="recommend"],[slot="more-posts"],in-feed-community-recommendations,community-recommendation){display:none!important}

  /* Eigene Oberfläche */
  .sog-ui,.sog-ui *{box-sizing:border-box;font-family:Georgia,'Iowan Old Style','Times New Roman',serif;letter-spacing:0;text-transform:none}
  .sog-ui button,.sog-ui a{font-size:18px;border:0;cursor:pointer;color:inherit;background:none;text-decoration:none;-webkit-tap-highlight-color:transparent}
  .sog-ui :is(button,a,input,select):focus-visible{outline:3px solid var(--sog-accent);outline-offset:2px}

  .sog-card{display:flex;align-items:stretch;margin:0 12px 10px;background:var(--sog-card);color:var(--sog-ink);border:1px solid var(--sog-line);border-radius:3px}
  .sog-card a{flex:1;min-width:0;display:block;padding:14px 4px 14px 16px}
  .sog-card .sog-t{display:block;font-size:18px;line-height:1.35;color:var(--sog-ink);overflow-wrap:anywhere}
  .sog-card .sog-m{display:block;font-size:15px;line-height:1.4;color:var(--sog-soft);margin-top:6px}
  .sog-card .sog-c{display:block;font-size:16px;line-height:1.35;color:var(--sog-ink);margin-top:7px;overflow-wrap:anywhere}
  .sog-card .sog-c + .sog-m{margin-top:2px}
  .sog-card .sog-m b{font-weight:400;font-size:16px;color:var(--sog-ink)}
  .sog-card .sog-x{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:15px;line-height:1.4;color:var(--sog-soft);margin-top:6px}
  .sog-card .sog-pic{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;filter:grayscale(1) contrast(.85);opacity:.8;border-bottom:1px solid var(--sog-line)}
  .sog-card .sog-k{display:inline-block;font-size:14px;color:var(--sog-soft);border:1px solid var(--sog-line);border-radius:2px;padding:1px 7px;margin-top:8px}
  .sog-left{flex:1;min-width:0;display:flex;flex-direction:column}
  .sog-card .sog-ai{flex:none;align-self:flex-start;min-height:44px;padding:0 16px 6px;font-size:14px;color:var(--sog-soft);text-decoration:underline;text-underline-offset:3px}
  .sog-wait{min-height:124px;align-items:center;justify-content:center;font-size:15px;color:var(--sog-soft)}
  .sog-side{flex:none;width:108px;display:flex;flex-direction:column;border-left:1px solid var(--sog-line)}
  .sog-card button{flex:1;min-height:46px;padding:0 6px;font-size:15px;line-height:1.2;color:var(--sog-link)}
  .sog-card button + button{border-top:1px solid var(--sog-line);color:var(--sog-soft)}
  .sog-card button[aria-pressed="true"]{color:var(--sog-soft);text-decoration:underline;text-underline-offset:4px}
  .sog-card[data-kind="fun"]{background:none;border-style:dashed}
  .sog-card[data-kind="fun"] .sog-t{color:var(--sog-soft)}

  .sog-room[data-view="shelf"]{align-items:flex-start}
  .sog-room[data-view="shelf"] .sog-box{margin:0 auto}
  .sog-room h1{margin-top:8px}
  .sog-reg{border:1px solid var(--sog-line);border-radius:3px;background:var(--sog-card)}
  .sog-reg a{display:flex;align-items:baseline;justify-content:space-between;gap:16px;min-height:54px;padding:15px 16px;line-height:1.35;color:var(--sog-ink)}
  .sog-reg a + a{border-top:1px solid var(--sog-line)}
  .sog-reg a span{min-width:0;overflow-wrap:anywhere}
  .sog-reg a small{flex:none;margin:0;font-size:15px;color:var(--sog-soft)}
  .sog-reg + button{margin-top:12px}

  [data-sog-channel]{position:relative!important;padding-right:134px!important;box-sizing:border-box!important}
  .sog-unsub{position:absolute;right:12px;top:50%;transform:translateY(-50%);min-height:44px;width:112px;border:1px solid var(--sog-line)!important;border-radius:3px;
    background:var(--sog-card)!important;color:var(--sog-ink)!important;font-size:15px!important}
  .sog-row > .sog-unsub{position:static!important;transform:none!important}
  [data-sog-gone] > *:not(.sog-unsub){opacity:.4}

  .sog-bar{position:fixed;left:0;right:0;bottom:0;z-index:2147483000;display:flex;align-items:center;justify-content:space-between;gap:4px;
    padding:0 8px env(safe-area-inset-bottom);background:var(--sog-card);color:var(--sog-ink);border-top:1px solid var(--sog-line)}
  .sog-bar{flex-wrap:wrap}
  .sog-goal{flex:0 0 100%;padding:10px 10px 0;font-size:16px;line-height:1.3;color:var(--sog-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sog-bar button{min-height:58px;min-width:50px;padding:0 10px;font-size:17px}
  .sog-bar span{font-size:14px;line-height:1.3;color:var(--sog-soft);text-align:center}
  @media (orientation:landscape) and (max-height:500px){.sog-bar{display:none}}
  .sog-ui.sog-bar button[aria-label="Einstellungen"]{display:flex;align-items:center;justify-content:center;min-width:56px;padding:0}
  .sog-gear{display:block;width:30px;height:30px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round}
  .sog-strip{flex:1 1 100%;min-width:0;display:flex;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:4px}
  .sog-strip > button,.sog-mark{flex:none}.sog-mark{display:flex;align-items:center}
  .sog-bar span.sog-clock{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sog-share svg{stroke-linecap:round}
  .sog-ui.sog-bar[data-open="1"] .sog-strip{gap:2px}
  .sog-ui.sog-bar[data-open="1"] .sog-mark button.sog-save{width:42px;min-width:42px}

  .sog-room,.sog-layer{position:fixed;inset:0;background:var(--sog-paper);color:var(--sog-ink);overflow:auto;-webkit-overflow-scrolling:touch;display:flex;
    padding:calc(24px + env(safe-area-inset-top)) 22px calc(24px + env(safe-area-inset-bottom))}
  .sog-room{z-index:2147482000;padding-bottom:calc(90px + env(safe-area-inset-bottom))}
  .sog-layer{z-index:2147483600}
  .sog-box{margin:auto;width:100%;max-width:440px}
  .sog-layer .sog-box{text-align:center}
  .sog-box h1,.sog-box h2{font-size:30px;line-height:1.2;font-weight:400;margin:0 0 20px;color:var(--sog-ink);text-wrap:balance}
  .sog-box h3{font-size:18px;font-weight:400;margin:32px 0 12px;color:var(--sog-soft);text-align:left}
  .sog-box p{font-size:18px;line-height:1.5;margin:0 0 20px;color:var(--sog-soft)}
  .sog-box .sog-card{margin:0 0 10px;text-align:left}
  .sog-box :is(.sog-main,.sog-alt){display:block;width:100%;min-height:56px;border-radius:3px;margin:0 0 12px;padding:14px 16px;line-height:1.3;text-align:center;font-size:18px}
  .sog-box .sog-main{background:var(--sog-accent);color:var(--sog-on-accent)}
  .sog-box .sog-alt{background:var(--sog-card);border:1px solid var(--sog-line);color:var(--sog-ink)}
  .sog-room :is(.sog-main,.sog-alt){text-align:left}
  .sog-box button:disabled{opacity:.6}
  .sog-box small{display:block;font-size:15px;color:var(--sog-soft);margin-top:3px}
  .sog-circle{width:150px;height:150px;border-radius:50%;background:var(--sog-accent);margin:36px auto 48px;transform:scale(.55);
    animation:sog-breath 10s ease-in-out infinite}
  @keyframes sog-breath{0%{transform:scale(.55)}40%{transform:scale(1.15)}100%{transform:scale(.55)}}
  @media (prefers-reduced-motion:reduce){.sog-circle{animation:none;transform:scale(.8)}}
  .sog-box form{display:flex;gap:8px;margin:0 0 40px}
  .sog-check{margin:0 0 22px;padding:14px 16px;border-radius:16px;background:var(--sog-card);border:2px solid var(--sog-accent);font-size:17px;line-height:1.4;text-align:left}
  .sog-check p{margin:0}
  .sog-check-do{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
  .sog-check-do > button{flex:1 1 130px;min-height:48px!important;margin:0!important;padding:8px 12px!important;border-radius:12px!important;border:1px solid var(--sog-line)!important;background:var(--sog-paper)!important;color:var(--sog-ink)!important;font-size:16px!important;font-weight:600!important;line-height:1.25!important;text-align:center!important}
  .sog-check-do > button:last-child{background:var(--sog-accent)!important;border-color:var(--sog-accent)!important;color:var(--sog-on-accent,#fff)!important}
  .sog-peek{cursor:pointer}
  .sog-box :is(input,select){width:100%;min-width:0;font-size:18px;min-height:52px;padding:10px 14px;border-radius:3px;border:1px solid var(--sog-soft);background:var(--sog-card);color:var(--sog-ink);appearance:none;-webkit-appearance:none}
  .sog-box input::placeholder{color:var(--sog-soft);opacity:1}
  .sog-box form button{flex:none;background:var(--sog-accent);color:var(--sog-on-accent);border-radius:3px;padding:0 18px}
  .sog-box label{display:block;text-align:left;font-size:16px;color:var(--sog-soft);margin:0 0 16px}
  .sog-box label :is(input,select){display:block;margin-top:6px}
  .sog-row{display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;font-size:17px;line-height:1.3;padding:10px 0;border-bottom:1px solid var(--sog-line)}
  .sog-row > span{min-width:0;overflow-wrap:anywhere}
  .sog-pair{display:flex;gap:6px;flex:none}
  :is(.sog-row,.sog-pair) > button{flex:none;min-height:44px;padding:0 12px;border:1px solid var(--sog-line);border-radius:3px;font-size:16px}
  .sog-step{display:flex;align-items:center;flex:none}
  .sog-step button{width:44px;height:44px;border-radius:3px;border:1px solid var(--sog-line);font-size:22px}
  .sog-step output{min-width:74px;text-align:center}
  .sog-hero{display:block;font-size:44px;line-height:1.1;font-weight:400;margin:0 0 6px;color:var(--sog-ink)}
  .sog-bars{text-align:left;font-size:16px;line-height:1.3;color:var(--sog-ink)}
  .sog-bars > div{display:grid;grid-template-columns:1fr auto;gap:5px 12px;margin:0 0 14px}
  .sog-bars span{min-width:0;overflow-wrap:anywhere}
  .sog-bars b{font-weight:400;color:var(--sog-soft)}
  .sog-bars div div{grid-column:1/-1;border-bottom:1px solid var(--sog-line)}
  .sog-bars i{display:block;height:8px;background:var(--sog-accent);border-radius:0 4px 4px 0}
  .sog-end{margin:24px 16px 90px;padding:24px;border:1px solid var(--sog-line);border-radius:3px;background:var(--sog-card);color:var(--sog-ink);text-align:center;grid-column:1/-1}
  .sog-end strong{display:block;font-size:20px;font-weight:400;margin-bottom:6px}
  .sog-end p{font-size:16px;line-height:1.5;margin:0 0 16px;color:var(--sog-soft)}
  .sog-end .sog-enough{margin:16px 0 0}
  .sog-end button + button{margin-left:8px;margin-top:8px}
  .sog-end button,.sog-toggle{min-height:48px;padding:10px 20px;border-radius:3px;border:1px solid var(--sog-line)!important}

  .sog-ui :is(button,a,input,h1,h2,h3){font-weight:400}
  .sog-room .sog-box{margin:0 auto}
  .sog-room[data-page="tidy"] form{margin:0 0 8px}
  html[data-sog-typing] .sog-bar{display:none!important}
  html[data-sog-sheet] .sog-bar{display:none!important}
  .sog-bar::after{content:'';position:absolute;top:100%;left:0;right:0;height:160px;background:inherit}
  .sog-ui input[type="search"]::-webkit-search-decoration,.sog-ui input[type="search"]::-webkit-search-results-button{display:none}
  .sog-ui input{margin:0;text-indent:0;line-height:1.3}
  .sog-room{align-items:flex-start}
  .sog-room[data-page="home"] .sog-box{margin:auto}
  .sog-room[data-page="home"]{align-items:stretch}
  .sog-room[data-page="post"] .sog-box{max-width:640px}
  .sog-room .sog-end{margin:24px 0 0}
  .sog-text{font-size:19px;line-height:1.6;color:var(--sog-ink);overflow-wrap:anywhere}
  .sog-text > :first-child{margin-top:0}
  .sog-box .sog-text p,.sog-text li{font-size:19px;line-height:1.6;color:var(--sog-ink);margin:0 0 16px}
  .sog-text ul,.sog-text ol{padding-left:24px;margin:0 0 16px}
  .sog-box .sog-text a{color:var(--sog-link);text-decoration:underline;text-underline-offset:3px;font-size:inherit}
  .sog-text pre{overflow-x:auto;font-size:15px;line-height:1.5;padding:14px;border:1px solid var(--sog-line);background:var(--sog-card);margin:0 0 16px}
  .sog-text pre,.sog-text code,.sog-text pre *{font-family:ui-monospace,Menlo,monospace}
  .sog-text code{font-size:.88em}
  .sog-text blockquote{margin:0 0 16px;padding-left:16px;border-left:1px solid var(--sog-soft)}
  .sog-text table{display:block;overflow-x:auto;border-collapse:collapse;font-size:16px;margin:0 0 16px}
  .sog-text :is(td,th){border:1px solid var(--sog-line);padding:6px 10px;text-align:left}
  .sog-box .sog-text h3{font-size:21px;color:var(--sog-ink);margin:28px 0 10px}
  .sog-media{display:block;width:100%;height:auto;max-height:80vh;object-fit:contain;margin:0 0 16px;background:var(--sog-card)}
  .sog-comment{padding:18px 0;border-top:1px solid var(--sog-line)}
  .sog-comment .sog-comment{margin:14px 0 0;padding:0 0 0 14px;border:0;border-left:2px solid var(--sog-line)}
  .sog-comment[data-depth="4"] .sog-comment{padding-left:0;border-left:0}
  .sog-box h3.sog-talk{font-size:22px;color:var(--sog-ink);margin:36px 0 14px}
  .sog-more{min-height:44px;font-size:16px!important;color:var(--sog-link)!important;text-decoration:underline!important;text-underline-offset:4px}
  .sog-comment .sog-text,.sog-box .sog-comment .sog-text p,.sog-comment .sog-text li{font-size:17px;line-height:1.55}
  .sog-comment small{margin:0 0 6px}
  .sog-row[data-sog-gone] > button{opacity:1}
  .sog-trail{font-size:15px!important;margin:0 0 6px!important;overflow-wrap:anywhere}
  .sog-news{border-top:1px solid var(--sog-line);padding:18px 0 6px;text-align:left}
  .sog-news a{display:block}
  .sog-news .sog-m{display:block;font-size:15px;color:var(--sog-soft);margin:0 0 5px}
  .sog-news .sog-t{display:block;font-size:22px;line-height:1.28;color:var(--sog-ink);overflow-wrap:anywhere;text-wrap:pretty}
  .sog-news .sog-x{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;font-size:17px;line-height:1.5;color:var(--sog-soft);margin-top:8px}
  .sog-foot{display:flex;flex-wrap:wrap;align-items:center;gap:0 18px;font-size:15px;color:var(--sog-soft)}
  .sog-foot span{flex:1 1 auto}
  .sog-foot button:disabled,.sog-row button:disabled{opacity:1;color:var(--sog-soft)}
  .sog-row a{font-size:17px;text-decoration:underline;text-underline-offset:3px}
  .sog-foot button{min-height:44px;padding:0;font-size:15px;color:var(--sog-link)}
  .sog-foot button[aria-pressed="true"]{color:var(--sog-ink)}
  .sog-ui button.sog-join{flex:none;min-height:46px;min-width:138px;padding:0 14px;border:1.5px solid var(--sog-ink);border-radius:23px;background:none;color:var(--sog-ink);font-size:16px;text-align:center;text-decoration:none}
  .sog-ui button.sog-join[aria-pressed="true"]{background:var(--sog-accent);border-color:var(--sog-accent);color:var(--sog-on-accent)}
  .sog-foot button.sog-join{margin:4px 0 10px}
  .sog-room[data-page="subs"] h1 + .sog-news .sog-t,.sog-room[data-page="surprise"] h1 + .sog-news .sog-t,.sog-room[data-page="sub"] h1 + .sog-alt + .sog-news .sog-t{font-size:30px;line-height:1.18}
  .sog-news[data-kind="fun"] .sog-t{color:var(--sog-soft);font-size:19px}
  .sog-hint{font-size:16px!important;margin:16px 0 0!important}
  .sog-room[data-page="subs"]{padding-left:16px;padding-right:16px}
  .sog-room[data-page="subs"] .sog-box{max-width:640px}
  .sog-mast{text-align:center;border-bottom:1px solid var(--sog-ink);margin:0 0 4px}
  .sog-mast h1{font-family:'Bodoni 72','Didot','Bodoni MT','Playfair Display','Times New Roman',serif;font-weight:700;font-size:clamp(40px,12.5vw,64px);line-height:1;margin:4px 0 12px;letter-spacing:-.01em}
  .sog-mast div{display:flex;justify-content:space-between;gap:12px;border-top:3px double var(--sog-ink);padding:7px 2px;font-size:15px;color:var(--sog-ink)}
  .sog-news[data-place]{border-top:0;padding:14px 0 2px}
  .sog-news[data-place] .sog-t{font-family:'Times New Roman',Times,serif;font-weight:700;hyphens:auto;-webkit-hyphens:auto}
  .sog-news[data-place="lead"]{padding-bottom:10px}
  .sog-news[data-place="lead"] .sog-m{text-align:center}
  .sog-news[data-place="lead"] .sog-t{font-size:clamp(32px,9.2vw,46px);line-height:1.04;text-align:center;text-wrap:balance;letter-spacing:-.015em}
  .sog-news[data-place="lead"] .sog-x{display:block;font-size:18px;line-height:1.5;color:var(--sog-ink);margin-top:14px}
  .sog-news[data-place="lead"] .sog-x::first-letter{float:left;font-family:'Times New Roman',Times,serif;font-weight:700;font-size:62px;line-height:.8;padding:5px 7px 0 0}
  .sog-press{display:block;width:100%;max-height:62vh;object-fit:cover;margin:14px 0 0;filter:grayscale(1) contrast(1.12) brightness(1.02)}
  .sog-rubric{border-top:3px solid var(--sog-ink);margin-top:18px}
  .sog-box .sog-rubric h2{font-family:'Times New Roman',Times,serif;font-size:20px;font-weight:700;line-height:1.2;margin:0;padding:7px 0 6px;border-bottom:1px solid var(--sog-ink);text-align:left}
  .sog-news[data-place="main"] .sog-t{font-size:27px;line-height:1.1}
  .sog-cols{display:grid;grid-template-columns:1fr 1fr}
  .sog-news[data-place="col"]{border-top:1px solid var(--sog-line);padding:12px 12px 2px 0;min-width:0;display:flex;flex-direction:column}
  .sog-news[data-place="col"] a{flex:1}
  .sog-news[data-place="col"]:nth-child(even){border-left:1px solid var(--sog-line);padding:12px 0 2px 12px}
  .sog-news[data-place="col"]:last-child:nth-child(odd){grid-column:1/-1;padding-right:0}
  .sog-news[data-place="col"] .sog-t{font-size:20px;line-height:1.14}
  .sog-news[data-place="col"] .sog-x{-webkit-line-clamp:4;font-size:16px;line-height:1.42}
  .sog-news[data-place="col"] .sog-foot{gap:0 12px}
  .sog-news[data-read="true"] :is(.sog-t,.sog-x){color:var(--sog-soft)!important}
  .sog-news[data-read="true"] .sog-press{opacity:.6}
  .sog-by{margin:-8px 0 24px!important}
  /* ── Fassung 3.1: weiß, ruhig, scharf gesetzt ── */
  .sog-ui,.sog-ui *{font-family:system-ui,-apple-system,'SF Pro Text','Helvetica Neue',sans-serif}
  .sog-ui{--read:ui-serif,'New York','Iowan Old Style',Charter,Georgia,serif;-webkit-font-smoothing:antialiased;font-optical-sizing:auto;-webkit-text-size-adjust:100%}
  .sog-room{padding:calc(20px + env(safe-area-inset-top)) 22px calc(130px + env(safe-area-inset-bottom))}
  .sog-room,.sog-layer{box-shadow:0 0 0 100vmax var(--sog-paper)}
  .sog-box h1,.sog-box h2{font-family:var(--read);font-weight:700;font-size:clamp(34px,9.8vw,46px);line-height:1.08;letter-spacing:-.022em;margin:0 0 22px;overflow-wrap:break-word}
  .sog-layer .sog-box h2{font-size:clamp(30px,8.4vw,40px);line-height:1.1}
  .sog-box h3{font-size:22px;font-weight:700;letter-spacing:-.018em;color:var(--sog-ink);margin:46px 0 12px}
  .sog-box p{font-size:18px;line-height:1.47;text-wrap:pretty}
  .sog-layer .sog-box h3 ~ p{text-align:left}
  .sog-box :is(.sog-main,.sog-alt){min-height:58px;border-radius:18px;padding:16px 20px;font-size:18px;font-weight:600;letter-spacing:-.01em;margin:0 0 10px;transition:transform .2s cubic-bezier(.3,1.4,.5,1)}
  .sog-box :is(.sog-main,.sog-alt):active{transform:scale(.98)}
  .sog-box .sog-alt{border-color:transparent}
  .sog-box :is(.sog-main,.sog-alt) small{font-size:16px;font-weight:400;letter-spacing:0;margin-top:3px}
  .sog-box form{position:relative;margin:0 0 26px}
  .sog-box form input{min-height:58px;border-radius:18px;border:0;padding:0 112px 0 20px;font-size:18px;background:var(--sog-card)}
  .sog-box form button{position:absolute;right:7px;top:7px;height:44px;border-radius:13px;padding:0 17px;font-size:17px;font-weight:600}
  .sog-room[data-page="tidy"] form{margin-bottom:12px}
  .sog-box :is(input,select){border-radius:14px}
  .sog-row{padding:14px 0;font-size:18px}.sog-row a{font-size:18px;font-weight:600;text-decoration:none}
  :is(.sog-row,.sog-pair) > button{border:0;background:var(--sog-card);border-radius:22px;padding:0 17px;font-weight:600}
  .sog-ui button.sog-join{border:0;background:var(--sog-card);color:var(--sog-link);font-weight:600}
  .sog-step button{border:0;background:var(--sog-card);border-radius:50%}
  .sog-hero{font-weight:700;font-size:clamp(46px,14vw,60px);letter-spacing:-.035em;line-height:1}
  .sog-bars i{height:9px;border-radius:5px}.sog-bars div div{border:0}

  /* Eingang */
  .sog-ui button.sog-issue{display:block;width:100%;padding:24px 24px 26px;margin:0 0 10px;border-radius:26px;background:var(--sog-card);color:var(--sog-ink);text-align:left;transition:transform .2s cubic-bezier(.3,1.4,.5,1)}
  .sog-issue:active{transform:scale(.98)}
  .sog-issue .sog-name{display:block;font-family:var(--read);font-weight:700;font-size:clamp(36px,10.6vw,48px);line-height:1.04;letter-spacing:-.03em;margin-bottom:38px;overflow-wrap:break-word}
  .sog-issue b{display:block;font-size:19px;font-weight:600;letter-spacing:-.012em}
  .sog-issue small{font-size:17px;margin-top:2px}

  /* Titelseite */
  .sog-room[data-page="subs"]{padding-left:22px;padding-right:22px}
  .sog-mast{border:0;text-align:left;margin:0 0 24px}
  .sog-box .sog-mast h1{font-family:var(--read);font-weight:700;font-size:clamp(44px,13.4vw,84px);line-height:1;letter-spacing:-.038em;margin:0 0 8px;text-wrap:balance}
  .sog-mast div{border:0;padding:0;font-size:17px;color:var(--sog-soft);letter-spacing:-.008em}
  .sog-news .sog-m{font-size:15px;font-weight:600;color:var(--sog-soft);letter-spacing:-.004em;margin:0 0 6px}
  .sog-news .sog-t,.sog-news[data-place] .sog-t{font-family:var(--read);font-weight:700;letter-spacing:-.014em;line-height:1.19;font-size:23px;text-wrap:pretty;hyphens:manual;-webkit-hyphens:manual;overflow-wrap:break-word}
  .sog-news .sog-x{font-size:17px;line-height:1.45;margin-top:7px;letter-spacing:-.006em}
  .sog-foot{min-height:46px;margin-top:2px}
  .sog-foot,.sog-foot button{font-size:15px}.sog-foot button{font-weight:600;min-height:46px}
  .sog-news{padding:20px 0 8px}
  .sog-news[data-place="lead"]{padding:0 0 14px}
  .sog-news[data-place="lead"] a{display:flex;flex-direction:column}
  /* Das Bild ist immer ganz zu sehen. Dahinter liegt es noch einmal weich, wie Licht auf dem Papier. */
  .sog-frame{order:-1;position:relative;display:block;margin:0 -6px 26px;aspect-ratio:var(--r,1.5);isolation:isolate}
  .sog-frame > img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 25%;border-radius:22px;display:block;filter:brightness(calc(1 - .4*var(--sog-dim,0)))}
  .sog-frame > img.sog-glow{z-index:-1;inset:14% 5% -7%;width:90%;height:93%;filter:blur(28px) saturate(1.5);opacity:.42;border-radius:40px}
  .sog-frame::after{content:'';position:absolute;inset:0;border-radius:22px;box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--sog-ink) 18%,transparent);pointer-events:none}
  html[data-sog-night="1"] .sog-frame[data-flat] > img:not(.sog-glow){filter:invert(.87) hue-rotate(180deg)}
  html[data-sog-night="1"] .sog-frame[data-flat] .sog-glow{opacity:.12}
  .sog-news[data-place="lead"] .sog-m{text-align:left;font-size:16px;margin-bottom:8px}
  .sog-news[data-place="lead"] .sog-t{text-align:left;font-size:clamp(34px,9.8vw,56px);line-height:1.07;letter-spacing:-.026em;text-wrap:pretty}
  .sog-news[data-place="lead"][data-long="true"] .sog-t{font-size:clamp(28px,8vw,44px);line-height:1.12;letter-spacing:-.02em}
  .sog-news[data-place="lead"] .sog-x{display:-webkit-box;-webkit-line-clamp:7;font-family:var(--read);font-size:19px;line-height:1.5;color:var(--sog-soft);margin-top:14px;letter-spacing:0}
  .sog-news[data-place="lead"] .sog-x::first-letter{float:none;font:inherit;padding:0;color:inherit}
  .sog-rubric{--tone:#0060c7;--tone-n:#5aa9ff;border:0;margin-top:52px}
  .sog-ui select.sog-desk{display:block;width:auto;max-width:100%;min-height:40px;margin:2px 0 -8px;padding:0 20px 0 0;border:0;border-radius:0;font-size:16px;font-weight:400;color:var(--sog-link);background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='m1.500 1.500 4.500 4.500 4.500-4.500' fill='none' stroke='%23808088' stroke-width='1.800' stroke-linecap='round'/%3E%3C/svg%3E") right center/11px no-repeat}
  .sog-chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 6px;justify-content:flex-start}
  .sog-ui .sog-chips button{min-height:46px;padding:0 17px;border-radius:23px;font-size:16px;font-weight:600;color:var(--sog-ink);box-shadow:inset 0 0 0 1.5px var(--sog-line)}
  .sog-ui .sog-chips button[data-guess="true"]{background:var(--sog-accent);color:var(--sog-on-accent);box-shadow:none}
  .sog-layer .sog-chips{justify-content:center;margin-bottom:24px}
  .sog-question{background:var(--sog-card);border-radius:24px;padding:22px 20px 10px;margin:0 -4px 30px}
  .sog-question strong{display:block;font-size:20px;font-weight:700;letter-spacing:-.015em;line-height:1.25}
  .sog-box .sog-question p{font-size:16px;margin:6px 0 0}.sog-question .sog-chips{margin-top:16px}
  .sog-ui button.sog-later{min-height:48px;padding:0;font-size:16px;color:var(--sog-soft)}
  .sog-toast{position:fixed;left:14px;right:14px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:2147483200;max-width:480px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:14px;padding:4px 8px 4px 20px;min-height:58px;border-radius:29px;background:var(--sog-ink);color:var(--sog-paper);font-size:16px;line-height:1.3}
  .sog-ui.sog-toast button{flex:none;min-height:48px;padding:0 14px;font-size:16px;font-weight:700}
  .sog-desks{margin:-4px 0 10px!important}
  .sog-rubric[data-r="Vermischtes"]{--tone:#5b5b66;--tone-n:#b4b4c0}.sog-rubric[data-r="Überraschungen"]{--tone:#8a6100;--tone-n:#f2c14e}
  .sog-box .sog-rubric h2{font-family:system-ui,-apple-system,'SF Pro Display','Helvetica Neue',sans-serif;font-size:28px;font-weight:700;letter-spacing:-.024em;line-height:1.1;border:0;padding:0 0 4px;margin:0;color:color-mix(in srgb,var(--tone) calc(100% - 55%*var(--sog-dim,0)),var(--sog-ink))}
  html[data-sog-night="1"] .sog-box .sog-rubric h2{color:color-mix(in srgb,var(--tone-n) calc(100% - 45%*var(--sog-dim,0)),var(--sog-paper))}
  .sog-news[data-place="main"]{padding-top:14px}
  .sog-news[data-place="main"] .sog-t{font-size:clamp(27px,7.6vw,38px);line-height:1.13;letter-spacing:-.021em}
  .sog-news[data-place="main"] .sog-x{font-size:18px}
  .sog-cols{display:block}
  .sog-news[data-place="col"],.sog-news[data-place="col"]:nth-child(even),.sog-news[data-place="col"]:nth-child(odd){display:block;border:0;border-top:.5px solid var(--sog-line);padding:18px 0 6px}
  .sog-news[data-place="col"] .sog-t{font-size:21px;line-height:1.22}
  .sog-news[data-place="col"] .sog-x{-webkit-line-clamp:2;font-size:17px}
  .sog-news[data-read="true"] .sog-frame{opacity:.55}

  /* Letzte Seite */
  .sog-room .sog-end{border:0;background:none;padding:0;margin:64px 0 0;text-align:center}
  .sog-end .sog-dawn{display:block;width:100%;height:auto;margin:0 0 24px;color:var(--sog-ink)}
  .sog-end .sog-dawn .sun{fill:#ff9500;filter:brightness(calc(1 - .35*var(--sog-dim,0)))}
  .sog-room .sog-end strong{font-family:var(--read);font-weight:700;font-size:clamp(38px,11vw,56px);line-height:1.04;letter-spacing:-.03em;margin:0 0 12px;text-wrap:balance}
  .sog-room .sog-end p{font-size:18px;margin:0 0 24px}
  .sog-room .sog-end button{border-color:transparent!important;margin:0 0 10px;text-align:center}

  /* Ein Beitrag */
  .sog-room[data-page="post"] h1{font-size:clamp(32px,9.2vw,50px);line-height:1.09;letter-spacing:-.025em;margin:6px 0 14px}
  .sog-by{margin:0 0 28px!important;font-size:16px!important}
  .sog-by a{font-weight:600;font-size:16px;color:var(--sog-link)}
  .sog-text,.sog-text *:not(code,pre,pre *){font-family:var(--read)}
  .sog-text,.sog-box .sog-text p,.sog-text li{font-size:20px;line-height:1.55;letter-spacing:-.003em}
  .sog-box .sog-text h3{font-size:25px;font-weight:700;line-height:1.2;letter-spacing:-.018em;margin:38px 0 12px}
  .sog-text blockquote{border-left:3px solid var(--sog-line);padding-left:18px;color:var(--sog-soft)}
  .sog-text blockquote p{color:inherit!important}
  .sog-text pre{border:0;border-radius:16px;padding:18px}
  .sog-media{border-radius:20px}
  .sog-box h3.sog-talk{font-size:28px;font-weight:700;letter-spacing:-.024em;line-height:1.12;margin:56px 0 6px}
  .sog-comment{padding:20px 0 6px;border-top:.5px solid var(--sog-line)}
  .sog-comment small{font-size:16px;font-weight:600;color:var(--sog-ink)}
  .sog-comment .sog-text,.sog-comment .sog-text *:not(code,pre,pre *){font-family:system-ui,-apple-system,'SF Pro Text','Helvetica Neue',sans-serif}
  .sog-comment .sog-text,.sog-box .sog-comment .sog-text p,.sog-comment .sog-text li{font-size:18px;line-height:1.45}
  .sog-comment .sog-comment{border-left:2px solid var(--sog-line);padding-left:16px;margin-top:10px}
  .sog-room[data-page="post"] .sog-comment + .sog-main{margin-top:26px}

  /* Daumen */
  .sog-thumbs{display:flex;flex:none!important;margin:0 2px}
  .sog-ui .sog-thumbs button{width:46px;min-height:46px;padding:0;display:flex;align-items:center;justify-content:center;color:var(--sog-soft)}
  .sog-thumbs svg,.sog-verdict svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.800;stroke-linecap:round;stroke-linejoin:round;transition:transform .3s cubic-bezier(.3,1.800,.5,1)}
  .sog-ui .sog-thumbs button[aria-pressed="true"]{color:var(--sog-link)}
  :is(.sog-thumbs,.sog-verdict) button[aria-pressed="true"] svg{fill:currentColor;fill-opacity:.22;transform:scale(1.12)}
  .sog-ask{margin:8px 0 26px}.sog-box .sog-ask p{margin:0 0 12px;font-size:19px;font-weight:600;color:var(--sog-ink)}
  .sog-verdict{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .sog-ui .sog-verdict button{min-height:58px;border-radius:29px;display:flex;align-items:center;justify-content:center;gap:9px;font-size:17px;font-weight:600;color:var(--sog-ink);box-shadow:inset 0 0 0 1.5px var(--sog-line)}
  .sog-ui .sog-verdict button[aria-pressed="true"]{background:var(--sog-ink);color:var(--sog-paper);box-shadow:none}
  .sog-row > small{flex:none;margin:0!important}
  :is(.sog-news,.sog-show)[data-mood="-1"] :is(.sog-t,.sog-x,.sog-len b){color:var(--sog-soft)!important}
  @media (prefers-reduced-motion:reduce){.sog-thumbs svg,.sog-verdict svg{transition:none}}
  .sog-foot{flex-wrap:nowrap}.sog-foot span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

  /* ── Fassung 3.4: gesetzt wie in einem großen Haus ── */
  .sog-mast{text-align:center;margin:0 0 28px;padding:0 0 13px;border-bottom:1px solid var(--sog-ink)}
  .sog-box .sog-mast h1{font-size:clamp(46px,14vw,88px);letter-spacing:-.042em;margin:4px 0 14px}
  .sog-mast div{font-size:15px;justify-content:space-between;border-top:1px solid var(--sog-line);padding-top:12px}
  .sog-badge{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;margin-right:9px;border-radius:50%;overflow:hidden;background:var(--sog-ink);color:var(--sog-paper);font-size:13px!important;font-weight:700;line-height:1;vertical-align:-6px}
  .sog-badge img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .sog-news .sog-m,.sog-news[data-place="lead"] .sog-m{display:block;font-size:15px;font-weight:500;color:var(--sog-ink);line-height:24px;margin:0 0 9px}
  .sog-news{padding:26px 0 10px}
  .sog-news .sog-t,.sog-news[data-place] .sog-t{font-weight:700;font-size:24px;line-height:1.180;letter-spacing:-.018em}
  .sog-news .sog-x,.sog-news[data-place="main"] .sog-x,.sog-news[data-place="col"] .sog-x{font-family:var(--read);font-size:18px;line-height:1.460;letter-spacing:-.004em;margin-top:9px}
  .sog-foot{gap:0;margin-top:6px}
  .sog-foot span:first-child{flex:1 1 auto;font-size:15px}
  .sog-foot .sog-save{margin-right:-13px}.sog-foot .sog-share{margin-right:-6px}
  .sog-ui .sog-thumbs button{width:42px}
  .sog-news[data-place="lead"]{padding:0 0 18px;border:0}
  .sog-news[data-place="lead"] .sog-t{font-size:clamp(37px,10.600vw,62px);line-height:1.040;letter-spacing:-.034em}
  .sog-news[data-place="lead"][data-long="true"] .sog-t{font-size:clamp(30px,8.500vw,48px);line-height:1.090;letter-spacing:-.026em}
  .sog-news[data-place="lead"] .sog-x{-webkit-line-clamp:5;font-size:20px;line-height:1.480;margin-top:15px}
  .sog-frame{margin:0 -22px 24px}
  .sog-frame > img,.sog-frame::after{border-radius:0}
  .sog-frame::after{box-shadow:none}
  .sog-frame > img.sog-glow{opacity:.26}
  .sog-rubric{margin-top:40px;border-top:1px solid var(--sog-ink)}
  .sog-box .sog-rubric h2{font-size:18px;font-weight:700;letter-spacing:-.012em;padding:13px 0 0}
  .sog-news[data-place="main"]{padding-top:18px}
  .sog-news[data-place="main"] a{display:flex;flex-direction:column}
  .sog-news[data-place="main"] .sog-frame{margin:0 0 20px}
  .sog-news[data-place="main"] .sog-frame > img:not(.sog-glow){border-radius:6px}
  .sog-news[data-place="main"] .sog-glow{display:none}
  .sog-news[data-place="main"] .sog-t{font-size:clamp(29px,8.200vw,42px);line-height:1.090;letter-spacing:-.027em}
  .sog-news[data-place="col"],.sog-news[data-place="col"]:nth-child(even),.sog-news[data-place="col"]:nth-child(odd){border-top:1px solid var(--sog-line);padding:22px 0 8px}
  .sog-news[data-place="col"] .sog-t{font-size:22px;line-height:1.190}
  .sog-news[data-place="col"] a[data-pic]{display:grid;grid-template-columns:minmax(0,1fr) 104px;column-gap:18px;align-items:start}
  .sog-news[data-place="col"] a[data-pic] > .sog-m{grid-column:1/-1}
  .sog-news[data-place="col"] a[data-pic] > .sog-t{grid-column:1}
  .sog-news[data-place="col"] a[data-pic] > .sog-x{grid-column:1/-1}
  .sog-thumb{grid-column:2;grid-row:2;width:104px;height:104px;object-fit:cover;border-radius:6px;background:var(--sog-card);filter:brightness(calc(1 - .4*var(--sog-dim,0)))}
  .sog-ui [data-place="col"] a[data-pic] .sog-t{min-height:104px}
  .sog-question{background:none;border-radius:0;border-top:1px solid var(--sog-line);padding:20px 0 4px;margin:4px 0 0}
  .sog-question strong{font-size:18px}.sog-box .sog-question p{margin-top:4px}
  .sog-question .sog-chips{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin:14px -22px 0;padding:2px 22px}
  .sog-question .sog-chips::-webkit-scrollbar{display:none}.sog-question .sog-chips button{flex:none}
  .sog-room[data-page="post"] h1{font-size:clamp(36px,10.200vw,56px);line-height:1.050;letter-spacing:-.034em;margin:4px 0 22px}
  .sog-by{display:flex;align-items:center;margin:0 0 20px!important;color:var(--sog-soft)}
  .sog-by .sog-badge{width:42px;height:42px;font-size:19px!important;margin-right:13px}
  .sog-by > span:last-child{display:block;line-height:1.350}.sog-by > span:last-child > span{display:block;font-size:15px}
  .sog-by a{color:var(--sog-ink)}
  .sog-tools{display:flex;align-items:center;border:solid var(--sog-line);border-width:1px 0;margin:0 0 28px;padding:3px 0}
  .sog-tools > span:first-child{flex:1;font-size:15px;color:var(--sog-soft)}.sog-tools .sog-save{margin-right:-11px}
  .sog-text,.sog-box .sog-text p,.sog-text li{font-size:21px;line-height:1.560}
  .sog-box .sog-text p{margin:0 0 1.100em}
  .sog-text blockquote,.sog-text blockquote p{font-size:23px!important;line-height:1.420!important;font-style:italic}
  .sog-text blockquote{border-left:2px solid var(--sog-ink);padding-left:22px;margin:30px 0}
  .sog-comment .sog-text blockquote,.sog-comment .sog-text blockquote p{font-size:17px!important}
  .sog-media{border-radius:6px}
  .sog-mark:empty{display:none}

  .sog-ui button.sog-save{position:relative;flex:none;width:46px;min-height:46px;padding:0;display:flex;align-items:center;justify-content:center;color:var(--sog-soft)}
  .sog-save svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.700;stroke-linejoin:round;transition:transform .3s cubic-bezier(.3,1.800,.5,1)}
  .sog-ui button.sog-save[aria-pressed="true"]{color:var(--sog-link);text-decoration:none}
  .sog-save[aria-pressed="true"] svg{fill:currentColor;transform:scale(1.080)}
  .sog-ui .sog-save .sog-vh{position:absolute;inset:0;opacity:0;overflow:hidden;font-size:9px;line-height:46px;white-space:nowrap}

  /* ── Fassung 4: Pharos ── */
  .sog-mast{padding:0;margin:0 0 26px;border:0}
  .sog-crest{display:block;width:min(74vw,300px);height:auto;margin:-10px auto 14px;color:var(--sog-ink)}
  .sog-plate-n,html[data-sog-night="1"] .sog-plate-t{display:none}html[data-sog-night="1"] .sog-plate-n{display:inline}
  .sog-motto{display:block;height:11px;width:auto;margin:0 auto 18px;color:var(--sog-ink)}
  .sog-word{display:block;width:100%;height:auto;color:var(--sog-ink)}
  .sog-box .sog-mast h1{margin:0 0 13px;line-height:1;letter-spacing:.02em}
  .sog-mast div{border:solid var(--sog-ink);border-width:1px 0;padding:10px 0;font-size:15px;color:var(--sog-ink);position:relative}
  .sog-mast div::before{content:'';position:absolute;left:0;right:0;top:-5px;height:2px;background:var(--sog-ink)}
  .sog-ui button.sog-issue{padding:22px 26px 24px;text-align:center}
  .sog-issue .sog-crest{width:min(58vw,226px);margin:0 auto 14px}
  .sog-issue .sog-name{margin:0 auto 24px;max-width:250px;letter-spacing:.02em}
  .sog-news .sog-x,.sog-news[data-place="col"] .sog-x,.sog-news[data-place="main"] .sog-x{-webkit-line-clamp:3;color:color-mix(in srgb,var(--sog-ink) 76%,var(--sog-paper))}
  .sog-news[data-place="lead"] .sog-x{-webkit-line-clamp:6;color:color-mix(in srgb,var(--sog-ink) 84%,var(--sog-paper))}
  .sog-news[data-place="lead"] .sog-t{font-weight:800}
  .sog-rubric{position:relative;margin-top:46px;border-top:1px solid var(--sog-ink)}
  .sog-rubric::before{content:'';position:absolute;left:0;top:-3px;width:100%;height:3px;background:color-mix(in srgb,var(--tone) calc(100% - 55%*var(--sog-dim,0)),var(--sog-ink))}
  html[data-sog-night="1"] .sog-rubric::before{background:color-mix(in srgb,var(--tone-n) calc(100% - 55%*var(--sog-dim,0)),var(--sog-paper))}
  .sog-box .sog-rubric h2{font-size:22px;font-weight:800;letter-spacing:-.022em;padding:15px 0 0}
  .sog-ui .sog-rubric :is(.sog-thumbs button,.sog-save)[aria-pressed="true"]{color:var(--tone)}
  html[data-sog-night="1"] .sog-ui .sog-rubric :is(.sog-thumbs button,.sog-save)[aria-pressed="true"]{color:var(--tone-n)}
  .sog-rubric .sog-badge{background:var(--tone);color:#fff}html[data-sog-night="1"] .sog-rubric .sog-badge{background:var(--tone-n);color:#000}
  .sog-frame > img,.sog-thumb{transition:opacity .7s ease,transform .9s cubic-bezier(.2,.8,.2,1),clip-path .9s cubic-bezier(.2,.8,.2,1)}
  .sog-frame{overflow:visible}
  .sog-frame[data-wait] > img:not(.sog-glow),.sog-thumb[data-wait]{opacity:0;transform:scale(.975)}.sog-frame[data-wait] > .sog-glow{opacity:0}
  .sog-in .sog-frame > img:not(.sog-glow){animation:none}
  .sog-room[data-page="post"] .sog-frame{margin:0 -22px 30px}
  .sog-by .sog-save{margin:0 -12px 0 auto}
  .sog-by > span:not(.sog-badge){display:block;line-height:1.350}.sog-by > span:not(.sog-badge) > span{display:block;font-size:15px;color:var(--sog-soft)}
  .sog-room[data-page="post"] .sog-ask{margin:44px 0 30px;padding:26px 0 0;border-top:1px solid var(--sog-ink)}
  .sog-ui button.sog-unfold{display:block;width:100%;text-align:left;padding:20px 48px 22px 0;margin:0 0 26px;border-block:1px solid var(--sog-line);position:relative}
  .sog-unfold span{display:block;font-size:21px;font-weight:700;letter-spacing:-.016em}.sog-unfold small{font-size:16px}
  .sog-unfold::after{content:'';position:absolute;right:8px;top:50%;width:11px;height:11px;border:solid var(--sog-ink);border-width:0 2px 2px 0;transform:translateY(-70%) rotate(45deg)}
  .sog-box h3.sog-talk{margin:10px 0 6px}
  .sog-talkbox{margin:0 0 26px}
  .sog-soon{opacity:.75}
  .sog-newdesk{margin-top:8px!important}
  .sog-news .sog-m,.sog-news[data-place="lead"] .sog-m{display:flex;align-items:center}
  .sog-room[data-page="post"] .sog-box > button:not(.sog-unfold){text-align:center}
  ::view-transition-group(sog-shot){animation-duration:.48s;animation-timing-function:cubic-bezier(.3,.9,.2,1)}
  ::view-transition-old(root),::view-transition-new(root){animation-duration:.28s}

  /* Deine Merkliste */
  .sog-strokes{display:flex;gap:5px;color:var(--sog-ink);margin:2px 0 11px}
  .sog-strokes i{flex:1;height:6px;border-radius:3px;background:currentColor;opacity:.17;transition:opacity .3s}
  .sog-strokes i[data-on]{opacity:1}
  .sog-box p.sog-count{font-size:16px;color:var(--sog-soft);margin:0 0 20px;text-align:left}
  [data-gone="true"] > a{opacity:.38}
  .sog-box p.sog-last{margin:22px 0 26px;border-top:1px solid var(--sog-line);padding-top:18px}
  .sog-ui button.sog-pile{display:flex;align-items:center;justify-content:space-between;gap:14px;width:100%;padding:21px 22px 22px;margin:0 0 10px;border-radius:26px;background:var(--sog-card);color:var(--sog-ink);text-align:left}
  .sog-pile b{display:block;font-size:19px;font-weight:600;letter-spacing:-.012em}.sog-pile small{display:block;font-size:17px;margin-top:2px;color:var(--sog-soft)}
  .sog-badges{display:flex;flex:none}.sog-ui .sog-badges .sog-badge{width:36px;height:36px;font-size:16px!important;margin:0 0 0 -9px;box-shadow:0 0 0 3px var(--sog-card)}

  .sog-fresh:empty{display:none}.sog-fresh .sog-main small{display:block;color:inherit;opacity:.85}
  .sog-circle{box-shadow:0 0 0 26px color-mix(in srgb,var(--sog-accent) 22%,transparent),0 0 0 56px color-mix(in srgb,var(--sog-accent) 10%,transparent);margin:74px auto 84px}
  @media (prefers-reduced-motion:no-preference){
    .sog-in .sog-box{animation:sog-in .55s cubic-bezier(.2,.8,.2,1)}
    @keyframes sog-in{from{opacity:0;transform:translateY(16px)}}
  }
  /* ── Einheitliche Bedienung, in allen Apps gleich ── */
  .sog-bar{left:12px;right:12px;bottom:calc(10px + env(safe-area-inset-bottom));padding:0 8px;border:0;border-radius:30px;overflow:hidden;max-width:480px;margin:0 auto;
    background:var(--sog-ink);color:var(--sog-paper);box-shadow:0 10px 30px rgba(0,0,0,.18);-webkit-backdrop-filter:none;backdrop-filter:none}
  :is(html[data-sog-night="1"],html[data-sog-dark]) .sog-bar{background:color-mix(in srgb,var(--sog-card) 88%,var(--sog-ink));color:var(--sog-ink)}
  .sog-bar::after{display:none}
  .sog-ui.sog-bar,.sog-ui.sog-bar *{font-family:system-ui,-apple-system,'SF Pro Text','Helvetica Neue',sans-serif;letter-spacing:0}
  .sog-ui.sog-bar button{min-height:60px;min-width:44px;padding:0 12px;font-size:16px;font-weight:600;color:inherit;background:none;white-space:nowrap}
  .sog-ui.sog-bar span{font-size:15px;color:inherit}
  .sog-ui.sog-bar .sog-goal{padding:14px 14px 0;font-size:16px;font-weight:600;color:inherit}
  .sog-ui.sog-bar button.sog-home{display:flex;align-items:center;justify-content:center;min-width:52px;padding:0}
  .sog-ui.sog-bar button[aria-label="Einstellungen"]{display:flex;align-items:center;justify-content:center;min-width:56px;padding:0}
  .sog-home svg{display:block;width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round;stroke-linecap:round}
  .sog-ui.sog-bar .sog-mark button.sog-save{width:46px;min-width:46px;color:inherit!important}
  .sog-ui.sog-bar[data-open="1"] .sog-mark button.sog-save{width:42px;min-width:42px}
  .sog-ui.sog-bar .sog-mark button.sog-save svg{width:25px;height:25px}
  .sog-room{padding-bottom:calc(120px + env(safe-area-inset-bottom))}
  .sog-ui button.sog-save svg{width:24px;height:24px;stroke-width:1.7}
  .sog-ui button.sog-ticket{display:grid;grid-template-columns:104px 1fr;width:100%;min-height:116px;padding:0;margin:0 0 10px;border:0;border-radius:22px;overflow:hidden;background:var(--sog-card);color:var(--sog-ink);text-align:left;transition:transform .15s}
  .sog-ticket:active{transform:scale(.985)}
  .sog-ticket .sog-art{display:flex;align-items:center;justify-content:center;background:var(--sog-accent);color:var(--sog-on-accent)}
  .sog-ticket .sog-art svg{width:44px;height:44px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round}
  .sog-ticket > span:last-child{align-self:center;min-width:0;padding:16px 20px;font-size:21px;font-weight:700;line-height:1.2;overflow-wrap:anywhere}
  .sog-ticket small{display:block;margin-top:5px;font-size:16px;font-weight:400;line-height:1.35;color:var(--sog-soft)}
  /* ── Bewegung: frisch, aber ruhig. Wer am iPhone „Bewegung reduzieren“ eingestellt hat, sieht nichts davon. ── */
  .sog-ui button.sog-save{position:relative}
  @media (prefers-reduced-motion:no-preference){
    .sog-ui button,.sog-ui a.sog-main,.sog-ui a.sog-alt,.sog-ui a.sog-go{transition:transform .18s cubic-bezier(.3,1.6,.5,1),background-color .2s,color .2s,opacity .3s}
    .sog-ui :is(button:not(.sog-ticket,.sog-issue,.sog-cover):not(:disabled),a.sog-main,a.sog-alt,a.sog-go):active{transform:scale(.95)}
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
    .sog-ticket .sog-art svg,.sog-ticket > svg{transition:transform .5s cubic-bezier(.2,1.4,.4,1)}
    .sog-ticket:active .sog-art svg{transform:scale(1.14) rotate(-7deg)}
    .sog-ticket:active > svg{transform:scale(1.06)}
    .sog-in .sog-box{animation:none}
    .sog-in .sog-box > *{animation:sog-in .55s cubic-bezier(.2,.8,.2,1) both}
    .sog-in .sog-box > :nth-child(2){animation-delay:.05s}.sog-in .sog-box > :nth-child(3){animation-delay:.1s}.sog-in .sog-box > :nth-child(4){animation-delay:.15s}
    .sog-in .sog-box > :nth-child(5){animation-delay:.2s}.sog-in .sog-box > :nth-child(6){animation-delay:.25s}.sog-in .sog-box > :nth-child(n+7){animation-delay:.3s}
    @supports (animation-timeline:view()){
      .sog-room :is(.sog-news,.sog-show,.sog-card,.sog-keep,.sog-hit){animation:sog-reveal linear both;animation-timeline:view();animation-range:entry 0% entry 35%}
      @keyframes sog-reveal{from{opacity:0;transform:translateY(24px) scale(.97)}}
    }
  }
  `;
  // Reddit könnte eingefügte Stile verbieten, dann greift der zweite Weg
  const styled = () => getComputedStyle(document.documentElement).getPropertyValue('--sog-ok').trim() === '1';
  function addStyle() {
    const text = CSS + LOOK_CSS + ':root{--sog-ok:1}';
    document.getElementById('sog-style')?.remove();
    document.documentElement.append(el('style', { id: 'sog-style' }, text));
    if (styled()) return;
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    } catch { /* nächster Weg */ }
    if (!styled() && typeof GM_addStyle === 'function') GM_addStyle(text);
  }

  // ───────────── Kompass: still mitlernen und das Profil mit den anderen Apps teilen ─────────────
  // Verbunden wird über einen Link aus dem Kompass (…#lighthouse=…). Ohne Verbindung wird nichts gesammelt und nichts verschickt.
  // Geschickt wird nur: Kennung, Titel, Quelle, Lesezeit, Daumen, Merkliste, Teilen und Suchbegriffe.
  const KOMPASS_APP = 'reddit';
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
      if (k === 'onclick') n.addEventListener('click', v);
      else if (k in n && k !== 'style') n[k] = v;
      else n.setAttribute(k, v);
    }
    n.append(...kids);
    return n;
  }

  // Vignette der letzten Seite: die Sonne kommt hoch, morgen gibt es die nächste Ausgabe. Als Strichgravur gezeichnet.
  function dawn() {
    const draw = (tag, props, ...kids) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); n.append(...kids); return n; };
    const rays = [...Array(37)].map((_, i) => { const a = Math.PI * (i / 36); const long = i % 2 ? 116 : 146; const at = (d) => `${(200 - Math.cos(a) * d).toFixed(1)} ${(160 - Math.sin(a) * d).toFixed(1)}`; return `M${at(66)}L${at(long)}`; }).join('');
    const sea = [...Array(9)].map((_, i) => { const y = 160 + i * i * 0.9 + i * 3; const l = 200 - i * 13; return `M${200 - l} ${y.toFixed(1)}H${200 + l}`; });
    return draw('svg', { viewBox: '0 0 400 262', class: 'sog-dawn', 'aria-hidden': 'true' }, draw('path', { d: rays, stroke: 'currentColor', 'stroke-width': 1.6, fill: 'none' }), draw('path', { class: 'sun', d: 'M146 160a54 54 0 0 1 108 0z' }),
      ...sea.map((d, i) => draw('path', { d, stroke: 'currentColor', 'stroke-width': (2.6 - i * 0.22).toFixed(2), fill: 'none' })));
  }

  // ───────────── Zeit zählen ─────────────
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => load('days', {})[dayKey()] || { watch: 0, browse: 0 };
  const mins = (s) => {
    const m = Math.round(s / 60);
    return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)} Std. ${m % 60} Min.`;
  };
  const shortMins = (s) => { const m = Math.round(s / 60); return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} Std.`; };

  function addTime(kind, sec) {
    const days = load('days', {});
    const d = days[dayKey()] || (days[dayKey()] = { watch: 0, browse: 0 });
    d[kind] += sec;
    for (const k of Object.keys(days).sort().slice(0, -14)) delete days[k];
    save('days', days);
    const run = load('run', { watch: 0, browse: 0 });
    run[kind] += sec;
    save('run', run);
  }
  // ───────────── Wofür die Zeit draufgeht: pro Kanal und Woche ─────────────
  function weekKey(offset = 0) {
    const d = new Date();
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * offset);
    return dayKey(d);
  }
  let pending = {};
  function logWatch(v, sec) {
    if (!v.channel) return;
    const k = norm(v.channel);
    pending[k] = pending[k] || { name: v.channel, sec: 0 };
    pending[k].sec += sec;
    if (Object.values(pending).reduce((a, x) => a + x.sec, 0) >= 15) flushStats();
  }
  function flushStats() {
    if (!Object.keys(pending).length) return;
    const all = load('stats', { since: dayKey(), ch: {} });
    const keep = weekKey(26);
    for (const [k, x] of Object.entries(pending)) {
      const c = all.ch[k] = all.ch[k] || { weeks: {} };
      c.name = x.name;
      c.last = Date.now();
      c.weeks[weekKey()] = Math.round((c.weeks[weekKey()] || 0) + x.sec);
      for (const w of Object.keys(c.weeks)) if (w < keep) delete c.weeks[w];
    }
    pending = {};
    save('stats', all);
  }
  for (const t of ['pagehide', 'visibilitychange']) window.addEventListener(t, () => { if (t === 'pagehide' || document.hidden) flushStats(); }, true);

  const resetRun = () => save('run', { watch: 0, browse: 0 });
  // Ein Besuch: seit wann, wie viele Videos, wie viele Pausen
  const visit = () => load('visit', null) || freshVisit();
  function freshVisit() {
    resetRun();
    const v = { start: Date.now(), videos: 0, pauses: 0 };
    save('visit', v);
    return v;
  }
  const hhmm = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

  // ───────────── Vollflächige Hinweise ─────────────
  let layer = null;
  let layerTimer = 0;
  function openLayer(...kids) {
    closeLayer();
    layer = el('div', { className: 'sog-ui sog-layer', role: 'dialog', 'aria-modal': 'true' }, el('div', { className: 'sog-box' }, ...kids));
    document.documentElement.append(layer);
  }
  function closeLayer() {
    clearInterval(layerTimer);
    layer?.remove();
    layer = null;
  }
  const btn = (text, onclick, main) => el('button', { type: 'button', className: main ? 'sog-main' : 'sog-alt', onclick }, ...[text].flat());
  const stopMedia = () => { for (const v of document.querySelectorAll('video,audio')) v.pause(); };
  // Eigene Seitenwechsel ohne Neuladen, so bleibt die Liste beim Zurückgehen stehen
  function go(path) {
    closeLayer();
    if (view.page === 'original') { location.assign(path); return; }
    if (room) scrolls.set(location.href, room.scrollTop);
    history.pushState(null, '', path);
    route();
  }
  const goHome = () => { doorView = 'door'; if (view.page === 'home') { closeLayer(); render(); } else go('/'); };
  const goSubs = () => go('/?ansicht=abos');
  function goOriginal(path = location.href) {
    const target = new URL(path, location.origin).href;
    try { sessionStorage.setItem(ORIG, target); } catch { /* egal */ }
    if (target === location.href) location.reload(); else location.assign(target);
  }
  function leave() {
    stopMedia();
    window.close();
    setTimeout(() => location.replace('about:blank'), 150);
  }

  // Immer derselbe Satz wird schnell unsichtbar, deshalb wechselt er
  const NUDGES = ['Steh kurz auf und streck dich.', 'Trink einen Schluck Wasser.', 'Schau aus dem Fenster, möglichst weit weg.',
    'Lass die Schultern fallen.', 'Was wolltest du heute eigentlich noch machen?', 'Bist du noch bei dem, was du wissen wolltest?'];
  function breathe(after) {
    stopMedia();
    resetRun();
    const t = today();
    const b = visit();
    let left = Math.min(60, cfg.breathSec + 5 * b.pauses);
    save('visit', { ...b, pauses: b.pauses + 1 });
    const next = btn(`Noch ${left} Sekunden`, () => {
      closeLayer();
      if (after) after();
    });
    next.disabled = true;
    openLayer(
      el('h2', {}, 'Atme tief ein. Und wieder aus.'),
      el('div', { className: 'sog-circle', 'aria-hidden': 'true' }),
      el('p', {}, `Es ist ${hhmm(Date.now())}. Du bist seit ${hhmm(b.start)} hier, heute insgesamt ${mins(t.watch + t.browse)}`),
      el('p', {}, NUDGES[(new Date().getDate() + b.pauses) % NUDGES.length]),
      btn('Reicht für heute', leave, true), next);
    layerTimer = setInterval(() => {
      left -= 1;
      if (left > 0) { next.textContent = `Noch ${left} Sekunden`; return; }
      clearInterval(layerTimer);
      next.disabled = false;
      next.textContent = 'Bewusst weiterlesen';
    }, 1000);
  }

  // ───────────── Daten von Reddit, mit deiner Anmeldung ─────────────
  const trail = []; // letzte Antworten, für die Fehlermeldung
  const note = (where, path, what) => { trail.push(`${where} ${path.split('?')[0].replace(/(\/r\/[^/]{12})[^/]+/, '$1…')}: ${what}`); if (trail.length > 6) trail.shift(); };
  async function api(path) {
    const url = path + (path.includes('?') ? '&' : '?') + 'raw_json=1';
    let missing = false;
    const fail = (e) => (missing ? Object.assign(new Error('404'), { gone: true }) : e);
    try {
      const x = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } });
      const type = x.headers.get('content-type') || '';
      if (!x.ok || !type.includes('json')) note('www', path, x.status + ' ' + type.split(';')[0]);
      if (x.status === 429) throw Object.assign(new Error('429'), { wait: true });
      if (x.ok) return await x.json();
      if (x.status === 404 && type.includes('json')) throw Object.assign(new Error('404'), { gone: true });
      if (x.status === 404) missing = true;
    } catch (e) { if (e.wait || e.gone) throw e; if (e.name !== 'SyntaxError') note('www', path, e.message); }
    if (typeof GM_xmlhttpRequest !== 'function') throw fail(new Error('gesperrt'));
    return new Promise((ok, no) => GM_xmlhttpRequest({ method: 'GET', url: 'https://api.reddit.com' + url.replace('.json', ''), timeout: 20000,
      onload: (x) => { try { if (x.status !== 200) note('api', path, x.status); if (x.status !== 200) throw new Error(String(x.status)); ok(JSON.parse(x.responseText)); } catch (e) { no(fail(e)); } }, onerror: () => { note('api', path, 'keine Verbindung'); no(fail(new Error('api'))); }, ontimeout: () => no(fail(new Error('api'))) }));
  }

  const norm = (s) => (s || '').trim().toLowerCase();
  const LABEL = { know: 'Wissen', fun: 'Unterhaltung' };
  const kindOf = (v) => load('channels', {})[norm(v.channel)]?.kind || null;
  const isRare = (v) => !!load('channels', {})[norm(v.channel)]?.rare;
  function patchChannel(name, patch) {
    const all = load('channels', {});
    all[norm(name)] = { ...all[norm(name)], name, ...patch };
    save('channels', all);
  }

  // ───────────── Pharos: Kupferstich und Schriftzug ─────────────
  // Der Leuchtturm von Alexandria, räumlich berechnet und nur mit Linien wechselnder Stärke gezeichnet, einmal für den Tag und einmal für die Nacht.
  // „Lux super undas“: Licht über den Wellen. Buchstabenformen nach der freien Schrift Cinzel (SIL Open Font License).
  const PLATE = {"t":"M1147 2044l4 0 3-2 11 0-14 0zM854 2039l35 3-1-1zM819 2033l6 0 23 5 0-1-13-3zM1443 2029l17 0 1 1 33 2-36-4zM955 2019l-30 1-1 1-26 0-17 3-15 0-1 1-16-1 47 1 44-5 15 0zM1612 2018l0 1 11 0 16 3 7 0-17-3zM1497 2015l36 3-20-3zM803 2007l1 1 56-1-13-2zM891 2005l1-1 16 0-17 0zM1001 2010l5 1 26-3 26 0 1-1 16 0 16-2 25 0 1 1 51 3 23 3 6 2 30 0 8 3 40-1-11 0-43-7-44 1-8-2-46-5-30 0-27 3-54 2zM1603 2002l2 1 27 0zM1306 1998l12 0 24 4 11-1-24-3zM1410 1997l26 0 29 4 74 0-58-1-1-1-16 0-36-4zM802 1994l37 0 2-1zM1304 1982l39 2 13 2 4 2 7 0 16-3 14 0-9 0-1-2zM1434 1985l7 1 35-1 1 1 101 1-46-1-1-1-19 0-1-1-22 0-1 1-1-1-12 0-9-3zM1237 1982l29-1 1 1 34 1-18-2zM726 1978l12 0 1 1 11-1-12 0-1-1zM889 1977l-9-1-1 1-43 0-1 1-12 0-1-1-52 0-4 1 41 1 1-1zM962 1971l19 0 18 2 77 0 6 1zM1274 1967l2 1 75-1 1 1 33 0 1 1 41-1 1 1 75 0 1 1 72-1 19 2 3-1 43 0 1 1 18 0 30 4 3 2 12-2 37-1-10 0-9-2-43 0-19-2-53 0-11-2-58 1-41-4-11 0-8 2-11-2-72 0-16 2-55 0-1-1zM905 1958l15 1 1 2 13 0 1-1 75 1-17 0-9-2-38 0-15-2zM610 1955l26 1 35 4 27 0 14 2 49 0 1 1 151-1-16-1-14-5-31 0-14 3-9 0-2 2-10 1-34 0-1-1-51 1-1-1-23 0-1-1-25 0-52-5zM512 1952l24 0-3-1-20 0zM1041 1961l109-2 8-1 16-5 35-1 1-1 4 1 44 0 1 1 171 0 1 1 20 0 18 2 12 0-7-1 8-1 21 3 44-1 8-2 32-1 1 1 24 0 12 2 28 1 9 2 39 2 1 1 42 0 2-1-21 0-3-2-14-3-42 0-34-4-36 1-10-2-14 0-17 2 1 1-1 1-7-1-59 1-12-3-20 0 4 0 1 1-1 1-89-1-16-2-31 0-17 2-1-1-42 0-14-3-23 0-1 1-12 0-5 2-16-2-20 0-1 1-20 1-5 2 1 2-1 2zM1462 1954l1-1 7 1-1 1zM1278 1938l34 0 1 1 19 0 15 2 43 0-29-3-23 0-1 1zM1246 1938l-144-1-15 3-19 0-1 1-16 0-1-1-24 1-1-1 2-1-42 1-1 1-61-2-1 1-24 1-1-1-33 0-9-2-66 0-22 3-44 3 15 0 1 1-14 2-13-2 7-1-15 1-17-4-57-1 31 1 12 3 2 4 32 0 1-1 47 1 1-1 42 0 11-3 22-1 1-1 76 0 6 2 29-1 1-1 14 0 1 1 2-1 32 0 25 3 6-2 26 0 2 1 42-5 31-1 1-1 39 0 16 2 4-1zM1761 1941l-28 0-19-3-37-1-1-1-12 0-1 1-42-1-5-2 3-1-2-2-10-2-16 0-28 3-93 0-1 1-30 2-1 2-16 0-4 2-22 1 4 1 40 0 20-4 31 0 1-1 2 1 33 0 7-2 17 0 1 1 31 0 45 6 71-1 8 2 23 0 1-1zM559 1919l26 1 1 1 49-1 30 5 13 0 1-1 93 1 10 4 71-2 1-1 21 0 7 2 20 0 1 1 34 0 10-3 18-1 14-3 21 0 1 1-1 1-4 0 7 2 30-1 1-1 35 0 1 1 65 0 20 2 28 0 5-2 0-1-8-1-56 1-1-2-9-1-50 2-11-2-41 0-3-2-9-1-21 0-1 1-10 0-4 2-6 0-6-3-39 1-32 6-16 0-17-2-11 0-1 1-22 0-1-1-113 1-1-1 1-1-49-2-1-1-14 0-1 1-27 0-1-1-20 0-1-1zM1781 1927l-31-1-21-3-26 0-11-2-51 0-52-8-22 0-1 1-3-1-29 0-18 3-11 0-1-1-1 1-16 0-25 4-60-1-8 2 1 1-1 1-38-1-46 4-3-2-70 1 23 0 1 1 19 0 1 1 24 0 1-1 73 1 15-3 54-2 1-1 23 0 1-1 1 1 27 0 1-1 1 1 28-3 50 0 1 1 21 0 1 1 31 1 1 1 22 0 16 2 36 0 20 3zM833 1908l-92 3 32 2 1-1 29 0-3-1 1-1 32-1zM683 1909l55 3-17-3-17 0-1-1zM618 1906l57 2-15 0-16-2zM1338 1906l8 1 58 0 3-1 8 2 17 0 1-1-2-2-9-1-28 0-13 2-7-2-27 0zM540 1904l29 1 11 2 19-1 0-1-32-1-1-1-25 0zM1330 1907l-13-2-1 1-44 2-2-2-8 0-1-1 1-1 4 0-6-2-15 0-14-2-31 0-1-1-70 2-5 2-10-1-80 1-1-1 4-2-56 0-10 2-5-1-37 1-8 1-2 2-9 2-10 0-22 3-15-1-1 1-38 1 40 2 14-2 49-1 1-1 39 0 1 1 7-1 88 0 44 5 1-1 45-1 1-1 82 1 1-1 13 0 28-3 18 1 13-2zM1433 1904l10 1 10-2 39 0-10-1-1-1 1-1 17 0 1 1-2 1 68-1 1 1 29 0 28 4 32 0 27 4 34 0-47-3-1-1-26 0-1-1 1-1-66-3-28-3-59 0-8 1-1 2-37 1zM616 1893l5 1 38-1zM989 1889l7 2 33-1zM1047 1889l36 0-1-1zM1488 1886l49 1 26 4 58 0 14 3 16 1 6 2 20 0 17-3 28 0 13-4 41 0-2 0-1-2-28 0-1 1-16 0-13 3-18-1 5 1-1 1-15 0-1-1-26 0-11-2-62 0-37-5-26 0-10 2zM1171 1889l-4 0-2-2-14 0-1-1 1-1 16 0-6-1-71 3 23 0 6 1 1 2 5 1 30 0 7-2zM1120 1887l1-1 15 0 1 1-1 1-15 0zM696 1893l56 0 1-1 60 1 1 1 12 0 1 3 20 3 56-7 22 0 6-2-3-1-32 1-17-2-18 0-1 1-14 0-2 2-12-2-21 0-1-1 1-1 38-1-5-3-31 0-1 1-24 0-1 1-25 1-18 4 4 0 1 1-1 1-29 0-1-1 1-1 22-1-26-1zM499 1889l56 1 1 1 16-1 27 3-15-1-1-1 1-1 6 0-3-2-14 0-1-1 1-1-4-1-29 1-3-2-15 0zM1347 1883l-6-1-10 2-10 0zM841 1882l-14-2-41 2zM1446 1881l-21-3-49-1-6 2-13 1-2 1 2 2-1 2-11 2-39 1-8 2-48-1-16-2-21 0-1 1-24 1 9 2 15 0 8 2 20-1 1 1 37 1 5 2 10 0 20-3 41-1 1-1 9 1 28-1 1 1 12-3 9 0-3-1 7-2-3-1 1-1 23-1zM1693 1877l38 1 10-2 12 0-14-2 3-1-28 0zM1727 1875l1-1 10 0 1 1-1 1-10 0zM954 1876l12 1 3 2 7 0 14 3 53 0 7-1 2-2 21 0 1-1 65 0 1 1 17 0 10 2 16 0 1-1 54 0 1 1 4-3 6 1 5-2 9-1 39 0 1-1 10 0 5-2 12 0-20 0-20 2-14 0-4-2-14 0-4 2-49-1-9 2-34 0-1-1-96 1-1-1-24 0-1-1-20 0-1-1-49 0zM1758 1875l39 0 1-1 32 0 1-1 23 0 1 1 53-1-109-1-11 2zM844 1876l32 0 3 2 9 1 29 0 1 1 6-1 3-2 7 0-20-1-4-2 1-1 17 0-40 1-12-2-23 1-3 3zM1011 1871l7 0-1-1zM810 1874l-31-1-1-1-46 0-24 3-20-5-20 2-138-1 116 1 1 1 17 0 11 4 27 0 20-3 24 0 16-2 14 0 13 3zM464 1871l42 1 12-2-44-2zM1233 1862l1 4 4 2 4-2-4-4zM502 1854l-2 1-3-1 3 3-8 6 5-2 5-5zM1811 1853l46 0 18 2 39-2-6-1-22 1-1-1-20 0-1-1-30 0-1 1zM491 1847l1 1-1 3-4 3 8 1-6-2 4-6zM415 1844l5 1 2-2zM1368 1842l13 7 13 2 2 2 6 0 2 3 4 0 1 1-1 1 4 2 9-1 5 5-1 1-9-1-2 2-9-1-4 1-3-1-1-3-3 0-3-2-3 1 1 4 8 0 11 3 12 6 14-3 1 2 17 1 12 3 8 0-2-1 14-3 13 0 6 2-2 1 31 0 1 1 32-2 1 1 28 0 1 1-2 1 32 0 1 1-1 1-3 0 8 1 5-2 34-1 1-1 12 0-2-1 1-1 9 0 0-1-31-1-1-1 1-1 11 0-64 1 5 0 1 1-1 1-24-1-1-1-56 0-1-1 2-1-10 0-1-1 9-1-6-1-12 0-7 2-12 0-1 1-32 1-1-1 1-1 23-1-5-2-22 1-1-1-2 1-20-9-3-3-5-1-4 2-10-3-6 0-11-6-14-1zM1427 1862l4-2 15 10-11 2-7-7zM1555 1840l2 4 9 5 5 1 10 10-2 1 7-1 3-2 12 1 20-2-7-3-7 1-4-3-2 0-2 4-7-5-7-8 3 4-4 1-5-5 1-1-1-1-2 1-2-1-1 2-7 1-7-5 1 1-1 1zM510 1837l0 4 8 5-1 4 7 14 18-1 2 2 14 0-5-1-5-6-3-1-7 0-3 3-10 1-6-8-1-8-7-4zM1887 1838l87-2 1-1 29 1-1-1-88 0-1 1-23 0zM543 1835l0 1 10 1 8 4 4 4 8-3 7 1 15-2 4 3 0 3 7 2-2 2-3 1-1-1-2 3 9 7-2 4 3-2-1-5 5-2 1-2 0-6-3-3-5-1-1-4-17-4-9 5-10-1-3 1-1 2-10-6zM481 1835l8 1 2 2-1 1 3 2-1 4 1-6-3-3zM485 1827l-1-2-6 3-1-2-1 2 7-1 1 2zM1355 1824l4 7 1-2 3 1-5-6zM843 1826l5-1 17 3 1 2 4 2 9 0 5 1 6 4 5 1 4-1 8 2 4 4 9 3 3 6 7 7 1 4 20 3 9 4 4 0-11-4-4 0-6-3-8-1-9-12-1-4-2-2-8-2-4-4-23-6-17-2-3-3-23-2-1-1 1-3zM356 1823l2-2-3 4 8 4 2 2 0 4 7-1 3 1 2 4 6 4-4-4 2-3-5-2-9 1-3-6-6-2zM898 1819l10 5 11 1 6 4 6 1 9 7 6 7 10-1 10 4 7 0 7 7-6 8 4 0 13 4 6 4-1 1-28 0 31 0-9-6-7-1-5-3 3-6 3-2-1-3-4-1-1-4-1 1-5-4-5 2-12-2-8 2-20-20-2-1-5 2-6-2-5 1-6-4zM808 1818l4 1 13 11 0 2 4 3-1 5 9-1 10 1 5 5 10 1 8 5-2 3 4 1 1 4 9 0 5 12 11 0-2-2-5 0-3-3 0-3 2-3 5-2-3 0-2-2-2 1-1-1-11 0-1-1 1-9-4-3-10 0-9-5-1 1-6-1-17 2-1-1 1-5-4-3-2-5-7-3-5-5zM523 1812l-2 4 4 1 1 9 11 1 1 1-1 2 2 2-1 4 2 0-1-2 1-2-2-3 1-3-5 0-7-3-2-2 1-3-1-2-3-1zM501 1809l4 0 2 2-6 7 0 3-5 5 6 2 10-1 1 2 1-2-10 1-8-2 6-6 0-2 4-3 2-6zM2027 1804l16 0 1 1 14-1zM868 1804l5 4 8 2 4 8 7 0-4-2 0-3-2-1-1 1-13-10zM521 1802l3 8-1-6zM456 1800l0 2 3 3 14 6 2 3 3 1 1 6-1 3 2-12-4-3 0-5-17 0zM1601 1800l11 7 1-3 3-1-8-5-2 0 2 1-1 2zM534 1795l4 2 0 3 4 0 1 3 15 4 5 8 3 2 6 0 3 3 1 6 3 2 23-2 1 3 2-2 4 0 2 4 8 1 14 7 5 6-2 3 3 2 0 4 2 2 3-1 3 1 5-4 9-1 4 7 3 0 6-3 7 0 3 3-2 2 3 4 3-11-9-3-9-7-9 0-1 3-4 0-5 5-5 1-4 3-4-7 1-6-6-5-2-4-10-3-2 1-6-2 1-3-2-2-12-3-6 0-6 6-8-1-2-2 0-8-2-2-1 1-10-5-3-3-2 1-5-3-11-2-1-3-5-1-1-4zM847 1793l1 2 9-1 5 5 3 1 0 3 2-2-1-1 1-1-8-5-10 1zM309 1788l10 1 43-1-16 0-1-1zM781 1786l15 6 8 9 4 0 9 4 2 3 4 1 6 7 1-1 6 1 2-2 6-1 1 1-2 3 2 0 1 2 1-1-3-2 2-4-5 0-4 2-7-2-3 1-12-11-9-2-5-3-1-3zM512 1779l7 8-1 9 1 3-1-2 2-4-1-1 1-6-5-7zM423 1778l0 2 7 7 10-1 3 3-2 3 0 4 4 5 0 3-2 2 2 5-1 1 1 3-1 7 5 1 10 12 2 4-1 4 3 2 0 4-2 4 5-3 3 4-1 5 3-4 0-3-1 1-1-1 1-4-6 3-2-1 2-2-1-4-3-2 2-3-1-5-3-2-1-5-4-5-8-3 1-20-3-2-2-4 4-5 8-5-4 2-11 0-7 2-1-3zM552 1772l0 4 7 4 1 3-2 4 1 4 11 4 4 0 3 3 9 3 2 2 6-4 5 1 5-1 3 3 1 4 12 1 5 2 11 8 2 4 6 6 6 3 6-1 23 5 8 0 5 4 4 0 6 8-1 7 3 0 2 2 0 4 4 2 6-2 7 0 1 1-1 5 2 3 9 0-4-4 2-3-1-2-12-1-7 3-4-2-2-6-5-1 2-3 0-4-3-3 0-2-2-2-5-1-3-4-17-1-11-7-6 4-8 0-4-3 0-5-10-5-3-6-5-1-2-2-7 0-1-6-2-3-10-3-8 2-7 4-5 0-5-2-2-3-4-2-13-3-1-5 2-5-3-3-2 0-3-3 1-2zM1444 1770l3 6 5 3-5-4zM1063 1769l4 0 2 3 24 2 9 4 5 5 0 2 3 1 6 6 9 1 8 7 13 4 5 5 10 3 14 8 6 1 2 2 10 0 8 9 1 4 5 4 8 1 4 3 4 0 7 3 4-1 8 2 8-1 9 4 5 0 7 3 9 1 5 4 8 3 6 9 2 0-10-11 3-2-1-5-6-1-2 2-1-1-5 1-8-3-8-7-6-1-12 1-8-7-1 3-6 2-5-5-2 0-2 3-3 1-11-2-4-6 2-4-2-5-4-4-8-4-11 0-1 2-5 0-5-5-7-2-13-8-8 0-5-2-8-7-10-2-3-6-5 0-1-1 1-6-3-5-6 0-3-2-13 0-13-4zM884 1759l8 3 6 0 7 2 11 0 2 2 0 3 6 3-1 4 1 3 8 3 4-4 3 3-2 3-2 0 2 1-1 2 15 1 3 2-2 3 4 0 9 5 1-1 2 5 11 3 7 4 6 0 7 6 6 0 6 4 10-1 6 5 12 4 1 3 5 5 14 4 5 5 2 4 0 5 10 4 6-1 2 2 5 0 6 5 0 2 3 0 6 7 3 2 3 0-5-4-3-5-11-7-3 0-6-3-6 1-2-2-5 0-3-4 1-8-2-3-18-4-4-3-1-5-2 0-1-2-8-1-8-6-4 1-7-1-3-3-6-1-3 1-7-6-6 0-4-3-7-2-2-4 6-2 1-2-1-3-4-1-4-5-7 1-6-2-3 2-4 0-1-2 4-3 4 1 2-5-4-4 1-1-4-1-8-6-5 1-3-3-12-5-7 2-13 1-7-3-5 1zM939 1781l3-3 4-1 5 2-2 4zM736 1756l5 3 8-1 8 3 4 7 6 5 3 7 3 3 6 2-7-6-1-5-9-6 0-3-5-6-4-2-11 2zM987 1754l3 0 9 4 6 7 1 3 6-3 10-1 3 3-1 2 2 5 6 9 9 1 7 4 3 0 5 4 5 0 2 2 8 0 11 6 3-2 4 3 2 5 11 2 7 6 1 4 5-1 26 9 7 0 9 7 6 3 8 1 15 9 12 12 13 6 12 8 7 1-8-2-6-5-14-7-16-15-35-20-7 1-6-4-7 0-10-2-3-2-6 0-2-4-3-2 0-2-6-2-1-2-7 1-3-11-7-6-10-1-3 1-2 4-11-2-3-3-11-4-8 0-5-3-4-8 1-1-3-8-10-1-5 3-3 0-7-8-6-3zM421 1756l-1-2-33 1 31 0zM561 1747l8 3-2 2 5 5-1 4 15 5 2 5 5 1 2 3 7 3 5 5 19 4 3 5 11 3 5 4 3-1 3 2 1 3 10 1 12 6 8 7 15 6 14 8 6 5 0 5 11 4 12 1 6 3 5 5 5 1 2 5 4 0 4 4-5 5 6 0-1-1 1-6-5-2-2-2 1-1-1-2-5-1-4-4-3 0-4-3-6-2-10 0-5-3-5-1-1-6-23-14-13-5-4-5-5-3-2-4-5 1-3-2-6 1-6-6-5 0-3-3-12-3-3-5-18-4-3-5-10-6-3 0-1-1 1-2-2 2-1-1 1-1-3-3-14-4-2-2 1-3-4-5 2-3-8-1-1-1 1-1zM871 1744l2 1 2 5 5 1 1 3 4 2zM595 1741l0 3 4 2 3-1 3 2 1 5-2 3 20 6 5 5 1 5 12 1 3 3 6 0 2 3 8-1 6 3 2 3 21 13 7 0 4 2 3 4 7-4 1 1-2 6 2 1 8 0 13-3 3 2 1 4-5 5 9 3 4 6 4 3 8 0 2 3 3 0 3 3 4-3 1 2 5-1 13 3 12 9-1 1 1 3 6 0 3 3 0 3 3 5-1 2 2 2 8 1-2 5 6 1 4 4 16 0-7-1-7 1-2-3 3-2-10 1-2-3 3-4-7 0-4-3 1-5-4-4 0-4-4-6-6-1 1-6-3-4-14-2-1 2-7 1-5-2-3 1-4-2-2 2-5-3-5 0-4-3-1-4-6-4 1-2-1-3 4-3-9-4-12 1-5 3-6-3 2-6-1-2-3 0-4 5-2-3-4-2-12 0-11-7 3-3-3 1-10-6-2-5-1 2-2 0-6-3-5 1-11-4-8 0-2-7-2 0-9-8-13-1-1-1 2-5-2-1-1-4-3-2-1 1 3 1-5 1zM895 1735l-1 7 1 3 5 0 3 2 8 1 2 2 27 6 9 4 4 0 1 2 5-3 15 3 9 6 13 14 9 3 9 10 8 1 4 5 6 0 3 5 6 0 4 3 11 2 8 6 0 3 5 3 13 0 2 3 5 2 4 5 1 6-1 2 3 0 7 5 4 1 8 8 17 1 9-2 8 0 3 1 3 4 5 2 2 4 3 2 0 2 1-1 3 1 2 2-1 3 3 0-1-6 6-7-4-4-4-1-3-4-5-2-5 1-6-1-10 1-8 4-2-2-4 0-2 2-9-1-8-8-4 0-9-6-1-7-2-4-5-4-1-3-12-1-4-3 0-5-3-3-12 1-10-2-2-3-6 0-3-5-7 0-4-5-7-1-8-9-10-3-11-12 0-2-4-5-9-4-1 1-5-2-7-1-13 1-8-5-4 0-13-5-8 1-6-4-14-1-1-1zM884 1733l5 1 6-3 6 0-6 0-3 2-6-2zM632 1731l1 7 6 1 2 3 5 2 2 2-1 2 5 2 2 3 2 0 3-3 3 0 4 6 5 0 3 3 9 0 4 2 4 4 0 2 5 4 7-1 5 1 2 2 13 0 4 3 4 0 1 1-1 2 2 0 1 3 4 0 2 4 9 4 4 5 6 1 7 5 5 1 2 4-1 3 1 2 5 2 10-1 6 3 8 1-7-1-6-3-9 1-3-3-2 0-2-3 0-5-2-2 1-2-14-2-4-2-3-5-4-1-3-4-4-2-3-6 1-2-1-3-2 1-6-1-3-3-8-1-4-2-2 3-5 0-3 2-9 0-4-4-1-3-5-4-9 0-4-2-4-9-3-2-4 1-3-2-7 0 3 2-2 2-4-3 1-1-5-2-2-3-7-1-3-6 6-5zM1042 1728l2 2 13 1 5 6 5 3 3 0 5 6-2 10 0-4 4-5-3-6-5-1-1-2-4-1-4-5-4-1-2-4 3-1-11 1 3 1-1 2-3 0zM542 1703l3 0 2 2-4 1-1 2 3-2 3 3 5 1-3-2 1-3-2 0-1-2zM1818 1696l0-2-8 1zM1939 1693l0-2-7 1zM2179 1687l0-2-7 1zM1061 1646l7-1-7 0zM1122 1587l5 1 4-1zM1082 1585l0 1 5 1 1-1 11 0zM966 1584l27 0-19 0-1-1zM1619 1456l6 0 4-2 18 0 9 2 29 0 1-1 22 0 1-1 87 1 1 1 83 0 8-2 32 0 18 2 22 0-33-2-1-1-62 0-15 2-24 0-20-2-101 0-1 1-15 0-17 2-26-3-19 0zM442 1456l-8-4-14 0-8 2-20 0-1 1-85-1-9 2-20 0 22 0 1-1zM1709 1405l-22 5-15 0-26 3 8 0 18-3 15 0zM1727 1402l9 3 12 8 14 4 9 1 54 0 1 1 80 2 1 1 118 0 1-1 34 0 27-3 137-1-165-1-1 1-173 1-1-1-31 0-1-1-81 0-19-3-18-10zM1767 1387l4 3-3 5 1 4 11 3 67-1 1 1 14 0 28 3 94 1 1-1 23 0 16-2 42 0 1-1 152-1-158-1-1-1-35 0-17 2-133 0-28-3-31 0-1 1-25 1-12-2-3-3 2-6-3-2zM1836 1371l14 6 11 2 44 3 26 6 24 1 1 1 50 0 1-1 21 0 1-1 71-1 1-1 154-1-155-1-1-1-115 2-40-5-77-2-12-2-18-6zM1815 1353l1 1 41 0 1 1 36 1 57 11 31 2 41 5 32 0 1-1 57-2 1-1 142-1-39 0-1-1-174 1-12-2-38-2-14-3-53-7-43-1-1-1zM281 1345l-4 1-5 4-7 2-48-1 26 0 19 2 10-2zM1805 1338l78 0 1 1 45 1 50 5 37 9 17 2 16 0 1 1 40 0 1-1 35-1 1-1 40 0 17 2 21-1 1-1 29 1-60-1-1-1-24 0-1-1-61 1-1 1-39-1-27-3-41-8-56-6-117 1zM333 1326l-25 1-12 2zM1810 1325l1-1 22 0 1-1 129 0 25 5 19 8 24 4 49 1 1-1 35 0 1-1 15 0 1 1 53 0 1-1-152-2-22-3-28-11-16-3-111 1-1 1-16 0zM244 1316l-21 2-1 2 13 0 7-2zM268 1315l3 1 15-4-11 0-6 1zM1789 1308l1 1 2-1 62 1 1-1 34-1 1-1 62 1 31 5 31 11 19 2 88-1 9-3 21-1 1-1 32 1 11 3 6 0-10-1-9-3-11 0-12-2-33 2-11 3-92-1-13-2-32-10-26-4-69 0-27 3-24 0-1-1zM406 1289l-20 3-49 1 11 1 18-2 24 0zM1775 1291l108-1 26 4 39 2 38 8 35 5 52 0 1-1 30 1 6-1 15-6 19 0 1-1 30 0 17 6 25-1-1-1-9 2-12 0-17-6-14-1-7-2-38 2-13 5-7 1-77-1-10-2-22-1-43-7-34-1-43-6-31 0-1 1zM1723 1273l14 2 96-1 27 3 26 5 53 3 37 6 27 1 1 1 88-1 24-7 4-2 3-5 4-3 14-1 41 9 14 8 9 0-10-1-18-9-33-7-17 0-5 2-6 6-4 2-21 5-32 1-1-1-69 0-48-5-38-1-68-10-44 0-1 1-19 0-1 1-29 0zM420 1273l-15 4-11 0-13 2-11 0-5-2-1 1 8 2 32-2 16-4zM1605 1259l14 2 24-3-14 2-19 0-5-2zM1703 1257l42 7 69-2 23 3 47 9 45 1 1 1 148 1 15-3 11-5 19-5 34 1 40 11 21-3 41 0 3-1-44 0-8 2-19 0-25-8-12-2-36 0-36 9-70-1-1-1-31 1-1 1-86 0-32-4-39-7-35-1-16 2-29 0zM324 1247l-20 2-11 4-15 3-10-1-11-6-6-1 14 7 16 1 25-7zM1679 1242l23 1 19 6 15 3 80 2 44 7 97-1 1-1 100 0 12 2 19 0 25-5 17 0 1-1 24 0 27 5 8 0 13-3 47 0-1-1-50 0-7 2-16 0-7-2-19-2-41 1-10 2-26 0-24-3-164 1-1 1-34 1-30-4-41-1-1-1-38 0-15-2-20-6zM1618 1242l3 1 32-1-22 0-1 1zM344 1228l-18 7-27 4-10 0-25-4-18 0-16 2-17 0-22 3-36 0 23 1 1-1 15 0 19-3 17 0 16-2 15 0 29 5 7 0 32-5 10-5 5-1zM1665 1226l0 1 21 6 38 1 12 5 14 3 35 0 1 1 19 0 14 2 33 0 18-2 52 0 1-1 148 0 15 2 67 0 28-3 49-1-120 2-39-4-149 0-1 1-83 0-15 2-18 0-1-1-20 0-1-1-33 0-19-6-45-1zM351 1214l-4 0-14 6-15 4-113 1 109 0 14-3 19-8zM1637 1210l32 3 25 7 37-1 60 10 27 0 15-2 79 0 1-1 206 1 19-2 122-1-169-1-1-1-244 0-1 1-45 2-52-8-10 0-1-1-50 1-15-4zM1619 1197l11 0 31 5 19 0 1 1 41-2 20 3 14 0 27 6 35 2 1 1 26 0 1-1 34-1 1-1 238 0 1-1 99-1-143-1-1-1-183 0-1 1-23 0-1 1-21 1-1-1-30-1-1-1-35-1-14-3-27-1-6-2-21 0-14 2-36 0-29-4zM371 1197l-9 5-13 2-20 6-27-3-30 0-1 1-31 0-1 1-53 2 109-1 14 2 15 0 6-1 15-6 18-3zM370 1179l-14 11-13 4-17-2-23 0-1-1-110 1-3 1 55-1 1 1 73 1 1 1 21 1 15-4zM364 1162l-4 2-6 7-18 6-23 0-25-3-19 0-1 1-94 0-24 3 9-1 116 0 1 1 60 2 8-4 11-3 3-2 2-5zM362 1146l-22 6-19 9-16 0-19-3-40 0-1 1-74 0-29 3 37-2 1 1 87 0 1 1 25 0 11 2 17 0 9-3 6-6 6-3zM346 1133l-20 4-19 8-15 0-22-3-94 1-1 1-32 0-3 1 5-1 120 1 28 3 14 0 7-2 13-8zM319 1119l-4 0-17 9-10 2-42-1-1-1-37 0 86 3zM1605 1114l34 6 23 6 45 7 21 0 1-1 58 1 10-1 13-4 21 1 14 3 23 0 16-2 173 0 1-1 73 0 1-1 85 0-125-1-1-1-71 1-1-1-37 0-1-1-81 0-1 1-32 1-1 1-23 0-14-2-23 0-8 2-103 0-28-3-26-6zM269 1107l-7 2-19 1-12 3-14 1 17 0 8-2 7 0zM1526 1097l3 1 59 0 23 5 39 6 21 6 20 1 1 1 37-1 1-1 67 1 1-1 21 0 1-1 58 2 12-2 152 1 17-2 153-1-7-1-98 0-1-1-83 1-1-1-35 0-1-1-95 0-19 3-37 0-1-1-70 1-12-2-74 2-34-6-30-3-26-5zM1508 1082l33 2 11 2 49 1 24 3 31 7 25 3 16 0 1 1 89-1 12-2 17 0 10 2 51 0 12-2 317-2 0-1-213-1-1-1-97 0-29 3-37 0-11-3-13 0-20 3-84 0-17-2-24 0-29-5-42-3-1-1-32 1-1-1zM1531 1065l7 1 7 5 6 2 66-2 9 2 23 1 15 4 40-1 15 5 20 2 37-1 20-4 31 1 11 4 32 0 12-2 321-2 0-1-68 0-1-1-139 0-1-1-111 0-1 1-21 0-9 2-8 0-15-7-12-1-6-2-4 0-17 7-18 1-10-2-11-5-14 0-1-1-35 1-21 4-11 0-19-3-27 0-1-1-32 0-1 1-27 1-9-1-11-6zM148 1049l4 1 24 0 2-1-3 1zM1548 1049l21 7 18 3 41-1 20-5 44 1 1-1 20 0 19-2 29 0 7-2 23 0 7 2 17 0 15 3 8 4 8 8 4 2 31-1 1-1 271-1 1-1 81 0 4-1-195-1-1-1-162 0-26 3-6-2-9-7-8-3-24-4-19 0-1-1-27 1-1 1-27 0-10 2-73 0-24 6-50 0zM1526 1033l27 1 11 7 8 2 11 0 18-4 26 2 4-1 9-7-3 0-6 5-5 2-27-1-14 3-14 0-14-7-9-2zM1791 1032l11 0 19 5 34 15 26-1 1-1 269-1 1-1 99 0 9-1-180-1-1-1-190 0-1 1-31 2-15-4-15-7-19-5zM425 1032l-17 2-16 0-1 1-12 0-1-1-57 1 29 0 1-1 41 1 1-1 15 0zM271 1028l-9 0-10 2-24 0-10-2-11 0-19 5-9 1-21-1-12-2-21 0 26 1 12 2 21 0 23-6 10 0 22 3zM359 1021l-22 4-9 0 9 0zM1814 1016l11 3 14 14 11 3 22 0 8-2 41 0 1-1 223 0 1-1 120-1-169-1-1-1-215 0-7 2-23 1-6-1-6-3-7-7-13-5zM1655 1016l-2 1-19 0-16 3-16 0-22 7-8-1-24-7-31 2-12-3-24-1 21 1 14 4 11 0 11-3 8 0 14 3 10 4 16 1 14-6zM445 1016l-10 3-24 4-29-3 20 3 13 0zM450 1002l-37 10-39-2-31 5-24 1-1 1-89 0 103 0 43-7 20 1 1 1 22 0 16-6zM1655 1001l-16 2-21 6-91-3-26-4-47 2 38-2 1 1 14 0 23 4 26 0 13 2 34-1 13 2 25-7zM1816 1000l8 2 25 15 8 3 17 0 23-3 229 0 1-1 122-1-158-1-1-1-47 0-1 1-12 0-1-1-135 0-13 2-25 1-10-3-18-10zM1807 986l10 2 27 14 7 2 20-1 1-1 23 0 1-1 14 0 1 1 96-1 19 2 29 0 14-2 197-2-148-1-1-1-94 2-18-2-81 0-1 1-43-1-1 1-14 0-17 2-11-3-19-9zM1575 986l11 1 18 5 19 0 32-4-15 2-33 1-18-4zM502 984l-43 1-12 3-18 8-14 3-50 0-19 2-43 0-1-1-92 1-12-2-21 0 11 0 25 3 77-1 1 1 25 0 1 1 36 0 21-3 39 1 13-3 35-12 20-1 1-1zM452 976l-18 6-13 2-31 0-19-4-10 0-28 4-59-1-1-1-9 1-43 0-1-1-79 1 79 1 18 2 39-1 1 1 47 1 20-2 14-3 11 0 23 5 22 0 16-3zM1558 971l30 1 16 3 11 4 14 0 8-2 41 0 26-6 21 0 15-2 10 0 1 1 40-1 15 4 23 10 19 5 33-1 1-1 32 1 16-2 65 1 1 1 20 0 1 1 38 0 1-1 50 0 1-1 58-1 1-1 125-1-363-1-1 1-83 1-12-2-16-5-8-4-15-4-19 0-1 1-37-1-17 2-17 0-24 6-44-1-8 2-8 0-26-6zM577 961l-42 0-11 2-35 0-46 5-15 0-15-3-17 0-1-1-22 0-22 4-27 0-13-2-161 1 131 1 1 1 24 0 1 1 28 1 33-5 20 0 6 2 18 0 14 3 12 0 25-5 28-3zM1841 962l0 4 7 4 5 1 122 0 1 1 10 0 7-2 14 0 8 2 50 0 1-1 36 0 1-1 29 1 1-1 21 0 1-1 92 0-222-2-3-1-5-5-8 0-24 6-111 1-1-1-13 0-8-2-5-4 0-5-3-3-2 1 2 4zM1905 937l6 2 8 6 9 4 5 1 20-1 10 3 19-6 6 0 10 3 49-1 14-2 10 6 18 3 152-2-147-1-17-4-9-5-7-2-17 3-13 0-12 2-15 0-15-3-13 1-10 3-30-1-13-3-13-6zM1904 919l14 2 17 9 20 4 33-2 1-1 23 0 14-7 7 0 11 3 19-2 27 11 16 3 63-1 17-4 24 0 1 1 33 0 3-1-25 0-1-1-34-2-17 5-14 0-7-2-44 1-8-3-5-7-12 0-10-5-18 1-12-3-18 1-15 7-14 3-38 3-18-3-16-8zM2263 908l14 8 21 3 3-1-19-2-15-8zM1891 903l26 2 14 6 10 7 7 2 32-1 12-5 14-10 10 0 1 1 141-1 9 3 70-3-69 1-8-2-98-1-10 2-31 1-7-2-9 0-16 9-7 2-20 0-7 2-9 0-20-10-7-2zM2039 891l22 1 11-2 25 0-26 0-13 2-12-2zM1890 887l5 1 52 0 5-1 5 1 7 8 7 3 11 0 8-7 8-4 6-1 11 1-19-1-14 7-10 1-4-2-6-6-17 0-1 1zM2000 855l7 1 32-1-8 1zM1829 855l6 1 21-1zM1983 839l20 3 44-3-22 1-1 1-25 0-8-2zM1804 839l26 3 26-3 29 0-42 0-1 1zM1973 823l10 0 23 3 30-2-36 1-1-1zM1514 694l9 1 5 2 13 0 17 3 9 4 10 2 14 7 39 1 1 1 159 0 1-1 5 1 113 0 20-3 101 0 10 2 149-2-105-1-1-1-37 1-19-3-56 0-1-1-45 0-16 2-128-1-1 1-177 1-13-2-25-10-36-4zM1441 698l6 1 18-4 10 0 7 3 5 0 7-3 10-1-13 0-1 1-25-1zM1519 680l18 0 1-1 34 1 17 4 9 9 4 2 19 2 33 1 1 1 198 0 17-2 51 0 1-1 167 1 1-1 126-1-159-1-27-3-132 0-1 1-24-1-1 1-20 0-1 1-232-1-9-2-10-8-12-4-37-1-19 3zM1361 662l-11 2-6 3-3 5 5-5 6-3zM1532 668l7 0 19-5 50 1 7 3 19 14 16 2 132 0 1-1 53 1 20-2 45 0 1-1 235 1 1-1 112-1-2-1-5 1-136-1-1-1-58-1-1-1-148 0-14 2-59 0-1 1-4-1-171 0-40-16-49 0-10 2-9 4zM1550 653l35-3 17-3 16 0 10 10 4 2 14 2 16 5 13 0 1 1 204-1 9-2 49 0 1-1 130 0 1 1 79-1-55 0-1-1-27 0-16-2-112 0-1-1-42 0-16 2-71 0-1 1-139-1-10-2-10-5-9-2-12-6-5-1-12 0-23 4zM1290 632l-6 0-9 3-6 8-7 4 12-3 8-10zM1541 643l2 1 18-5 37-7 28-2 39 8 20 10 30 1 1 1 138 0 1-1 37 0 13-2 138 0 1-1 54 1 1 1 41-1-37 0-1-1-35-1-1-1-96 0-1-1-70 0-11 2-46 0-1 1-95 0-17-2-15-6-8-1-15 1-57-8-24 0-18 2-23 5-11 1zM1671 614l23 4 13 6 18 1 16 5 16 3 32-1 20 2 51 0 1-1 24 0 16-2 167 0 1-1 33 0 17 2 16 0 1-1 34-2-56 1-12-2-83 0-1-1-128 0-25 3-115-1-18-4-22-2-11-5-14-3zM1589 604l-3-1-38 6-23 0 28 0zM1700 599l0 1 13 4 18 10 15 3 60-1 18 2 1-1 50 0 1-1 239-1 1-1 75 0 1-1 17 1 0-1-127-1-1-1-230 0-29 3-82 0-9-2-18-9zM1704 584l4 3 20 3 10 8 11 3 64 0 1-1 31 0 1-1 27 0 1 1 337-1-47-1-1-1-41 1-1-1-31-1-1-1-96 0-1-1-174 1-31 3-41 0-7-2-10-7-15-1zM1332 582l11 0 1 1 29-1zM168 582l134 0 1 1 93 0 1 1 67 0 1-1 239 1 1-1 31 0 1-1 92 2 19-2 37 0 18 2 26 0 1-1 48-2-45-2-1-1-40 1-1 1-38 0-16-2-34 0-1 1-25 0-1 1-33 0-1-1-25 0-1-1-83 0-1 1-232-1-1 1-90 0-1 1-70 0-1 1zM1713 568l8 2 18 0 4 2 8 9 11 4 29 0 1-1 23 0 1-1 27 0 1 1 229-1 14 2 124-1-2-1-36 0-1-1-87 0-17-3-88 0-1-1-140 0-1 1-31 0-23 3-22 0-9-3-5-5-7-4-7-1-12 1zM1391 569l81-2 8 2 25 1 22 4 26 0 1-1 38-1 1-1 46 1-53-1-1 1-19 0-1 1-41 0-15-3-28-1-8-2-43 0-1 1zM1249 567l-7 0-8 2zM1313 566l37 5 22 0-18-1-23-4zM1006 565l17 2 23 0 9-2-6-2-24 0zM193 565l216 2 1 1 97 0 1-1 228 1 1-1 26 0 1-1 87 2 1-1 37-1 1-1 44 3 1-1 27 0 1-1 21-1-17-2-16 0-1-1-19 0-19 2-35 0-14-2-33 0-1 1-20 0-1 1-33 0-1-1-21 0-1-1-77 0-1 1-275-1-1 1zM1301 555l11 2 7-1 37 1-24-1-1-1-11 0-1 1-17 0zM1243 554l-8-1-9 1 0 1zM1369 557l51 2 1 1 65-1 16 3 19-1 12 3 20 0 22-3 70 1 20-3 23-6 24-1 10 3 18 1 22 9 8 0 13 4 112-1 1-1 128 0 1-1 93 1 1-1 15 0-38 0-1-1-36 0-1-1-75 0-1-1-82 0-1-1-80 0-14 3-20 1-10-3-13 0-25-8-16-1-6-2-20 0-14 2-22 6-18 2-34-1-1-1-70 2-7-2-17 0-1 1-9 0-10-2-55 1-1-1-30-1-1-1zM1260 551l1 1 19 0 1 1-4-2zM1023 549l15 2 13 0 10-2-6-2-17 0zM206 549l119 1 1 1 101 0 1 1 122 0 1-1 84 0 1-1 77 1 1 1 122-2 18 2 19 0 1-1 17 0 14-2 16 0 11 2 43 0 19-2-30-3-45 2-1 1-29-3-31 0-19 2-32 0-18-2-72 0-1 1-333-1-1 1zM1355 548l53 0 1 1 18 0 14 2 46 0 1-1 39 1 1-1 20 0 20-2 87 1 45-10 12-1 31 8 25 0 16 7 6 1 16-2 89 0 1-1 75 0 1 1 92 0 13-2 56 1-26-1-1-1-95 1-13-2-32 0-1-1-25 0-1-1-136 0-15 3-9 0-15-5-20 1-28-7-14 0-28 7-19 3-55 0-1-1-29 0-19 2-92 0-1-1-27 0-1-1zM1286 538l25 8 10 1 16-1-21-1zM1038 533l26 1 3-2zM939 533l17 2 31 0 17-2-10-2-37 0zM1214 531l13-1-13 0zM227 533l111 1 1 1 109 0 1 1 145 0 1-1 68 0 1-1 135 2 1-1 24 0 1-1 88 1 11-2 11 0-21-3-26 0-16 2-36 0-12-2-64 0-1 1-333-1-1 1-99 0-1 1zM1276 527l23 1 24 6-25-7zM1340 535l49 2 1 1 67 0 1-1 36 0 1-1 76 1 1-1 29 0 1-1 58 2 46-11 15 0 17 6 14 0 25 6 16-2 114 0 1-1 52 0 1 1 26 0 1-1 9 1 34 0 1-1 90 1 1-1 15 0-28 0-14-2-41 1-17-2-35 1-12-2-19 1-1-1-33 0-1-1-32 0-13 2-30-1-1-1-69 0-13 3-15 0-14-3-13 0-16-5-25 2-28 7-96 0-1-1-22 0-1-1-122 0-1 1-61 0-1 1zM1265 516l10 2 23 0-15-2zM1053 517l4 1 16-1-1-1zM967 517l12 2 19 0 18-2-8-2-26 0zM1323 519l21 1 1 1 21 0 1 1 44-1 1-1 20 0 1-1 30 0 1-1 118 0 12 2 82 1 19-4 18-2 47 7 19 0 15-2 59 0 1 1 24 1 1-1 15 0 16-2 106 0 1-1 118 1-24-1-1-1-130-1-1-1-45 0-1-1-29 0-15 2-30 0-9-2-53 0-28 3-27 0-19-3-18 0-22 3-18 0-9-2-40 0-1 1-11 0-1-1-69 0-1 1-127-1-1 1-57 1-1 1zM1233 514l3 2 11 0-3-2zM1207 515l1 1 8-1-1-1zM284 517l145 1 1 1 120 0 1 1 89 0 1-1 61 0 1-1 149 2 16-2 25 0 1 1 22 1 1-1 34-2 0-1-14-2-16 0-24 3-29 0-17-2-54 0-1 1-35 1-1-1-35 0-1-1-24 0-1-1-224 0-1 1-104 0-1 1zM991 502l0 1 11 0 1 1 23-1-10-2zM1304 503l20 2 37 0 1-1 28 0 1-1 23 0 1-1 221 1 18 2 67-2 10 2 19 0 1 1 37 0 30-3 62 2 13-2 73 0 1-1 27 1 1-1 102-1-90 0-1-1-23 1-1-1-74 0-1-1-61 1-18-2-17 0-21 3-71 0-1-1-50 1-16-3-98 0-1 1-53 0-1 1-157-1-1 1-18 0zM1250 498l17 4 8 0-19-4zM253 500l1 1 168 1 1 1 145 0 1 1 116 0 1-1 11 0 1 1 138 0 1 1 40 0 28-3 20 0 1 1 44-1-7-2-29 0-11 2-24 0-17-2-60 1-1 1-67 0-1-1-16 0-29-3-264 0-1 1zM1239 487l14 0-3-1-10 0zM952 488l27 1 12-3-21-1-18 2zM1284 486l1 1 77 0 1-1 35 0 1-1 62 0 1 1 129 1 1 1 51 0 1 1 42 0 1-1 8 1 78 0 7-3 5 0 7 3 12 0 11-2 102 1 1-1 43 0 1-1 87 0 3-1-3 1-37 0-1-1-23 0-1-1-100 1-10-2-64 0-8 2-14 0-1-1-130 1-28-3-135 0-1 1-38 0-1 1-158-1zM1019 484l14 1 7-2-17-1zM243 484l0 1 192 1 1 1 209 0 1 1 75 0 1 1 70 0 1-1 125 1 17-2-9-2-46 0-1 1-23 0-1 1-24 0-1-1-66-1-1-1-46-1-1-1-252 0-1 1zM1016 467l-9 0-20 4 12 0zM906 468l17 1 12 3 28-1-4-2-19-2zM243 469l452 2 1 1 19 0 1 1 50 0 1 1 78-1 1-1 18 0 27-3-34 1-1-1-47-1-1-1-105 0-1-1-362 1-1 1-95 0zM1263 469l14 2 31 0 1-1 28 0 1-1 85 0 1 1 35 0 1 1 149 0 1 1 23 0 1 1 73-2 13-2 11 3 11 0 1 1 29 0 1-1 25 1 7-2 13 0 1-1 113 0 13 2 15 0 1-1 121-2 0-1-58 1-1 1-1-1-73 1-22-3-126 0-6 2-58 1-16-3-19 2-64 0-31-3-87-1-1 1-79 0-1 1-26 0-1 1-123-1-1 1zM957 454l22 2 18-3zM1244 452l1 1 22 0 1 1 30-1-4-1zM307 453l364 1 1 1 153 1 1 1 63 0 38-4-2-1-48 1-1-1-35 0-1-1-51 0-1 1-378-1-1 1-100 0zM1353 452l2 1 24 0 1 1 26 0 1 1 170 0 1 1 140 0 3-1 1 1 40 0 1 1 36-2 1-1 243 1 1-1 28 0 1-1 30-1-55 1-1 1-28 0-20-2-183-1-1-1-22 0-15 3-27 0-1 1-24 0-1-1-95 1-1-1-60-1-19-2-166 0-1 1zM311 436l220 2 1 1 172-1 1 1 102 1 1 1 61 0 1-1 20 0 1-1 49 1 1-1 27-1-22-3-15 0-1 1-76-1-12 2-23 0-1 1-140-2-1-1-28 0-1 1-132 0-1-1zM1313 436l20 2 24 0 1 1 198-1 1 1 22 0 1 1 139 0 1 1 17 0 1-1 39 1 12-2 47 1 17-2 241 0-44 0-1-1-31 0-1-1-76 0-1-1-81 0-1-1-15 0-11 2-9 0-9-2-22 0-19 3-119 0-1 1-70 0-1-1-19 0-1-1-120-1-1-1-108 0zM2077 422l-105 0-1-1-23 0-1-1-68 0-1-1-52 0-1-1-41 0-9 3-15 0-1-1-254 1-15-2-54 0-1 1-153-1-1 1-13 0 24 1 1 1 186-1 1 1 37 1 1 1 30-1 1 1 73 0 1 1 57 0 1-1 102 1 16-2 32 1 1-1 79 0 1-1 27 0 1 1zM1009 422l-39 0-1-1-234 1-13-2-7-6-11-4-22-1-11 3 3 6-3 2-6 1-55-1-1 1-66 1-1-1-27 0-1-1-21 0-1-1-51 0-1 1-56 0-1 1-35 0-1 1-41 1 113-2 1 1 78 0 20 2 170 0 9-2 12 0 14 2 89 0 1-1 27 0 1-1 55 0 1 1 53-1 14 2 34 0 1-1 10 0zM1319 404l45 1 1 1 119 1 16 2 112 0 1-1 44 1 1-1 119 0 1-1 25 1 1-1 91 0 1-1 133 1-88-1-15-2-72 1-1-1-32-1-1-1-7 1-20 0-1-1-61 1-16-2-51 0-23 3-34-2-27 3-81-1-21-3-88 0-1 1-48 0-1 1zM900 406l-90-1-7-1-11-6-9-2-14 1-10 3-14 0-21-5-9 0-27-4-26-1-1 1-39 2-30 6-5 0-12-4-7 0-24 8-25 3-156-1-20 2 58-1 1 1 124 1 17-2 14-4 44 1 12-2 18-6 33-4 15 0 27 4 8 0 15 3 19 6 20 0 11-2 8 3 12 2 95 0zM1308 389l162 1 1 1 31 1 1 1 89 0 1-1 133-1 1-1 124 0 16 2 153-2-146 0-30-4-217 0-1 1-24 0-13 2-54 0-1-1-36 1-1-1-42-2-1 1-107 0-1 1-35 0zM368 391l114 0 6-2 9-6 31 0 10-2 34-1 51-5 49 0 1 1 20 1 40 8 60 1 36 6 22 0 11-2 127-2-58-1-1-1-63 0-22 3-17 0-37-5-55-1-28-6-29-3-47 0-61 6-34 1-10 2-30-1-12 6-9 2-105 0zM1264 372l4 1 178 0 1 1 26 0 1 1 394-1 13 2 13 0 1-1 82 1 1-1 85-1-59 0-1-1-110 1-1-1-10 0-11-2-19 0-1-1-237 0-1 1-40 0-9 2-103 0-1-1-19 0-16-2-124 0-1 1zM498 367l-29 7-56 0-1 1 54 0 12-2zM541 366l36 1 40-4 64 0 1 1 30 1 38 7 38 2 22 3 27 0 17-2 33 0 1-1 85 0 1-1 39-1-39-1-1-1-65 0-1-1-54 0-1 1-18 0-13 2-31 0-1-1-26-1-56-8-87 0-1 1-41 2-1 1zM465 356l-32 3 14 0zM1333 356l17 2 77 1 1 1 68 0 1-1 59 0 1-1 244 0 1-1 94 0 13 2 113 0-3-1-98 0-23-3-237-1-1-1-27 0-1 1-15 0-1-1-12 0-1 1-47 0-1-1-137 1-1-1-19 0-1 1-32 0-1 1zM526 352l64-1 26-3 25 0 28 5 66 1 45 7 41 0 1-1 54-1 1-1 58 0 1-1 22-1-33-1-1-1-50 0-1-1-63 2-1 1-38 0-30-4-76-2-27-4-27 1-23 3-39 0-1 1zM949 339l17 2 35 0 2-1-16-2zM1264 340l6 1 134-1 1 1 65 1 1 1 210 0 1-1 143 1 1-1 28 0 1-1 119 1-38-1-1-1-134 1-1-1-37-1-1-1-41 0-1-1-96 0-1 1-132-1-1 1-50 0-1 1-42 0-1 1-31 0-1-1-26 0-1-1-50 0-1 1zM425 342l22 0 12-2 19 1 11-2 51 1 9-2 21-1 12-2 43 0 1-1 16 0 27 5 14 0 29 4 36 1 1 1 31 0 1-1 22 0 1-1 103-3-45-1-1-1-77 0-1 1-19 0-1 1-43 0-37-4-12 0-26-5-13 0-9 2-48 1-41 6-48-1-1 1-29 0-11 2zM994 323l9 2 13-1-2-1zM1291 324l20 1 1 1 74 0 1-1 53 0 1-1 87 1 1 1 137 0 1 1 282-1-12 0-1-1-131 0-1-1-38 0-1-1-71 1-1-1-42-1-1-1-133 1-1 1-89 0-1-1-35 0-1-1-56 0-1 1-24 0zM405 326l13 0 1 1 37-1 1-1 35 1 11-2 32 2 26-4 34 0 1-1 60 0 30 6 28 1 1 1 15 0 21-3 33 0 1-1 101-1 1 1 28 0 1 1 42 0 9-2-27-3-33 0-1 1-19 0-1 1-156-1-10 2-30 0-27-4-54-1-1 1-50 1-18 3-36-1-12 2zM1239 308l22 0 1-1-21 0zM1013 307l1 1 17 0-1-1zM951 307l11 2 27 0 2-1-9-2zM1315 308l25 1 1 1 289-1 1 1 28 0 1 1 19 0 1 1 74 0 1-1 41 0 1-1 29 0 1 1 111-1-1-1-4 1-16 0-1-1-70 1-1-1-59 0-1-1-97 1-1-1-18 0-17-2-132 1-1-1-55 0-1-1-104 0-1 1-23 0zM448 308l1 1 18-1 11 2 11 0 1-1 21 0 14-2 30 0 1 1 39-1 29 4 43 0 1 1 18 0 12-3 107-1 1 1 47 0 1 1 66 0 13-2-30-3-56 0-1 1-31 0-1 1-125-1-15 3-54 0-35-4-15 0-1 1-35-1-41 4zM1225 292l10-1-10 0zM1046 291l1 1 18 0-1-1zM1255 292l27 1 15-2-34-1zM984 291l9 2 21-1-8-2zM1339 292l36 1 1 1 229-1 1 1 52 0 1 1 173 0 1-1 69-1-67 0-1 1-176-1-1-1-55 0-1-1-76-1-1-1-132 0-1 1-28 0-1 1-22 0zM484 290l11 0 13 2 74 1 13 2 60 0 12-2 211 1 13-2 30 0 14 2 21 0 9-2-19-3-21 0-10 2-34 0-19-2-68 0-1 1-52 0-1 1-84 0-13 2-53 0-1-1-33 0-1-1-41 1-29-3zM1272 276l39 1 1-1 20 0 2-1-55-1zM1237 276l9 1 7-2-11-1zM1025 275l1 1 32 0 0-1-14 0-1-1zM955 275l11 2 31-1-8-2zM1358 276l27 0 1 1 26 0 1 1 136 0 1-1 233 1 1 1 76-1-147-1-1-1-39 0-1-1-69 1-13-2-33 0-1-1-133 0-1 1-63 1zM586 272l7 5 9 2 17 0 18-2 35 0 1-1 9 1 82 0 1 1 66 0 19-2 78 2 13-2-23-3-28 0-13 2-192-1-1 1-41 0-15 2-30 0-9-5zM1191 260l13 0 1-1-13 0zM1076 259l10 1 0-1zM1249 260l15 1 7-2-17-1zM1221 260l8 1 6-2-10-1zM1007 259l1 1 41 0 0-1-14 0-1-1zM927 259l18 2 34-1-12-2zM631 262l29 0 18-2 47 0 1 1 39 0 1-1 138 1 1-1 10 0-15-2-50 0-1 1-138-1-1 1-34 0-30 3-15-1zM1288 260l5 1 122-1 1 1 36 0 1 1 102 0 1-1 284 1-52 0-1-1-34-1-1-1-29 1-1-1-36 0-1-1-99 0-1-1-126 0-1 1-42 0-1 1-66 0-20-2-22 0zM1097 243l0 1 7 0 0-1zM1067 243l1 1 13 0 0-1zM655 245l20 1 7-2 86 0 1-1-83 0-15 3zM1230 244l13 1 6-2-15-1zM1197 244l10 1 8-2-15-1zM989 243l2 1 49 0 0-1-13 0-1-1zM900 243l26 1 1 1 32-1-15-2zM797 243l6 1 83 0 0-1-24 0-1-1zM1304 244l18 2 47-1 1-1 77 0 1 1 48 0 1 1 248-1 1-1 33 1 1 1 57 0 2-1-30 1-1-1-23 0-12-2-23 0-1-1-80 0-1-1-182 0-1 1-49 0-1 1-114-2zM1262 244l20 1 9-2-10-2-9 0-10 2zM1092 227l1 1 8-1zM1059 227l2 1 13 0 1-1zM774 227l11 0 1 1 62 0 4-1zM689 230l6-2 27-1-22 0zM1200 228l18 1 7-2-21-1zM971 227l5 1 54 0 1-1-11 0-1-1zM876 227l6 1 56 0 2-1-15 0-1-1zM1319 227l20 3 32 0 1-1 26 0 1-1 80 0 1 1 246 0 1-1 21 0 1 1 35 0 1 1 37 0 1-1 45 1-75-1-10-2-31 0-1-1-94 0-1-1-130 0-1 1-67 0-1 1-119-2zM1274 228l25 1 11-2-11-2-15 0-10 2zM1239 228l17 1 7-2-14-2-7 1zM1086 211l2 1 10-1zM731 211l31 0 1 1 58-1zM1204 211l9 2 13 0 9-2-3-1zM1049 211l3 1 18-1-10-1zM953 211l8 1 59 0 3-1-10 0-1-1zM854 211l9 1 55 0 5-1-16 0-1-1zM1286 211l6 2 23 0 11-2 11 0 11 2 23 0 1 1 43-1 1-1 118 0 1 1 252-1 12 2 26 0 2-1-12 1-1-1-13 0-10-2-17 0-1-1-296 0-1 1-27 0-1-1-39 0-1-1-50 0-14 2-20 0-9-2-16 0zM1248 211l5 2 14 0 9-2-9-2zM1351 195l24 1 1 1 376-2-298 0-1-1zM1300 195l11 2 38-2-10 0-1-1zM1258 195l2 1 29-1-4-1zM1210 195l2 1 29 0 3-1-5-1zM1081 195l2 1 13-1-6-1zM1040 195l4 1 21-1-6-1zM935 195l12 0 1 1 60 0 5-1-11 0-1-1zM830 195l15 0 1 1 58-1-20 0-1-1zM1312 179l4 1 363-1-201 0-1-1-93 0-1 1-65-1zM1267 179l4 1 31-1-4-1zM1214 179l6 1 33-1-4-1zM1075 179l4 1 14-1-3-1zM1031 179l7 1 22-1-5-1zM914 179l19 0 1 1 70-1-10 0-1-1zM802 179l23 0 1 1 60-1-18 0-1-1zM1322 163l7 1 42 0 1-1 26 0 1 1 362-1-248 0-1-1-114 0-1 1-68-1zM1275 163l5 1 38-1-6-1zM1217 163l7 1 40-1-4-1zM1103 163l3 1 21-1-2-1-20 0zM1068 163l4 1 20-1-3-1-19 0zM1019 163l8 1 29-1-4-1zM665 164l9 2 8 0 6-2 41 0 1-1 58 0 1 1 70 0 1-1 129 1 10-1-9-1-87 0-1 1-208-1-11 3zM868 115l30 1 1 1 55-1-48 1-19-2zM1096 115l27 0-3-1-22 0zM1055 115l26 0-2-1zM184 598l374 1 1 1 115 0 1-1 38 0 1-1 43 1 1 1 48 0 1-1 19 0 1-1 34 0 19 2 36 0 1-1 59-2 19 2 18 0 1 1 0 10-1 1-23 0-20 2-27 0-1-1-19 0-1-1-117 1-1-1-22 0-1-1-30 0-1 1-71 1-1-1-38 0-1-1-23 0-1 1-61-1-1 1-247 1-1 1-54 0-1 1-30 1 6-1 66 0 1 1 210 0 1 1 140 0 1-1 139 1 1-1 22 0 1-1 28 0 1 1 19 0 1 1 46 0 1-1 21 0 1-1 54 0 1 1 17 0 14 2-3 3-1 7-29 0-1 1-20 0-1 1-27 0-1-1-22 0-1-1-125 1-1-1-31 0-1-1-64 1-1 1-84-1-1-1-232 1-15 2-28 0-1-1-61 1-11 2-38 0-17-2 7 0 16 3 24 0 1 1 10-1 115 0 1-1 393 1 1-1 26 0 1-1 43 1 1 1 56 0 1-1 23 0 1-1 50 0 20 2 23 0 1 5 10 2 6 3-2 3-12-2-94 2-1-1-25 0-1-1-276 1-1-1-119-1-1 1-152 1-1 1-37 1-1 1-53 0 43 2 1-1 52 0 1-1 50 0 1 1 190 0 1-1 289 1 1-1 25 0 1-1 46 0 1 1 20 0 1 1 33 0 18-2 1 8 9 3-1 3-4 1-15 0-10-2-44 0-1 1-26 0-1 1-57-1-1-1-83 0-1 1-321-1-13 2-77 0-20 2-72 0-3 1-17-2 18 3 32-1 1 1 41 0 1 1 34-1 1-1 62 2 1-1 19 0 1-1 84 0 1-1 58 0 1 1 99 0 1-1 143 1 1-1 29 0 1-1 39 0 1 1 23 0 1 1 39 0 12-2 22 1 1 1 0 10-2 2-9 1-16 0-12-2-45 0-1 1-29 0-1 1-61-1-1-1-86 0-1 1-308-1-1 1-71 0-1 1-25 0-1 1-71 0-18-2-23-6-9-1 15 3 15 5 18 3 23 1 1 1 43 0 1 1 31 0 1-1 42 1 16-2 91-1 1-1 313 1 1-1 62-1 1 1 29 0 1 1 46 0 13-2 16 0 8 1 3 2-1 10-15 2-18 0-13-2-45 0-1 1-32 0-1 1-66-1-1-1-88 0-1 1-297-1-20 2-56 0-1-1-67 1-1-1-37-1-37-8-40-4-2 1 46 6 29 7 44 2 24 3 42-1 14 2 43 0 31-3 216 0 1-1 303 1 14-2 13 0 20 3 0 7-2 3-20 1-1 1-18 0-15-2-44 0-1 1-35 0-1 1-73-1-1-1-89 0-1 1-194-1-1 1-148 1-17-2-21 1-1-1-19 0-1-1-24 0-10 2-40 0-1-1-68-2 11 2 38 1 38 4 22 0 1 1 44-1 21 3 75 0 1-1 33-1 1-1 94 0 1 1 96-1 1-1 316 1 1-1 23-1 13 2 14 0 1 10-28 3-20 0-16-2-83 1-1 1-80-1-1-1-88 0-1 1-202-1-1 1-25 0-18 2-137 0-1-1-24 0-1-1-52 0-19 2-36 0-10 2 5-1 106 0 1 1 13 0 28 3 115 0 1-1 17 0 14-2 159 0 1-1 326 1 1-1 33 0 1 1 21 0 1 1-1 10-17 0-15 2-22 0-19-2-82 1-1 1-89-1-1-1-65 0-1 1-212-1-1 1-17 0-8 2-94 0-1-1-77 0-1 1-66 0-1 1-93-1 20 0 1 1 45 2 1 1 73 0 1 1 204 0 11-2 62 0 1-1 170 1 1-1 73 0 1-1 77 0 1 1 112-1 1 1 28 0 1 7-2 5-20-1-17 2-24 0-1-1-20 0-1-1-35 0-1 1-92 1-1-1-53 0-1-1-25 0-1 1-15 0-1-1-10 1-166-1-1 1-24 0-13 2-190 0-1-1-165 0-1 1-17 0 86 1 1 1 82 1 1 1 94 0 1 1 22 0 1-1 108 1 1-1 30-1 1-1 180 1 1-1 60 0 1-1 68 0 1 1 121-1 1 1 35 0 1 1 0 10-1 1-41 0-1 1-27 0-1-1-25 0-1-1-78 1-1 1-185-2-1 1-117 0-12 2-78 0-1-1-61 1-1-1-106 0-1-1-154 2 160 2 1 1 82 0 1 1 28 0 1 1 36 0 1-1 89 1 27-3 166 1 1-1 65 0 1-1 118 1 1 1 3-1 67-1 11 2 24 0 1-1 8 1 0 12-1 1-9-1-52 1-18-2-164 1-1-1-71 0-1-1-20 0-1 1-20 0-1 1-95-1-20 2-144 0-1-1-23 0-1-1-258 2 130 1 1 1 117 0 1 1 19 0 16 2 125 0 1-1 34-1 1-1 108 2 1-1 111-1 1-1 97 1 1 1 84-1 9 2 33 0 9-2 2 1 0 6-2 7-45 0-1 1-26 0-23-3-95 0-1 1-244-1-13 2-15 0-1-1-145 1-18-2-95 0-1 1-184 1 240 2 1 1 40 0 17 2 52 0 1-1 68-1 1-1 11 0 1 1 57-1 1 1 71 1 1 1 2-1 30 0 11-2 148 0 1 1 101 0 1 1 39 0 10-2 3 1 0 12-3 2-23-1-1-1-67 0-1-1-105 0-1 1-93-1-8 2-38 0-1-1-23 0-1-1-86 0-1 1-15 0-1-1-106 0-1 1-146-1-1 1-185 1 219 2 1 1 223-1 1 1 98 0 1 1 64 0 8-2 179 1 1-1 41-1 1 1 35 1 1 1 18 0 1-1 13 0 1 1 0 12-1 1-7 0-16-3-37 0-1 1-144-1-1 1-80 0-7 2-81-1-10-2-317 0-1 1-147 1 119 1 1 1 55 0 1 1 198-1 1 1 77 0 13 2 66 0 1-1 27 0 7-2 99 0 1 1 67 0 1-1 90 1 1-1 11 0 14 2-2 13-13 0-13-3-38 0-1 1-146-1-1 1-62 0-14 3-7-1-85 0-31-3-36 0-1 1-7-1-233 0-1 1-64 0-1 1-67 0 2 1 153 1 1 1 84 0 1-1 163 1 1 1 24 0 1 1 113-1 7-2 72 0 1 1 137-1 1 1 60 0 1 1 0 10-3 2-28-1-1-1-38 0-1 1-148-1-1 1-48 0-13 3-7 0-1-1-94 0-1-1-21 0-1-1-21 0-1-1-40 0-1 1-199-1-1 1-142 1-1 1 89 0 1 1 61 0 1 1 117-1 1 1 40 0 1 1 74-1 1 1 26 0 1 1 57 0 1-1 20 0 1-1 44 1 9-2 50 0 1 1 214-1 1 1 0 11-1 1-220-1-1 1-38 0-21 3-14 0-12-3-15 0-1-1-33 1-11 2-36 0-24-3-44 0-12 2-38-1-1-1-39 0-1 1-117-1-1 1-79 0-1 1-79 0-3 1 151 1 1 1 177 0 1 1 81-1 16 2 38 0 28-5 41 1 9 3 169-1 3-1 1 1-1 6 5 5-1 1-98-1-1 1-26 0-12 2-46 1-31-7-12 0-20 2-15 4-20 0-1-1-18 0-18-2-45 0-17 2-65-2-1 1-179 0-1 1-100 0-1 1 85 0 1 1 84 0 1 1 147 0 1 1 91-1 1 1 19 0 1 1 29 0 21-7 33-2 23 7 13 2 47-1 1-1 118 0 9-1 1 1-6 12-101-1-1 1-92 3-9-2-12-8-8 0-18 3-11 5-13 2-37-2-1-1-17 0-1-1-25 1-11 2-13-2-26 0-1 1-198-1-1 1-112 0-10 1 180 1 1 1 42 0 1 1 24 0 1 1 70 0 1-1 130 1 13-2 13-6 11-3 14-1 7 7 4 2 18 3 39-1 1-1 146 0 1 1 0 10-1 1-100-1-1 1-45 0-1 1-32 0-16 2-30 0-5-1-5-4-8-1-36 6-22 0-1-1-20 0-1-1-42 1-14-2-29 3-31 0-1-1-93 1-20-3-167 2 158 1 26 3 40-1 1-1 50 0 11 2 39 0 1-1 105 1 16-2 18-5 13 0 8 6 8 1 44-1 1-1 171 0 10-1 3 12-1 1-55 0-1-1-133 1-1 1-19 0-9 2-31 0-15-4-12 0-22 3-44-1-1 1-23 0-1 1-24 0-1-1-39 1-1-1-15 0-13-3-57 1-15 3-22 0-12-2-168 1 144 1 1 1 21 0 14 2 20-1 15-4 10 0 1-1 41 1 14 4 23 0 1 1 43 0 1-1 16 0 10-2 19 0 1-1 40 1 20-3 12 0 14 5 7 1 23 0 13-2 195 0 5-1 1 1 0 11-1 1-203 0-24 3-24 0-20-6-18-2-15 0 19 1 16 3 19 7 20 0 18-2 206 0 6-1 1 7-4 1-1 5-191 0-31 3-43 0-11-2-31-12-21-1 15 0 36 15 17 2 42 1 1-1 23 0 1-1 193 0 1 8 13 1 2 2-11 2-182-1-28 3-49 0-23-6-27-2-7-2-7-4-6-1 13 6 36 4 11 6 5 1 62 1 14-2 198 0 1 6 26 4-1 2-37 0-1 1-202-1-16 3-33 0-1-1-40-1-5-2-3-3 0-2-5-4-14-1 9 0 5 2 3 8 6 3 36 2 9 2 31 0 9-2 83 0 1 1 160-1 1 1-7 1-1 10-28 0-1 1-219-1-23 3-33 0-29-4-9-3-11-7-4 0 3 0 10 7 15 6 27 4 28 0 17-2 74 0 1 1 178-1 1 1 14 0 1 3-2 8-40 0-1 1-234-1-1 1-16 0-15 2-30 0-16-2-6-2-9-6-20-4 15 3 17 10 15 4 11 0 1 1 37-1 12-2 62 0 1 1 192-1 1 1 23 0 1 1-1 10-41 0-1 1-232-1-1 1-20 0-14 2-39 0-23-9-9-5 28 15 12 3 33-1 16-2 290 1 1 1-1 10-42 0-1 1-186-1-1 1-76 0-13 2-33-1-6-2-10-8-7-3 8 4 7 8 4 2 21 4 42-2 1-1 16 0 1 1 160 0 1-1 113 1 1 8-2 3-41 0-1 1-216-1-1 1-44 0-6 2-13 1-30-6-18-7-7-1 7 1 11 5 22 7 18 4 13 0 8-2 82 0 1 1 30 0 1-1 36 1 1-1 33 0 1-1 113 1 1 6-2 5-105 1-1 1-22 0-1 1-83-1-1-1-72 0-6 2-22 0-41-13 37 14 15 3 18 0 7-2 47 0 1 1 24 0 1 1 72 1 1-1 20 0 1-1 32-1 1-1 77 1 1 3-2 9-12 0-1-1-63 1-11 2-40 0-11-2-14 2-111-2-10 2-14 0-33-7-21-6-22-3 14 2 72 19 15-2 19 0 1-1 24 1 1 1 25 0 1 1 39 0 8-2 62 1 8-2 73 0 1 1 0 10-1 1-49 0-1 1-23 0-1 1-18 0-11-2-17 0-1 1-58-1-13 2-66 0-12-2-49-13-31-1-15 9-22 6 25-5 14-8 18-1 21 3 38 11 26 5 46 0 17-3 12 0 18 3 43-3 25 4 31-1 1-1 25 0 1 1 25-1 1 10-2 3-20 0-1-1-65 1-13-3-60 1-18-5-32 4-15-3-22-1-39-9-16-1-14 5-11 1-13 4-29 5-10 3 18-3 36-3 9-2 15-6 16-1 20 3 18 5 24 2 17 5 11-2 10 0 27 4 20-2 9 2 29 0 9 2 90-1 1 7-2 5-121 0-6-2-17 0-9 2-24-1-14-2-32-11-21-3-30 1-43 9-44 4 37-2 33-5 20 0 24-4 8 0 26 5 21 11 18 3 174-1 1 4-2 6-12 2-97 0-1 1-2-1-61 0-20-6-14-9-22-1-1-1-10 0-21 7-14 2-29-1-1-1-55 1 46 0 1 1 19 0 1 1 21 0 22-4 9-3 6 0 15 3 10 0 25 13 10 3 160 0 15-3 1 1-1 11-6 2-109 0-1 1-59-1-8-3-18-1-15-9-14-4-19 0-26 4-40 0-1-1-70 1 46-1 1 1 24 0 1 1 42 0 12-2 21 0 15 3 22 13 15 3 43 0 1-1 132 1 9-1 1 1 0 11-1 1-37-1-1-1-5 1-113 1-1-1-42 0-19-9-8-1-16-6-10 0-1-1-20 1-1 1-83 0 55 1 1 1 48-1 32 10 16 9 68 0 1-1 135 1 1 9-2 3-38-1-9-2-16 0-1 1-20-1-7 2-26 0-1 1-57 0-1-1-8 1-1-1-23 0-10-6-9-3-31-7-55 1 47 1 13 2 17 7 8 1 6 3 6 6 45 0 1-1 2 1 51 0 1-1 54 1 3-1 13 2 46-1 1 6-2 5-15 0-1 1-40-1-8-2-13 0-7-2-31 1-23 4-16 0-15-2-60 2-8-2-3-3 0-5-2-2-21-5-45 1 26 0 20 2 7 3 3 3 1 8 6 4 27 0 20-2 65 2 11-3 18-2 9 0 17 4 12 0 10 2 56-1 1 1-1 9-6 2-57-1-8-2-14-1-9-4-11 0-19 6-13 2-30 0-17-3-29 0-31 3-24 0-12-3-26-11-7-1-8 1 5 0 7 3 8 8 8 4 14 3 38 0 13-2 50 0 9 2 42 0 22-7 9-1 13 6 31 3 51-2 1 1-1 8-4 2-8 1-49-1-1 1-20 0-1 1-6-1-75 1-1-1-57-2-1 1-24 0-1 1-19 0-1 1-73 0-17-4-13-8-9-2 8 3 8 7 6 3 24 5 67 0 1-1 22 0 1-1 39 0 1 1 25 0 1 1 103 1 17-2 40 0 16-3 1 3-2 8-11 2-29-1-28 4-57-1-1-1-21 1-1 1-61 0-1-1-140 1-18-3-29-11 8 5 19 8 31 5 96 0 1 1 7-1 64 0 4 1 1-1 23 0 1-1 82 1 29-5 31-1 1 1-1 8-2 2-11 0-37 4-54 2-1 1-23 0-1-1-162 1-1-1-56 0-15-2-31-7-17 0-7 2-29 0-5-1-11-7-43 0-20 3-24 1-24 4-9 0-16-3 0 1 10 2 21 0 15-3 25-1 14-3 44 0 8 6 9 3 34 1 14-3 12 0 15 3 18 6 18 2 124-1 1 1 26 0 11 2 7-1 15 0 1 1 61-1 1-1 41-1 16-3 37-3 1 2-2 9-21 1-20 5-45 0-1 1-23 0-1 1-21 0-1 1-36 0-21-4-24-1-26-3-42 2-1 1-38 0-16 2-22 0-33-6-36-1-1-1-40 0-11-3-36 0-19 3-20-1 1 1 21 0 10-2 16 0 1 1 23 0 14 3 19 0 1-1 33 1 19 2 18 5 17 2 21 0 21-3 44-1 14-2 30 0 44 5 25 5 105-2 26-3 17-5 15 0 1 1-2 10-25 2-10 4-10 2-55-2-19 3-31 0-18-2-24-6-25-4-47 0-12 2-16 0-23 3-16 5-23 0-1 1-27 0-24-8-32-2-1-1-86-1-14 2-45 1 26 0 1-1 24 0 1-1 25 0 1 1 33-1 15 2 22 0 10 2 10 0 12 3 10 5 10 2 49 0 11-2 13-6 9-2 26-1 11-2 45 0 15 2 35 9 31 4 16 0 16-2 70 1 36-7 1 1-1 10-36 4-25 0-1 1-40-1-11 2-29 0-57-12-6 0-16 5-14 0-23-4-19 0-13 2-15 5-15 3-30 1-1-1-31 0-22-3-17-4-17 0-22-3-82 0-1 1-18 0-8 2-2 2 1 5-3 3-5 1-48-1-34-4-39-1 45 2 35 6 27 1 1-1 22-1 4-3 0-7 5-3 85-1 36 4 14 0 42 7 27 1 1 1 42-1 13-3 9-4 22-5 9 0 27 4 10 0 13-3 15 0 26 6 38 6 21 0 11-2 10 0 1 1 54-1 32-6 2 1-1 9-7 0-26 6-35 0-1 1-24 0-1 1-18 0-29-3-8-2-55-3-1-1-4 1-57 0-17 7-18 2-45-1-23-3-23-1-27-4-49-1-11 2-13 0-13-2-1 1-28 0-13 2-7 3-6 8-13 2-1-1-20 0-1-1-22-1-42-7-43-1 46 2 32 6 40 4 15 0 1 1 10-1 3-2 4-8 4-2 11-2 126 0 79 10 41-1 11-2 18-7 9-1 83 2 1 1 22 1 38 6 30 0 1-1 41 1 23-7 11-2 3 1-2 13-12 0-28 5-31-1-1-1-32 2-39-4-25 0-22 4-21 0-13 2-11-1-10-4-21 0-1 1-64 4-1 1-30 0-19-6-18-2-34 0-1 1-66-1-7 2-12 0-28 7-33 0-22-3-33 1-40-5-22-1 19 1 36 5 50 0 18 3 32 0 20-5 21-1 5-2 74 0 4-1 1 1 22 1 6 3 3 5 10 3 40-1 23-3 37 0 13-2 18 2 23 0 10-2 29 1 22-5 26 0 16 3 32 0 1-1 44 1 25-4 11 0 1-1 5 1 0 11-2 11-10-1-7-3-10-2-10 0-17-3-22 0-24 3-63-1-23 5-24 0-26 5-39 1-17 3-72 0-1-1-23-1-9-2-27-10-21-1-1-1-16 2-58-1-17 4-54-1 33 0 10 2 12 0 19-4 37 0 1 1 37-1 19 3 30 12 15 3 82 1 28-4 30-1 18-3 34-1 25-8 21 0 12 2 30 0 18-3 28-1 32 5 13 8 5 0 2 2 0 8-2 3-1-1-23 0-20-9-37-1-16 3-37 0-1-1-19 1-20 3-33 2-26 4-15 0-27 3-96 0-22-3-13-8-18-4-11 0-17 6-17 2-5 2-10 0-12-5-15-4-47 1-11 2 14-2 45 0 10 2 15 6 10 1 21-3 21-6 7 0 14 3 4 2 8 8 5 2 16 2 25 0 1 1 78-1 96-10 18 0 1-1 39 1 22-3 10 0 7-2 35 0 11 6 7 2 29 0 1 10-2 3-9-3-15 0-1-1-11 0-13-3-8 0-22 4-144 3-51 6-75 0-1-1-35 1-29-5-4-2-7-7-18 0-28 6-8 0-13-4-24 0-1 1-17-1-3 1 37-1 9 1 9 3 14 0 14-3 17-1 8 2 6 7 7 3 11 1 9 3 12 0 1 1 117-1 34-7 58 0 1 1 92-1 22-5 13-1 8 2 19 0 16 6 3 0 1 5-2 10-558 0-1 1-74 0-1 1-88 0 1 1 98 0 1 1 91 0 1 1 529 0 1 1-1 10-526 0-1 1-185 1 2 1 92 0 1 1 104 0 1 1 511 0 1 1 0 8-2 2-454 0-1 1-189 1 3 1 83 0 1 1 97 0 1 1 459 0 1 7-2 4-446 0-1 1-221 2 172 1 1 1 495 0 1 4-2 7-462 0-1 1-114 0-1 1-119 1 178 1 1 1 518 0 1 1-2 10-437 0-1 1-124 0-1 1-131 1 164 1 1 1 528 0 1 1-1 10-421 0-1 1-135 0-1 1-142 1 154 1 1 1 544 0 1 1 0 9-2 2-551 0-1 1-146 1 155 1 1 1 542 0 1 1-1 1-22 0-1 9-16 0-1 1-469 0-1 1-150 1 145 1 1 1 137 0 1 1 174 0 1 1-1 1-10 0-1 9-1-8-10-1-7 1-1 8-250 0-1 1-140 1 127 1 1 1 125 0 1 1 137 0 1 1-1 6-13 0-1 4-216 0-1 1-147 1 121 1 1 1 242 1 1 4 21 0 1 1-1 6-188 0-1 1-184 1 10 1 106 0 1 1 256 1 1 1 0 6-2 4-350 2 3 1 111 0 1 1 235 1 1 1 0 8-2 2-334 2-1 1 104 0 1 1 70 0 1 1 14 0 1-1 53 1 6-1 1 1 80 0 1 1-2 2-2-1-6 3-7 6-25 0-1 1-24 0-6-1-5-5-5-2-15-2-19 0-6 9-139 1-1 1-18-1-1 1-48 0-1 1-14-1 0 1 76 0 1 1 104 0 1 1 34 0 1 1-7 3-12 1-4 7-94 0-1 1-72 1 86 0 1 1 4-1 3 1 35-1 1 1 33 0 1 2-8 10-10 2-105 0 1 1 79 0 1 1 26 0 1 1-5 4-14 1-9 3-5 4-86 2 36 0 1 1 44-1 1 1-18 15-3 0 2 1-5 5-9 5-5 5-14 0 12 0 1 1-4 4-9 4-26 20-6 3-13 14-12 1 3 0 3 2-12 9 12-8 2 2-2 4-13 11 4-2 1 1-3 4 1-1 14 0 4 2 0-2-15-1-1-1 2-2-1-2 24-17 3 1-1 2 2-2-3-2 15-15 2 1-2 2 4 2 1 3 4-2 9 1 1 1-4 5 0 2 11 3 3 3 2 11 3 0 1 2 3 1 4-1 2 2-1 1 1 2-1-5-6 0-2-3-4-1 0-4-4-8-11-3 2-3 4-1 2-3-3-2 0-2-6 3-1-1-8 1-1-2-4-2 2-2-2-2 14-11 3-4 3-2 9 0 5 6-1 3 4 4 4 9 3 3 2 0 9 10 2 4-2 3 2 3-1 8 2 3 0 5 10 9 0 2-1-5 1-2-9-6 0-6-2-1 2-9-2-1 1-5-3-2 1-2-3 0-3-5-9-7-4-9-4-4 1-1-1-5-9-6 16-15 2 1-1 1 4 0 3 3 1 7-1-6 1-1-2-3-5-1 16-16 1 1-1 7 3 1 1 9 3 3 5 0 3 4 4 0-3 0-2-4-6 0-1-3-4-2 1-4-1-4-3-1 0-3 2-5 9-7 1 1-1-1 10-8 9-3 5 1 4 4 3-1 4 7 2 0 3 3 3 0 3 3-8 5-11 11-5 0-1-2 4-5-2-5-2 0-2-3-12 1-7-5 5 5 17 2 2 4-3 4 0 4 4 0 1 1-7 8-5 0 4 2-5 6-2 5 2 2 1 9 2-7-1-3-3-2 0-2 10-12 4 6-1 1 2 1 5 9 6 3 3 0 1 2 10 1 3 3 0 5 2-6-2-4-5 1-2-2-4 1-7-2-8-11-3-2 1-4-4-1 2-5 9-8 1 5 4 2 3 7 9 5 14 2-13-2-8-4-3-3-3-7-3-1-1-5 5-5 8-5 4 4 6 0 1 1-1 3 3 0 3-2 7 1 3 3 0 2-4 5 1 2-1 2 10 1 4 2 7 0 3 3 0 5-4 4-2 5 1 1-1-1 4-3-2-1 6-5 0-2-2-1 2-5-1-1-11 1-4-2-8 0-1-1 1-6 4-8-2-1-13 1-2-4-7 0-3-4 8-6 7-9 2 2-1 1 12 4 5 0 2 2 15 5-1 1-10-1-4 3 3-2 4 1 2 4 0 4 3 1 2 3 1-1 9 4 3 3-2-3-3 0-6-3-4-4-3-1 1-4-2-2 1-2 7 0 5-2 4 4 1-1-6-5-9-2-8-5-4 0-4 2-11-2-2-2 0-2 3-2-1-1-10 10-3-3 2-3 0-5-2 0-2-4-5 0-4-2 4-3 8-12 2 4 14 3 2 3-1 1 2-3-10-2-7-3-1-5 4-6 12-1 8-3 2 2 4 0 1 1-1 1 3 2-1 4 2 0-1-1 1-6-3-2-4 0-1-2 4-3 10 1-12-2 4-7 4 4 8 1 1 1-3 1 5 1 7-1 1-3 2 2 1-1-5-3-4 0-3 3-7-3-5 0-1-1 1-4 17 0 15 2 5 2 7 6 3-1 4 3-1 2 29 8 2-1-1-1-4 1-3-1-1-2 3-3 5-2 6 3-3 1 5 3-1 1 12-1 7 3 6 0-5 0-9-4-8 2-2-4 2-2 10 1 4-2-1-1 1-2-4-2 7-6 9-3 4 1 0 9-2 3-4 0 5 3 0 12-1 1-12 0-1-1-9 1-15-3-6 0-3 2-1-3-10-1-4 2 6 3-1 4 6 5 14 5-13 6-5 0-6 4-3-3 1-1-1-1 0 3 3 2-10 7-2-1 1-2-3-1 1-1-4-3-1-4-2-1-6 1-7-2-5-10-9-1-2-4-11 5 11 6 1-1 2 4 0-3-2-1 5-1 3 3 3-1 2 3 5 2 2 3 9 0 3 6 4 2 0 2-4 3-11 2 12-2 13-8 1 2 5 0 4 2 3-3-4 0-2-2-1 1-2-2 3-3 7-1 12-5 9-9 3 3 9 1 1 1-1 2 2 1-1 4 0-2 3-3 12-3 0-1-10 1-1-1 3-3 6-1 10-7 1 5-3 3-1 4 4 8 4 0 2 2 14 5 6 4 1 4 4 3 7 1 12 6 1-1 9 1 12 4-4-1-8-6-10 0-1 1-5-1-6-4-7-2-3-5-6-4-13-4-9-6 2-2-4-4 2-4 7-5-5-5 4-6 5-5 9 3 0 2-3 2 0 3 3 5 4 0 5-4 2 0 4 6 20 9 3 6 5 3 4-2 5 5 1 4 2 1 12-1 3 3 9 1 2 4 15 8 3 0 3 3-1 2 4 0 6 5 6 1 7 7 9 5 3 3 1 4 6 1 3 2 10 1 9 5 1 2-3-4-8-4-14-3-5-7-5-1-13-11-3 0-2-3-7-2-1-6-4-2-4 2-8-6-6-2-5-6-7-3-9 0-1-8-4 0-3-4-5-1-2-6-4-5-2 3 3 4-4 2-5 0-5-5 8-2 1-2-8-4-6-1-4-10-8-3 1-1 19 1 8 3 10 1 8 4 8 1 11 5 10 10-1 3 5 1 4 4 1 3 7 2 7 0 5 4 2 0 4 5 7 1 3 4-1 2 1 4 4 4 11 0 9 6 4 1 2 3 3 0 4 4 9 1 2 2-1 2 3 1 1 6-1 2 7 1 4-1 9 4 4 4 5 0 4 4 6 2 7 8 11 1 7 5 9 2 4 5 4 0 2 2 2 6 12-4 3 3 9 1 1 2 6 1 7 4 7 1 7 4 10 0 2 3 4-1 3 1 7 9 7 3 10 11 3 0 5 6 5 1 8 5-3-3-9-3-1-3-3-3-2 0-9-9-3-6-3-1-3 1-7-9-6 0-3-3-7 0-4-2-4 0-4-3-4 1-9-6-7-1-12-6-2 2-7 1-2 2-3-3-1-6-3-2-2 1-7-4-5 0-7-5-10-1-4-2-4-5-9-4-5-5-3-1-1 1-12-6-9 0-1-1 1-3-2-1 2-4-2-2 0-3-6-4-10-1 2-3 8 1-3-6-15-5 2 2-1 1-5-2 4 4 10 5-7 1-4-1-8-6-11 0-1-2-4-2-1-8-4-3-2 1-4-2 1-5-3 0-1-2-6-3-7 1-7-6-3-1-1 1-6-3-1-5-8-9-15-9 4-1 6 2 12 1 3 2 2-1 3 2 1 3 5 1-1-1 2-2 12 5 31 4 1 1-6 5 2 2 0 3 14 4 5-1 3 2 2-1 5 2 3 5 4 0 6 7 3 0 3 3 2 0-8-4-1-5 3-3-3-5-10 1-9-2-6 1-3-2-9-1-1-4-3-3 5-4 5 1 8-1 17 4 6 0 11 3 7 5 3-1 1 1-4 4 4-1 3 1 1-3 4-4 6 0 4-2 17 1 1 5 11 2 3-1 2 2 2-1 13 5 5 6-1 3 1 3 3-4 3 2-2 8 10 0 7 2 2 2 3 0-20-7 3-8-9-7-5-1-4-3-1-4-8-1 4-2 5 0 6 2 35 2 4 1 4 4 4 1 1-2 3 0 6 7 6-1 1 1-1 2 3 1 3 5 2-1 11 5 2 2-1 3 2 1 4-1 3 1 5 5 0 4-4 6 2 2 1-1 9 1-7-1-3-4 4-5 0-3-4-2 1-2-2-1-8 1-2-2 1-4-2-1 1-1-6-3-10-1-2-4 1-3-2-1 1-1-1 1-2-1 1-2-1-3 6-1-19-2-10 2-10-3-18 0-4-9-5-6 5-1 16 2 2-1 36 1 6 2 1-1 20 0 20 2 3-1 30 1 12 2 15-1 1 1 52 1 20 2 3-1 30 1 14 2 4-1 2 2 0 15-1 1-14 0-15-2-1 1-34-1-9-2-1 1-41-1-4-2-1 1-18 0-1-1-17 0-5-1-2-2-8 1 6 2 7 0 7 4 13 1-10-1-5-2 9-1 1 1 23 0 1 1 3-1 1 1 24 0 18 2 1-1 31 1 12 2 1-1 28 1 1 1 0 16-1 1-80-4 2 2 12 0 14 2 1-1 13 0 1 1 37 1 1 5 3-1 1 3 1-3 6 0 1 2-3 6-3 1-2-2-1 2-2 0-2 5-62-3-5-5-5 0-2-2-2 3-6-1-4 3-1 3-6-1-6-6-11-2-3-3-1-4-3-1 1-4-2-2 3-4 2 0-1-3-9-1-2 3-1-2-2 1-1-3 4-3-5 0 0 5 4 1 3 6 3-3 2 2-3 5 2 0 1 3 2 0 4 6 15 5 3 3 0 2 8 1 4 4 8 1 2-1 1 2 4 0-1-4 2-2 8-1 1 1 57 2 2 2 0 6 2-4 14-1 1 4-4 5-13 1-2 5-46-2 13 2 33 1 2 2 0 15-1 1-31-1-2-2-7 0-14-7-9-8-14-4-4-3-1 2-4 1-14-2-12-7-4-5-4-1-4-6-8-2-6-4-4 0-1-2-24-5-9 0 9 0 15 4 6 0 4 3 3 0 7 4 7 2 10 10 0 2 8 3 5 4 5 0 7 3 5-1 3 3 1-1 2 2 16 4 4 4 5 1 19 9 35 1 1 1 0 16-9 1 0 1 8 0 1 7 1-2 1 1 11-9 7 3 9 0 1 2 5 1 3 6 14 0 4 2 3 8 2 1 20-1 10 5 11 9-1 4 1 1 6 1 5 3 3 0-12-4-2-2 1-4-2-2-2 0-4-5-12-6-21 0-3-2-1-6-8-3-11 0-3-8-4-3 0-5-3-2 7-12 5 6 4-4 4-1 3 3 0 4 3 2 0 2 5-1 8 1 1-1 9 7 5-1 1 1-1 6 4 3 11 1 4 3 11 1-10-1-2-2-6-1-1-1 7-5-2-3-5-1-14-8-23 2-2-6-2-1-1-4-3-3 0-3-4-2-3-4 4-6 12 3 14 6 2-3 4-1 3 2 1 6 10 5 4-2 1 2 5-1 8 3 4 0 3 2 10-5 3 0 6 4 2 5 8 2 6 6-2 3-3 0-2 2 16-1 2 2-2 6 5 4 1-1 8 1 7 4 7-1 18 2 12 9 5 2 6 0 11 5 2-1 6 1 1-2 3-1 3 1 9-1 4 3 7 0-7-6-13-6-7 0-3 2-4-1-1 2-5-1-2 2-8 0-8-7-11-4-22 1-3-3-5-2 1-4-7-6-5-2-3 1-5-1-3-5-5-1-4-4-5 0-2-3 1-3-4-4-3-1-12 2-8-1-3 1-11-4-1 1-1-1-4 1-4-2-6 1-1-1 1-4-3-5-8-7-6-2 1-4 8-12 7 2 4 3-3 9 4-7 2-1 12 7-1 6 9-2 14 1 6-3 4 0 7 2 3 3 11 0 3 2-1 4 3 2 1 2-1 1 3 3 0 2 7 1 4 3 1 7 5 3 6 0 8 4 6 1 4 3 10 1 8 7 2 0-1-1 1-5 13 1 10 6 4 0 3 2 3-2 4 1 5-1 7 3 10-1 5 8-2 4 1 1 7 0 2 2 14 2 1 1-4 2 9 3 10-2-3 0-7-9-8-3-3 1 2 3-1 1-17-1-1-1 4-3-2-7 1-3 4-1 3 2 0-3-6-1-2-3-8-3-1 1-7-3-2 2-8-4 1 3-3 1 2 2-3 1-4-5-11-4-4 1-1 2-10 3-11-4-4 0-1-1 6-2-2-5 2-4-3-4-8-3-3-4-4 0-3 4-5-4-4 1 0 3 4 6 13 11-1 1-2-1-2 2-5-3-4 0-9-4 1-7-2-2-9-2-8-6-2 0-1-5-1 2-4-4 3-3 0-2-2-1-10 0-6-4-5-1-13 1-5 3-9-1-8 2-10-21 5-9 12 2 8 10 3-2 6 0 4 3 17 3 8 4 18 2 2 3 9 1 16 8 8 1 14 8 5 6 5 4 2 0 2 3 4-1 1-6 4 1 2-1 2 3 1-1 3 1 9-1 5 3 2-2 3 0 4 4 5 2-4-3 3-2-1-1 1-1 11-1 2 3 1-2 1 3-2 2 1 1-1 2-5-1 2 2 10-1 2 2 2-3 7 2 4-1 7 3 2 3 5 1 1 2 2 0 7 5 6 0 6 7 10 5 10-1 7 2 11 7 9-1 1 1-1 1 5 0 4 6 3 1 10-1-6-2 3-1-6-1-5-4-4-1-12 1-4-2-2-3-1 1-7-3-3-3-1 1-7-1-8-8-8-3-1-2-1 1-12-10 1 1-1 1-4-1-5-5-2 1-5-1-5-3-9 1-1-2 3-3-1-3-1 1-3-4-2-1-1 1-1-2-5 1-1 2-3-1 1 1-1 1-5 0 1 1-2 2-5 2-11-9-2 1-1-1 1-1-7-5-4 1-9-3-2-2 1-1-4-3-9-1-2-2 6 5 1 4-1 1-2-1 7 10-1 2-7-1-1 4-22-16-11-3-8-5-6 0-13-6-23-1-8-12-11-3 5-8 4 3-1-1 3-1 7 5-2 2 3-1 7 4 4-1 3-5 4 2 6-1 5 2 5 0 3 2 1-1 8 1 15 6 3 4 3 0 2 2-1-1 1-3 3 3 4 0-2-2 2-2 15 1 4 2 3 4 7-1 8 4 2-1 6 5 6 2-1-1 2-1 6 2 1 2 24 4 17 11 9 2 9 6 2-1 6 4 8 1 12 5 9 8 2 0 5 4 5 0 10 4-3-1-2-4 3-3 8 1 8 6 7 2 5-1 3 4 1-2 3 2-1 3 5-1 4 4-1 1 8 3 1-2 3-1 4 3 8 1 4 2 15 0 0-2-4 0-3-2-6 0-1-3-3 0-8-5 3-1-16-1-3-2-1 1-2-3-3 0-4-3 3 3-1 1-9-2-2 1-6-4-1 1-3-1-6-5-6-1-3 2-5-2-5 0-3-4 5 7-1 2-3 0-4-4-1 1-3-3-11-6-8-2-2-2-2 1-7-5-5-1-9-7-3 1-1-2-1 1-19-13-8 1-12-3-3 1-9-4-7 0-4-3 1-1-1 1-12-6-6 0-6-2-21-11-2 2-1-1-6 1-2-2 0-3 2-3-11-5 4-9-6 9-5-1 1-6-4-2 0-4 5-9 5 2 6 5 0 2 2 0 2 3 4 2 8-3 5 1 3-2 3 3 6-1 2 5 2 1 13 1 3 3 1-1 7 7-1 1 3 0 2 2-1-1 1-1 5 0 2 4 10 5-1 3 4-4 11 6-2-4 3-1 6 8 1 3-1 2 10 5 3-1 1-2 1 1 3-3 3 1 4-2 4 1 1-2 3 0 2 2 4-1 8 4 10 2 5 4 4 0 1 2-2 1 6 9 3-1 10 6 6 1 0-2 2-1 5 5 0-2 2-1 1 2 3-1 4 2 8 0 9 3 6 4 0 4 6 5 2 0 0-2 3-3 2 0 5 4 4-4 2 1 2-2 5 2 10 1 4 3 0 2 4 1-2 3-6 4 4 0 1 1-3 1 8 6 1-1 10 8 8 3 18-2 22 0-7-3-3 1-15-1-1 3-7 1-3-2-3 2-8-6-1-4-7-4 1 1-5 2-4-2 3-1 1-2-4-2 5-1-1-7 1-1 2 1-18-9-3 1-11-2-8 4-1-1-2 1-5-3-5-1-2-3-10-4-3-3-1 2-4-2-7 0-10-6-2 0-3 3-6-1-4-2-4-4 0-3-6-6-4-2 1 1-2 1-1-2-4-2-12-2-11-5-4 1-1-1-2 2-5 1-2-2-1 1-7-6-1-4-3-3-2 2-1-3-2 0-5-6-5-3-2 0-1 2-8-6 2 5-4 2-6-3-5 2-2-3-3-1-1 4-4 0-1-2-5-2 1-1-1 1-9-7-7 1-3-3 1-1-1-2-7-2-9-5-6-1-3-3 1-1-9-7-12-4 4-6 6 2-2-1 1-2 2 1 8-1 1 2 3-3 9 0 3 2 5 0 1 8 8-1 4 3 3 6 5 1 4 5 6-3 4 4-1 4-3 0-4-3 1 1-2 2 8 1 1 2 1-1 5 1 2-2 12 1 10 4 4 0 12 9 4 1 1-1 5 2 6-1 11 3 2 4 4 2 1-2 11 7 7 0 4 4 2-2 5-1 3 4 0-3 6-2 3 3 4-2 2 2 1-1 3 5 1-1 6 1 5 4 2 0 4 7 5-1 12 12 6-2 2 1 0-3 4-1 9 6 1 6 4-1 11 2-9-1-5-2 2-3-1-2 4-2-6-6 2 2-3 1-6-5-1 1-4-3-1 1-4-1-6 1-3-3-5-2 1-2-8-7-3 1-9-2-6-4-3-4-2 0-1 2-10-4-1 4-3 1-4-2 0 2-2 1-4-3-2-5-4-1-1 7-5-1-2 1-13-7-2-3-1 1-3-1-5-4-1 2-5 0-4-2-2 2-9-8-16-9-6-1-9 1-6-6 1 1-1 1-5-1-9-7 2 2-1 2-7-4 1 1-1 2-4-2-1-3-4-3-4-1-2-2 1-3-2-2 3-1 7 2 11 6 14 0 3-2 3 1 3-1 1 1-1 1 2-1 1 2 4 1 2-1 1 1-1 3 2 1 3-1 2 3 3 1 1-1 7 5 1-1 3 2 9 1 7 4 8 0 5 2 15 2 1-1 6 2 3 3 10-3 7 1 11 5 2 4 1-1 4 1 6 4 3 4 4 1 3 4 4-1 3 4 4 0 2-2 3 1 4-4 7 3 7-1 4 4 3 0 3 2 2 3 8 1 3 3 2 0 2 2 3 13 4 2 1-1 13 1 5 3 1-1 5 1 8 5 1 2 8 2 2 3-2 2 1 2-4 1 0 2-2 1-9-1-2-5 1 2-2 1-7-5-4 0-3-3 1-1-3-1 2 1-1 1-15 1 13 1 2 2 5 0 2 4 2 1-2 4 2 0 2 3 2-1 5 3 9 0 2 2 1 8 2 1 7-1 3 2 7 0 5 4 4 0 8 4 3 0 2 2 7-3-2-1 2 1-3 1-6-3-1-3 1-1 1 1-1-1 1-1 4 2 8 0 5 3-1-1 1-1 4 1 10-4 16-1-6-1-2 2-5-3-1 2-2 0-14-11-1 1-3-1 5 6-1 1 1 1-4 2-10-3-2 1-7-2-6 1-9-8-7-4-2-3-6-3-1-3 2-1 3 2 7 0 6 6 1 0-1-4 2-2 2 1 4-1 3 2 3 0 3-2 2 1 3-1 1-3 4 4-1-2 1-1 5 3 6-1 3 2 1-1 2 2-1 2 1-1 2 1-1 1 2-2 5 3-1-1 1-1 2 1 2-1 4 5-1 3 2-2 6 6-1 2-2-2 2 5 5-1 0-1-9-9 1-1 32-1 1-1 112-1-42 0-13-2-97-1-8-9 1-1 8 0 8-2 16 0 1 1-1 2 27 0 1-1 22 0 1-1 12 1 1-1 27 0 1-1 19 0 1-1 14 1 1-1-24 1-1-1-46 0-1-1-31 0-1-1-60 1-7-6 7-2 27 0 1-5 26 1 1-1 24-1 16 3 16 0 1-1 27 0 5-2 25-1-25-1-1-1 0-13 1-1 27 0 1 1 0 10 37 5 43-1 4-1-1-42 2-5 23 0 1 1 1 39 29 4 9 0 1-1-8-1-3-2-6 0-1-3-2 2-3 0-2-2 3-5 2 0 1 2 2-2 6 1 12-1 1 8 1-6 4-1 3-4-1-2-1 1-4-1-1-3-2 4-8-1-2-2-6 0-3-2 3-5 9-1 20 1 14-6-13 0-1-2-2 2-9 0-1-1 1-7 25-1 1-1 7 1 7-2 1 4 2-12 3-6-2-5-17 0-1-1-14 1-1-2-2 0-1 2-18 0-7-7 25-2 1 2 2 0 1-2 34-2 2-5-18-1-1 1-39 1-1-2-2 0-1 2-40 1-1-7 1-1 19 0 1-1 23 1 9-2 7 1 1-1 23-1 1 5 3-5 16-1 2-5-8-1-21 0-2 1-1-1 2-3-3 4-7 0-1-4-2 0 1 1-1 3-5-1 2-3-2 0-2 4-14 0-1-1 2-3-2 0-2 4-14 1-1-1 1-3-2 1-3-1-1 4-11 0-1-2 2-2 5 0-7 0-3 4-14 1-1-1 2-4-4 5-8 0-1-4-5-1-3 1 2 1-2 3-14 0-1-1 1-2-3 3-5 1-10-1 4-6 10-1 31 0 2 1 6-2 1 1 1-1 33 0 1 2 5-3 10 0 1 1 1-1 15 0 1 1 10-2 2 2 1-2 14 0 17-2-3-4-28 0-1-1 1-2 25 0 0-1-121 0-1-1 1-1 119-2-207 4-1 1-416-1-1-1 1-10 252 0 1-1 155 0 1-1 108 0 3-1-219-1-1-1-301 0-1-1 1-10 291 0 1-1 138 0 1-1 97 0 9-1-187-1-1-1-349 0-2-2 1-9 253 0 1-1 110 0 1-1 115-1-177-1-1-1-282 0-1-1 1-10 208 0 1-1 114 0 1-1 138-1-161-1-1-1-313 0-1-1 1-10 215 0 1-1 144 0 1-1 141-1-146-1-1-1-422 0-1-1-17 0-1 1-38-1-5 1-1-2-29 0 1 1-1 1-4 0-1-2-12 0-1-1-15 1-1-1 1-9 593 0 1-1 141-1-118-1-1-1-638 0-2-5 1-7 615 0 1-1 139-1-121-1-1-1-144 0-1-1-488 0-2-2 1-9 582 0 1-1 166-1-125-1-1-1-119 0-1-1-504 0-1-1 1-10 573 0 1-1 184-1-130-1-1-1-111 0-1-1-516 0-1-1 1-10 606 0 1-1 215-1 0-1-221-1-1-1-601 0-1-1 1-10 680 0 1-1 182-1 0-1-204-1-1-1-659 0-2-9 1-2 671 0 1-1 189-1 0-1-187-1-1-1-673 0-2-8 1-3 633 0 1-1 81 0 1-1 99 0-5-1-183-1-1-1-626 0-2-6 1-5 202 1 11-4 4-3 5-7 8-3 15 1 23 4 30 0 1 1 14-1 15-4 15-1 21 4 160 3 1 1 33 1 36 5 21 1 1 1 20 0 1 1 42 0 1-1 22 0 19-2 72-1-160 1-1-1-34-1-28-4-30-1-1-1-83 0-1-1-28 0-1-1-60 0-17-4-20 0-18 5-40 0-32-5-14 0-5 2-9 8-8 3-22 0-15-2-10 1-156-1-2-4 1-8 108 1 16 2 33 0 1-1 24 1 1-1 10 0 7-3 8-10 6-3 15-2 11 0 14 7 15 2 35-2 20-6 18-1 32 11 17 0 1 1 16 0 1 1 32 1 1 1 123 0 1 1 22 0 20 2 48 1 1-1 34 0 17-2 176-2-59 0-1-1-380 1-1-1-19 0-30-3-16 0-11-2-21-8-17 0-28 7-18 2-28-2-12-7-22 0-13 3-12 9-7 2-25 0-9-3-16 3-29 0-16-2-94 0-2-2 0-8 3-2 77 0 1 1 49 2 17-4 29-13 10-2-13 2-15 6-21 6-25 0-16-2-96 0-1-1 1-10 95-1 1 1 19 0 11 2 10 0 21-6 15-8 14-4 0-1-14 4-10 5-18 5-21 0-12-2-112 0-1-1 1-10 113-1 21 3 10 0 13-2 25-12 8-1-9 1-23 9-17 1-25-3-117 0-1-1 0-10 1-1 97 0 13 2 28 0 3 1 16-2 24-8 31 0 25-4 16-1-17 1-17 3-35 0-9 1-17 5-17 1-1-1-21 0-13-2-107 0-2-10 1-2 114 0 14 2 21 0 15-5 10-1 15 1 27-4 41 1 30-4 33-7-34 7-24 3-30 1-10-2-11 0-13 3-25 0-25 4-27-3-121 0-2-8 1-4 127 0 10 2 20 0 52-6 10 0 17 3 17 0 21-5 7 0 36-11-25 7-23 1-5 3-11 3-21 0-20-2-1 1-64 3-18-3-129 0-2-6 1-6 120 0 12 2 69-1 1-1 29-1 24-3 8-3 2-2 0-4 4-3 3 0-2-1-19 1-8 2-5 6-5 2-31 4-56 1-1-1-16 0-9-2-31 0-1-1-88 1-2-5 1-7 121 0 12 2 51-1 18-3 17-8 24-6-22 4-12 5-15 4-37 1-1 1-2-1-20 0-24-3-110 0-2-2 1-9 120 0 15 2 36 0 21-4 11-10 4-2 50-2 0-1-2 1-51 1-8 3-7 7-10 3-51 0-1-1-18 0-17-2-93 0-1-1 1-10 85 0 10 2 27 0 15-3 14-1 30-13-12 3-17 7-20-1-19 4-24 0-22-3-68 0-1-1 1-10 60 0 12 2 12 0 19-5 9-5 19-1 29-6-8 0-22 5-22 1-6 3-21 4-32-1-14-2-36 0-2-11 1-1 72 3 8-2 10-6 39-8 21-1-32 2-29 5-17 6-26 0-11-2-35-1-2-9 1-2 44 2 7-1 13-6 8-2 20 0 35-4 39 0-22 0-1-1-1 1-19 0-1 1-31 1-1 1-20-1-22 7-21 0-1-1-26 0-2-10 1-2 29-1 30-9 27-4 31 0 37 8 22 3 26 0 21-4 21-6 12-1-12 1-18 5-24 4-28 0-17-2-36-8-33-1-33 5-25 6-30 1-2-9 1-6 40-3 35-7 52 0 21 3 12 6 12 3 36 0 1-1 21-1 40-8 28-3 11 1 8 5 5 1 31-1 12-2 24 0 15 5 33 0 52 5 23 0 1-1 46-1 1-1 151 0 1-1 112-1-115-1-1-1-141 0-1 1-31 0-1 1-29 1-1-1-14 0-15-3-66-1-23-5-18 1-19 3-17 0-16-5-16 0-19 2-40 7-20 2-52 0-22-7-15-2-20 0-1-1-38 1-36 6-37 2-2-6 1-7 14 0 36-4 30 0 26-3 31 0 39 8 75 0 52-8 36-1 17-2 33 1 20 5 19 2 29 0 20-4 15 0 19 6 12 2 46-1 1-1 67 0 1-1 112 0 1-1 131-1-124-1-1-1-159 0-1 1-30 0-1 1-35 1-37-7-16 0-19 3-19 0-8-2-15 0-15-4-20-1-1 1-20 0-23 3-36 1-50 6-14 0-1-1-66 1-36-6-24 0-24 3-55 0-10 2-22 1-2-6 0-7 2-2 16-4 16 0 1-1 9 0 28 5 13 0 30-5 55 0 18 3 21 1 7 2 23 0 16-7 16-3 13 0 5 6 7 2 38 0 19-2 42 0 1-1 22-1 8 2 31 0 1 1 34-1 44 6 26-1 1-1 327-3-131-1-1-1-108 0-1 1-83-1-17 2-29 0-24-3-36 0-1-1-20 0-1 1-11-2-24 0-13 2-26-1-28 3-27 0-6-2-2-3 0-3-3-1-24 0-57 7-34 0-1-1-24-1-1 1-40 0-32 4-13 0-28-5-13 0-18 2-12 3-2-3 0-11 2-2 25-1 25-9 11 0 8 8 60 1 20-2 26-6 19-2 24 1 25 5 16 0 12-2 32 0 18 3 18 6 13 2 56-1 1-1 33 1 14-5 10 0 12 4 10 0 10 2 40 0 9-2 106 1 1-1 69 0 1-1 165-1-136-1-1-1-137 0-1-1-84 1-15 2-26 0-14-2-9-3-13 0-11 4-98 0-24-5-23-3-54 1-15-3-27-1-1-1-21 1-19 5-24 4-36 0-1-1-21-1-11-5-11-1-12 2-18 6-28 1-1-1 0-11 3-2 16 0 8-2 22-2 27-7 22-1 15 2 26 0 37-4-39 2-1 1-61-1-21 5-54 6-1-1 0-12 40-15 8-1-16 3-32 10-2-11 1-4 34-4 25-7-22 6-37 4-2-9 1-3 38-2 44-13-42 11-40 2-2-10 1-3 29-4 30-11 8-1 0-1-14 3-16 6-21 4-16 0-2-7 1-6 19-2 59-13-40 8-38 4-2-7 1-1 10 0 1-7 27-3 26-10-24 8-29 3-1-2-10-1-2-2 1-7 24-1 0-4 3-2 50-5-51 5-2-1 1-5 14-1 0-3 4-2 54-4 40-7 69-1-2-1-1 1-30 0-1 1-39 0-37 7-56 4-1-1 0-10-3-1 1-1 57-1 25-5 35-2 22-6 13-1-14 1-24 6-31 1-23 4-38 1-1-1-22 0-1-1 0-12 1-1 26 0 1 1 68-1 1-1 14 0 13-5 10-2 13 0 11-2 35 1 9-2 14 1 22 5 51 1 20-7 25 0 24-3 20 0 1 1 46-1 13-3-1-1-8 3-8 1-66 0-12 2-33 0-22 7-44-1-29-5-20 0-8 2-29-1-12 2-16 0-22 5-18 0-1 1-88-1-3-2-8-1 3-11 32 0 1 1 23 0 1 1 48 0 17-3 63-2 7-2 14 0 26 4 17 1 27-6 28-1 1-1 16 0 25 3 20-1 17-3 36-3 15-4-21 4-55 6-24-1-1-1-36 0-1 1-26 1-13 3-12 0-1 1-30-2-11-2-13 0-17 3-65 1-1 1-49-1-1-1-56 0-1-1 0-11 1-1 27 0 1 1 23 0 1 1 84 0 1-1 18 0 8-2 18 0 19 3 45 0 1-1 32-1 23-5 34 0 14 2 37-2 5-2 7-6 6-2 14-1-11 0-10 2-13 7-36 2-30-3-1 1-13 0-35 6-92-1-1-1-16 0-9 2-70-1-1-1-81 0-5-12 1-1 51 1 1 1 70 0 1-1 149 1 26-3 17-6 24 0 1 1 30-1 23-7 19-2-20 2-21 5-17 0-1 1-35-1-16 3-7 3-16 2-276-1-9-2-14 1-1-1-39 0-1-1-57 1-1-1 0-10 1-1 1 1 101-1 2 5 6 4 4-1 3-3 2-5 48 1 1 1 63 0 1-1 161 1 24-4 63-3 21-4 18-1 13-3 18-1 9-2-10 2-20 1-16 3-22 1-9 2-55 2-38 4-99-1-1-1-23 0-1 1-149-1-4-3-3 0-5 3-105-1-1-1 1-10 67 0 1-1 25 0 1-1 49 0 1 1 97-1 1 1 26 0 1 1 76-1 1 1 25 0 1 1 37 0 18-2 21-5 10-1 32 1 1-1 25-1 15-2 14-6 4 0-3-1-16 6-17 2-56-1-44 7-62 0-1-1-22 0-1-1-125 0-1-1-193 1-8 1-2-8 1-4 72-1 1-1 67 0 1 1 104-1 1 1 36 0 1 1 68-1 17 2 33 0 27-3 12-3 32-1 36-6 21-5-47 8-23 1-1 1-23 0-32 4-53 0-1-1-68-1-1-1-40 0-1 1-216-1-1 1-22 1-1-1 0-10 1-1 63-1 1-1 70 0 1 1 101-1 1 1 89 0 1 1 35 0 1 1 49 0 26-3 18 0 1-1 15 0 18-2 19-5 12-7-5 1-15 7-25 4-34 0-1 1-25 0-1 1-68 0-1 1-40-2-1-1-19 0-1-1-59 0-1 1-38 0-1-1-127 1-8-1-1 1-50 1-2-2 0-10 1-1 144 1 1-1 36 0 1-1 45 0 1 1 86-1 28 3 120-1 11-3 15-12 7-3 32 0 21 3 10 0 15-3 44 0 1-1 24 1-9-2-26 1-1 1-38-1-9 2-63-2-10 2-6 5-13 6-16 3-122 0-13-2-29 0-1-1-66 0-16 2-84 0-1 1-35 0-18-2-51 0-1-1-14 0-2-9 1-2 101 0 1 1 24 0 1 1 35 0 1-1 81 0 1-1 28 0 1-1 40 0 17 3 10-1 64 1 1-1 18 0 20-2 7-2 8-7 6-2 33-4 71-1 27 4 27 0 23-5 28 0 1 1 25-1 1 1 14 0 28 3 37-1 12-2-18 2-41 0-30-3-62-1-18 4-24 0-25-3-25-1-1 1-28 0-1 1-20 0-1 1-21 1-17 3-15 7-11 2-103 1-7-2-80 0-10 2-31 0-1 1-118-1-1-1-35-1-1-1-47 0-1-1 1-10 98-1 1 1 43 1 1 1 29-1 1-1 38 0 1 1 27 1 1-1 32 0 1-1 26-1 27 3 15-2 78 1 58-10 10 0 34-4 50-2 1-1 14 1 5 2 20 3 15-1 16-4 10 0 1-1 60 3 1 1 78-2-78 1-1-1-16 0-1-1-30-1-1-1-24 0-19 4-11 0-21-5-24 0-18 3-20 0-45 5-11 0-53 8-34 0-15-2-43 2-12-2-21 0-15 2-48-1-1 1-69 1-1-1-16 0-18-2-51 1-1-1-20 0-1-1-53 0-2-2 1-9 89-2 1 1 21 0 19 2 48-1 1 1 35 1 18-2 55 0 1 1 40 1 20-7 12 0 9 3 15 2 29 0 11-2 55 0 36-4 32 0 28-7 16 0 15 4 10 0 22-4 26 4 28 0 1 1 22 0 1 1 25-1 1-1 42 0 11-3 8 0-11 0-11 2-27-1-19 2-31 0-1-1-35 0-26-5-20 0-9 2-9 0-11-4-13 0-36 9-26 0-21 3-21 0-1 1-41-1-1 1-23 0-1 1-24 0-22-4-13 0-25 5-6-1-64 1-18-2-20 0-14 2-48 1-23-4-41 0-1 1-90-1-2-11 1-1 84-1 1 1 28 0 1 1 18-1 1 1 32 0 1 1 103-1 1 1 20 0 1 1 36 0 21-3 34 0 1 1 77 0 17 2 33 0 26-3 25-7 12-1 17-4 39 1 31 7 37 2 1 1 17 0 1-1 29-1 14-2 36 1 16 2 43 0 1-1 24-1-62 2-30-3-33-1-1 1-50 2-1-1-20-1-12-3-15-1-17-4-10 0-1-1-11 0-1 1-25-1-17 3-14 0-22 6-21 3-130 1-1-1-26-1-1 1-27 0-1 1-26-1-1 1-149 1-34-5-37 1-1 1-70-1-1-1-11 0-1-10 1-1 78-1 1 1 84 1 1 1 78-1 1 1 85 1 1-1 47-1 1 1 46 0 1 1 111 0 28-5 15 0 17-3 62-1 8 1 24 7 40 0 12-2 35 0 13 2 27 0 24-3 24-12-7 1-24 9-18 2-31 0-16-2-81 1-27-7-11 0-1 1-31-1-1 1-36 1-25 4-88 0-1 1-51 0-1 1-151-1-1 1-118 1-38-5-32 1-1 1-73-2-2-3 1-8 71-1 17 2 62 0 1 1 83-1 1 1 15 0 22-3 8 2 34 0 1 1 78-1 19 2 140 0 9 1 38-5 38-2 16 3 19 0 14 3 66 0 1-1 43 0 12-2 12 0 34-8 18 0-20 0-21 5-35 1-1 1-69-1-1-1-46 1-1-1-23 0-29-5-35 3-9 2-131 0-1 1-187-1-11 2-124 0-28-3-61 1-1-1-38-1-1-10 1-1 24 0 1-1 39 0 20 2 73 1 1-1 23 0 11-2 49 0 1-1 21 1 9-2 21 0 1-1 13 1 18 4 70 1 1 1 195 0 28-3 20 0 15 3 18 0 12-2 68 0 1-1 24 0 10 2 28 0 24-3 25 0 1 1 20 0 1 1 60-1-66 0-19-2-60 1-17-3-53 0-1-1-46 0-17 3-32-1-1-1-43 0-1 1-179 0-1 1-67 1-1-1-21-1-19-6-10 0-9 2-24 0-13-2-9 2-16 0-13 4-43 0-15 2-37 0-27-4-25 1-1 1-28 0-1-1-32-1-1-1 1-10 60-1 1 1 60 0 12 2 12 0 22-4 14-7-14 5-27 3-25 0-22-3-72 1-1-1-20 0-2-6 1-5 26-1 1-1 47 2 1 1 62-1 9-2 6-3 4-7-3-2-7 6-12 4-24 3-36-2-1-1-54 1-19-2-1-1 0-10 5-2 30 0 20 3 22 0 10-2 8-5-1 1-3-1-7 3-63 0-1-1-20-1-1-10 4-2 48 1 13-5 3-3 0-3-2-2-4 5-4 2-20 4-19 1-18-2-1-8 10-7-1-6 15-12 0-18-5-2 0-16-3 0-2-5-12-4-8 1 0 15-3 1-1-1 0-20-15-4-17 6-1-1-1-13 8-5-1-1-5 2-2-1-3-91 6-3 4-4 0-6 8-5 2-3 0-16-3-4-9-4-8-6 0-66 5-3 0-4 8-7 0-9 7-8 0-10-6-7-11-5-5-14-8-11 9-2-8 0-1 2-15-12-13-6-4 0-1-1 0-13 10-2-15 0-4-2 6-13 17-1-16 0-1-3 2-11 1-1 20-1-20 0-1-1 0-13 1-1 22-1 1 1 0 53 3 0 1-69 5-1-5-1 0-11 3-3 11-1-11-1-3-3 0-11 7-1-7-1 0-14 8-1-8-1 0-14 1-1 18 0-1-1-17 0-1-1 0-11-2-1-2 1 0 11-1 1-27 1 27 0 1 1 0 13-1 1-19 1 19 0 1 1 0 14-1 1-22 0 22 0 1 1 0 11-5 3-24 0-1-10-5-4-6 0-4 3-2 4 0 4 2 4 4 3-3 3-5 11-5-2-15 1 4 1 15-1 1 1-3 15-4-1-10 1 14 2 0 13-1 1-10 0 11 2 2 13-10 1 2 1 8-1 2 7 4 7-4 2-9 0 4 2 0 12-2 2-13 4-11 7-5 5-7 0 5 2-7 9-5 10-1 5-12 6-5 6 0 11 7 7 0 9 7 7 0 4 6 4 0 65-7 6-11 5-2 3 1 19 7 4 2 8 9 6-1 31-1 1-12 0 12 0 1 1-2 58-2 2-5 1 7 3 0 10-1 1-6 0-1-2-11-1-16 3-28 0-1 1-26 1 39 2 1 1-3 3 0 4-5 1-3 3-30 1-1 1-29 0-1-1-40-1-1-1-42 1-1 1-41 0-20-2-33 0-1 1-29 0-1 1-34 0-1-1-31 0-1-1-85 0-1 1-260 0-1 1-73 0-1 1zM1826 1844l2-1 5 4-2 1zM1336 1831l2-2 8 1 1 2-8 1zM1458 1821l2-2 2 1 4 6-2 1-4-2zM1266 1817l-5 8-5 1-4-1 1-7 2 0 1 3 2-4 6-1zM1286 1812l-6 11-9-4-3 5-4-1 3-6 4-1 5-8 1 3zM1255 1798l1 7-3 2-1-7zM1491 1798l4-1 5 5-1 1-7-3zM1281 1796l1 1-2 4-4 3-1-1 2-4zM1277 1797l-3 6-3 2-12 2-2-1 2-6 3-3 9-1zM1716 1795l2-1 3 2-2 3zM383 1791l-29 29-2-1-4 5-4 2-2-1 3-3-1-3 4-2 13-14 2-1 2 1-4 4 3-3 5-2 3-3-3-1 12-9zM1288 1787l4 0 5 3-4 8-4-1-5-5zM1839 1790l3-5 10 0 1 1-1 6-11 0zM1873 1789l4-5 5 1-1 6-7 0zM1856 1791l4-7 14 0 1 1-4 6-11 0-1 1zM1954 1787l1-6 6 1-4 6zM1976 1787l4-7 10 1 5-1 1 1-3 4-1-2-3 4-9 1zM1978 1781l-4 7-14 0-1-1 4-6 8-1zM1942 1786l4-6 2 0 1 3 2-2 2 1-1 6-2-2-2 2zM1997 1779l1 7-4 1-1-2zM397 1780l-10 9-3-2 11-8zM1927 1784l3-6 10 1 5 2-4 6-10-1zM2068 1778l1-1 10 0 1 4-3 3-8 0zM2066 1777l1 6-3 1-1-2zM2097 1781l3-5 10 0 1 1-1 6-12 0zM2081 1779l6-3 11 0 1 1-2 4-4 3-10 0zM1914 1777l2-1 3 1 1 2 4-2 5 2-2 4-4 2-2-3-2 2-3 0zM1288 1777l-5 7-11 2-2-1 0-4 3-4 10-1zM2047 1781l4-6 13 3-3 5-7 0zM2031 1779l3-5 5 0 1 2 1-2 7 2-3 5-4 0-1-2-1 2zM2032 1773l1 1-4 6-2-2 0-4zM1914 1774l1 11-9 1 8 0 1 1-1 1-17 0-1-1 1-1-11 0-1 1-3-1 0-10 1-1 10 0 9-2 11 0zM2137 1775l1-6 14 2-3 6zM1837 1776l1-7 10 0 1 1-4 7zM1834 1769l2 1-1 7-5-2zM1800 1770l2-1 7 4-3 1zM1864 1775l4-7 7 0 1 2 2 0 1-2 3 1 0 3-2 3-2-2-2 0-1 3-10 0zM1867 1769l-4 7-15 0-1-1 4-6 13 0 1-1zM1815 1773l3-6 9 1 5 2-3 6-10-1zM1312 1767l3 0 2 2-3 4 3-1 7 1-6 12-3 3-13-4zM1969 1771l0-3 2-3 15 0 1 1-4 6-13 0zM1954 1766l1-1 11 0 2 2 0 3-2 3-11 0zM1801 1767l3-2 7 1 1 3 1-2 4 1-4 6-1-3-1 3-3-3-6-2zM1998 1765l-1 6-4 1-9-1 4-6 4-1zM1935 1770l3-6 12 1 2 2-3 5zM1791 1765l4-1 5 4-5 1-1-1 1-1-1 1zM1310 1768l-9 16-7-3-1-2-3 4-3-1 4-6 5-1 7-11 2 1 1-1zM1919 1767l3-5 12 2-1 6-13-1zM2070 1768l3-5 4-2 12 0 1 1-4 7-15 0zM2055 1767l3-6 7 1 1 2 2-2 5 1-4 6zM1914 1767l1-6 6 2-4 5zM2110 1761l-1 7-5 0-1-3-2 3-10 0-1 1-3-1 4-7 12 1 1-2 3 0 1 1-3 5 4-6zM2039 1764l3-5 12 2-1 6-13-1zM2027 1764l1-6 7 0 5 2-3 6zM1449 1761l6-3 4 6-4 1zM1281 1759l-4 7-10 2-6-1 2-5 3-3 6-1zM1787 1758l1-1 10 0 1 8-1 1zM1283 1764l1-7 6-1 9 1-4 7-4 1zM2143 1761l3-6 14 2-3 6zM1882 1757l8-2 23 1 1 1 0 12-5 2-1-1-25-1-1-1zM1305 1755l1 2-2 5-5 1-1-2 4-6zM2138 1754l2 0 2 3-1 4-4-1zM1840 1754l1 1-3 5-1-5zM1875 1755l2-2 4 0 1 6-3 1-2-4zM1855 1760l5-7 14 0 1 1-4 6-10 0-1 1zM1858 1754l-4 7-15 0-1-1 4-6 10 0 2 2 1-3zM1823 1757l4-4 5 0 5 2-2 6-11-1zM1337 1753l1 3 10 3-5 10-11-7 2-6zM1896 1753l1-1 16 0 1 1-1 1-16 0zM1806 1757l5-6 11 1 2 2-3 5-6 0-3-3-1 2zM1952 1756l2-6 7 1-4 7-3 0zM1943 1754l3-4 2 2 2-2 2 1-1 6-5 0zM1799 1756l1-6 5 0 3 2-3 5zM1976 1756l4-7 9 0 3 3 1-3 2 1-3 6-12 0-1 1zM1979 1750l-5 7-4 0-1-2-2 0-1 2-7-1 4-6 13 0 1-1zM1927 1754l3-6 15 2-4 6-4 0-2-3-2 2zM1732 1752l4-3 16-1 6 3 8 1 3 2-1 1-6-1 1 4 7 4 1 6-3 2-8-2-2 1-6-4-3 2-5-8 1 2-1 2-5-5-4-1zM1439 1749l3-1 5 2-6 1zM1386 1752l-5 10-11 4-2-1 3-6-2-5 4-7 2 2zM1323 1747l3 2 0 2 5 0 4 2-5 8-4-5-7-2zM2079 1753l4-7 14 0 1 1-3 6-12 0-1 1zM2067 1748l4-2 7 0 2 5-3 3-9 0zM1914 1747l4-1 1 3 2-2 6 0 1 3-3 4-10-1zM2096 1751l4-5 3-1 7 1-1 7-5 0-1-2-2 0-1 2-3 0zM2046 1751l4-6 15 2-4 6-4 0-2-3-2 2zM1406 1747l3-3 4 0 7 5-3 1 1 1-1 1-2-1-1 1zM2030 1749l4-6 4 1 1 2 2-2 7 2-3 5-8 0zM2027 1743l5 1-3 6-2-1-1-5zM1313 1743l7 4-4 8-3-1-4-5zM2169 1743l2-1 6 1-1 9-3-2-2 1-5-3zM1359 1742l13 5-4 8-3 0-3-4-7-1zM2150 1746l4-5 2 2 2-2 10 2-4 6-12-1zM1882 1752l2-9 2-2 2 1 24-1 2 4-1 7-17 0-1 1-10-1-2 1zM1799 1752l-1 1-22 0-7-3-3-3 0-2 2-3 19 0 1-1 8 1 2 3zM1256 1741l1 2-5 7-1-7 2-2zM2000 1740l25 0 2 6-1 8-23 1 23 0 1 1 0 13-1 1-22 0-1 1-5-1-1-19zM1768 1741l1-1 7 1-1 1zM1767 1740l1 1-2 5-2 1-2-2zM2136 1741l3-2 10 1 3 2-4 5-5 0-1-3-4 2zM1715 1744l8-3 8 0 1-2 16 1 13 7 1 2-3 1-6-2-10 0-14 3-6-1-6-3zM1726 1740l-9 3-3-1 1-2 6-1zM1275 1740l-5 8-2-2 1 2-1 1-9 1-5-1 4-8 9-1 2 2 1-2 3-1zM1833 1741l1-3 14 0 1 1-3 6-11 0zM1292 1739l-5 8-10 0-1 1-4-1 2-5 3-3 6-1zM1864 1744l5-7 14 0 1 1-4 6-12 0-1 1zM1867 1738l-4 7-8 0-1-2-2 0-1 2-3-1 3-6 1 3 3-3 10-1zM1815 1742l3-5 11 1 2 2-2 5-10-1zM1799 1740l3-4 9 0 5 2-3 5-11-1zM1675 1737l4-1 6 4 1 3-3 1-5-2zM1624 1736l1 4-5 1-1-1zM1309 1742l4-6 7 1-7 6zM1310 1737l-2 4-5 4-6 0-1-2-1 0 1 2-1 1-5-1 4-7 1 3 2-4 6-1zM1799 1735l1 1-3 5-2-5zM1396 1736l2-1 1 2 9 6-3 5-5-3-4 0-3-3zM1985 1740l3-6 2 2 2-2 9 1-3 6-6 0-1-2-2 2zM1967 1741l5-7 14 0 1 1-4 6-13 0-1 1zM1970 1735l-4 7-14 0-1-1 3-6 10 0 1-1zM1935 1738l3-4 8 1 4 6-1 1-11-1zM1783 1735l10-1 2 2-1 1-10 0zM1772 1735l1-1 8 1-1 1zM1694 1733l2-1 4 3-5 1zM1348 1732l4 4 3 1 3 5-4 8-6-1-1-1 1-5-4-3zM2071 1737l3-6 4 0 1 2 2 0 1-2 8 1-4 6-4 0-1-2-3 2zM2063 1733l1-2 9 1-4 7-3 0zM2055 1735l3-4 4 3 1 3-7 1zM1625 1737l2-1 1 2 2 0 3-2 6 0 3-2 4 0 8-3 3 1 3-1 6 4 6 0 4 4 0 2 12 8 3-3 3 0-3-3 4-1 4 3 10 2 5 3 4 1 8-1 4 4-2 2 8 1 2 4 4 1 3 3-3 2 1 1 7-1 5 4 6 0 2 3 8 2 6 10-2-3 2-3 4 1 5 6 1-2 6 5 1-6 2-3 7 7-4-7-8-9 1-1 19 8 3-2 3 2 3-1 5 3 5 1 11 11-1 1 10 8 4 8-1 1-3-3 1 1-2 1-7-5-2 1-8-6-2 1-13-4 2 8-4 1-7-4 1 1-1 2-5-4-1 2-3-3-3 2-8-6-1 1 2 3-5 1-4-3-1 2-12-5-2 2-13-3-3 1-4-3 2-6-1-5-4-4-1 2-4-4-9-1-9-10-1 1-3-2-1 1-11-3-3 2-6-1-1 2-1-1 1 1-1 1-3 0-7-5-3 1-15-17-2 0-2 3-2-2-2 1-4-2-8-1-13 3-1-2-6-3zM2109 1730l4 0 1 1-3 6-5 0-1-2zM2088 1737l3-6 6-1 10 1-4 7-14 0zM1820 1733l3-4 3 3-1 2zM1938 1733l3-5 5 5-1 1zM1690 1729l8-1 3 4-1 1-7-1zM2038 1735l5-8 14 0 1 1-6 9zM2024 1733l0-3 2-3 14 0 1 1-5 8-10-1zM1919 1738l3-6 2 1-2-2 3-4 14 0 1 1-4 6-4 0 4 1-3 5zM1908 1729l1-2 13 0 1 1-6 10-4 0zM1803 1733l4-6 13 0 1 1-3 6-14 0zM1790 1728l1-1 13 0 1 1-4 6-7 0zM1432 1732l3-5 2 1 6-1 5 4-4 7-2 0-3-3-4 0zM1334 1727l7 1 6 4-5 8-7 0-6-4zM2175 1735l-4 1-2-2-8 0-3-2 3-4 8-2 3 2zM2142 1731l3-5 14 2-3 5-7 0zM1773 1733l4-5 7-2 4 0 5 7-1 1-18 0zM1703 1730l3-4 14 0 1 1-4 6-11 0zM1324 1726l2 2 1-1 5 1-6 9-1-2-4-2zM2224 1726l-3 9-11-1-1 1-32 1-3-6 1-2 1 1 7-2 26-1 1 5 2-5 7-1zM2133 1726l8-1 2 2-2 4-2 1-4-1zM1737 1732l0-3 3-4 14 0 1 1-3 6-7 1zM1735 1726l-1 7-14 0-1-1 4-6 10-1zM2001 1735l7-11 11 0 5 8 1 5-1 1-18 0-4-1zM1887 1736l4-7 5-5 9 1 6 10-1 2-22 0zM1780 1725l-7 7-3-1 4-7zM1773 1725l-4 7-15 0-1-1 4-6 12 0 1-1zM1626 1727l3-1 4 2-1-1 1-3 2 2 4-1 4 3-1 1 2-1 6 4-5 2-6 0-6-2zM1386 1724l10 9-1 2-3 0 3 1-3 6-6-3-5 1-3-2zM1824 1727l2-4 2 0 1 2 2 0 1-2 9 1-4 6-5 0-1-2-4 2zM1358 1724l1-1 9 1-3 3-3-1 2-1zM1856 1728l4-6 14 0 1 1-4 6-14 0zM1839 1729l1-3 4-4 13 0 1 1-4 6-5 1zM1613 1723l1-1 4 1 21 12-7 1-8-4zM1383 1722l1 4-7 13-4-1-1-6-3-2-1-5 2-2zM469 1731l10-3 7-6 9 1 2 4 3 2-3 7 3 3-10 8-1-2-5-2-8-9-3 1zM1877 1728l1-7 14 0 1 1-3 5-3 2zM1654 1726l3-4 2 1 6-1 2 2-1-1 3-2 5 2 10 8 14 7 8 1 2 3-4 2-1-1-4 1-9-5-8-1-4-3-1 1-10-1-10-5zM1419 1725l4-4 8 4 2 3-3 4-5-4-4 0zM1359 1722l1-1 8 1-1 1zM1268 1722l-3 6-4 3-10-1 0-6 2-2 1 3 1-3 9-1zM1937 1721l1-1 6 1-2 3zM1268 1729l1-8 11-1 1 2 2-2 2 1-4 7-12 2zM1959 1725l4-6 3 0 1 2 2 0 1-2 8 1-4 6-4 0-1-2-2 0-1 2zM1942 1725l4-5 5-1 10 1-1 3-6 4-10 0zM1580 1725l10-4 14-2 1 2 8 4 3 4 3 1 4 4 0 2-5 4-5 1-6-3-3 1-1-1 1-1-2-1-8 2-2-4 1-1 3 1-3-3-5-2-3-3zM2011 1721l3-3 3 3-1 1zM1993 1724l4-6 14 0 1 1-6 6-12 0zM1976 1725l2-4 4-3 13 0 1 1-5 7-14 0zM1610 1719l3-1 6 4-2 1zM1404 1722l3-4 10 1 3 2-3 5zM1303 1719l-3 6-3 2-1-3-2 3-6 1-5-1 5-8 7-1zM878 1719l8-1 5 2-9 2zM1391 1719l7-2 7 1-3 4-3-2zM1301 1725l5-8 2 2 2-2 10 1-4 6-10 2zM2125 1716l5 5 4 8 2 7-1 3-12 0-11-2 5-12zM2061 1723l5-7 14 0 1 1-3 6-9 1zM2052 1718l1-1 5 1 1-2 6 1-5 7zM1913 1717l1-1 9 1-1 1zM1338 1716l-4 6-7 1-5-1 0-4 2-2 10-1 1 2 1-2zM2125 1715l-7 7-5-1-6 2-3 0-1-2-2 0-1 2-20 0-1-1 4-7 15 0 1 1-2 3 3-4 1 2 2-2 11 0 1-1 1 1-1 2 2-3zM2032 1716l2-3 3 0 9 4-1 1-12 0zM2032 1714l-3 4-10-1 9-4zM1356 1714l-4 6-3 0-1-4 0 3-2 2-8-1 4-6 10-1zM2150 1716l3-4 2 0 7 5-1 1-10 0zM1670 1713l1-1 7 1-3 4zM2133 1717l4-6 13 0 1 1-4 6-13 0zM1694 1717l3-6 13 0 1 1 0 3-3 3-13 0zM1677 1717l4-6 13 0 1 1-4 6-13 0zM1442 1714l8-3 9 1-3 6-3 0-1-3zM1374 1712l-4 6-3 1-10 0-1-1 3-5 2 1 2-2 9-1zM1728 1716l4-6 14 0 1 1-4 6-14 0zM1713 1716l0-4 2-2 14 0 1 1-4 6-12 0zM1391 1711l-2 4-3 2-9 1-3-1 3-6 6-1zM1762 1715l4-6 14 0 1 1-4 6-14 0zM1763 1709l1 1-3 5-1-5zM1745 1716l4-7 8 0 3 3-3 4-8 1zM1665 1709l6 6-1 1 4 4-1 2-7-3 2-2-5-5zM1505 1710l1-1 11 0 5 2 7-1 5 2-2-1 7-2 9 2 7 5-5 1-6-2-5 2-4-2-2 4-1-1-9 1-11-6-6-1zM1797 1714l3-6 4 0 1 2 2 0 1-2 7 1-3 6-4 0-1-2-2 0-1 2zM1779 1715l2-4 5-3 11 0 1 1-3 6-8 1zM1409 1709l-2 4-3 2-4 0-1-4-1 4-3 1-3-1 3-6 8-1zM624 1712l4-3 6-1 18 0 1 1-2 1 2 1-9 3-4 4-8-1zM1831 1713l3-6 15 0 1 1-4 6-14 0zM1813 1714l5-7 14 0 1 1-4 7-15 0zM1410 1713l3-6 8 1-2 5-5 1zM1864 1713l5-7 14 0 1 1-4 6-11 0-1 1zM1848 1713l3-6 1 3 2-1 1-3 11 0 1 1-4 7-8 0-1-2-2 0-1 2zM1900 1712l0-3 3-4 14 0 1 1-3 6-12 0-1 1zM1898 1706l-1 7-14 0-1-1 4-6 7-1zM1515 1706l1-1 6 1-1 1zM599 1714l1-6 14 4-3-1-3-4 3-2 3 1-1 1 5-1 1 2 6 0 2 2-4 2 2 1-4 4-3 0-2 3-13-3zM1933 1711l4-7 6 0 1 2 2 0 1-2 6 1-4 6-2 0-1-2-7 3zM1936 1705l-5 7-14 0-1-1 4-6 13 0 1-1zM1989 1707l3-4 11 0 1 1-4 6-8 0zM1988 1703l1 6-3 1-1-2zM1967 1710l5-7 14 0 1 1-2 4-5 3-12 0zM1970 1704l-4 7-15 0-1-1 4-6 13 0 1-1zM1450 1706l2-3 10 1-3 5-7 1zM1260 1703l1 1-5 8-3-2-1 3-1-8 1-1 2 2 1-3zM696 1705l4-2 4 5-5 1zM595 1704l3-1 7 3-3 1zM2019 1708l4-6 10 0 1 1-1 6-13 0zM2002 1709l3-6 5-1 10 0 1 1-1 3-6 4-11 0zM2053 1707l4-6 15 0 1 1-4 6-15 0zM2056 1702l-5 7-14 0-1-1 4-6 7-1zM1480 1702l-3 5-4 0-2-3-1 4-6-1 3-5 6-1zM1279 1702l-5 8-13 2-3-1 4-8 14-2zM787 1702l1-1 16 0 11 2 2-1 32 1 6 2 2-2 2 1 25 0 12 2 15-1 6 2-8 12-2-1-19 1-17-2-5-2-6 0-17-4-12 0-13-3-7 0-5-2-4 1-9-2zM2090 1701l-4 7-5 0-1-2-2 2-8-1 4-6 5 1 2-2zM1296 1701l-2 5-3 3-8 0-1-2-2 3-4-1 4-8 1 3 1-3 6-1zM2123 1702l-3 5-15 0-1-1 1-1-2 2-5 1-10 0-1-1 4-7 15 0 1 1 4-2 10 0zM1633 1705l4-6 3 2 3 0 3 3-1 2 2 1-2 2-3-2-6 1zM1498 1700l-2 4-2-3 0 3-2 2-10-1 3-5 8-1zM1333 1698l1 5-3 1-1-1zM1314 1699l-5 8-1-2-1 2-6 1-7-1 5-8 8 0 1 2 2-3zM1621 1698l1-1 11 0 1 3-3 4zM1516 1698l-1 3-4 3-10 1-2-1 4-6 3 1 6-2zM1331 1698l-4 7-9 1-6-1 4-7 7-1zM1668 1702l4-6 14 0 1 1-4 5-9 1zM1653 1698l2-2 14 0 1 1-4 6-5 0-4-4 1-1-3 1zM1549 1704l5-3 8-1 4 1-1 3 4-4 4 2 13 2 6 3 1-1 3 1 1 3 5 4-3-3 1-2 1 1-1-1 1-2-6-4-3 0-3-6 1-1 7 2 10-1 8 6-3 2 10-2 8 5 6 7-4-6 1-1 3 0 6 3 3-1 6 3-1 1 9 3-10 1-5-5-2 0 5 4-2 3-5-1 4 4-2 1-6-3-1 1-5-2-1 1-8-9 2 4-1 1 2 1-3 2-10-2-6-3 1-1-2 1 1 1-2 2-5 0 1 1-1 1-2-1-1 2-6 0-3 2-7 1-3-3 4-2-7-4-5-6-2 0 1 3-1 5-7-7zM653 1707l0-10 1-1 3 1 10-1 1 1-10 11zM1703 1701l3-6 14 0 1 1-2 4-4 2-11 0zM1687 1698l6-3 3 3-1 1 2 0-1-1 1-3 7 1-4 6-11 0zM1534 1696l-1 3-4 3-9 1-2-1 1-4 3-2 6 1 5-2zM1349 1696l-4 7-6 1-4-1 1-7 8-1zM1737 1700l3-6 2 2 3-2 10 0 1 1-4 6-14 0zM1739 1695l-3 1 1 1-3 1-1 3-12 0-1-1 3-5 8-1zM1535 1700l3-5 5-1 8 1-2 5-8 0-1-3-1 0 1 1-1 3zM1348 1702l4-7 2-1 6 1-1 7-10 1zM1788 1699l4-6 14 0 1 1-4 5-9 1zM1771 1699l3-6 14 0 1 1-3 6-3-2 1-1-1-1-2 4zM1754 1699l3-5 5-1 10 0 1 1-4 6-14 0zM1604 1695l3-2 7 3-8 1zM1366 1693l1 2-5 6-1-6zM591 1694l10-1 6 2-4 3zM1822 1698l4-6 9 0 1 2 2 0 1-2 2 1-4 6-6 0-1-4-2 1 1 1-1 2zM1805 1698l4-6 14 0 1 1-4 6-14 0zM1604 1693l-1 2-6-1 5-2zM1570 1693l-3 5-4 0-1-3-1 4-8-1 3-5 6-1zM1385 1693l-3 5-3 2-9 1-4-1 4-7 8-1zM1857 1697l3-6 14 0 1 1-4 6-13 0zM1840 1697l3-5 6-1 10 1-4 2-5 0 5 0 1 2-2 2-13 0zM1908 1696l3-6 15 0 1 1-3 4-1-2-2 0-1 3-4 1zM1891 1696l2-3 6 1 0-2-5 1-1-1 1-2 15 0 1 1-4 6-14 0zM1893 1691l-3 2 1 1-2 3-10 1-6-1 4-1 0-2-2-1 2-2 4 0 1 2 8-3zM1571 1696l3-5 5-1 9 1-2 4-2 0-1-3 0 2-6 3zM1403 1691l-5 7-8 1-4-1 0-5 2-2 10-1zM1942 1695l4-6 14 0 1 1-4 6-14 0zM1925 1695l3-4 4-2 11 0 1 1-4 6-14 0zM1589 1693l3-4 4 1-1 5-4 1zM1411 1695l1-6 8 1-4 6zM1409 1689l2 7-8 1-1-2 2-4zM626 1693l6-4 5 3-5 3zM1976 1694l3-2 1-4 14 0 1 1-4 6-14 0zM1976 1692l-2 3-5 0-1-3-2 0-1 3-5-1 2-5 11-1 1 2-3 1zM2013 1693l1-3 5 1 2-4 9 1-4 6-12 0zM2013 1688l-4 6-13 0-1 1-2-1 4-6 13 0 1-1zM1435 1688l0 2-7 5-7 1-2-1 4-7 8-1zM2045 1692l3-6 14 0 1 1-3 6-2-1 1-4-6 1 3 1-1 3zM2047 1687l-4 6-10 1-6-1 4-6 9-1zM1659 1687l1-1 6 1-1 1zM1647 1687l1-1 10 1-1 1zM1630 1687l1-1 10 1-1 1zM1458 1686l1 5-3 1-1-2zM1696 1686l1-1 11 0 1 1-1 1-11 0zM1456 1686l-4 7-9 1-5-3 3-5 10 0 1-1zM1728 1685l1-1 12 0 1 1-1 1-12 0zM1677 1685l1-1 15 2-1 1-14 0zM1596 1685l2-1 6 4 2 3-1 1-8-1zM1459 1691l1-6 4-1 9 1-3 6-8 1zM1779 1684l1-1 9 1-1 1zM1762 1684l1-1 15 0 1 1-1 1-15 0zM1473 1689l4-6 5 1-1 6zM1272 1684l-4 7-1-3-1 4-14 2-1-1 5-9 10-1 1 3 2-3zM1813 1683l1-1 15 0 1 1-1 1-15 0zM1485 1682l6 1-3 6-5-1 0-4zM1289 1683l-2 5-4 3-10 0-1 1-3-1 5-8 6-1zM1865 1682l1-1 14 0 1 1-1 1-14 0zM1645 1682l-2 3-16 1-1-1 1-1-2 2-23 0-5-3 1-1 24 0 1-1 5 1 1-1 15 0zM1491 1688l2-5 3-2 9 1-1 6-10 0-1 1zM1916 1681l1-1 6 1-1 1zM1899 1681l1-1 14 0 1 1-1 1-14 0zM1848 1681l1-1 15 2-1 1-14 0zM1307 1681l-4 8-7 1-1-3-2 3-6-1 5-8 2 2 1-2 7-1zM1950 1680l1-1 12 0 1 1-1 1-12 0zM1933 1680l1-1 14 0 1 1-1 1-14 0zM1508 1686l4-6 4-1 10 0 1 1-4 6-7 1zM1321 1680l-1 7-13 2-3-1 5-8 5-1zM653 1691l2-12 21 0 1 1 3-1 1 1 28 0 6 2 2-1 22 0 16 2 9-1 1 1 28 0 1 1 3-1 1 1 27 0 1 1 28 0 1 1 20 0 1 1 2-1 34 1 6 2 18-1 1 1 21 0 1 1 2-1 37 1 5 2 1-1 20 0 20 2 1-1 1 1 1-1 37 1 5 2 1-1 23 0 19 2 10-1 1 1 57 1 1 1 19 0 1 1 8-1 1 1 19 0 2 17-1 1-4-1-12 1-1-1-53-1-1-1-23 0-1-1-2 1-1-1-26 0-15-2-1 1-38-1-6-2-2 1-19 0-1-1-19 0-1-1-3 1-30-1-10-2-1 1-16 0-6-1-8-6-10-3-10 1-8 4-3 3-9 0-13-2-2 1-38-1-2-2-1 1-16 0-1-1-20 0-1-1-3 1-32-1-4-2-46-7-56-2-7 7-10-2-4 1zM2001 1679l1-1 6 1-1 1zM1984 1679l1-1 15 0 1 1-1 1-15 0zM1975 1679l1-1 8 1-1 1zM1883 1679l7-1 2 2 6 1-1 1-11 0zM1866 1679l1-1 15 0 1 1-1 1-15 0zM1849 1679l1-1 15 0 1 1-1 1-15 0zM1815 1679l1-1 15 0 1 1 1-1 15 0 1 2-3 3-3 0-2-2-25 0zM1815 1679l-1 2-8 0 6 1 1 1-1 1-12 0-2-2-36 0 1 1-3 3-14 0-1-1 1-1 12 0-1-1-37 0 6 1 1 1-1 1-10 0-2-2-35 0-1-1-3 4-4-2-26 0-1-1 2-3 15 0 1 1-1 1 6-3 11 0 1 1 1-1 15 0 1 1 14-2 42 0 1-1 61 0zM2035 1678l1-1 15 0 1 1-1 1-15 0zM2020 1678l1-1 13 0 1 1-1 1-13 0zM1595 1679l1-2 92 0 1 1 2-1 60 0 1 1-1 1-129 2-1 1-24 0zM1545 1678l-4 6-6 1-7-1 0-3 2-3 9-1zM1345 1677l2 1 0 6-5 1-1-2zM1342 1678l-2 5-4 3-10 1-4-1 6-8 12 0 1-1zM2052 1678l5-2 6 1-1 2zM1549 1676l1 6-5 2-1-2zM1347 1684l1-8 11 0 1 1-4 7-5 1zM2107 1676l-1 2-40 0-1-1 1-1 31 0 1-1zM1563 1676l-4 6-3 1-6-1 1-6 9-1zM1396 1675l2 1-1 4-3-1zM2153 1675l1-1 17 0 1 1-1 1-17 0zM2151 1675l-1 2-40 0-1-1 1-1 29 0 1-1 10 0zM1572 1680l1-6 7 1-3 6zM1572 1675l-1 6-3 1-6-1 3-6 5-1zM1378 1675l-4 7-1-3-2 4-8 1-5-1 4-8 9-1 1 3 2-3zM2172 1675l12-2 10 0 1 1-1 2-21 0zM1376 1681l4-7 3-1 11 0 1 1-4 7-7 1zM1593 1673l0 5-3 2-10-1 3-6 7-1zM1413 1672l-4 7-4 1-7-1 1-7 9-1zM1423 1677l-1-5 2-2 7 1-4 6-2 1zM1422 1671l-1 7-5 1-5-1 4-7 5-1zM1429 1676l5-7 11 0 1 1 0 4-2 2-8 1zM1447 1675l4-7 5-1 10 1-2 4-4 3-10 0-1 1zM1469 1666l1 7-4 1-1-2zM1484 1666l-4 7-10-1 1-6 10-1zM1494 1671l-1-6 1-1 8 1-4 6-3 1zM1493 1665l-1 7-9-1 3-6 6-1zM1262 1673l2-5 3-3 3-1 10 1 0 5-4 3-11 0-1 1zM1516 1663l-1 7-9 1-6-1 4-7 9-1zM1300 1663l-4 8-8 1-7-1 0-3 4-5 10 0 1-1zM1518 1668l4-6 5-1 10 1-4 6-7 1zM1318 1662l-5 8-5 0-1-3-1 3-6 1-3-1 5-8 4 0 1 2 1-3zM654 1672l1-10 7-1 16 2 1-1 15 0 1 1 20 0 1 1 9-1 1 1 28 0 1 1 32 0 8 2 1-1 22 0 1 1 30 0 1 1 25 0 1 1 3-1 3 1 30 0 7 2 1-1 22 0 17 2 15-1 1 1 26 0 1 1 2-1 2 1 31 0 7 2 2-1 22 0 1 1 19 0 1 1 10-1 1 1 62 1 16 2 1-1 14 0 1 1 55 1 2 5 2 0 1 2-3 4 0 5-2 2-18 0-1-1-28 0-1-1-22 0-1-1-3 1-3-1-29 0-11-2-1 1-16 0-1-1-24 0-1-1-2 1-3-1-28 0-12-2-1 1-13 0-1-1-25 0-1-1-3 1-3-1-28 0-9-2-16 1-1-1-23 0-1-1-8 1-1-1-141-4-13-2-1 1-18 0-20-2-8 1-1-1-53-1zM1315 1668l5-8 12 0 1 1 0 5-2 2-5 1-10 0zM1555 1660l-4 7-10 0-1 1-1-1 1-7 8-1zM1561 1665l1-7 10 1-3 6-7 1zM1559 1658l1 7-6 1-1-1zM1353 1659l-5 8-11 0-1 1-2-1 0-3 4-5 10-1zM1370 1658l-4 7-5 0-1-2-2 3-7-1 4-7 3 0 1 2 2-3zM1593 1656l2 6-5 1-1-2zM1590 1657l-2 5-3 2-2 0-1-3-1 3-8 1-2-1 4-7 6 0 1 2 2-3zM1368 1664l5-8 10 0 2 5-1 3-11 0-1 1zM1408 1654l1 6-4 2-1-2zM1406 1655l-4 7-7 1-9-1 5-7 9-1zM1410 1660l0-5 2-2 10 0 1 1-4 7zM1422 1659l4-7 8 1 0 5-2 2zM1440 1651l1 2-2 4-4 2-1-6 3-2zM1250 1654l1-3 4 1-1 2-3 1zM1458 1651l-1 4-3 3-9 1-6-1 4-7 7-1zM1256 1654l5-5 4 0 1 3 1-3 6 1-2 4-10 1zM1480 1648l1 7-6 1-1-1 2-4zM1477 1649l-3 6-3 2-11 0-1 1-1-1 0-4 3-4 11 0 1-1zM1494 1648l-4 7-8-1-1-3 1-3 6-1zM1291 1648l-1 3-3 2-7-1-5 1-1-1 2-4 11 0 1-1zM1266 1648l1-1 7 1-1 1zM1505 1646l6 1-3 6-3-1-1-3zM1504 1647l-1 7-10 1-1-1 4-7 5-1zM1309 1647l-4 4-5 1-9-1 3-1-1-2 1-1 8-1zM1309 1650l2-4 8-1 1 3 1-3 5 1-2 4-9 1zM1293 1646l1-1 7 1-1 1zM1527 1645l0 5-2 2-7 1-8-1 4-7 11 0 1-1zM1326 1649l3-5 13 0 1 1-3 4-7-1-5 2zM655 1654l2-10 1 1 1-1 14 0 1 1 23 0 1 1 9-1 1 1 27 0 1 1 5-1 1 1 101 2 14 2 2-1 19 0 19 2 15-1 1 1 25 0 1 1 7-1 1 1 67 1 11 2 1-1 22 0 18 2 16-1 1 1 26 0 1 1 3-1 37 1 6 2 1-1 25 0 17 2 2-1 43 1 1 1 4-1 1 10 1-5 1 3 2-3 4-1 7 1-5 8-6 0-2-2-3 7-23 0-1-1-30 0-17-2-1 1-14 0-1-1-27 0-1-1-34 0-10-2-2 1-19 0-1-1-22 0-1-1-8 1-1-1-29 0-1-1-32 0-14-2-16 1-1-1-23 0-1-1-8 1-1-1-30 0-1-1-62-1-1-1-20 0-1-1-10 1-1-1-26 0-1-1-3 1-1-1-62-1-13-2-1 1-18 0-4-2zM1547 1644l-2 4-4 3-11 0-1 1-2-1 5-7 8-1zM1317 1644l1-1 10 1-1 1zM1549 1649l0-5 3-2 11 0 1 1-3 6-8 1zM1361 1643l-3 4-5 1-9-1 2-1 1-3 10 1 1-2zM1335 1643l1-1 6 1-1 1zM1362 1646l2-4 6-1 1 3 2-3 6 1-3 4-10 1zM1346 1642l1-1 9 1-1 1zM1582 1641l-4 7-6 0-1-2-1 2-4 1-3-1 4-7 3 0 1 3 0-2 4-2zM1379 1645l5-5 11 0 1 1-4 4-7-1-5 2zM1594 1640l-1 7-1-3-1 3-10 1-1-1 4-7 7-1 1 3 1-3zM1397 1643l3-4 9 0 4 2-1 2-6 1zM1414 1642l3-4 4 1-2 4zM1387 1639l1-1 9 1-1 1zM1422 1641l0-2 3-2 7 1-3 4zM1401 1638l1-1 8 1-1 1zM1433 1639l2-2 9-1 1 3 2 1-1 1-12 0zM1417 1637l1-1 6 1-1 1zM1450 1639l4-4 11 0 1 3-4 2-4-1-7 1zM1282 1635l1-1 10 0 1 1-1 1-10 0zM1265 1635l2-1 9 2-9 1zM1484 1634l-2 4-1-1-5 2-9-1 2-1 1-3 10-1zM1300 1634l1-1 7 1-1 1zM1502 1633l-3 4-12 0-1 1-1-1 3-4 3 0 1 2 3-3zM1472 1633l1-1 6 1-1 1zM1317 1633l1-1 6 1-1 1zM1503 1635l4-4 8 1-2 4zM1309 1632l2-1 6 2-6 1zM1324 1631l3-1 7 2-8 1zM1537 1630l-2 4-10 1-5-1 3-4 11 0 1-1zM1339 1630l2-1 11 2-1 1-10 0zM1252 1630l4-1 3 2 0 2-6 1zM1555 1629l-3 4-3-1-10 2-1-1 2-4 8-1zM1370 1629l1-1 8 1-1 1zM1556 1631l2-3 2 2 2-3 10 1-2 3-4 1zM1540 1628l1-1 6 1-1 1zM1388 1628l1-1 7 1-1 1zM1289 1627l2 1 0 3-4 1-1-1zM1269 1629l12-2 2 7-2 1-1-2-7 0-1-3-2 3zM1259 1631l2-4 6 3-3 3-3 0zM1237 1627l3 1-2 7-2-6zM1198 1628l3-1 1 4-3 1zM1160 1628l3-1 1 3-3 1zM1151 1631l3-4 6 1-1 3-5 0 1 1-1 1zM634 1628l1-1 20 0 13 2 1-1 23 0 1 1 36 0 1 1 37 0 20 2 1-1 16 0 1 1 20 0 1 1 1-1 14 0 1 1 25 0 1 1 11-1 1 1 27 0 1 1 8-1 1 1 32 0 1 1 4-1 1 1 36 0 1 1 36 0 1 1 37 0 13 2 1-1 23 0 1 1 20 0 1 1 1-1 14 0 1 1 26 0 1 1 10-1 1 1 33 0 1 1 39 0 4 2 0 4-7 1-1 5-2-1-6 1-1-1 1-2 4-1-1-1-4 0-3 5-13 0-1-1 2-1 0-3-2 0-2 4-13 0-1-2 3-2-3-1-3 5-2-1-6 1-5-2 1-3-2 0-2 4-13 0-1-1 1-3-3-1-1 1 2 1-2 3-11 0-3-2 2-3-2 0-3 4-13 0-1-1 2-3-2 0-3 4-12 0-1-2 2-3-2 0-3 4-9-1-4 1-1-1 2-3-2 0-3 4-13 0-1-1 2-4-3 0 0 3-2 2-1-1-11 0-1-1 2-3-2 0-3 4-2-1-11 1-1-1 2-4-2 0-3 5-5-1-1-4-2 0-1 4-4-1 2-3-3 0-2 4-11 0-3-2 2-2 10-1-12 0-3 5-13 0-1-1 2-4-2 0-1 2-1-2-2 0 0 2 3 1-1 1-14 0-1-1 3-4 6 0-9 0-2 5-5-1-4 1-5-2 2-3-2 0-3 4-13 0-1-1 3-4 2 3 0-3-7 0 2 1-2 4-11 0-3-2 2-3-2 0-3 4-13 0-1-1 3-4-9 0 1 3 3 1-1 1-11 0-2-2 2-3-2 0-3 4-5-1-8 1-1-2 2-2-3-1-7 0 7 0 1 1-3 4-13 0-1-1 2-4-2 0-2 4-12 0-2-2 1-2-4 4-13 0-1-2 2-3-2 0-2 4-1-1 1-3-2 0-1 4-11 0-1-1 2-3-2 0-2 4-4-1-9 1-1-2 5-3-5 0-3 5-6-1-1-4-2 4-5-1 2-3-2 0-3 4-10-1-3 1-1-1 2-4-3 0 1 2-2 3-11 0-3-2 2-3-3 0-2 4-13 0-1-1 2-3-2 0-2 3-3 1-7 0-4-2 1-3-4 4-13 0-1-2 2-2-2 0-3 4-6-1-7 1-1-2 2-3-4 4-13 0-1-2 2-2-3 0-2 4-10 0-3-2 1-3-3-1-21 0zM1573 1630l3-4 4 0 1 3 1-3 5 0 2 2-1 2-6 1zM1292 1631l1-5 10 1-3 4-2-3-1 3 3 3-3 1zM1111 1630l1-4 4 1-3 4zM1414 1626l1-1 7 1-1 1zM1306 1629l1-3 7-1 7 1-3 4-11 0zM1074 1629l1-4 8 1-3 4zM1328 1625l7-1 1 3-2 2-5 0zM1327 1625l-2 1 0 3-4 1-1-2 4-4zM1444 1624l1-1 6 1-1 1zM1337 1628l4-5 8 1-1 4-8 1zM1001 1627l3-4 8 1-2 4zM1460 1623l1-1 6 1-1 1zM968 1626l4-4 5 1-2 4zM1475 1622l1-1 6 1-1 1zM1371 1622l-1 5-10 0-1-1 1-4 4 1 3-2zM935 1625l2-3 2-1 2 1-1 4zM1393 1621l7-1 1 3-7 1zM1374 1625l3-4 11-1 2 2-2 3-3 1-10 0zM904 1620l2 1-1 4-3-1zM860 1623l1-3 5 1-2 3zM1408 1622l2-3 3 1-1 4-3 0zM1402 1623l1-4 5 1-3 4zM825 1623l1-4 7 1-2 3-5 1zM1518 1619l1-1 6 1-1 1zM1426 1619l-3 4-8-1 1-3 6-1zM791 1622l1-4 8 1-2 3-4 1zM1435 1621l1-4 6 1-3 4zM1427 1618l6-1 1 4-6 2zM757 1621l1-4 8 1-3 4zM1532 1617l2-1 8 2-8 1zM1443 1621l3-5 8 1-1 4-2-1 0-2-2 3-5 1zM1199 1616l2 4 0 5-2 2-1-1zM908 1617l1-1 19 0 1 10-1 1-20 0-1-1zM733 1617l-2 4-7-1 1-3 7-1zM691 1619l1-3 7 1-2 3zM1463 1616l10-1 1 4-10 1zM1161 1615l3 1-1 10-3-1zM873 1616l1-1 19 0 2 6 3 0 1 2-6 3-19 0zM658 1616l6-1 1 3-6 1zM1561 1615l3-1 6 2-6 1zM1123 1614l3 1-1 10-3-1zM1497 1616l2-3 3 1-1 4-3 0zM1483 1615l10-2 1 4-4 1 2 3-3 1-2-2 1-1-5-1zM1252 1614l4-1 1 4-4 1zM1240 1614l1-1 10 0 1 9-1 1-10-1zM1086 1613l3 1-1 10-3-6zM1515 1614l2-2 4 1-1 3-4 0zM1512 1612l1 2-3 3-5 0 1 1-1 3-3-2 2-6zM1276 1616l3-4 3 1-1 3-2 1zM1269 1616l1-4 7 1-3 4zM1231 1613l4-1 1 3-4 1zM1202 1613l1-1 21 0 1 9-1 1-21 0zM1187 1615l1-3 4 1-3 3zM1050 1612l2 1-1 10-2-1zM838 1612l1 1-1 10-1-1zM1534 1612l5-1 1 3-5 1zM1522 1615l1-4 8 1-3 4zM1257 1612l1-1 10 0 1 1-1 9-7 1-1-9zM1164 1612l1-1 21 0 1 1-1 8-1 1-20 0zM1149 1612l4-1 1 3-4 1zM1013 1611l2 2-1 9-2-1zM978 1611l1 1-1 9-1-1zM943 1611l1 1 0 12-2 1-1-9zM1541 1611l1-1 6 1-3 4zM1305 1611l-1 4-7 1-3-1 2-4 5-1zM1283 1611l8-1 1 9-8 1zM1126 1611l1-1 21 0 1 9-2 2-1-1-19 0zM1111 1611l5-1 1 3-5 1zM634 1621l1-1 36 0 1-10 15 0 4 2 0 8 10 0 1-1 1 1 1-9 19 0 1 10 12 0 1-9 19 0 1 10 14 0 1-9 18 0 1 10 27 1-14 0-1-1 0-9 8-1 1 1 12 0 1 10 14 0 1 1 17 0-17 0-1-1 1-10 18 1 1 9 10 2 74 1 2-10 19 0 1 10-1 1-8-1 1 1 21 0 2-10 20 0 1 1-1 8-4 2 18 0 2-11 20 1 3 6 1-1 9 1-1 3-11 1-2 1 1 1 17-1-1-1 1-10 20 1 1 1 0 10 5 1 1-1 12 0-3-1 1-10 20 1 1 10 3 1 17 0 0-1-3 1-2-1 1-10 19 0 3 2 0 9 4 1 18 0-7-1 1-10 20 0 2 11 3 0-3-1 1-4 10 1-1 3-5 0 1 1-1 1 18 0-8-1 1-10 21 0 1 1 0 10 3 0-3-1 1-4 6 0 1 1-3 3 1 2 18 0-8 0-1-9 3-2 8 0 1 10 4 2 0 5-1 1-38 0-1-1-36 0-11-2-1 1-26 0-1-1-37 0-1-1-23 0-1-1-1 1-12 0-1-1-27 0-1-1-8 1-1-1-33 0-1-1-3 1-1-1-75-1-1-1-36 0-1-1-188-4-1-1-19 0-1-1-1 1-16 0-1-1-15 0zM648 1611l9-1 1 9-9 1zM1552 1613l1-3 6-1 6 1-2 4-10 0zM1089 1611l3-2 18 0 1 10-1 1-1-1-3 1-16-1zM1080 1612l1-3 4 1-2 3zM907 1609l1 1-1 10-1-1zM669 1609l2 4 0 4-3 2-1-9zM1578 1611l1-3 4 1-2 3zM1571 1609l5-1 1 4-5 1zM1568 1608l2 1-1 4-3-1zM1339 1612l1-4 7 1-3 4zM1306 1618l0-8 3-2 5 2 4-1 9 1-1 4-11 0 0 3-2 2zM1052 1610l7-2 14 0 1 10-1 1-20-1zM1044 1610l2-2 3 1-1 3-3 0zM872 1608l1 1 0 14-1 1-1-1 0-14zM1589 1608l5-1 1 3-5 1zM1359 1611l1-4 4 1-2 4zM1325 1608l1-1 10 0 1 9-2 2-6 0-1-9zM1015 1616l1-8 16-1 5 2 2-1 3 1-2 3-2 0 0 3-2 3-13 0zM1007 1608l-1 3-5-1 1-2 4-1zM979 1608l1-1 20 0 1 9-1 1-20 0zM965 1610l1-3 5 1-1 2-3 1zM1599 1606l1 3-3 2-1-3zM1350 1607l8-1 1 9-8 1zM1342 1607l1-1 6 1-1 1zM944 1607l1-1 19 0 1 9-1 1-19 0zM930 1607l4-1 1 3-4 1zM1381 1609l5-4 3 1-1 4zM1371 1606l1-1 9 1 1 1-2 6-7 2zM1368 1605l3 1 0 4-6 1-1-1 2-3 2 0-1-1zM908 1607l3-2 18 0 1 1-1 8-1 1-19 0zM901 1608l1-3 4 1-1 2-3 1zM873 1613l1-8 20-1 1 2 1-1 4 1-1 3-4 0-2 5-19 0zM866 1605l4-1 1 3-4 1zM860 1607l2-3 3 1-1 3zM1393 1613l0-8 2-2 5 0 1 2 2-1 10 1-1 4-9 0-1-2-2 7zM860 1605l-2 9-19-2 1-8 12-1zM832 1604l4-1 1 3-4 1zM805 1604l1-1 18 0 1 9-1 1-18-1zM797 1605l2-2 4 1-1 2zM1443 1606l1-4 7 1-2 3-3 1zM1412 1603l10-1 12 2-2 3-9 1-2 4-4 0-3-2 0-6zM1205 1609l1-7 9 1-4 6-2 1zM771 1604l3-2 16 0 1 9-1 1-18-1zM1463 1604l1-3 5 1-2 3zM1434 1602l8-1 1 9-7 1-2-2zM1214 1608l2-5 3-2 11 0 1 1 0 3-4 4-12 0zM736 1603l8-2 12 0 2 2 0 5-2 3-19 0zM730 1602l5-1 1 3-5 1zM1454 1601l8-1 1 9-1 1-7-1zM1445 1601l1-1 6 1-1 1zM1232 1607l0-3 5-4 12 0 1 1-5 7-12 0zM724 1602l-1 8-19 0-1-1 1-8 12 0 1-1zM697 1601l5-1 1 3-5 1zM671 1601l1-1 18 0 1 9-1 1-18-1zM1486 1603l3-4 5 1-1 4zM1474 1600l8-1 1 8-4 2-4-1zM1469 1600l1-1 3 1 1 4-4 1zM1258 1606l1-7 8 1-4 7zM1256 1599l1 7-8 1-1-1 2-4zM668 1599l3 1-1 8-3-1zM657 1599l1 9-9 1-1-8zM1509 1599l3-1 1 4-3 1zM1504 1601l2-3 3 1-1 4-3 0zM1495 1599l6-1 3 2-3 7-3 0-1-2-2 2-1-1zM1266 1605l3-6 5-1 9 1 0 3-3 4-13 0zM1522 1598l8-1 1 3-2 2-6 0zM1437 1598l5-1 1 3-5 1zM1304 1597l4 1-1 6-6-1zM1283 1604l4-6 5-1 10 1-4 7-14 0zM734 1600l1-3 10 1-4 3zM701 1599l1-2 7 1-2 3-3 0zM1541 1597l9-1 1 3-9 2zM1515 1596l3 0 4 3-1 7-6 0-1-1 1-1-1 1-1-1 0-6zM1309 1603l1-7 10 1-5 7zM723 1598l4-2 6 0 1 4-10 1zM1559 1596l10-1 1 3-10 1zM1552 1596l5-1 1 5-1 1-4-1zM1534 1595l7 1-2 8-2-1-2 1-2-2zM1356 1595l1 5-3 1-1-2zM1336 1595l1 1-3 5-1-5zM1333 1596l-1 7-13 0-1-1 4-6 6-1zM784 1596l5-1 1 3-5 1zM773 1596l0 2-3 2-7-1 2-3 6-1zM748 1598l1-1 1 1 2-3 7 1-1 5-7-1-2 1zM1578 1595l9-1 1 3-9 1zM1354 1595l-4 7-13 0-1-1 3-6 9-1zM808 1597l1-3 5 1-2 3zM797 1595l-4 4-3-1 1-3 3-1zM773 1595l10-1 1 7-10 1zM1370 1599l4-6 7 1-1 6zM1372 1594l-5 7-10-1 1-6 10-1zM799 1595l3-2 5 0 1 8-1 1-7-1zM1525 1595l2-3 9 1-6 1-1 2zM1511 1595l1-3 11 0 1 1-2 3-2-1-8 1zM1388 1592l1 2-3 5-4 1-1-6 2-2zM832 1596l2-3 5-1 7 1-1 3-8 1zM823 1594l3-2 5 0 1 8-1 1-7-1zM1498 1592l3-1 1 3-3 1zM1491 1594l2-3 4 2-1 2zM1477 1594l1-3 12 0 1 1-2 3-11 0zM1443 1594l1-3 12 0 1 1-2 3-11 0zM1404 1592l0 5-2 2-13 0-1-1 3-6 10 0 1-1zM857 1592l1-1 23 0 1 1 6-1 1 1 48 0 1 1 24 0 1 1 1-1 22 0 1 1 97 1 1 1 41 0 1 1 6-1 1 1 35 0 1 1 12-1 1 1 16 0 2 5 2-1 2 1 0 5-4 2-2 5-1-4-5-1-1 1-28 0 0 2-3 1-1-4-10 0-1-1-1 1-22 0 0 2-3 1-1-4-13 0-1-1-17 1-3 3-2 0-1-3-19-2-14 2-1 2-2-1 0-2-15 0-1-1-18 1-1 3-1-4-34 0-1 3-1-4-33 0-1 2-1-4-1 1-31 0-3 3-1-3-3-1-2 1-21-1-7 1-1 2-1-3-7-1-6 1-1-1zM849 1591l6 1-1 8-5 0-2-2 0-5zM1409 1591l9-1 1 3-9 1zM1206 1591l1-2 4 0-1-1 1-1 7 2-2 3zM1257 1589l2-3 10 0 1 1-1 2-8 1zM1223 1590l1-2 7 0 1-2 8 2-2 3-14 0zM1275 1588l2-3 14 0 1 1-2 2-10 0-1 1zM1258 1587l-2 3-10 0-1-1 1-2 6 0 1-2zM1296 1587l1-3 12 0 1 1-2 2-6 1zM1275 1584l1 1-1 2-3 2-1-1 2-2-1-1zM1195 1585l7-1 1 2-7 1zM1321 1585l1-2 5 1-2 2zM1294 1583l2 1-1 4-3-1zM1209 1585l2-2 13 0 1 1-1 2-14 0zM1327 1585l2-2 6-1 9 1-1 2-3 1-12 0zM1309 1586l6-4 5 2-1 3zM1230 1584l1-2 11 0 1 1-2 2-10 0zM1362 1583l2-2 5 1-1 2zM1362 1582l-6 3-10 0-1-1 1-2 9-1zM1244 1584l1-2 3-1 8 1-1 2-3 0 1 1-1 1zM1379 1583l2-3 10 0 1 1-1 2-10 1zM1379 1581l-2 3-8-1 1-2 6-1zM1277 1581l-1 2-4 0 1 1-1 1-11-2 2-2 9-1zM1397 1580l10-1 1 2-10 1zM1296 1580l9-1 1 2-9 1zM1295 1580l-3 3-10-1 1-2 7-1zM1313 1580l2-2 13 0 1 1-1 2-14 0zM1348 1578l6-1 1 2-6 1zM1331 1580l1-2 6-1 8 1-1 2-11 0-1 1zM1355 1578l1-2 8 1-2 2zM1378 1576l-3 3-10-1 2-2 9-1zM857 1583l1-1 30 0-8-1 0-5 2-2 10 1 1-1 34 0 1 1 43 0 1 1 12-1 1 1 27 0 1 1 1-1 80 1 1 1 41 0 1 1 1-1 14 0 1 1 27 0 1 1 1-1 11 0 2 2-1 7-12 0-1-1-6 1 24 0 5 1 1 2-4 1-2 5-111-2-1-1-6 1-1-1-34 0-1-1-1 1-13 0-1-1-26 0-1-1-1 1-21 0-1-1-95-1-1-1-26 0zM1200 1566l1 1-3 6-2 1-1-7zM1199 1572l5-7 11 0 1 1 0 5-2 2-14 0zM1236 1565l-5 7-10 1-4-1 3-7 10-1zM1251 1570l4-7 12 0 1 1 0 5-2 2-14 0zM1254 1564l-5 8-5 0-1-3-2 3-7-1 4-7 3 0 1 2 1-2 5-1zM1285 1569l5-7 2 0 1 2 1-2 10 1-3 6-6 0-1-2-2 3zM1288 1563l-5 7-13 0-1 1-1-1 4-7 6-1zM1321 1561l1 2-3 4-1-5zM1303 1568l4-7 10 0 1 1-1 6-3 1-10 0zM1341 1560l1 6-4 2-1-1zM1320 1567l5-7 14 0 1 1-5 7-14 0zM1354 1566l5-7 6 0 1 2 1-2 7 1-4 6-3 0-1-2-2 3zM1342 1564l1-4 6-1 8 1-4 7-9 0zM1372 1565l5-7 8 1-1 7-11 0zM881 1572l0-9 2-6 110 1 1 1 9-1 1 1 30 0 1 1 1-1 33 0 1 1 123 1 2 3-2 14-273-4-1-1-25 0-1-1-11 1zM1208 1555l5-8 14 0 1 3-4 5-7 0-1-2-2 2-4 1zM1242 1554l6-8 5 0 1 2 2-2 7 1-4 7-14 0-1 1zM1246 1547l-2 4-3 1-1 2-5 1-9-1 1-2 2 0 1-5 7-1zM1260 1553l5-8 14 0 1 1-4 7-7 0-1-2-2 3zM1295 1551l4-7 5 0 1 2 1-2 9 1-5 7-14 0zM1298 1545l-4 6-2-1-1 3-12 0-1-1 4-7 9-1zM1312 1551l4-7 4-1 9 1-1 7-9 1-1-2-2 2zM1365 1547l3-5 8 0 1 2 1-2 5 1-4 6-12 1zM1346 1550l5-8 2 2 2-2 10 0 1 1-4 7-11 0-1 1zM1350 1543l-5 8-2 0-1-2-2 2-10 0-1-1 4-7 14 0 1-1zM882 1555l2-15 224 2 1 1 70 0 1 1 7-1 6 1 2 5 6-1 1 2 3-3 7 1-5 8-12 0-2 4-198-2-1-1-40 0-1-1-2 1-23 0-1-1-44 0zM1194 1531l6-1 1 7-6 1zM1236 1536l4-7 12 0 2 4-3 4-14 0zM1218 1537l5-8 3 0 1 2 2-2 9 1-4 7-5 0-1-2-1 2-4 1zM1222 1530l-5 8-14 0-1-3 4-5 10-1zM1254 1536l0-3 4-5 14 0 1 1-4 7-11 0-1 1zM1287 1535l3-6 3-2 10 0 1 1-1 7-10 0-1 1zM1290 1528l-4 8-5 0-1-2-2 2-8-1 4-7 4 0 1 2 1-2 8-1zM1338 1533l5-7 8 0 1 2 2-2 4 1-4 7-1-2-1 2-13 0zM1321 1534l5-8 15 0 1 1-5 7-7 0-1-2-3 3zM1325 1527l-5 8-14 0-1-1 3-7 10 0 1-1zM1376 1526l5-1 2 7-5 1zM1356 1532l4-7 4 1 11-1 1 1-5 7-14 0zM883 1536l2-13 274 2 1 1 4-1 1 1 28 0 1 1 0 15-1 1-93-1-1-1-79 0-1-1-45 0-1-1-1 1-77-1-1-1-10 1zM1194 1519l5-7 14 0 1 1-4 7-15 0zM1246 1518l4-7 14 0 1 1-4 7-14 0zM1228 1519l5-8 6 0 1 2 1-2 7 1-4 7-4-2-1 3-10 0zM1232 1512l-5 8-12 0-1-1 1-7 13 0 1-1zM1297 1517l4-7 13 0 1 1 0 3-3 4-14 0zM1279 1518l5-8 6 0 1 2 1-2 8 1-5 7-3 0-1-2-1 2-8 1zM1283 1511l-5 8-11 0-1-1 1-7 12 0 1-1zM1367 1509l1 1-3 5-1-5zM1348 1515l4-6 10 0 2 2-1 6-14 0zM1331 1516l4-7 4 0 1 2 1-2 10 1-4 7-6 0-1-2-1 2zM1316 1517l0-5 4-3 13 0 1 1-5 8-12 0zM1381 1509l-1 7-11 0-1 1-3-1 4-7 7-1zM885 1509l2-3 306 2 1 1 0 15-1 1-31 0-1-1-5 1-1-1-78 0-1-1-1 1-21 0-1-1-58 0-1-1-1 1-107-1-1-1zM1326 1495l1 5-3 1-1-2zM1255 1501l4-7 8 1-1 7-10 0zM1238 1501l4-7 9 0 1 2 1-2 5 1-4 6-1-2-2 3-12 0zM1240 1494l1 1-4 6-1-6zM1225 1494l3 5-3 3-3 0-1-1zM1204 1502l4-8 15 0 1 1-4 7-4 1-11 0zM1313 1500l1-7 11 0 1 1-4 7zM1289 1500l5-7 7 0 1 2 2-2 1 1-1 7-1-2-1 2-12 0zM1275 1500l1-6 1 3 2-4 12 0 1 1-4 7-9 0-1-2-1 2zM1379 1492l1 7-4 1-1-3zM1357 1499l4-7 12 0 2 2 0 3-2 3-15 0zM1350 1497l2-5 8 1-4 7-3 0zM1327 1499l1-6 3-1 10 0 1 1 0 3-3 4-10 1zM1138 1506l0-11 2-5 42 0 1 1 9-1 2 5 4 0 2 2 1-3 6 1-5 8-2-2-1 2-4 0-1-3-1 7-54 0zM1075 1491l1-1 47 0 1 1 0 15-1 1-48-1-1-1zM1012 1490l1-1 2 1 3-1 42 1 1 1-1 14-1 1-42 0-1-1-3 1-1-1zM950 1490l1-1 23 0 1 1 2-1 20 0 1 1 0 15-1 1-46-1-1-1zM886 1495l2-6 48 0 1 1 0 10-2 5-39 0-1-1-8 1zM1214 1484l4-7 14 0 1 1-1 2-4 2-1 3-12 0zM1197 1483l4-6 10 0 2 3-2 5-13 0zM1332 1483l4-7 2 2 2-2 11 0 1 1-3 5-2-3-3 0-3 5-2-2-2 2zM1315 1483l5-7 14 0 1 1-4 7-15 0zM1298 1483l5-7 10 0 1 2 1-2 4 1-4 5-1-2-1 4-4-5-5 5zM1282 1483l4-7 2 0 1 2 2-2 10 0 1 1-5 7-6 0-1-2-2 2zM1266 1481l3-5 15 0 1 1-5 7-5 0-3-4-3 0-2 2zM1248 1483l4-7 11 0 1 1-1 7-14 0zM1233 1481l2-4 2 0 1 2 2-3 10 0 1 1-5 8-6 0-1-3-1 0 1 2-3 1zM1367 1481l4-6 8 1-1 7-10 0zM1350 1482l2-5 4-2 5 0 1 3 1-2 3-1 3 1-4 7-2-2-2 2-10 0zM887 1487l2-15 230 0 1 1 1-1 39 0 1 1 14-1 1 1 16 0 1 10 1-6 5 1-2 5-3 2-2 4-52 0-2-5-4-4-6 1-5 8-47 0-3-7-3-2-6 1-4 8-4-1-1 1-37 0-1-1-4 1-2-6-3-3-7 1-4 7-46 0-2-6-4-3-4 1-3 3-2 5-40 0-1-1-7 1zM1360 1463l3-4 9 0 1 2 1-2 4 1-4 7-11 0-1-3zM1342 1466l4-7 2 0 1 2 2-2 10 1-4 7-14 0zM1325 1466l4-7 15 0 1 1-5 7-2-2-1 2-11 0zM1308 1466l4-7 12 0 2 5-2 3-9 0-1-2-2 2zM1291 1466l4-7 5 0 1 2 1-2 9 1-4 7-15 0zM1274 1466l4-7 15 0 1 1-4 7-1-3-1 3-13 0zM1257 1466l4-7 14 0 1 1-3 7-8 0-1-2-2 2zM1240 1466l5-7 4 0 1 2 2-2 8 1-4 7-15 0zM1224 1466l4-7 14 0 1 1-4 7-1-2-1 2-12 0zM1207 1466l4-7 12 0 2 2-3 6-9 0-1-2-1 2zM1193 1466l1-7 3 0 1 2 2-2 10 1-5 7-11 0zM888 1469l2-14 302 0 1 1 0 15-1 1-28 0-1-1-3 1-26 0-1-1-244 0zM1371 1444l1 5-3 1-1-1zM1374 1442l3 3-1 5-2 0-2-3zM1351 1449l5-7 14 0 1 1-5 7-14 0zM1334 1449l4-7 10 0 1 2 1-2 4 1-4 6-1-2-1 3-13 0zM1317 1449l4-7 3 0 1 2 1-2 10 0 1 1-4 7-7 0-1-2-1 2zM1301 1449l1-4 3-3 14 0 1 1-4 7-14 0zM1283 1449l5-7 11 0 1 1-1 7-15 0zM1267 1449l4-7 3 0 1 2 2-2 10 1-5 7-5 0-1-2-2 2zM1250 1449l4-7 15 0 1 1-5 7-14 0zM1233 1449l4-7 12 0 1 1 0 5-2 2-14 0zM1216 1449l5-8 2 0 1 3 1-2 10 0 1 1-5 7-5 0-1-2-2 2zM1199 1449l5-8 14 0 1 1-4 8-15 0zM1202 1441l1 1-4 6-1-6zM1194 1441l3 1 1 3-1 5-4-1zM1193 1438l0 15-1 1-9-1-1 1-39 0-1-1-1 1-250 0-1-1 0-11 2-4 170 0 1-1 14 0 1 1 3-1 39 0 1 1 1-1 39 0 1 1 1-1 29 0zM1360 1432l4-6 10 0 2 5-1 3-14 0zM1344 1431l3-5 12 0 1 1-1 6-14 0zM1327 1432l4-7 4 0 1 2 1-2 9 2-4 6-4 0-1-2-2 2zM1312 1432l0-5 2-2 15 0 1 1-5 7-12 0zM1293 1432l4-7 14 0 1 1-4 7-14 0zM1276 1432l4-7 6 0 1 2 1-2 8 1-5 7-2 0-1-2-2 2zM1262 1431l0-4 2-2 14 0 1 1-5 7-10 0zM1243 1431l4-7 15 2-4 7zM1226 1431l4-7 5 0 1 2 2-2 8 1-5 7-3 0-1-2-2 2zM1211 1431l0-4 2-3 15 0 1 1-5 7-12 0zM1210 1425l0 3-3 4-14 0-1 4-86 0-1 1-24 0-1-1-3 1-37 0-1-1-3 1-37 0-1-1-2 1-78 0-1-1-1 1-24 0-1-1 0-8 2-7 23 0 1 1 1-1 80 0 1-1 38 0 2 1 1-1 150 0 1-1 2 5 2 1-2 5 4-6 12 0zM1373 1410l2 6-1 1-3-1 0-3zM1322 1410l1 5-3 1-1-1zM1352 1416l5-7 13 0 1 1-3 7-15 0zM1336 1415l4-6 6 0 1 2 2-2 6 1-4 7-2 0-1-2-2 2-5 0zM1323 1413l2-4 12 0 1 1-4 6-9 0zM1302 1415l4-7 15 0 1 1-4 7-15 0zM1285 1415l5-7 8 0 1 2 1-2 5 1-4 7-2-2-1 2-12 0zM1268 1415l5-8 1 3 1-2 12 0 1 1-4 7-9 0-1-2-1 2zM1252 1414l4-7 15 0 1 1-5 8-7 0zM1235 1414l4-7 8 0 1 2 2-2 5 1-4 7-2-2-2 2-11 0zM1222 1412l2-5 13 0 1 1-4 7-10 0zM1202 1413l4-6 14 0 1 1-4 7zM1192 1413l1-7 2 0 1 2 1-2 8 1-5 7-2 0-1-2-2 2zM1192 1403l0 15-1 1-6-1-2 1-39 0-1-1-3 1-38 0-1-1-1 1-74 0-1 1-6-1-1 1-80 0-1-1-1 1-43 0-1-1 2-15 5 1 2-1 78 0 1-1 38 0 1 1 1-1 88 0 1-1 32 0 1 1 2-1 47 0zM1362 1398l4-5 7 1-1 7-9-1zM1345 1399l4-6 8 0 1 2 2-2 4 1-4 6-1-2-2 2-11 0zM1281 1393l1 5-3 1-1-2zM1328 1399l4-7 2 2 2-2 10 0 1 1-4 7-7 0-1-2-1 2zM1312 1397l3-5 4 1 1 5-1 1-6 0zM1295 1397l4-6 10 0 2 3-2 5-13 0zM1290 1398l1-7 7 1-5 7zM1262 1397l4-7 15 2-5 7zM1251 1391l8-1 2 3-1 4-8 1zM1228 1396l4-6 2 0 1 2 1-2 7 1-1 7-6 0-1-2-1 2-4 0zM1211 1396l5-7 14 0 1 1-4 7-15 0zM1194 1396l5-7 8 0 1 2 2-2 4 1-4 7-1-2-1 2-13 0zM1193 1388l4 2-4 7-1-1zM893 1402l2-15 75 0 1 1 0 7-2 8-30 0-1-1-1 1-43 0zM984 1387l1-1 12 0 1 1 3-1 30 0 1 1 0 14-1 1-46 1-1-1zM1046 1387l1-1 21 0 1-1 11 0 1 1 1-1 12 0 1 1 0 15-1 1-34 0-1-1-1 1-11 0-1-1zM1192 1386l0 14-1 1-5-1-2 1-60 0-1 1-13 0-1-1 0-15 1-1 10 0 1 1 3-1 34 0 1 4 1-4 7-1 23 0zM1354 1383l4-7 10 0 2 3 1-2 1 1-3 6-10 0-1-2-1 2zM1337 1382l4-7 4 1 1 2 1-2 9 1-4 7zM1323 1377l2-2 14 0 1 1-4 7-2-2-1 2-6 0zM1304 1381l4-7 14 2-4 7-7-1-1-2-1 3zM1288 1379l3-5 5 0 1 2 2-2 8 1-4 7-13 0zM1271 1380l4-6 14 0 1 1-2 3-4-2-4 6zM1207 1374l1 5-3 1-1-2zM1254 1380l4-7 13 0 1 1 0 3-3 4-8 0-1-2-1 2zM1247 1375l1-2 9 1-5 7zM1238 1379l3-6 6 1-3 2-2 4zM1221 1379l4-7 14 0 1 1-4 7-1-2-2 2-11 0zM1207 1373l1-1 12 0 2 4-3 4-9 0-2-2zM1192 1378l1-7 1 2 2-2 10 0 1 1-4 7-10 0zM1191 1368l0 14-15 2-10 0-1-1-5 1-1-2-1 2-34 0-1-1-1 1-11 0-2-3 0-3-3-3-5-1-4 3-3 7-14 0-1 1-32 0-1-6-4-4-6 1-3 4-1 5-45 0-2 1-1-6-4-4-6 1-3 4-1 5-10-1-3 1-32 0-1-3-1 3-27 0-1-1 0-11 2-4 2 1 3-1 66 0 1-1 11 1 1-1 65 0 1-1 12 0 1 1 1-1 63 0 1-1 65 0zM1367 1360l1 2 2-2 1 1 0 6-1 1-1-2-1 2-5 0-1-1zM1346 1366l4-7 15 2-3 6-15 0zM1348 1359l1 1-3 5-1-5zM1330 1364l3-5 11 0 1 1-1 7-11 0zM1313 1365l4-7 3 0 1 2 1-2 8 0 2 2-4 6-5 0-2-2-1 2zM1297 1364l0-2 4-5 15 2-4 7-9 0zM1280 1364l4-7 11 0 2 5-2 3-14 0zM1263 1363l5-7 2 0 1 2 2-2 9 2-4 7-5-1-1-2-1 2zM1247 1362l4-6 14 0 1 1-4 7-11 0zM1230 1362l4-7 11 0 1 1-1 7-14 0zM1214 1361l4-7 2 1 0 2 2-2 10 0 1 1-4 7-7 0-1-3-2 2zM1197 1361l4-7 15 0 1 1-5 7-14 0zM1200 1355l-4 6-2-2-2 2-2 5-4-1-1 1-51 0-1 1-154 1-1 1-73 0-1 1-8-1 1-14 6-2 16 0 1 1 1-1 46 0 1-1 64 0 1-1 8 1 1-1 148-2 1 3 3 2 0 2 1-2zM1356 1347l3-4 9 0 2 2 0 5-1 1-11 0zM1339 1349l4-7 13 2 0 4-3 3zM1322 1348l4-6 5 0 1 2 2-2 7 1-4 7-3 0-1-2-2 2-6 0zM1308 1345l2-4 11 0 4 2-4 6-11 0zM1289 1347l4-7 15 2-4 7zM1272 1347l5-8 5 1 1 2 2-2 7 1-4 7-3 0-1-2-2 2zM1259 1346l1-7 15 0 1 1-5 7-11 0zM1239 1345l5-7 8 0 6 2-4 7zM1223 1344l4-7 4 0 1 3 2-2 8 1-4 7-4 0-1-2-1 2-7 0zM1207 1344l4-8 15 2-4 7-14 0zM1191 1341l3-5 11 0 1 1-1 7-13 0zM1191 1333l0 14-1 1-212 3-1 1-17-1-1 1-45 0-1 1-15 0-1-1 1-14 14-2 8 1 1-1 158-2 1-1 3 1 1-1 51 0 1-1 54 0zM1347 1333l5-7 15 2-5 7zM1331 1332l4-7 7 1 1 2 2-2 5 1-4 7-2-2-1 2zM1315 1331l1-3 2-2 1 2 2-3 12 0 1 1-4 7-9 0-2-3 1 1-1 1zM1298 1330l4-6 10 0 5 2-4 6-13 0zM1282 1330l4-7 7 0 2 3 1-2 4 1-3 6-1-3-2 3-11 0zM1265 1329l4-7 1 3 1-3 13 2-4 7-8-1-1-2-2 2zM1249 1328l4-7 15 2-4 7-11 0zM1232 1327l4-6 8 0 1 2 1-2 6 1-4 7-2 0-1-2-1 2-10 0zM1219 1327l1-7 14 0 1 1-4 7-11 0zM1199 1326l4-7 15 0 1 1-5 8zM1194 1318l5 0 3 2-4 7-4 0-1-3-2-1 0-2zM1191 1315l0 15-1 1-4-2-3 2-40 0-1 1-54 0-1 1-24 0-1-1-1 1-29 0-1 1-10-1-1 1-98 1-1 1-1-1-1 1-20 0-1-1 2-15 216-4 1-1 48 0 1-1 2 1 22-1zM1356 1317l4-6 7 1 1 4-1 2-10 0zM1358 1310l1 1-3 5-1-5zM1340 1315l2-4 3-2 8 1 3 7-8 1-7-1zM1324 1315l3-6 3 0 1 2 1-2 10 0 1 1-5 7-7 0-1-1 1-2-1 2zM1307 1314l4-6 14 0 1 1-4 7-3-1-4 1zM1291 1312l3-5 11 0 2 7-10 1-5-1zM1274 1312l4-6 3 0 1 2 1-2 10 1-1 4-3 3-12 0zM1257 1312l5-7 14 0 1 1-4 7-15 0zM1259 1304l2 2-3 4-1-5zM1241 1311l4-7 11 0 1 1-1 8zM1225 1310l4-7 2 2 1-2 8 0 4 2-4 7-7-1-1-2-2 2zM1208 1309l5-7 10 0 5 2-5 7zM1192 1308l4-7 8 0 1 3 1-2 6 1-5 7-8 0zM1194 1301l1 2-3 4-1-5zM1191 1299l-1 4 1 9-1 1-67 1-1 1-20-1-1 1-26 0-1 1-13-1-1 1-131 2-1 1-27 0-1-1 0-11 2-4 243-5 1-1 17 0 3 2 1-2 22 0zM1349 1300l4-7 1 1 10 0 2 3-3 5-8-1-1-2-1 2zM1341 1300l0-4 2-3 9 1-5 7zM1316 1298l4-7 13 2 0 4-1 1-2-1-1 3zM1304 1297l1-6 12 0 1 1-1 4-3 3-5 0-3-3-1 2zM1283 1296l4-7 4 0 2 3 2-2 1 1-1 7zM1267 1295l4-7 15 2-1 3-2 2-1-2-2 4-7 0zM1257 1287l1 5-3 3-4 0-1-1 3-5zM1234 1293l5-7 2 0 2 3 2-2 9 1-5 7-8 0zM1227 1293l1-7 9 1-4 7-2-2-2 2zM944 1287l-2 14-7 1-33 0-1-1 0-7 2-8 1 1 1-1 36-1zM1204 1286l2-2 10 1 3 3 0 2-2 3-10 0-2-2zM1067 1283l0 10-3 6-42 0-1 1-19 0-1-1-1 1-21 0-1 1-20 0-1-1 0-14 1-1 22-1 2 2 1-2 21 0 1 1-1 13 14 0 0-14 1-1 33 0 1-1 10 1 3-1zM1081 1283l11-2 10 0 1 1 2-1 24 0 1 1 0 14-1 1-21 0-1 1-26 0-1-1zM1204 1285l-4 7-9 0-2 4-37 0-1 1-18 0-1-1 1-1 11 0 0-14 1-1 44-1 1 7 2-3zM1361 1278l4 1-1 7-7-2zM1342 1283l3-7 15 2-4 7-9 0zM1329 1275l7 2-2 1-2 6-7-2zM1309 1281l4-7 3 1 1 2 2-2 9 1-5 7-4 0-2-3-1 2zM1301 1275l9-1 1 2-3 5-3 1zM1300 1274l-3 2-1 4-2 1-1-1 1-4 3-3zM1276 1279l4-7 8 0 5 2 0 4-2 3zM1263 1272l4-1 1 2 1-2 5 0 5 2-5 7-3 0-3-3-2 2zM1243 1277l4-7 12 0 1 1-3 8zM1227 1275l4-6 10 0 2 3-1 5-13 0zM1223 1269l6-1 1 2-3 4zM1221 1269l-5 7-5-2 4-6 2 2 1-2zM1195 1273l4-7 15 2-5 7-9 0zM1196 1266l1 2-2 4-3 2-2-5 2-3zM1190 1263l0 14-1 1-44 1-1-7-3-3-4-1-5 3-3 9-47 1-2-8-4-3-3 0-5 4-2 7-9 1-38 0-2-8-2-2-5 0-4 3-2 8-46 1-2-8-5-3-6 4-1 6-3 2-38 0-1-1 1-13 2-2 35 0 1-1 11 1 1-1 58-1 1-1 14 1 1-1 20 0 1-1 37 0 1-1 33 0 1-1 5 1 1-1 29 0 1-1 33 0zM1353 1262l10-1 1 7-10 1zM1333 1266l5-7 14 2-3 7-11 0zM1317 1265l4-6 6 0 1 2 2-2 7 1-5 7-2 0-1-2-1 2zM1304 1262l2-5 14 2-4 7-10-1zM1284 1263l5-7 8 0 7 2-5 7zM1269 1261l4-6 6 0 1 2 1-2 3 0 3 2-3 6-3 0-1-2-1 2-5 0zM1255 1260l1-6 13 0 2 2-4 6-7 0zM1236 1259l4-7 14 2 0 3-3 4-7 0zM1220 1258l4-7 4 0 1 2 1-2 9 2-4 7-4 0-2-3-1 2zM1203 1257l5-7 10 0 5 2-5 7zM1190 1250l1-1 11 0 1 7-1 1-10 0-2-2zM1362 1245l1 7-4 1-1-1zM1342 1250l4-6 7 0 8 2-4 6-10 0zM1190 1245l0 15-1 1-29 0-1 1-8-1-1 1-61 1-1 1-4-1-1 1-30 0-1 1-10-1-1 1-23 0-1 1-13 0-1-1-1 1-19 0-1 1-38 0-1 1-31 0-1 1-8-1 1-14 10-2 9 1 1-1 87-2 1-1 20 0 1 1 9-1 1 1 2-2 32 0 1-1 7 1 1-1 24 0 1-1 13 0 1 1 1-1 50-1 1-1 12 0zM1326 1249l4-7 9 1 1 2 1-2 4 2-4 6-1-3-1 3-7 0zM1310 1248l4-7 2 2 1-2 12 2-4 7-6 0-3-3-1 2zM1294 1246l4-6 14 2-3 6-12 0zM1278 1245l3-6 9 0 1 2 2-1 3 1-3 5-1-2-2 3-7 0zM1261 1244l4-6 1 2 2-3 12 2-4 7-8-1-1-2-1 2zM1246 1243l3-7 7 0 8 2-4 7zM1229 1241l4-7 7 1 1 2 1-2 6 2-4 6-2-2-2 2-8 0zM1216 1240l1-7 15 2-4 7-9 0zM1196 1239l5-7 9 0 5 2-1 4-3 3zM1351 1234l4-6 5 1 2 2-1 5-9 0zM1335 1233l4-6 6 0 6 2-1 6-9 0-1-2-3 2zM1199 1232l-4 8-4-1-1-3-1 7-10 1-31 0-2-1-4 2-27 0-1 1-64 1-1 1-15-1-17 2-12 0-1-1-20 2-32 0-1 1-31 0-1 1-13 0-1-1 0-11 2-4 14 0 1-1 29 0 1-1 29 0 1-1 2 1 1-1 27 0 1-1 10 1 1-1 24 0 1-1 23 0 1-1 30 0 1-1 1 1 1-1 27 0 1-1 7 1 1-1 22 0 1-1 23 0 2 4zM1318 1232l4-6 4 0 1 2 1-2 5 0 4 2-3 6-8 0zM1303 1230l4-6 14 2-4 7-1-2-11 1zM1286 1229l4-6 11 0 2 2 0 4-2 2-7 0-3-2-1 1zM1270 1228l4-7 3 0 2 3 1-2 9 1-4 7zM1254 1226l4-6 8 0 7 2-4 7-3-2-7 1zM1238 1225l4-7 10 1 1 2 1-2 2 1 0 2-3 1 1 3-1 1zM1221 1224l5-7 1 2 2-2 12 2-4 7zM1206 1222l4-7 15 2-4 7-5 0-1-2-1 2-4 0zM1189 1221l5-7 4 0 3 3 2-2 6 1-5 7zM1344 1218l3-7 13 2 0 4-2 3-6-1-1-2-2 2zM1327 1216l4-6 6 0 2 2 1-1 6 1-4 6-8 0zM1189 1210l0 15-1 1-80 2-1 1-2-1-1 1-26 0-1 1-11 0-1-1-1 1-21 0-1 1-54 1-1 1-3-1-1 1-56 1-1 1-19 0-1-1 0-7 2-8 5 1 16-2 56-1 1-1 27 0 1-1 27 0 1-1 13 1 15-2 27 0 1-1 30 1 8-2 18 0 1-1 14 1 14-2zM1311 1215l5-7 14 2-2 3-2-2-1 6zM1295 1213l4-6 8 0 7 2-4 6-6 0-1-2-2 2zM1279 1212l4-7 4 0 3 2 1-1 7 1-4 7zM1263 1210l4-6 9 0 6 2-3 4-2-3 1 1-1 4-8 0zM1247 1209l4-7 14 2-1 4-3 3-7-1-1-2-2 2zM1231 1207l4-7 4 2 7-1 4 2-4 6-11 0zM1214 1206l5-7 15 2-5 7-2-2-1 2zM1201 1205l0-6 2-2 9 1 2 2 1-2 3 2-5 7zM1356 1196l3 1 1 5-1 2-7-2zM1189 1203l1-7 12 2-2 1-3 6zM1338 1201l0-5 2-2 12 1 2 2-4 6zM1320 1199l4-7 9 1 4 2 0 3-2 3-8 0zM1322 1192l1 1-4 6-1-6zM1189 1193l0 14-4 2-27 0-1 1-22 0-1-1-5 1-3-1-3 2-49 1-1 1-20 0-1-1-9 2-25 0-1 1-11 0-1-1-16 2-27 0-1 1-27 0-1 1-9-1-1 1-15 0-1-1 1-13 2-2 78-2 1-1 25 0 1-1 25 0 1-1 20 0 1 1 2-1 2 1 6-2 47-1 1-1 10 1 1-1 41-1 1-1 15 0zM1308 1191l2 1 1 3-1 4-3 0-3-2zM1290 1196l0-5 2-2 11 1 3 2-4 6zM1281 1189l1-1 6 1 1 1-1 5-6 1zM1255 1193l5-7 3 0 2 3 1-2 7 1 0 3-3 4-3 0-2-3-2 2zM1242 1188l2-4 12 1 3 2-4 6-10 0zM1223 1190l5-7 6 1-1 7zM1208 1188l4-7 1 2 1-2 13 2-4 7-8 0-1-3-2 2zM1344 1185l6-6 4 0 4 2-1 6-6 0-2-3-1 2zM1192 1186l4-7 10 1 5 2-5 7-11-1zM1194 1179l1 1-5 7-1-7zM1329 1183l3-6 13 1 2 2-4 6-11-1zM1316 1176l1-1 7 1 1 2 2-2 4 2-4 6-2-2-1 2-2 0-5-3zM1189 1183l-1 8-11 0-1 1-28 0-1 1-16 0-1-1-8 2-24 0-1 1-30 0-2-1-3 2-16 0-1 1-52 1-1 1-25 0-1 1-25 0-1 1-25 0-1 1-6-1 1-14 9-2 9 1 16-2 33-1 1 1 0 13 3 0 1-1 10 0 0-13 1-1 46-1 1 1-1 12 14 0 1-13 13-2 7 1 1-1 26-1 1 1 0 13 14-1 0-12 8-2 4 1 13-2 47-1zM1296 1180l4-6 1 3 1-3 7 0 2 2-2 6-6 0-2-3-1 2zM1281 1178l3-6 15 2-4 7-11-1zM1278 1172l3-1 2 2-2 3zM1268 1170l6 1-3 7-7-1zM1251 1175l0-5 2-2 11 1 3 2-4 7-9-1zM1239 1168l6-1 5 1 1 2-4 6-3 0zM1217 1172l4-7 3 0 2 3 1-3 9 2-5 7-4 0-1-3-2 2zM1356 1164l1 6-3 1-1-2zM1201 1170l4-7 11 1 3 2-4 6-7 0zM1337 1168l4-6 8 0 6 2-3 6-9 0zM1321 1166l4-6 11 2-1 7-9-1zM1305 1164l4-6 2 0 1 2 1-2 10 2-1 4-3 3-5-1-1-2-2 2-3 0zM1200 1166l-2 5-9-1-2 4-70 2-3-9-3-2-4 0-4 3-3 9-12 0-1-1-2 2-16 0-1 1-14 0-2-8-6-4-6 4-2 9-42 1-1 1-4-1-1-8-3-3-4 0-4 3-1 7-2 2-5 1-6-1-1 1-41 1-1 1-11 0-1-1 0-11 2-4 15 0 1-1 113-4 1-1 5 1 18-2 23 0 1-1 92-3 1-1 5 0 3 5 8 0zM1289 1163l4-7 11 1 3 2-3 6zM1273 1160l4-6 9 1 2 2-1 6-13-1zM1257 1159l4-7 2 1 0 2 1-2 7 0 5 2-4 7-8-1-1-2-1 2zM1241 1157l4-6 8 0 7 2-4 7-12-1zM1226 1155l4-6 6 1 1 2 2-2 6 1-5 7-2-2-10 1zM1212 1154l0-5 2-2 11 1 3 2-4 6zM1345 1153l3-2-1-2 2-3 7 2-1 7zM1194 1152l4-7 11 1 2 2 0 3-2 3-9 0zM1329 1151l4-7 10 1 4 2-3 6-7 0-1-3-2 2zM1188 1151l1-7 8 2-5 7zM1314 1149l3-6 5 0 1 2 4-2 5 2-4 6-7 0zM1298 1147l3-6 8 0 7 2-1 3-2 2-2-1-1 2-6 0zM1188 1141l0 14-4 2-22 0-1 1-22 0-1 1-9-1-15 2-22 0-1 1-5-1-18 2-92 3-1 1-9-1-1 1-35 1-1 1-2-1-1 1-14 0-1-1 0-8 2-7 63-2 1-1 9 1 13-2 21 0 1-1 21 0 1-1 21 0 1-1 3 1 1-1 105-4 1-1 12 0zM1282 1145l4-6 6 0 7 2 0 3-3 4-7-1-2-2-1 2zM1266 1143l4-6 3 0 1 2 2-2 9 2-4 7-12-1zM1250 1141l4-6 14 2-3 7-2-2-3 2-8-1zM1236 1136l2-3 10 1 2 3-1 2 2 1-2 2-11-1zM1219 1138l3-7 2 2 2-2 8 1 3 2-4 6zM1338 1136l0-2 4-5 3 0 1 3 2-2 5 0 2 2 0 3-3 3-4 0-1-3-2 2zM1202 1136l5-7 12 1 2 2-4 6-5 0-1-2-1 2zM1323 1134l0-3 3-4 9 2 3-1 3 2-4 6zM1188 1134l0-3 3-4 6 1 1 2 1-2 3 0 3 2-3 6-9 0zM1307 1132l3-7 11 1 2 3-2 5zM1291 1130l3-7 4 0 1 1-1 2 2-2 6 0 3 2-4 6-5 0-1-3-1 2zM1188 1124l0 14-11 2-21 0-1 1-6-1-16 2-21 0-1 1-4-1-18 2-21 0-1 1-108 4-1 1-11-1-11 2-21 0-1 1-2-1 1-14 6-2 62-2 1-1 19 0 1-1 6 1 15-2 20 0 1-1 4 1 17-2 20 0 1-1 3 1 1-1 37-1 1-1 1 1 1-1 38-1 1-1 18 0zM1275 1128l0-2 4-5 11 1 3 2-4 6zM1259 1125l4-6 12 2-2 7-13-1zM1243 1124l4-7 3 1-1 1 7-1 5 2-3 6-6 0-3-3-1 2zM1227 1122l4-7 10 1 5 2-4 6zM1350 1114l4 2-1 6-4 0-3-2zM1211 1120l4-7 7 1 1 2 1-2 6 2-4 6-2-2-2 2zM1334 1119l1-7 12 1 2 2-4 6zM1198 1118l0-5 2-2 9 1 5 2-4 6-7 0zM1315 1116l3-6 13 1 2 2-4 6-10-1zM1188 1111l7-1 2 2-1 5-7 1zM1299 1114l4-6 6 0 1 3 1-2 6 1 0 2-4 5-2 0-1-3-1 2-6 0zM1286 1112l1-7 15 3-4 7-10-1zM1188 1107l-1 6 1 8-1 1-202 9-1 1-19 0-1 1-20 0-1 1-20 0-1 1-9-1 2-15 169-8 1-1 19 0 1-1 19 0 1-1 19 0 1-1 19 0 20-2zM1267 1110l5-7 13 3-3 7-10-1zM1252 1108l4-6 3 0 1 2 2-2 8 2-4 7-4-1-1-2-1 2zM1236 1106l4-7 14 3-4 6zM1339 1102l3-5 2 0 1 2 2-2 5 2 1 6-1 1-6-1-1-2-2 2-3-1zM1220 1104l4-7 9 1 2 2-1 6-7 0zM1332 1102l1-7 9 2-5 7zM1204 1102l4-7 1 3 2-3 12 3-4 6-7 0-2-3-2 2zM1188 1100l5-7 11 1 3 2-4 6-7 0zM1307 1099l4-7 9 1 2 4-2 4-7 0zM1295 1097l1-7 1 2 1-2 8 1 4 2-4 7-7-1-2-3-1 2zM1276 1094l3-5 3-1 5 2 1 6-1 1-8-1zM1191 1094l-3 6 0 3-3 2-156 7-1 1-1-1-1 1-36 1-1 1-2-1-18 2-22 0-17 2-14 0-1-1 0-11 2-4 35-1 1-1 4 1 15-2 18 0 1-1 37-1 1-1 151-7 1-1 5 0 2 4zM1260 1092l4-6 7 1 1 2 3-2 3 2-3 6-2-2-2 2zM1261 1085l2 2-4 6-2-7zM1350 1083l2 5-4 1-1-1zM1229 1088l4-7 14 3-4 7-9-1zM1333 1086l0-4 2-3 14 3-3 7zM1218 1084l1-5 3 3 1-2 9 2-5 7-4-1-1-2-2 2zM1320 1077l5 2-2 7-8-2zM1197 1084l5-7 8 2-1 7zM1300 1081l4-6 3 0 1 3 2-2 5 0 4 2-4 6-5 0-1-3-2 2-4 0zM1187 1082l1-7 6 1 1 2 2-2 3 2-3 5-1-3-1 4-5 0zM1293 1074l1-1 7 1 2 2-4 6-3 0zM1269 1076l3-5 7 0 5 2-1 7-13-2zM1187 1072l0 14-6 2-4-1-1 1-31 1-1 1-75 3-19 2-2-1-1 1-34 1-1 1-3-1-1 1-33 1-1 1-6-1-13 2-36 1-1 1-2-1 1-14 6-2 26-1 1 1 0 11 13 0 2-13 45-2 1 1 0 11 9 0 4-1 1-11 6-2 19 0 1-1 21-1 1 1 0 12 3 0 1-1 10 0 0-12 1-1 1 1 14-2 32-1 1 1 0 11 14 0 0-12 1-1 7-1 14 0 1 1 3-2 10 0zM1256 1069l2-1 2 3-1-1 1-1 10 1 1 2-3 5-6 0-2-3-2 2-1-1zM1238 1071l3-5 9 2-2 7-7-1zM1340 1070l2-3 2 1 1-3 5 1-1 7-8-1zM1222 1070l4-7 7 1 1 3 1-2 3 0 2 2-4 6-2-2-1 2zM1324 1069l4-7 14 3-3 6-6 0-1-3-1 2zM1217 1062l8 2-4 7-3-1-2-7zM1308 1066l4-6 5 0 3 3 1-2 3 0 3 2-4 6-11-1zM1191 1066l0-2 4-5 9 1 4 2-3 6zM1188 1058l5 2-4 6-2-1zM1293 1064l3-3 1-4 14 3-4 7zM1278 1061l3-6 10 1 4 2-3 6-6 0-2-3-4 2zM1187 1055l0 14-14 2-1-2-1 2-20 1-2-10-4-3-3 0-4 3-3 11-47 2-2-9-3-3-5 0-4 4-1 8-4 2-17 0-1 1-3-1-1 1-21 1-2-10-6-3-4 2-2 3-2 9-45 2-2-9-3-3-4 0-5 5-1 8-24 1-1 1-8-1 2-15 97-5 1-1 13 1 22-3 18 0 1-1 100-5 1-1 14 0zM1262 1059l3-6 5 0 1 3 1-2 5 0 3 2-4 6-9-1zM1246 1057l4-7 15 3-5 7-1-3-2 2zM1232 1051l3-3 8 1 3 2 1 3-2 3-10-1zM1332 1053l4-6 6 1 1 3 1-2 5 1 0 3-2 3-3 0-1-3-1 3-8-1zM1215 1052l4-6 1 2 3-2 7 1 3 2-4 6-11-1zM1319 1051l1-6 10 1 5 2-4 6-10-1zM1199 1050l5-7 14 3-4 7-5-1-1-2-2 2zM1301 1049l4-7 14 3-4 7zM1187 1048l1-7 3 0 3 3 2-2 6 2-4 6zM1286 1046l3-6 4 0 2 3 1-2 8 2-4 6-4 0-1-3-1 2-5 0zM1271 1044l3-7 12 2 2 2-4 6zM1187 1038l-1 4 1 10-1 1-11 0-1 1-20 0-1-1-3 2-10 0-1 1-16 0-1 1-16 0-18 2-27 0-25 3-6-1-11 2-34 1-1 1-16 0-18 2-1-1-16 2-14 0-1-1 1-13 2-2 16 0 1-1 6 1 10-2 17 0 1-1 31-1 1-1 5 1 11-2 116-6 1-1 15 0 17-2 17 0zM1255 1040l4-5 8 1 3 2 0 5-1 1-12-1zM1239 1039l4-6 2 2 1-2 8 1 3 2-4 6-6-1-2-3-1 2zM921 1034l1-1 6 1-1 1zM1342 1036l3-5 14 3-3 5zM930 1033l17-2 15 0 1 1-16 2-16 0zM1224 1036l4-6 13 3-3 6-12-1zM962 1031l1-1 9 1-1 1zM1327 1032l2-3 6 0 2 3 1-2 3 0 2 3-2 3-4-1-1 1-6-1zM974 1031l4-2 7 1-6 2zM1208 1034l4-6 4 0 3 3 2-2 5 2-4 6-3-3 1 1-1 1-6 0zM996 1029l1-1 13 0 1 1-1 1-13 0zM1313 1027l1-1 13 2 1 2-3 4-7-1-5-2zM1194 1032l0-3 2-3 7 0 7 2-3 6-6 0zM1070 1025l-1 1-42 2-1 1-15 0-1-1 1-1 46-2 1-1 11 0zM1296 1027l3-4 13 3-2 5-11-1zM1280 1026l3-5 3 0 3 3 1-2 7 2-3 5-5-2-2 1zM1193 1026l0 4-2 2-4-1 0 2-3 3-161 9-17 2-16 0-17 2-4-1-13 2-6-1-27 3-3-1 0-12 2-3 6-1 5 1 11-2 6 1 10-2 15 0 17-2 3 1 29-3 7 1 9-2 1 1 1-1 77-4 1-1 30-1 1-1 3 1 29-3 3 1 0 5 5-1zM1152 1020l-1 1-45 2-16 2-16 0-1 1-2-1 2-2 31-1 1-1 30-1 1-1 15 0zM1342 1019l4-1 1 5-1 1-3-1zM1265 1022l3-4 13 3-2 5-13-2zM1334 1020l3-3 4 1-1 5-5-1zM1249 1021l3-5 10 1 2 2-1 5zM1186 1017l-1 2-15 0-1 1-15 0-1-1 31-3zM1319 1017l2-3 12 2 1 2-2 3-10-1zM1234 1017l3-4 2 1 0 2 1-2 10 2-2 5-9-2-1 1-3-1zM1303 1015l3-4 10 2 1 5-2 1-11-2zM1218 1015l3-4 11 1 3 2-3 5-12-2zM1294 1011l6-1 3 3-2 3-3 0-4-2zM1290 1009l3 1-1 5-4-2zM1203 1013l3-5 6 1 1 3 1-3 6 2-3 5-10-1zM922 1012l2-4 7 1-1 5-7 0zM934 1012l3-5 13 0 1 1-3 4-5 1zM1272 1010l3-4 13 3-3 4-11-1zM1189 1011l1-5 11 1 3 2-3 5zM1292 1006l2-1 11 3-2 2-10-2zM969 1006l-4 5-7 1-7-1 4-5 10 0 1-1zM1257 1007l2-3 6 0 4 2 0 4-1 1-10-2zM986 1005l-3 5-7 1-4-1 1-5 8-1zM1359 1005l2-2 5 1 3 3-2 1zM1009 1003l1 4-6 2-1-1 2-3zM1004 1004l-3 5-10 1-5-1 3-5 7-1zM1012 1007l1-5 8 1-3 5zM1346 1002l1-1 8 1 3 3-1 1-10-2zM1244 1006l1-5 8 1 4 2-3 4zM1189 1003l-1 4 1 4-4 2-30 1-1 1-5-1-10 2-32 1-28 3-1-1-3 1-10-1 2 2-1 1-4-2-3 1-9-1 1 1-1 2-3-2-10 0-2 1 1 1-1 1-4-2-12 1 1 1-1 1-3-2-14 2-2-1-12 1-1-1 1 1-1 1-5-1-27 3-9-1-8 2-1-1-18 2-9-1 1-10 23-1-2-1 1-1 17 1 1-1 29-1-3-1 1-1 9 2 10-2 44-2-3-1 1-1 4 1 22-1 1 1 6-1-3-1 1-1 17 1-3-1 1-1 17 1-3-1 1-1 7 2 12-2 14 0-3-1 1-1 19 1 37-3zM1021 1006l5-5 11 0 1 1-3 5-13 0zM1379 1001l1-1 6 1 1 2-5 1zM1039 1004l3-4 8 1-1 5-9 0zM1328 1000l2-2 12 2 1 2-4 1zM1226 1003l3-5 13 3-3 5zM1074 999l-3 5-5 1-10-1 4-5 10 0 1-1zM920 999l-11 2-12 0-1-1 13-2 10 0zM1362 999l2-2 11 2 2 2-6 1-6-1zM1322 999l1-2 5 1-2 2zM1219 1001l1-4 4 0 2 2-3 4zM1091 998l-3 5-7 1-7-1 3-5 9-1zM924 998l1-1 13 0 1 1-1 1-13 0zM1355 997l4-1 3 3-1 1-5-1zM1211 999l2-3 5 1-1 5-5-1zM1109 997l-3 5-9 1-5-1 2-5 7-1zM939 997l1-1 13 0 1 1-1 1-13 0zM1347 996l5-1 3 3-1 1-6-1zM1313 997l3-2 4 1 1 2-4 1zM1108 1001l4-5 3-1 10 0 1 1-3 5-10 0-1 1zM953 996l1-1 6 1-1 1zM1134 999l1-5 9 1-3 5zM1131 994l1 5-5 2-1-2zM1298 994l6-1 6 1 2 2-6 1-6-1zM1195 997l3-4 8 1 4 2-2 4-10-1zM902 995l1-2 5 1-2 2zM1331 994l2-2 14 3-4 2zM1161 997l4-5 9 1 0 3-2 2-10 0zM1000 993l-4 2-28 1-1 1-7-1 7-2 14 0 15-2zM909 995l2-2 5-1 9 1-1 2-10 1zM1186 992l1-1 4 1 1 5-1 1-4-1zM1182 991l3 1-1 5-5-1zM1178 991l1 1-3 5-1-5zM927 994l3-3 10 1-1 2-10 1zM1282 992l2-2 3 0 10 3-3 2zM1040 991l-29 3-10 0-1-1 26-3 13 0zM1316 991l2-2 11 2 2 2-5 1zM1200 990l1-1 11 3-9 1zM1166 990l1-1 7 1-1 1zM1041 990l1-1 12 0 1 1-1 1-12 0zM961 990l-3 3-12 0-1-1 1-2 12 0 1-1zM1307 989l6-1 3 2-7 1zM1273 989l3-1 6 2-2 2-6-1zM1054 989l1-1 13 0 1 1-1 1-13 0zM978 989l-1 2-5 1-10-1 2-2 9-1zM1069 988l1-1 10 1-1 1zM981 990l1-2 5-1 9 1-2 2-6 1zM1301 987l1-1 4 1 1 2-3 1zM1083 988l1-2 12 0 1 1-13 2zM997 989l1-2 4-1 10 0 1 1-1 2-9 1zM1380 985l2 0 2 4-2 3-3-1zM1097 987l2-2 11 0 1 1-12 2zM1021 987l1-2 9 1-2 2zM1014 988l2-3 4 1-3 3zM1368 988l3-4 2 3 4 0 1 3-4 1-5-1zM1286 985l5-1 10 3-3 2-11-2zM1252 985l2-1 11 2 1 2-1 1-11-1zM1112 986l1-2 10 1-9 2zM1049 984l-3 3-13 0-1-1 2-2 10 0 1-1zM1370 984l-3 5-10-1-2-2 1-3 9 1 2-2zM1237 983l5-1 4 1 1 2-1 1-8-1zM1192 983l0 3-5 2-35 2 7 0 3 3-2 4-3 2-12 0-1-1 3-5 12 0-8-1-3-2-1 1-10 0 6 0 1 1-1 1-7 0-3-2-12 2-1-1-14 2-3-1-12 2-3-1-12 2-3-1-13 2-1-1-17 2-2-1-13 2-43 2-13 2-1-1-2 1-8-1-3 2-4-1-10 2-2-1-11 1 3 0 1 1-1 1-12-2-6 1 2 1-2 2-7-1 4-1-1-1-2 1-12 0-1-1 1-4 25-1 1-1 2 1 26-3 9 1 6-2 43-2 30-3 2 1 13-2 102-6 1-1 8 1 21-3zM1128 984l15-2 14 0 1 1-15 2-14 0zM1060 983l-1 3-9-1 1-2 8-1zM1270 982l1-1 9 1 2 3-1 1-10-2zM1165 982l1-1 7 1-1 1zM1157 982l1-1 7 1-1 1zM1067 984l2-2 5-1 9 1-1 2-8 1zM1174 981l1-1 11 0 1 1-1 1-11 0zM1085 983l3-3 12 0 1 1-2 2-10 0-1 1zM1354 981l0 2-3 3-9-1-5-2 2-3 7 1 1-2zM1222 980l1-1 11 2 1 2-1 1-11-2zM1257 979l1-1 11 2 1 2-1 1-10-1zM1119 979l-2 3-12 0-1 1-1-1 1-3 12 0 1-1zM1137 979l2-2 4 1-1 2zM1322 980l2-2 6 0 1-2 4 0 4 2-3 6-4-1-1-3-1 2-4 0zM1240 977l1-1 10 1 3 3-1 1-11-2zM1206 977l3-1 11 3-2 2-11-2zM1144 979l2-3 8 1-5 3zM1136 978l-3 3-12 0-1-1 2-2 8 0-1-1 1-1zM1232 975l3-1 4 2-3 2-3-1zM1196 975l1-1 6 1 1 2-6 1zM1172 977l2-3 9 0 2 2-7 2zM1155 978l1-2 3 0-1-1 1-1 12 2-1 2-6 1zM1307 977l2-2 4 0 1-2 2 0 1 2 1-2 4 2-1 5-11-1zM1224 974l5-1 2 2-6 1zM1209 971l3-1 12 3-4 2-10-2zM1380 969l3 1-1 6-3-1zM1292 973l4-1 1-3 6 1 3 2 1 4-4 2-10-2zM1196 969l6-1 3 3-1 1-7-1zM1365 967l1-1 5 1 1 6-1 1-5-1zM1276 971l3-2 1-3 7 2 5 5-2 2-6-1-2-3-1 2-4 0zM1361 964l1 5-3 1-1 2-1-5zM1261 968l3-4 2 0 1 2 2-2 2 2-1 1 5 1 1 3-1 1-13-2zM1346 967l3-4 3 0 3 2 1 5-1 1-8-1zM1196 964l0 6-4 2-1-1-2 1-10-1 1 1-1 1-2-1-13 2-3-1-25 3-4-1-25 3-2-1-9 1-1-1-2 2-5-1-11 2-1-1-18 2-3-1-10 2-28 1-1 1-3-1-11 2-29 1-10 2-4-1-10 2-2-1-11 1-1-1 1 1-1 1-2-1-12 2-5-1-9 2-3-1-7 1-1-1-4 2-2-1-8 1-1-1 1-7 9-1 5 1 9-2 13 0 15-2 2 1 12-2 42-2 1-1 13 0 1-1 13 0 29-3 9 1 5-2 13 0 15-2 7 1 8-2 13 0 15-2 5 1 9-2 13 0 19-2 2 2 1-2 7-1zM1246 965l2-3 1 1-1-1 1-1 4 0 1 4 4 0 3 2-2 2-2-2-2 2-8-2zM1334 960l5 1-1 7-8-2zM1013 960l1 6-2 1-1-5zM1345 959l2 2 0 5-6 3-1-8 2-2zM1232 960l3-2 1 3 2 1 6 0 1-2 2 2-3 5-10-2-2-2zM1318 957l4 1-1 7-4-2zM1215 960l2-3 5 2 4 0 1-2 5 1-4 6-11-2zM1323 956l5 0 2 3-1 5-2 2-4-1-1-4zM1316 956l1 2-3 4-1-5zM1199 958l2-3 4 1-1 3zM920 959l1-4 7 2-3 4zM1330 955l1-1 22 0 2 5-1 1-14-1-1-2zM1303 954l3 1-1 7-6-2zM1301 953l1 1-2 4-3 2-1-6zM1206 957l2-1 1-3 7 2-3 6-6-1zM956 953l2 1-1 8-2-1zM948 956l2-3 2 0 3 2 0 3-5 1zM1372 952l1 4-3 3-1-2zM1358 953l1-1 10 0 1 1-4 5-6 0zM1355 952l2 1 1 4-1 2-3-3zM1307 952l6 1-1 4 1 1-2 4-4-1-1-3zM983 952l3 1 0 11-1 1-3-1 0-11zM892 952l1 1 0 13-7 2-1-1 0-13 3-2zM1196 951l4 1 0 3-2 3-2-1-1-5zM976 951l4 1-2 5-3-2zM1280 950l4 0 2 2-3 5-4-1zM920 951l0 13-5 2-13-1-2 5-2-1 0-10 1-1 1 1-2-4 1-1 4 1 0-3 3-2 13 0zM1289 949l7 1-2 9-5-1-1-3zM1039 949l3 1 0 14-1 1-3-1 1-3-1-1 0-10zM1003 950l5-1 2 2 0 3-1 1-5-1zM946 948l2 3-1 11-3 2-12 0-1-1 0-13zM1182 947l4 2-1 5-4-2zM1067 947l3 1 0 13-2 2-2-1 1-1-1-1 0-12zM1272 946l5 0 2 2-2 8-5-1-1-4zM1196 954l0 7-8 2-10-1-4 2-13 0-1 1-13 0-1 1-13 0-29 3-9-1-5 2-28 1-1 1-6-1-8 2-13 0-15 2-4-1-10 2-13 0-15 2-4-1-10 2-29 1-41 4-11 0-1-1 0-6 4-1 0-6 2-2 5 0 1 6 10 1-1-3 2-5 15-1 1 6 11 1 1-8 14-1 1 6 11 1 1-8 15-1 1 6 11 1 0-6 5-2 4 1 6-1 1 6 3-1 9 1 1-8 14-1 1 6 12 1 0-7 9-2 7 0 1 6 11 1 0-7 9-2 7 0 1 6 12 1 0-7 7-2 9 0 1 6 11 1 0-7 6-2 11 0 1 6 10 1 2-8 16-1 1 6 5 1 7-1 0-6 2-2 6 0zM1153 946l2 2 0 6-2 3-1-1zM1124 946l2 1 0 10-1 1-2-1 0-10zM974 946l1 1 0 13-4 2-12 0-1-1 0-13zM1096 945l3 1 0 14-1 1-3-1 0-14zM1059 946l6-1 1 5-1 1-5-1zM986 946l7-2 8 0 1 1 0 13-1 1-6-1-4 2-4 0-1-1zM1244 944l1-1 8 1 1 1-1 6-1 1-7-2zM1088 947l3-4 4 1-1 5zM1254 944l2-2 4 0 2 4 5 2 0 5-1 1-4 0-2-2-4 1zM1014 944l5-2 10 0 1 1 0 13-5 2-10 0-1-1zM1222 940l1 2-3 4-1-5zM1117 940l4 2-2 4-3-1zM1042 942l4-2 12 0 1 1 0 13-6 2-10 0-1-1zM1237 939l3 0 3 2-1 8-6-4zM1226 940l1-1 8 2 1 6-1 1-8-1zM1217 938l1 1-1 6-1-1zM1145 939l1-1 5 1 1 5-1 1-5-1zM1254 938l1-1 97 0 1 1 0 10-1 1-63 0-1-2-10-2-6 1-1-2-16-2zM1086 937l2 3-1 12-7 2-4-1-5 1-1-1 0-13 2-2zM1353 942l0-4 2-2 6 1-3 5-3 1zM1212 936l4 2-1 7-5-1-2-2zM1204 936l3 1 0 4-2 2-3 0-1-5zM1182 936l4 3-1 4-4-1zM1179 936l2 1-1 6-4-2zM914 948l1-8 2-4 3 1 92-1 10 2-1 4-7 1-1 6-3-1 0-3-4-1-20 1-1 4-7-3-20 1-1 2-2-1-40 1zM1361 941l4-6 9 1 2 3-1 4zM1115 935l1 1 0 14-16 2-1-1 0-14zM893 936l1-1 11 1 5 4 3 0 1 4-2 2-4 0-7 4-5 0-3-8zM1196 934l4 1-1 6-4-1zM1144 933l1 1 0 13-2 2-15 1-1-1 0-14zM1156 933l8-2 9 0 1 1 0 14-17 2-1-1zM1192 928l2 2 1 14-8 2-2-16zM1155 932l-1 10-2-1 0-7-16-2-1 2-9-1 1 7-2 2-2-1 1-6-25 1-1 8-3-1 0-4-2-1 1-1-5 1-6-2-1 2-11 0-2 8-3-1 0-4-8-2-1 1-12 0-3 1-1 7-3-1 0-4-8-2 1-3 7-4 34-2 1-1 5 0 4 2 4-3 12 0 17-2 1 2 15 0 1 1 13-1zM1250 927l4 2-1 6-6-2zM1232 930l3-6 12 2 2 2-4 5-9-1zM915 924l1 5-3 1-1-2zM1253 927l1-6 103 0 1 1-5 11-28 0-1-1-69 1zM1216 927l4-6 8 1 2 2-1 6-9-1zM1356 926l2-4 4-2 8 2-3 4-9 1zM915 921l1-1 13 0 1 1 88-1 4 2 0 10-1 1-52 0-1-1-51 1zM893 922l4-4 6 0 7 3 3 3-4 7-9 3-6 0-1-1zM1201 927l2-10 2 0 1 3 1-2 12 3-4 6-5 0-4-2-3 3zM1178 914l1-1 12 1 7 3 2 2 0 4-2 2-4-1-12 5-3-5zM1179 927l-5 1-18-2-1 1-1-1-3 1-35-1-3 2-1-1-12 2-62 4-7 5-1-1-2 3-4 2-2-1 0-13 18-11 24-1 1-1 6 1 7-2 24-1 1-1 12 0 8 2 5-1 7 2 1-1 15 0 1 1 17-1 8 2 0 6zM1242 910l3-1 7 2 1 7-1 1-10-2-1-1zM1224 912l4-6 12 2 2 2-4 6-11-2zM1370 904l1 1-2 2 2 2-4 4-5 0-1-2 2-5 2-2zM908 905l1-1 29 0 1 1 83-1 1 1 0 11-1 1-77-1-1 1-29 1-4-10zM913 913l-8 4-6 1-4-1 2-7 6-6 3 0zM1209 909l4-6 2 0 2 3 1-2 9 2-4 7-6-1-1-1 2-1-1-1-1 2-4 0zM1205 899l2 3 5 1-4 7-2-1-1 2-2-1-1-10zM1178 899l4-4 5 0 2 2 2-1 5 2 1 2 3 0 2 3 0 4-1 1-4-1-6 3-12 2-2-2zM1177 900l0 6-2 5-14 0-8-2-3 1-34-1-1 2-35 2-13 2-4-1-9 2-16 1-15 10-1-1 1-14 16-11 7-1 3 1 9-2 9 1 6-2 33-2 1-1 8 0 16 3 2-1 23 0 1 1 3-1 1 1 13 0zM1251 894l1 7-4 1-1-1zM1232 898l4-7 11 2 3 2-4 6-3 0-1-3-2 2zM1217 894l4-6 6 1 2 3 1-2 5 2-4 6-12-2zM907 900l5-5-1-5 1-2 34 0 1 1 76-1 1 1-2 12-39 0-1-1-74 1zM897 892l4-5 7 1 4 4-2 5-10 1zM1198 884l6-1 1 3 3-1 10 2 2 2-2 3-1-2-1 5-7-2-7 2zM1199 890l-5 3-1-1-10 3-3-1 0-3 3-6 6-5 2 0 6 6zM1182 882l-3 10-5 2-14 0-1-1-12 1-11-2-1 1-18-1-2 2-30 2-1 1-3-1-1 1-13 0-7 2-21 1-8 6-2 0-1 2-4 2-1-1 0-13 17-12 11 0 1-1 11 0 1 1 3-2 43-3 1-1 4 0 2 2 18 0 1 1 1-1 11 0 3 2 2-1 7 1 1-1 20 0zM1240 883l4-6 4 0 4 3-1 6zM1229 876l1-1 3 1 1-2 8 2 1 2-3 5-5 0-6-2zM1210 876l4-6 10 2 3 4-3 4-12-2zM1194 877l4-4-1-5 2-2 14 5-4 6-2-1-6 2zM1182 867l3-4 3-2 3 0 3 2 3 5-3 4-10 1-2-3zM1185 877l-1 1-14 0-10-2-1 1-42-1-4 2-11 0-25 3-12 0-1-1-1 2-21 1-17 11-1-1 0-13 6-5 1 5 2-1 1-7 6-4 16-1 1-1 4 1 9-2 1 6 13-1 2-6 29-3 2 2 7 1 1-1 24 1 3 1 1 3 5 1 10 0 1-4 11 0 1 7zM1233 865l4-6 2 0 1 3 3-2 8 3-4 6-5-1-1-3-2 2zM1030 859l1 1 0 13-6 5-1-1 1-14zM1235 858l1 1-3 5-1-5zM1222 856l2 1 0 5-4 1-1-3zM1072 850l0 11-2 4-30 2-6 5-1-1 1-14 7-6 10 0 1-1 5 1 6-2zM1168 849l1-1 3 0 3 2 1-1 23 0 6 2 0 5 2-4 5 1 3 3 2-2 4 2-4 6-1-2-1 2-10-3-1 2-1-1-1 1-9-1-24 1-1-1zM1245 845l5 1-1 7-5-1-2-2zM1085 848l23-3 8 0 8 2 4-1 1 2 19-1 5 2 0 10-1 1-14 0-1-1-2 1-4-2-2 2-12-1-1 2-30 2-1-1zM1228 844l3-3 13 4-5 6-8-2zM1211 844l4-6 8 1 4 2 0 4-2 2zM1025 860l0-12 16-13 6-1 5 1 6-2 32-2 11-2 6 1 9-2 2 3 1-1 6 1 6-1 8 2 1-1 58 1 2 2 14 4-4 6-7-1-3 2-32-1-5-5-6 0-4 4-2-1-3 1-31-1-1 2-30 3-4-6-5 0-4 3-2 4-28 2-8 5-2-5-1 7-5 4zM1235 831l3-4 1 2 3-2 7 2 1 5-2 2-12-2zM1219 829l4-6 14 4-4 6-6-3-4 1zM1205 826l3-7 4 1 2 3 2-2 5 2-3 6zM1246 812l3 2-1 6-3 0-3-2zM1026 844l0-13 17-13 6 1 4-2 20-1 1-1 5 1 6-2 31-2 1 1 10 0 2 2 2-1 8 1 1-1 16 0 8 2 1-1 38 1 4 4-4 8-1-1-29 1-9-2-1 1-12 0-12-2-1 1-12 0-1-1-6 1-2-1-3 3-6-1-5 2-61 5-15 11zM1228 815l3-7 12 3 2 2-4 6-2-3-2 2zM1214 808l2-3 9 2 2 2 1-1 2 1-2 4-3 2-9-2zM1026 828l1-14 14-11 7-2 41-3 11-2 5 1 11-2 2 2 19 0 11 2 2-1 45 1 4 2 3-2 2 3 11 3-4 7-7-2-1 2-18 0-11-2-14 1-1-1-19 0-1-1-9 1-2-2-1 1-10 0-1 2-40 3-22 3-5-1-9 3-13 10zM1235 800l4-6 9 3-1 7-10-2zM1220 797l4-6 2 2 2-2 8 2 2 2-4 6-5-1-3-3-1 2zM1205 793l4-6 14 4-4 6zM1247 780l1 7-2 1-3-3zM1027 812l1-14 4-4 2 1 2-4 8-6 28-2 2 2 10-1 3-3 29-3 2 2 20 1 1 1 1-1 7 1 4-1 15 2 1-1 30 1 11 4-1 3-5 5-1-1-19 1-15-2-13 1-5-2-2 1-29-1-6 3-6-1-5 2-58 5-9 6-6 6zM1034 777l1 1-1 14-5 4-1-1 0-13zM1230 778l2-2 5 1 1 3 1-2 5 1 1 3-3 5-3-1-1-2-4 1-4-2zM1217 772l5 2-1 7-6-1-2-2zM1074 767l0 7-2 8-26 2-9 6-1-1 1-14 7-6 26-3zM1168 766l1-1 3 2 1-1 29 1 3 3 7 1 1 7-1 1-6-2-3 0-1 2-1-1-5 1-1-1-22 0-1-1-3 1-1-1zM1236 767l4-5 5 1 2 2 0 5-1 1-7-1zM1087 766l2-2 10 0 10-2 16 1 2 2 2-1 10 0 1 1 1-1 10 0 1 1 0 11-1 1-10 0-1-1-10 1-1-2-11 1-2 2-28 2-1-1zM1226 760l4-1 7 2 1 3-3 5-5-2zM1207 761l3-7 12 3 2 2-4 6zM1028 779l1-13 17-14 71-7 1 2 27 0 1 2 17-1 1 1 26 0 7 2 4-1 3 3 5 2-4 6-2-1-2 2-1-1-17 1-1-1-14 0-3-7-7-2-5 3-2 6-33-2-2 2-28 3-2-7-6-3-5 4-1 6-3 2-27 2-6 5-1-8-1 0-1 10-6 5zM1229 750l4-6 3 1 1 2 4-1 5 2-3 6-11-2zM1214 746l4-6 14 4-4 6-2 0-2-3-1 2zM1241 730l5 2-1 7-8-3zM1029 763l1-14 15-13 72-7 1 2 7-1 2 2 1-1 18 0 13 2 1-1 9 1 16-1 8 2 8-1 1 5 2-2 7 2 1 2 1-1 4 1-4 7-8-3-5 1-1-2-4 3-5 0-1-1-25 0-16-2-18 1-12-2-3 3-71 7-14 12zM1222 731l4-5 10 3 0 6-3 1-8-2zM1207 728l3-5 1 3 2-4 11 4-3 6-7-1-2-3-2 2zM1230 717l3-5 10 2 2 2 0 5-1 1-13-3zM1030 746l0-12 8-8 1 1 6-7 13-2 3 1 6-2 50-5 1 2 1-1 25 1 1 2 3-1 8 1 1-1 15 0 10 2 1-1 11 0 1 2 6-1 2 3 7 2-3 6-5-1-1 3-6 0-7-2-16 1-1-2-4 1-31-1-1-1-5 1-3-2-2 2-7-1-1 2-71 7-14 12zM1215 714l4-6 2 0 2 3 2-2 8 3-4 6-3 0-2-3-5 1zM1241 698l3 1 1 5-1 2-7-2zM1030 731l1-14 16-14 70-7 28 3 13-1 15 2 2-1 20 2 5-1 3 4-1 3 2-3 3 0 11 4-4 6-10-3-4 2-2-1-16 1-1-1-25 0-9-2-3 1-26-1-3 2-69 7-6 4-9 9zM1037 696l1 1-1 14-5 4-1-1 1-13zM1227 695l1-1 5 1 2 3 4-1 1 2-3 5-1-3-2 3-7-3zM1211 691l1-1 6 1 1 7-1 1-5-1-2-2zM1076 685l-2 15-27 3-1-1-4 5-2-1 0-13 7-6 23-3zM1167 685l3-2 30 1 2 3 6 1 2 4-3 4-6-2-1 3-9-2-1 1-19 0-4-3zM1230 686l4-6 10 3-1 7zM1088 690l1-7 7-2 21-2 2 2 6 1 17-1 9 2 0 11-1 1-19-2-4 1-2-2-1 2-6-1-1 2-28 3zM1227 678l3 0 3 2-3 6-4-2zM1205 671l12 4 1 2-2 4-2 1-10-3-2-2zM1083 668l-6 4-2 11-28 3-6 6-1-1 0-11-2 5 0 9-5 5-1-1 0-13 15-14 28-4zM1242 666l1 1-1 7-4-2zM1164 668l2-2 25 1 4 2 4-1 5 4-4 8-30-1-3-2 0-5zM1083 668l1-2 8 0 18-3 17 1 7 2 9-1 2 2 1-2 5 0 4 2-4 5-1 6-10-1-7 1-4-2-1 1-3-1-7 1-3 2-25 2-2-10zM1224 668l3-6 6 1 1 3 1-2 6 2-4 6zM1209 663l4-5 10 2 3 2-3 6-1-3-1 2zM1234 649l1-1 6 2 2 6-1 1-6-1-2-2zM1033 681l0-12 16-15 24-3 2 1 6-2 8 0 26-4 4 2 4 0 1 2 2-2 1 1 9-1 30 4 3-1 30 1 1 2 8 2 2 5-2 3-7-3-2 2-4-1-24 1-1-1-22 0-4-3-2 2-23-1-2 2-70 8-13 12zM1217 649l4-5 12 4-3 6zM1209 647l1-6 9 3-3 5zM1206 640l3 1-1 6-5-2zM1187 643l4-6 7 0 6 3-3 5-7 0zM1170 643l4-7 14 2-3 6-14 0zM1171 636l1 2-2 4-2 1-1-6zM1154 641l4-5 7 1-1 6-9 0zM1021 639l3-4 5 1-4 4zM1241 636l2-2 8 2 1 4-1 1-9-3zM1155 637l-3 6-9-1-3 2-4-1-14 1-1-1-5 3-25 2-34 5-9 0-14 14-1-1 1-10 15-14 3 1 4-2 8-1 6 1 3-2 2 1 6-2 5 1 4-2 17-1 8-2 6 0 1 1-1 2 2 0 2 3 1-6 12 1 1 1-3 5 5-6 10 0zM1011 636l2-2 5 0 2 2-2 3zM1229 630l3-1 10 4-4 4-8-3zM1212 628l4-4 10 3 1 3-2 3zM1205 626l1-5 7 3-3 4zM1197 625l3-4 3 1-1 4zM1181 624l2-4 13 0 1 1-3 5-9 0zM1233 622l2-3 10 4-1 1-10 0zM1164 624l3-5 7 0 7 2-3 4-13 0zM1153 623l1-4 10 1-2 4zM1218 621l1-2 5-1 8 1-4 5zM1131 622l3-4 13 0 1 1-3 5-11 0zM1030 623l3-5 9 0 3 2-3 4-11 0zM1131 619l-2 4-6 0-1 3-5-1-1 2-48 5-7 2-2-1-6 2-2-1-6 2-3-1-17 16-1-1 0-6 17-17 5 0 2-2 8-1 8 1 2-2 5-1 9 1 2-2 13-2 2 1-1 1 8-3 8 1 1-2 2 1 8-1zM1254 614l2-1 9 3 2 2-3 6-9-3zM1236 614l4-6 13 5-4 6zM1222 609l5-5 2 3 1-2 6 2 2 3-3 4-5-1-1-3-2 2zM1260 601l2 1-1 6-2-1zM1021 600l1 4-2 2-1-5zM1028 600l1-1 7 1-1 1zM1018 598l2 11-5 5-1-1 0-11zM1246 597l4-1 7 2 1 6-4 1-6-2-2-2zM1028 594l6-1 2 4-2 2-5 0zM1018 593l1 3-4 5-1-4zM1009 636l0-15 19-19 85-10 18 3 1-1 10 0 1 2 19-1 13 2 9-1 6 2 3-1 20 1 2 3 9 3-3 5-6-1-2 2-20-1-1-1-3 1-35-1-10-2-2 1-28-1-3 3-6-1-3 2-5-1-34 5-15 1-3 2-5-1-3 2-5-1-3 2-2-1-4 4 1 1-9 6 0 2-5 6zM1240 591l5 1 0 6-2 1-1 3-5-2 0-7zM1152 590l2-1 7 2-8 1zM1027 589l1 1 0 11-5 4-1-1 0-10zM1116 589l1-1 10 1-1 1zM1105 590l1-2 9 1-8 2zM1220 588l2-1 7 2 2 3-3 4-5-1-3-2zM1237 586l7-1 1 3-3 2-4 0zM1027 584l1 3-4 4-1-3zM1215 583l5 1-2 9-5-3 0-5zM1068 584l6-1 1 6-6 3zM1041 586l3-2 17-1 1 1-1 1 1 10 6 1-9 2-7-1-1 2-9 1-1-1zM1037 583l4 1 0 11-1 1-4-1 0-11zM1080 580l1 1 0 10-9 3-2-2 6-3-1-5 2-3zM1212 579l1 1 0 13-1 1-4 0-8-5 0-3 2-2 3 0zM1172 580l1-1 2 1 0 9 1-9 23 1 1 1 0 10-5 2-5 0-1-1 1-1-17 1-1-1zM1127 579l1-1 23 1 1 1 0 11-1 1-4 0-2-2-17 1-1-1zM1102 579l0 9 3 3-1 1-7 0-14 3-2-1 0-13 1-1 15-2zM1213 582l0-3 2-2 3 0 2 2-2 3-4 1zM1063 577l-2 4-18 3-2-1 0-3 2-2 7 0 8-2zM1152 576l1-1 9 1 9 3-3 5-2-1-1 1-3-1-7 1-1-3-2-1zM1105 575l5-2 10 0 1 1 5-1 1 1 0 10-1 1-16 0 5 1-9 1-1-1 1-1zM1175 573l1-1 23 1 1 3-1 1-23-1zM1102 572l0 2-3 2-15 2-3-1 2-4 14-2zM1127 571l1-1 23 1 1 3-1 1-2-1-20 0zM1192 572l3-4 4 3-3 2zM1177 568l3-4 4 0 7 2 2 3-3 4-2 0-3-2-6 0zM1076 580l0-13 3-3 11-4 11-2 42-1 22 3 8 2 2 3-2 5-26 0-2-1-1 1-18 0-4 2-16 1-2-2-22 2-1 5-4 3zM1184 555l4-6 2 3 2-2 7 5 0 4-2 2-6-3-1-3-1 2zM1076 564l0-10 3-6 7-3 14-3 20-2 23 1 1 1 3-1 5 2 4-1 28 6 2 2-3 5-20-1-1-1-1 1-6-1-9 1-1-1-13 2-4-1-32 4-12 3-7 4zM1177 537l4-5 4 0 8 4-2 5-11-2zM1086 529l1 1 0 12-2 3-7 3-1-1 0-13zM1155 527l1-1 16 3 2 3 1-2 3 1 1 2-3 5-2-2-2 2-6-1-10 1-1-1zM1094 541l1-13 4-2 16-2 10 1 1-1 1 1 13-1 2 2 0 11-1 1-7 1-8-1-8 2-10 1-1-1-7 2zM1188 518l1 3 1-3 3 2-1 6-3-3-1 2-3-2zM1087 513l1 1-1 1 0 13-9 5-1-1 1-14zM1155 511l4-1 14 4 12 2 2 3-3 4-10-2-18 1-1-1zM1095 512l3-2 15-2 9 1 1-1 16 0 1 1 1-1 1 1 0 12-12 2-6-1-7 2-10 0-11 2-1-1zM1195 505l2 1 1 6-1 1-5-3zM1178 505l4-6 12 5-3 6-2-3-1 2-8-2zM1078 515l0-13 8-5 17-4 9-1 4 2-1-1 1-1 10 0 1 1 1-1 8 1 10-1 19 3 6 2 1 2 5-1 3 2-3 6-24-1-1-1-7 2-14 0-1 1-9-1-22 4-8-1-3 3-8 4zM1189 486l8 4-1 7-10-6zM1173 483l5-1 8 2 2 2-3 5-10-1-2-2zM1195 475l2 4-1 2-3-2zM1078 500l1-14 5-4 3-1 1 1 1-2 3 1 1-2 10-2 2 1 5-2 10 0 1-1 3 1 13-1 33 5 2 3-1 6-26 0-1 1-18-1-4 2-9-1-2 2-22 3-7 3-3 3zM1179 472l3-4 3 0 3 3 1-1 4 1 2 3-3 4-2 0-2-3-1 1-7-1zM1079 483l0-13 4-3 1 1-1-1 6-3 4-1 3 1 1-2 5-1 2 1 5-2 11 0 1-1 27 1 1 3 4-2 4 2 8 1 1 1-1 2 2-2 6 0 8 3-4 6-2-1-20 0-1-1-1 1-9-1-3 2-6-1-10 2-4-1-23 3-11 3-7 4zM1195 459l5-1 1 2-3 3zM1187 459l3-1 5 4-2 1zM1070 462l4-4 6 1-3 4zM1121 457l-1 2-9 0-13 2-9 3-1-1-7 5-2-1 2-4 21-7 18 0zM1172 455l6-1 7 2 1 2-3 1-9-2zM1104 454l-4 3-9 2-2-1 3-3 9-2zM1191 452l3-1 6 3-3 1zM1157 452l1-1 12 2 1 2-1 1-12-1zM1122 452l-6 3-9 1-2-1 2-3 8-1zM1140 452l4-2 10 1 1 2-1 1-13 0zM1127 453l3-3 9 1-2 3zM1181 449l2-1 7 3-1 1-7-1zM1196 445l2-3 9 0 3 2-2 3-10 0zM1078 445l2-3 4 1-2 2-3 1zM1062 446l5-4 8 1-3 4zM1069 458l1-5 7-5 2 1 1-2 11-3 1 1 10-3 11 0 1-1 1 1 4-1 18 1 1-1 6 2 12 1 4 2 1-1 10 1 4 2-7 1-14-2-32 0-4 2-4-1-17 3-3-1-3 2-13 3-6 4zM1199 436l2-3 4 4 1-2 6 3 1 3-3 1-10-4zM1184 432l2-2 4 0 8 2 2 2-2 3-13-2zM1168 432l3-6 14 4-2 4zM1169 428l-2 4-10 0-1-1-30 0-2 1-3-1-5 2-5-1-17 3-9 0-17 6-7 5-1-1 0-8 3-3 10-5 16-4 5 1 2-2 7-1 33-1 31 3zM1064 431l10-5 9-9 2 2-3 1 0 2 4-1 5 1 8-2 5 1-1 2-3-1-5 2-10 1-14 4-5 3zM1139 419l9-1 2-2 3 1-2-1 2-1 1-4 5 0 3 2 3 0 1 2 7 1-1 4-5-1-2 1-25 0zM1104 416l6-2 1-3 5-1 2 3 5-1 2 3-1 2 14 2-11 2-5-1-17 2zM1145 413l3-5 4 2-1 4zM1182 414l1-9 13 2 0 3-2 3-9 0-2 2zM1145 409l-3 5-9 4-2-2-2 1-2-3-1 1-2-2 1-8 2 1 7-2zM1080 403l5-2 3 3 1-1 4 2 1 8-13 4-1-1zM1156 394l4 1 7 6-4 6-9 3-1-1 0-13zM1110 396l2-2 3 1 1-1 4 2 4 4 0 5-7 4-6 1-1-1zM1191 390l5 1-1 7-7-2zM1152 390l1 1-1 9-1-1zM1188 390l1 2-6 7-1-9 1-1zM1080 387l2-2 4 0 5 4 2 0 1 8-1 1-3-1-4 3-5 1-1-1zM1153 380l2-2 7 2 5 4 0 5-13 5-1-1zM1110 380l2-2 7 1 5 5-1 5-6 4-6 1-1-1zM1182 375l1-1 12 0 1 6-13 2zM1152 374l1 1-1 10-1-1zM1080 371l2-2 4 0 5 4 2 0 1 8-1 1-3-1-4 3-5 1-1-1zM1153 364l2-2 4 0 5 4 3 1-1 6-11 5-2-2zM1110 363l1-1 8 1 5 4 0 6-13 5-1-1zM1152 360l1 1-1 8-1-1zM1192 357l4 2-1 7-7-2zM1182 365l1-8 8 1-4 6-4 2zM1131 357l13 0 7 6 0 41-1 1-8-1-17 1-1-1 0-42zM1175 354l3 0 3 2 0 64-1 1-6-1-1-5-6-1 0-51 4-2 0-5zM1103 354l1 7 4 0 2 2 0 50-3 2-3 0-1 5-8 1-1-1 0-65zM1080 355l2-2 3 0 8 4 1 7-13 5-1-1zM1153 347l7-1 4 4 2 0 1 7-13 5-1-1zM1115 345l9 6 0 5-8 5-5 1-1-1 0-14zM1169 343l8 1-3 2-1 6-3 0-2-2zM1099 344l9-1 1 6-7 3-1-7zM1182 343l1-1 12 0 1 7-1 1-1-1-10 0-1 1zM1125 343l1-1 25 0 1 7-7 1-2 2-11 0-2-2-5-1zM1079 342l2-2 12 2 1 6-1 1-2-1-6 4-2-1-2 2zM1081 335l1 3-7 5-2-2zM1168 336l3-2 4 1-1 2zM1153 345l1-3-1-6 2-2 10 0 2 2-1 5-12 5zM1110 334l2-2 11 2 1 6-9 5-4 0-1-1zM1081 330l1 4-8 5-1-3zM1123 329l-3 3-3-1-6 2-2-1-3 1-3-2 1-2 10 0 1-1zM1174 328l1-1 15 0 7 3-1 1-21 1zM1125 337l7-1 1-9 12 0 1 1-1 8 6 1-1 1-24 0zM1081 329l4-2 17 0 1 6 6 3-7 1-1-5zM1103 328l1-4 1 1 8-2 10 1-1 2-4 0-4 2-8-1-2 2zM1194 322l2-1 8 4 3 3-2 4-13-6zM1177 322l4-5 1 3 4-2 8 3-3 5-7-1-1-2-4 1zM1206 316l2-1 5 4-3 1zM1073 314l-7 6-4-1 8-6zM1066 327l5-6 8-4 20-5 4 1 2-2 30-1 4 2 3-2 6 2 1-1 8 1 13 4 6 0 3 2-3 5-28-3-22 0-9 2-16 1-22 5-10 7-2-1zM1100 311l-21 5-10 6-1-1 1-2-1-1 2-2 14-6 14-2zM1206 306l4 2 5 6-3 2-8-6zM1186 306l3-5 4 0 10 4-3 5zM1194 294l3 2 2 5-1 1-7-4zM1192 293l-3 5-8-3-4 0-2-3-1 3-19-2-25 1 29 0 10 1 1 1-2 1 2 1 1-2 6 0 1 2 11 3-4 5-32-4-22 0-1 1-8-1-3 2-4-1-32 5-12 4-8 5-2 3-1-1 0-5 6-7 15-6-3 1-1-2 5-10 11-5 14-3 20-2 5 1 8-1 9 2 2-1 21 4 1 2 2-1zM1083 288l4-7 5-5 21-1-18 0-1-1 10-8 12-6 36 0 1 1 6-1 11 5 8 6-1 2-4 1-2-1-1 1-11 0 13 2 9 3 5 0 4 4-1 2-3-2-17-3-14 0-1-1-18 1-1-1-31 3-15 4-5 3zM1150 250l3 2-1 5-5-2zM1123 248l5-3 2 2 1-2 7 0 6 2 4 3-2 6-3 0 5 1-2 2-17 0-1-1-4 1-1-1zM1129 243l4-2 6 1-5 2zM1139 238l2-3 5 1-2 3zM1177 233l2 2 0 10-2 2-1-1 0-12zM1128 233l2-2 8 1 2 2 0 3-3 3-4 1zM1177 217l2 4 0 8-2 3-1-1 0-13zM1125 217l4-3 1 1 7-1 10 4 1 2-3 5-17 5-3-8zM1177 201l3 5-3 10-1-1 0-13zM1124 200l6-3 10 1 2 2 1-1 6 3 1 3 2 1 0 3-1 1-5-2-15 4-1-2-3 4-3-1zM1177 185l3 5-1 8-2 2-1-1 0-13zM1124 197l3-14 12-1 7 3 3 3-4 6-19 4zM1150 186l9-6 16 0 1 1 0 13-1 1-7-1-14 0-1 1-2-3zM1177 170l3 6-3 8-1-1 0-12zM1176 171l-1 7-10 0-1-1 11-7zM1165 170l-1 1 1 3-8 5-6 2-3-3 14-10zM1176 168l-8 6-3-1 9-6zM1148 177l-3 2-9 2-4-1-2 2-3-1 5-11 4-5 5 2zM1141 166l4-3 20 1 1 1-17 11-2-1zM1177 153l4 9-3 3-11 2-1-1 10-6zM1129 156l3-5 1 1 5-1 8 6-1 1 2 1-2 2-2-1-12 1zM1133 150l3-2 4 0 3 2-1 1zM1177 138l3 6-1 3 1 1-3 5-1-1 0-13zM1177 122l3 4-1 8-2 3-1-1 0-13zM1177 106l3 4 0 7-2 3-2-1 0-12zM1497 99l14 0 1-1-14 0zM1256 98l0 1 27 0 0-1z","n":"M1350 2087l20 0 18 2-18-2zM1526 2073l-63 2-1 1-32 0-12 2-22 1 19 0 24-3 35 0 1-1zM1280 2074l-15 0-17-2-48 0-1 1-35 1-46 5 61-6 64-1 15 2zM1493 2064l58-1-32 0-1 1-21 0-2-1zM1281 2060l35 4 18-1 19-3 26 0 1 1 57-1 1 1 39 1-40-2-1-1-35 0-1 1-48-1-26 3-21 0-11-2zM1000 2067l35-2 45-5 2 1 29 0 25-3 14 0 5 2 56 0 1-1 21 0 1-1 34 0 1 1 2-1-71 0-1 1-75-1-10 2-51 1-28 4-16 0zM1288 2037l-80-1-8 2-4-1-13 3-35 1-1 1-35 0-30 4-32 1-14 2-14 5-50 1-25 3-14 0 16 0 28-3 48 0 23-6 21-1 1-1 29 0 10-2 49 0 1-1 33-1 7-2 1-2 10-2zM888 2041l7 2 23-1 2-2 24-5 45-5 90 3 1-1 25-1 25-4 42 1 15-2 27 0 1 1 89 0 1 1 28 0 1 1 73-1 25 3 32-2-7-1-36 1-20-2-93 0-1-1-90 0-1-1-96 1-34 5-103-2-1 1-14 0-17 2-49 10-13 0zM1702 2020l-20 0-16 3-13 0 0 1 15-1 15-3zM1524 2017l9 2 68-1-30 0-1-1-40 1zM843 2006l-12-1-1 1-19 0-1 1-104 1 29 0 1-1 75 1 16-2zM748 2021l56 0 40 4 15 0 9 2 19 0 1-1 20 0 22-3 24-1 5-1 1-2 17-2 14-4 18-1 14-3 41 0 40-4 70 5 19 3 5 2 27 0 5 2-1 1-12 0 10 0 1 1 29 0 1-1 71 0 5 1 1-1 19 0 1-1 59 0 1-1 20 0 1-1 74 0 8 1-16-2-16 0-1-1-56 0-1 1-35 1-1 1-113 0-1-1-17 0-20-4-28-3-40 0-56-6-35 0-25 3-45 2-31 5-25 6-49 7-47 1-1-2-7 1-11-2-36-1-1-1zM848 2006l7 2 23 0 5-2 17-2 36 0 19-3 50-1 1-1 18 0 1-1 31-1 1-1 109 0 1-1 97 2 8 2 38-1 1 1 16 0 7 1 6 3 14 0 1 1 14-2 27-1 24-4 22 0 34 4 126 1-137-3-35-4-21 0-25 4-38 1-20-3-59-1-17-2-50 0-1-1-121 1-1-1-15 0-1 1-22 0-17 2-60 2-35 4-36 1-34 4zM1778 1986l-25 0-1 1-20 0-1 1-23 0-25 3-20 0 1 1 17 0 38-4zM1622 1988l-111-3-1-1-26 0-1-1-26 0-1-1-13 0-14 3-62-1-27-3-23 0-1-1-19 1-1-1-42-1-1 1-55 1-1 1-84 0-1 1-48 0-1 1-22 0-1 1-53 0-1 1-30 0-18 2-18 0-17 2-49 1-13 2-41 0-1 1-51 1-1 1-36-1-1 1 42 0 1 1 38-1 1-1 52 0 3 1 5-2 19-2 44 0 9-2 26 0 1-1 35-1 1-1 68 1 18-2 28 0 1-1 26 0 1-1 110 0 6 1 10-2 32 0 16 2 49 0 16 5 31-4 28 1 1 1 28 0-2-1 6-2 21 0 1 1 19 0 1 1 35-1 1 1zM1855 1970l-71 0-1 1-21 0-23 3-28 1 22 0 1-1 16 1 16-3 31-1 1-1zM1600 1969l3 0 1 2 29 0 1-1 39 1-36-1-1-1zM1594 1968l-10 0-1-1-68 1-1-1-60-2-1-1-63 0-1 1-106-1-30 3-39 0-29 3-59 1-1 1-20 0-1 1-99-1-20-2-28 0-45 5-93 2-1 1-12 0 0 1 115-3 45-5 17 0 25 3 56 0 1 1 34 1 1-1 17 0 19-2 33 0 17-2 17 1 1-1 27 0 1-1 20 0 1 1 17 0 18-2 17 1-4 0-1-1 1-1 92 2 13-2 70-1 7 1 1 1-2 1 3 1 24-1-8 0-1-1 1-1 25 1 1 1 33 0 1-1zM1719 1962l1 1 31 0 3-2 16-3 66 0-77 0-14 3zM583 1955l0 1 34 0 1-1 22 1zM1616 1953l-48-2-14 2-81 2-24-3-93 0-17-2-66 1-1-1-33-1-1-1-27 0-1 1-16-1-1 1-39 0-12 2-13 5-56 1-1 1-46 1-1 1-31 0-1-1-52 0-1 1-69 0-6-1-1 1-11 0-1-1-17 0-1 1-32 1-1 1-94-1-1-1-21 0-1-1-8 1 26 0 1 1 23 0 1 1 48 0 1 1 78-1 7-2 12 0 25 3 32 0 1-1 28 0 1-1 78 2 1-1 121-1 9-1-1-1 12-4 16-2 18 0 1 1 46-1 1 1 10 0 1 1-2 1 26-1 1-1 160 1 1 1 49 2 3 1 1-2 20-2 33 1 3-2 6-1 27 0 1 1 14 0zM1719 1944l13 0 5-2 12 0 1-1 22 0-39 0-8 3zM550 1939l20 0 1 1 46-1 1 1 55 1-20-2zM1585 1930l-69 1-1 1-30 0-1 1-29-1-1 1-11 0-18 4-10 0-1 1-12-1-12 2-30 0-1-1-23 0-1-1-23 0-1-1-111 0-1-1-102 0-22 3-48 1-1 1-14-2-27 0-1 1-20 0-1 1-34-1-1-1-75 2-17-2-37-1-1 1-23 1-8 4-12 2-49 1-1 2-11 1 34-1 1-1 34 1 7-2 13-1 6-4 9-2 43 1 15 3 7-1 45 0 1 1 38-1 1 1 15 0 8 2 13-1 6-2 26 0 9 2 31-1 5 2 8 0 45-5 26 0 1-1 28 0 12 2 138-2 1 1 17 0 18 2 90 1 9-2 3-5 15-2 24 3-4-1 10-2 63-1zM1415 1942l2-2 8 0 3 2-1 1-11 0zM1756 1926l2 1 21 0 1 1 30-1zM1697 1924l15 0 0-1zM683 1925l72-1 5 2 1-1 37 0 4-1-95-2zM1628 1920l12 2 40-1zM598 1921l57-1-35-1-1 1zM939 1918l-7-1-29 1-19 4-4 2-7 0-5 2-9 1-34 0-3-2 12-2-14 0-14 2 4 0 2 2-4 1 67 0 11 2 6-1-1-1 4-2 7 0 4-3 7-2 26-2zM1552 1913l-27-1-6 1-2 2-5 0-2 4-16-2-29 0-1 1-42 2-1 1-39 0-10 2-39-1-15 2-29 0-17-2-16 0-1 1-80 2-15-3-15 0-1-1-13 0-1 1-93-1-19-2-26 3-12 0-1-1 4-2 5 0-1-1-20 0-25 4 15 0 1 1 64-1 20 2-8 1 50 0 12 2 66-1 7 1 3 2 62-1 20-2 75 2 1-1 21 0 1-1 21 0 1-1 7 0 2 2-1 1 33-3 50-2 18-3 13 0 8 2 1-1 18 0 11-2 4-5zM1143 1913l2 1 20-1-6-1zM1698 1909l59 1 1 1 36 1 1 1 45 0 21-3-23 3-42 0-1-1-56-2-1-1zM588 1908l34-1 1 1 48 0 11 2 30-1 30 4 19 0-7-1 1-1 23-1-62 0-14-2-28 0-1-1-78 0zM1636 1906l39 1-27-1-1-1zM768 1913l39 0 1-1 24 0 1-1 16 0 1 1 21-1 1 1-3 1 17 0 1-1 13 1 1-1 46-1 1-1 17 0 16 2 28-1 1-1 41 1-12 0-1-1 24-3 106-2 1-1 38-2-142 1-1 1-29 1-12 3-25 1-9-1-5-3-5 0-11-4 7 2 2 3 8 1 2 2-1 1-61 0-15 2-12-2 8-2 31-2 4-4 13-2 11 0-31 0-8 1 2 2-1 1-25 1-32 4-37 0-1 1-22 0-1 1zM1605 1902l-39-1-19-2-32 0-14 2-56-1-25 3-1-1-45 1-1 1-29-1-1 1-24 0-1 1-38 0-18 4-23-1-1 2-3 1 1 1 22 0 1-1 23 1 8-2 17 0 7-2 36-1 5-2 15 0 2 2 56-2 15 2 1-2 13-2 29 1 1-1 18 0 26-3zM1759 1889l-2-1-35 0-11 2-3 2-6 0-6 3-9 0-13 3 34-2 1-1 20 0-7-1 3-2 16-3zM1564 1888l22 3 52 0-22-1-1-1zM1932 1885l-66 0-1 1-30 0-1 1-36 0-1 1-17 0-14 2 28 0 17-2 51-1 1-1 22 0 1-1zM1552 1887l-17-1-9-2-12 0-1 1-32-1-1 1-52 0-14 3-52 0-1 1-1-1-18 0-1 1-48 1-1 1-44-1-9-2-16 1 6 2 18-1 32 4 48 1 10-2 17 0 11-2 23 0 1 1 4-1 7 1 10-2 42 1-16 0-1-1 9-2 66-1 9 2 16-2zM1221 1888l-3-2-38 0-22 3-3-2-42 0-1-1 7-2-28 0-14 2-27 0-14 2-22 0-1-1-32 1-1-1-20-1-1 1-24 0-9 2-16 0-11 2-21 0-1 1-28 0-8-2-5 0-2 2-48-1-1 1-74 0-1 1-12-2-17 2-9-1-76 1-14-2-24 0 36 1 19 3 24 0 1-1 141 1 1-1 29 0 1-1 18 0 1 1 66-1 1 1-2 2-20 1-20 3 11 0 7-2 78-5 18-3 15 0 10 2 22-1 6 2 11 0 1-1 21 0 1-1 34 0 12-2 53 0 2 3 5 0 1-1 31 0zM918 1893l1-1 11 0 1 1-1 1-11 0zM1382 1874l0 1 14 0zM1858 1872l-103 1-15 2-46-1-5 2-38-1 15 3 33 0 1-1 23 0 1-1 13 0 1 1-1 1 7 0 1-1 42-2 1-1 20 1 30-3zM1640 1874l-4-1-20 1-1-1-21-1 2 1-1 1-3-1-30 0-7 2-17 0 5 1-3 1 37 1 6-1 2-2 43 1 4-2zM1478 1874l62-1-41-1-1 1zM566 1872l113 1-31-1-1-1-17 0-1 1-60-1zM561 1871l-39 0-18 2-63-1 79 1 17-2zM1941 1870l-11 0-19 3-41 0 51 1zM1265 1828l-12 1 0 5 7-1zM1887 1821l50 2 1-1 33 0 1-1 83-1-98 0-1 1-15-1 10 0 1 1-1 1-27 0-1-1 1-1zM1255 1809l-2 1 0 5 2 0zM1276 1807l-18 2 0 6 16-3zM2056 1805l38-1-35 0zM1920 1803l21 1 1 1 40 0 1 1 61-1-4-1-69 0-1-1-43 1zM1268 1789l-15 1 0 6 13-1 2-1zM1287 1787l-15 1-1 6 14-3zM1920 1790l28 1 0-2-26-3 0 2 5 1zM1649 1784l4 5 1-1 4 4 1 3 11 2-5-5-4 0-1-3-4 1-1-1 1-3-1 2zM2159 1780l0 2 7 1 10-1zM1661 1780l3 3 1 3-1 2 5 3-1-3zM1647 1779l2 2 7 1-2-3-4 1zM1852 1778l-14 1 0 4 14 0zM1449 1777l8 6 5 1-2-2 2-1 6 5 3-1-3-1-6-7-4-2-2 4-6-5zM1922 1771l1 5 25 3 0-5zM2180 1771l4 0 2-4-6 0zM2159 1765l0 4 18 3-1-6zM1838 1763l0 5 36-1 1-1 0-4zM1813 1760l0 5 22 2 0-4zM2056 1755l0 4 9 1 0-4zM2143 1749l0 4 26 2 1 2 19-2 5 1 8-4-11 0-1 1-11-1-1 4-1-6-3 0-2 2-1-2-9 1zM1281 1749l-25 3-1 3-3-3 0 7 2-1 1-3 1 3 25-3zM1797 1744l4 4 23 2 1-4 2 5 7 1 2-4 1 4 10 0 4-1 1-2-1-2-12 0-5 3-1-3zM1163 1744l4 3 4 6 5 1 4 6 17 1 1-1 5 2 22 0 1 1 22 0 2 1 0-16-3-1-23 0-1-1-2 1-1-1-20 0-1-1-21 0-1 1-3-2zM1949 1744l1 4 3-2 1 2 35-1 0-4-36 1-2 4zM1920 1741l1 4 26 3 0-4-2-1zM2040 1738l1 4 23 3-1-5zM1815 1737l14 1-1-1zM1832 1736l31 0 1-1 10 0 1-2-1-2-42 1zM1294 1729l-25 3-1 3-1-3-15 1 0 7 15-2 1-3 2 2 24-2zM1946 1729l1 1-1 2 1-1 2 2 17 0 0-5zM1321 1727l-24 2 0 5 24-3zM692 1725l7 4-4-4zM2158 1736l0 3 12 1 1 2 5 1 2-3 1 2 12 0 1-1 17 0 1-2 2 0 1 2 6-1 1 4 1-8 4-12-2-3-32 0-1 2-2 0-1-2-13 0-3 1 2 3-1 2 1-1 1 1 13 0 1-2 3 1-2 1 27-1 1-1 6 0 1 2-2 7-2 2-8 1-3-1-31 0 0 4-2 2-1-1 1-4-1 1-1-2-4 1zM1281 1714l-1-2-25 2-1 3-2-1 0-2 0 7 2-3 1 2 25-2zM2066 1788l0-2-23-3-1 2 14 2-1 1-56 0-1-1 0-14 6-1-6-2-1-10 1-4 28 0 1 1 0 26 12 1 0-1-11-1-1-10 1-1 11 1 0-4-11-1-1-10 7-1 19 3 0-5-24-2-2-2-1-6 1-3 11 1 0-2-3-3-9 0-5-11 1-1 33 0-4-4-33 0-2-2 0-2 5-3 12-3-41 1-1 2-2 0-1-2-19 0-1 1-21 0-1 2-2 0-1-2-42 1-1 2-2 0-1-2-1 1-36 0-5 1-1 2-2 0-1-2-43 1 8 4 12 0 1-4 3 1 0 3 42-1 1-4 3 1 0 3 6-1 15 0 1 1-10 10-12 1 0 4 9 1-5 10-27 1 0 4 26 0 1 1 0 9-3 1 0 4 3 1 0 9-7 2-19 0 0 4 25 0 1 10-1 1-25 1 0 1 26 0 1-6 32-1 1-1 3 1 0-2-4-2-1-5 1-4 4 0 0-4-5-2 0-9 3-1 16 2 0-4-13-1-6-2 0-9 1-1 3 1 0-5-6-1 0-3-5-10 1-1 30 0-5-4-30 0-1-1 2-2 9-2 3-2 8 0 9 4 33-1 1-3 2 1 0 2 42-1 1-4 3 2 0 4 3 4-7 1-1-1 1-2-6 7-35 1 0 5 2-1 29 0 1 1-2 3-1 6-7 1 1 4 5 1-2 10-26 1-1 2-2 0-1-2-20 0-10-2 0 5 15 2 15 0 1-3 2 0 1 2 21 0 1-1 6 1 0 9-5 1-1 2-2 0-1-2-34 2 0 4 24 0 10-1 1-2 2 0 1 2 5 1-1 9-4 1-1 2-2-2-17 0-1 1-17 0 0 2 39-1 5-2 12 1 1-1 48-1 1-1zM1914 1772l1 9-1 6-31 0-1-1 0-13 1-1 20 0 1-1zM1882 1758l1-1 2 1 28-1 1 1 0 12-1 1-9-1-2 2-19 0-1-1zM1882 1750l2-7 2-2 16-1 4 2 6 0 2 3-1 8-30 1zM1999 1740l1-1 25 0 2 7 0 9-9 1-4-2-16 0-1-3zM1911 1736l-8 2-10 0-1-1 1-1 7 0-11 0-1-2 7-9 9-1 6 8zM2000 1737l4-8 5-6 9 0 3 3 4 9-1 2-11 0-1 1-11 0zM1307 1709l-1 1-20 1-3 1 0 5 24-2zM1310 1714l24-3-1-3-23 1zM2226 1706l-14 0-1 1-3-1-38 0-4 3-1-2-25 0-1 1-14 0-1 2-2-2-41 1-2 3-1-2-41 1 11 4 8 0-1-2 1-2 2 1 1 3 41-1 1-2 2 2 23-1 1 1-9 9-14 1-1 2-2 0-1-2-20 0-1 1-20 0-1 1 1-1 4 5 37-1 1-2 2 0 1 2 9 0 1 2-4 8-28 1-1 2-2 0-1-2-11 0-1 5 1-1 1 1 10 0 1-3 2 0 1 2 27 0 1 9-6 1-1 2-3-2-31 1-1 1 0 4 24 0 9-1 2-2 1 2 6 1-1 9-27 1 0 2-2 1-1-2-17 0-21-3 0 4 25 3 2-3 1 3 10 0 1-2 2 2 28-1 1 1-1 10-24 0-3 1-1 2-2 0-1-2-10 0 0 2 10-1 1 1 11 0 20-2 0-13-1-1 1-33 8-16 11 0 4 6 2 7 1 43 19 2 0-1-19-3 1-10 18 2 0-4-13-1-6-2 0-9 3-1 0-4-3-1-1-5 1-5 18 2 0-4-17-1-3-2-2-6 1-1 34 0 1 1-4-6-1 1-33 0-4-4 0-2 8-5 7-2 9 0 9 4 27 0 2-3 2 3 3 0 1-1 30-1zM2119 1722l6-6 5 5-1 2zM1359 1705l-23 2 0 4 23-2zM1713 1705l1 1-1 2 44-1 0-4-23 0-1 1-19 0zM1385 1703l-21 1-2 1 0 4 23-3zM1761 1703l0 4 43-1 0-4zM1851 1700l-43 1 0 5 43-1zM1410 1700l-23 2 0 4 23-2zM1897 1699l-42 1 0 5 42-1zM1412 1704l10-1 2-4-12 1zM948 1699l2 0 7 5 8 11 15 0 1-1 7 2 25 0 1 1 25 0 1 1 4-1 20 1 1-1 1 2 25 0 1 1 19-1 6 2 26 0 1 1 24 0 1 1 8-1 19 2 27 0 1 1 26 1 0-16-7-1-81-2-1-1-7 1-20-2-27 0-1-1-27 0-1-1-11 0-1 1-16-2-28 0-1-1-25 0-1-1-13 0-1 1-14-2zM1943 1698l-42 1 0 4 35 0 7-1zM1946 1699l1 3 41-1 0-4-29 0zM1992 1697l0 4 41-1 0-4zM2037 1696l0 4 40-1 0-4zM1458 1699l0-4-12 1 3 4zM2121 1693l-3 1-37 0 0 5 40-1zM1481 1693l-21 2 0 4 22-2zM2165 1692l-40 1 0 5 40-1zM1293 1692l-25 2 1 6 12-2 1 1 1-1 10 0zM2212 1695l13 0 3-1 1-3-17 0zM2208 1691l-39 1 0 5 39-1zM1504 1691l-20 2 0 3 18-1 3-1zM1320 1690l-22 1-2 1-1 3 1 2 24-2zM1648 1690l1 4 40 0 4-1 0-4zM1527 1689l-19 1-1 4 17-1 3-1zM1697 1689l0 4 44-1 0-4zM1346 1688l-21 1-3 1 0 5 21-3 2 1zM1549 1687l-19 1-1 3 3 1 17-2zM1789 1689l-1-3-6 0-1 1-37 0-1 3 2 2 37 0 6-1zM1835 1685l-43 1 0 5 43-1zM1372 1685l-24 2 1 5 23-2zM1881 1684l-42 1 0 5 42-1zM1571 1684l-19 2 0 4 19-2zM1927 1683l-42 1 0 5 42-1zM1397 1683l-23 2 0 5 23-2zM1973 1682l-42 1 0 5 42-1zM1592 1682l-19 2 0 4 19-2zM1421 1681l-19 1-3 1 0 4 21-1zM1446 1679l-22 2 0 4 22-2zM1469 1677l-20 1-1 5 21-2zM2228 1680l-3-4-28 0-1 2-2-2-40 1-1 2-2 0-1-2-40 1-1 2-2-2-41 1-1 2-3-1-34 0-7 1-1 2-2-2-42 1 0 5 4-1 38 0 1-3 2 1 0 2 10 0 1-1 30 0 1-2 2 0 1 2 13 0 1-1 27 0 1-2 2 2 11 0 1-1 28 0 1-2 2 0 1 2 9 0 1-1 30 0 1-2 2 2 1-1 10 1zM1492 1675l-20 1 0 4 21-1zM1515 1672l-20 2 0 5 20-2zM1538 1671l-20 1 0 5 9-2 9 0 2-1zM1560 1668l-20 2 0 4 20-1zM1581 1666l-19 2 0 4 19-1zM1279 1657l-5-1-20 2 0 5 23-1 2-1zM1305 1654l-24 2 0 5 21-1 4-1zM1332 1652l-24 2 0 5 21-1 3-1zM1358 1650l-24 2 1 5 23-2zM1383 1648l-23 2 0 5 23-2zM1386 1648l0 5 22-2 0-4zM1433 1649l-1-4-22 1 1 5zM1456 1643l-21 1 0 5 19-1 2-1zM1480 1641l-21 1 0 5 21-1zM1503 1639l-21 2 0 4 21-1zM1257 1640l0 6 22-2 0-5zM1505 1639l0 5 1-1 20-1-1-4zM263 1642l9 1 101 0 1 1 110 0 1 1 170 0 1 7-2 4-193 0-1 1-181 1 4 1 94 0 1 1 122 0 1 1 153 0 1 9-2 2-367 2 0 1 78 0 1 1 7-1 4 1 92 0 1 1 2-1 39 0 1 1 48-1 1 1 89 0 1 1-2 2-2-1-6 3-5 5-58 1-5-5-5-2-15-2-19 0-6 10-254 1 78 1 1 1 68-1 1 1 44 0 1 1 52-1 4 2-7 3-12 1-4 7-14 0-1 1-41-1-1 1-120 0-1 1-11 0 64-1 1 1 25 0 1 1 94 0 1 1-5 8-6 5-70-1-1 1-83 1 48 0 1 1 48 0 1 1 3-1 28 0 1-1 20 0 1 1-6 5-14 1-9 3-6 5-131 1 120 0 7 2-16 13-68 1 65 0 1 1-5 5-16 10-19 0-1-1-38 1-1 1 40-1 19 2-3 3-4 1-15 10-45 2 41 0 1 1-13 10-6 3-13 14-5 2-15 11 2 1 3-3 1 1-1 2 3 0 1 1-1 1-19 0-1 2 15 0 1 1-5 4 1 1 29 1-1-5-3-3-6-1 7-1 4 2 1 7 6-1 4 3 31 0-3-4 1-7 2 8 6 4 3 0 3 4 3 0 1 1-1 2 4 0 3 2 1-8 3-5 2 4-2 4 1-1 1 1-2 3 1 3 15 0 13 2-1-3-5-1 2-5 1 4 3 0 2 2 0 4 13 3 3 0 3-2 20 2-5 4-2-1 1-1-1-1-13 0 13 2 1 1-2 2 17-1 1 2 13 0 1-1 52-1-5-5-1-4-4-2-11-1-5-5-8 4-9-3 1-3 7 2 0-3 4-4 4-1 6 4 1 6 14 1 1-2 7 3 2 3 1-2-2-5 4-1 7 7-2 3-4 1 13 1 2 2-4 4 47 0-9 0-1-1 1-1 19 0 1 2 11 0 1-1 7 1-2-3 3-2 7 1 3 3 20 1 0-2-6-4 1-4 1 3 3 0 2 2 1 5 13 3 32 0 1 1-11 2-15 0 2 1-10 2-6-1-1 1 1 2-3 2 17-1 21-4 22 1 14-3 48 3 1 1 24 0 3-3 12 1-14-2-9-4 1-1 7-1 0-2-4-1-3-3 1-5-6-1-11-6 1-1 8 0 1 2 3-1 7 1 4-2 6 3 4 5 6 3 0 3-4 4-2 0 1 2 1-2 6 0 1 1-2 2 5 0 4 5 10 0 1 1-1 1-19 0 26 0 2-2 32 0 1 1-1 1-18 0 20 1 1 1 16 0 14-3 17 0 1-1 39 0 1 1 45 1 1 1 68-1-5-4-13-3-3-3 1-2 5 4 9 1 6 3 2 3 3 0 3 2 1-1 54 1 9-2 38 1 1 1-29 5 12 1-1-1 1-1 20 0 41-5 34 0-6 0-1-1 1-1 14 0 1 3 46-1-3-6-6-3 0-4-4-3-3 0-4-6-7-1-1-2-7 0-11-4 1-1 7 1 3-3 9 1 7 4 7-1 3 5-1 6 2 0 4 4-1 2 6 2 1 8 1-1 15 0 1-2 14 4 6-1 1 1 4-1 20 1-6 0-1-2 2-2 10 0 1-1 28 1 1-1 34-2-15 0-10 2-12-5-13 0-12-8-6-1-7 3-9-5-14-2-6-4-4 1-7-4-5 0-4-6-4 0-3-3 2-2-1-4-12-2-8-5-5 0 2 2-1 3-8-8-8 0-7-3-7 0-3-2 4-1-6 0-15-10-7 3-5-2-5-5-4-1-2-3-5 9 4 3 5-2 2 3 7 3-5 11 4 2 4 6 19-1 2 3 0 6 2 1 0 2 2 2 7 1-5 2-4-1-5-7-1-6-3 1-2-2-13 1-7-7-10 1-11-5-2 5 8 6 1 3-1 1 2 3-1 2 3 5 1-3 3 3 12 0 1 1-16 3-8-8-7 2-4-2-9-1-2-2 0-15-13-1 6 10-1 1-12-2-1-6-4-4-6-2-3 2-8 0-3-2 3-1-1-2-5-1 1 1-3 1-5-6-4-2-1 2-17-1-13-9-14-7-9-2-1-2 2-1 2 2 10 2 8 5 4-1 3 1 4-4 3-1 3 3 8 1 6 4 2-1 10 8 14 5 4 3 6 1 5 4 4-2 16 1 0-16-38-2-1-1-1 1-2-2 1-2 1 1 39 2 1-1 0-14-1-1-23-1-1-1-4 1-16-1-10-2 10 12-5 1-3-3-6-1-2 1 1 2-2 1-11-7-8-1-5-4-16-4-4-3-1-3 1-1 5 5 12 3 7-1 5 3 3 0 3-3 7 2 1-3 4 2-2-2 3-1 2 3-1 1 1-1 10 0 1 1 20 0 1 1 21 0 2 1 3-6 15-1 1-5 2 1 0 3 10-2 13-1 2-4 3 3 2-4-11 0-6 1-1 2-1-1-25 2 0 2-2 1-1-3-2 0-2-4-3-1-4 1-1-1-39-1-1-1-3 1-2-1-14 0-1 1-4-1-1 2-2 0-2-4-3 2-7-2-6-6-4 0-4-5 0-2-4 0-3-2 2-2 6 2 5 4 1-3 2 2-3-6 5-1-2-1 1-1 91 4 0-16-4-1-25 0-1-1-24 0-1-1-17 0-1 1-8-2-25 0-1-1-11 0-1 1-14-2-26 0-1-1-3 1-1-1-71-2-1-1-13 1-13-2-22 0 2 3-1 1-10 0-6-2-41-1-1-1 1-3-24 0-1-1-10 1-1-1-23-1-8-2 12-2 3 2 25 0 1 1 13-1 14 2 11-12 7-3-44-1-1-1-28 0-1 1-5-2-27 0-1-1-6 1-15-2-25 0-2 1-7-2-27 0-1-1-4 1-1-1-71-2-1-1-5 1-3-3 1-1 31 1 1 1 10-1 1 1 19 0 1 1 18-1 12 2 28 0 1 1 21 0 1 1 16 0 1-1 17 2 21 0 1-1 2 2 82 2 1 1 25 0 1 1 14 0 1-1 13 2 30 0 1 1 24 0 1 1 15 0 1-1 12 2 27 0 1 1 5-1 1 1 77 2 1 1 9-1 1 1 46 1 1 1 3-1 1-9 1 5 14-2 1-3-1-3-15 2-2-5-7-1-18 0-1 1-11-2-29 0-1-1-5 1-1-1-23 0-1-1-19 0-1 1-10-2-29 0-1-1-4 1-1-1-24 0-1-1-18 1-13-2-27 0-1 1-3-2-27 0-1-1-13 1-20-2-19 0-2 1-6-2-29 0-1-1-6 1-1-1-52-1-1-1-26 0-1 1-4-2-29 0-1-1-6 1-1-1-20 0-1-1-17 1-13-2-24 0-1 1-5-2-17 0-1-1 1-2 12 0 1 1 9-1 1 1 19 0 1 1 16 0 1-1 14 2 25 0 1-1 5 2 29 0 1 1 4-1 1 1 114 3 1 1 8-1 1 1 23 0 1 1 17-1 10 2 32 0 1 1 27 0 1 1 13-1 17 2 29 0 1 1 29 0 1 1 10-1 1 1 19 0 1 1 29 0 1 1 29 0 1 1 10-1 1 1 25 1 1-4 3-2 11 0 2-6 2 1 0 4 25-2 1-5 1 5 24-2 1-6 2 1 0 4 8 0 16-2-1-2 1-3 2 1 0 4 10 0 1-1 12 0 1-6 2 1 0 4 22-2 1-5 2 1 0 4 22-2 1-5 1 5 1-1 21-1 1-5 2 5 1-1 20-1 1-5 1 4 21-1 1-5 1 5 21-2 1-5 1 5 20-2 1-5 2 5 19-2 0-4-9 0-23 3-1-1-14 1-7 2-2-1-15 1-6 2-2-1-19 1-3 2-1-1-18 1-5 2-1-1-17 1-6 2-7-1-1 1-11 0-6 2-1-1-19 1-5 2-7-1-19 3-2-1-23 2-2 2-1-2-3 0-1 1-20 1-1 2-2-2-25 2-2 2-3-6-10 0-1-1-31 0-1-1-7 1-1-1-24 0-1-1-19 1-13-2-32 0-1-1-32 0-1-1-9 1-1-1-21 0-1-1-19 1-14-2-64-1-1-1-7 1-1-1-23 0-1-1-16 1-17-2-223-6-1-2 2-2 1 1 20 0 1 1 32 0 1 1 32 0 1 1 32 0 1 1 32 0 1 1 5-1 1 1 26 0 1 1 12-1 1 1 19 0 1 1 21-1 12 2 32 0 1 1 31 0 1 1 5-1 1 1 26 0 1 1 15 0 1-1 17 2 23 0 1-1 9 2 32 0 1 1 4-1 1 1 27 0 1 1 15-1 18 2 24 0 2-1 7 2 32 0 1 1 5-1 4 1-1-11-2 2-2-2-42-1-1 2-2 0-1-2-22 0-1-1-18 0-1 2-2 0-1-2-11 0-1-1-28 0-3 1-1-2-40-1-2 2-1-2-27 0-1-1-12 0-1 2-2 0-1-2-9-1-30 0-2 2-1-2-9-1-30 0-2 1-4-2-34 0-1-1-1 2-2 0-1-2-30 0-1-1-6 0-1 2-2 0-1-2-22 0-1-1-14 0-2 2-1-2-16 0-1-1-20 0-2 2-1-2-6-1-31 0-1 1-6-2-32 0-2 1-1-2-31 0-1-1-3 0-1 2-2 0-2-3 0-3-1 3-235 0-1 1zM1257 1873l1-1 8 1-1 1zM967 1871l1-1 8 1-1 1zM935 1870l4-2 4 1 5-1 3 2-14 2zM973 1868l3-1 6 3-5 1zM797 1868l7-1 1 2-3 1zM781 1867l1-1 6 2 7-1 2 2-1 1-10 0zM1425 1861l6-1 9 7-3 3-4-1-2 1-4-4zM1059 1860l2-1 5 3 3 0 9 6 5-1 5 3-1 1 2 3-1 1-3-2-2 1-1-2-5-1-2-3zM949 1860l4-1 3 2-3 1zM505 1856l2 4 0 3-2 3-1-1zM1303 1856l1-1 5 7 3 0 6-5 2 0 1 2 12 2 4 2 2 4 2 0 3 3 1 3-2 1-8-8-11-2-3-3-6 1 8 1 1 1-1 1-14 0-6-5zM1098 1854l4-1 8 6-3 1-4-4zM769 1853l4-1 8 7 11 2 1 1-1 1 4 1-3 2-6-3-8-1-1 1 2 1-2 2-4-4-2-6zM1378 1852l6-2 4 2 4 0 4 3 0 2 3-1 7 3 1 3-2 2-10-2-9-4zM763 1850l1-1 5 1 1 2-2 1zM723 1850l3-1 6 2 8 0 2 4 4 3 1 3 6 2-1 2 1 2-6 3-1-3-6-5-2-4-8-4-1-2-3 0zM1092 1849l3-1 4 5-2 1zM713 1849l6-1 5 3-4 2-1-2zM820 1847l1-1 1 2 3 1-4 2zM585 1845l4-1 3 4-3 3-4-4zM1196 1844l2-1 4 4 13 6 11-2 5 3 3 0 5-3 6 3 3 0 3-4 4 0 12 6 3 0 15 6 3 3 1 4-2 3-11 1-17-6-4 1-1-3-4-4-22-5-9 2-18-9zM499 1845l2-2 2 4 5 2-1 1-6-1zM784 1840l4-1 2 1 1 5-2 3-4 0-2-2-1-4zM481 1839l6 3 0 3-4 4-2-1 1-2-2-3-3-1zM709 1838l3 3-1 4-3-5zM770 1837l4-1 5 4-2 2-5-1zM643 1836l15-2 15 1 7 3 2 3 10 1 1 1-1 3 3 2 1 3-2 5-1-1-1-6-7-4-6-1-2 1-2-2-16-3-2-2-12 0zM498 1834l2-1 2 3 3 0 1 1-2 4-1-3-2 0zM1370 1832l3 3-5 3 1 2-1 1-3-1-4-4 1-2 5 0zM844 1833l1-1 6 1-1 1zM851 1833l6-2 9 4 3-1 7 2 3-1 6 4 0 4 13-3 9 2 1 2 6 2 5 4 0 3 3 6-3 3-2 0 1 6 4 3-2 1-7-4-4 1-1-4-6-3 2-2 0-3 5-2-1-3-10-5-2 1-14-1-7-6-12-2-2-2-7-1zM835 1831l1-1 5 1 2 2-1 1-6-1zM1020 1830l1-1 5 2 2-1 4 3 0 2 5 0 6 6 5 2 3 3 0 4 4 3-1 3-10-11-9-7-5-1-3-4-5-1zM341 1833l2-4 3 3-4 2zM945 1834l6-1 6-4 7-2 4 3 2-2 5 1 11 8 6 0 2 3 9-1 4 4 3 0 2 4 4 1-1 6 4 2 8 1 8 6 0 4 5 0 5 5-1 1-6-4-4 0-4-5-6-3-3 0-3-2-6 1-1-9-9-6-3-1-8 1-2-4-11-1-8-6-6 1-1-1-9 1zM518 1825l2 3 0 3 5 2 4 4-2 3 2 4-1 3-5-7 3-3-5-2-4-4zM872 1825l1-1 14 1 4-2 6 0 8 6 12 0 3 2 6 1 14 12 1 8 9 7-3 1-8-5-6-10-4-1-10-10-18-3-8-4-12 1zM827 1823l1-1 7 1 2 3-2 5-2-2 1-1-2-1 0-2zM864 1822l4-1 3 2-3 1zM512 1821l7-1 2 2-2 1zM372 1821l2-1 8 4 9 0 5 4 1 4-1 1-6-6-6 1-6-4-4 0zM778 1819l8-1 11 3 11 0 3 4 0 3 5 5 2 0 5 6 0 5-1 1-1-1 0-3-4-5-7-3 0-2-6-7-6 0-4-2-13 0zM509 1818l2 3-4 2-1-1zM1032 1815l1-1 11 0 4 4 6 0 5 5 1 7 4-3 8 0 6 6 3-1 2 7-2 1 2 4-1 3 5 1-4 2-4 0-1-1 1-6-2-2 0-3-4-4-6-2-9 0-1-5-7-6-4-1-3-3zM701 1815l7-1 3 1 2 3 1-1 5 1 1 3-2 2 5-2 3 6 6 3 0 3 4 2 4 0 6 6-2 1-5-4-9-3-2-2 1-1-4 2-3-3-1-6-4 2-4-3 1-4-3 0zM858 1812l1 1-1 4 6 4-1 1-3 0-5-5zM500 1812l1 2-6 3 1 2-2 3-3-4 1-3 5-3zM367 1809l3 1 0 3-2 2-2-5zM856 1809l4-1 1 3-2 2-1-3zM534 1809l4-1 4 3 5 0 4 4 1 4 9 4 2 0 1-2 3 1 2 3-3 5 4-1 5 4 5-2 16 0 16 4 7 0 4 2 6 9-1 7-5 4 1 4 3 2-3 1-4-3 2-7-2-4 1-4-7-6-10-4-6 0-7-3-5 0-3 2-3-1-3 2-8 1-8-6 1-2-1-4-12-1-1-8-6-1-5-5zM357 1808l1 3-4 5-1-4zM515 1804l1 1-1 9-2 2-1-1 1-2-1-8zM639 1804l1-1 15 10 6-1 4 2 4 4 5 1 7 4 3 4 10 0 5 3-3 1-3-2-10 0-4-4-11-4-7 1-1-1 1-2-3-3-8-1zM846 1802l6-1 2 3 3 1-1 3-1-2-3 0-2-3zM750 1805l3-4 2 0 1 2-2 2 4 0 5 4-1 5 8 4 4 0 4 2-9 3-6-6-7-3 3-3-1-3-7-1zM529 1799l2 5 3 3-1 4-2-1-3-6zM929 1799l4-1 21 4 3 3 2-1 3 3 1 4 12 0 7 3 1-1 2 3 12 6 21 6-8 1-5-3-5 0-14-8-7-1-3-3-15 1-8-11-16-1zM1056 1801l12-4 6 1 9 12 0 4 7 1 8 4 7 8 0 2 5 2-2 3 1 1 6 1 3-2 12-1 4-3 12 0 9 5 4 5 12 1 7 5 12 13 1 5 5 6 3 0 5 3-7 1-9-8 1-1-5-8-5-2-10-8-5-2-13 2-6-8-7-5-7 6-4-3-3 0-5 4-10-3-7-6 0-3-4-7-10-5-6 0-7-5 0-3-8-2-4-4zM1047 1798l1-1 5 1 1 3 2 1-3 2-1-3zM555 1798l7-1 17 8 2 4 7 3 9 0 2-2 10 0 1-1 4 1 5 5 4 0 4 7 6 2 11 11-1 1-4-1-8-8-7-2-3-5-6-3-11-2-5 2-3 0-2-2-4 1-12-6-2-3-7-4-4 0zM1041 1795l2-1 5 3-4 1zM668 1793l2-1 9 5 1-1 9 7 3 6 10 5-4 1-7-4-8-9-6-4-5-1zM523 1792l1-1 1 2 6 1-7 1zM378 1791l1 5-3 3-5-2zM1029 1790l3-1 4 4 6 1-7 1zM392 1788l1 3 3-1 1 3 5 5 3 1 2 3 1 12 4 3 0 2 7-1 1 6 2-1 1 4 2-1 3 2-2 3 0 3 3 3-2 2-4-4 1-6-6-3 0-5-6 1-2-1-1-4-4-4 1-5-2-5-10-10-3-1-2-3zM858 1786l8-1 3 3 4 1 3-1 2 3 6 0 1 3 3 0 2 2 1 9 6 1 4 6 2 1 6-1 3 2 4 0 1-2 2 2 9 1 12 8 4 9-1 1-2-4-9-9-4-2-6 0-5-2-10 1-9-4-2-4-4 0-3-3-4 0-3-3-4-9-2 0-3-3-4 0-4-4zM647 1787l1-1 6 1 1-2 2 0 2 4 9 3-4 2-3-1-5 1zM451 1785l1 1-1 4 3 2-1 2 1-1 2 1-3 5 1 1-2 4 0 4 15 12 0 2 4 4-1 8-3-3 1-5-6-2-3-4-8-6-2-17 2-3-2-1-2-5zM540 1785l1-1 1 3 6 0 2 2-2 5 8 3-1 1-7-1-3-3 0-2-3 0-2-2zM696 1784l1-1 5 1 11-1 4 4 7 1 4 5 7-1 17 9-3 1-17-6-6 0-6-6-7-1-4-3-7 2zM416 1783l6 8 0 3 5 1 7-1 1 1-3 4 1 2 6 2 2 16-1 7 7 5-2 3 6 6-1 1 3 1-2 5-2-4-8-7 0-4-4-4 1-5-1-18-6-2-3-6-9-2 1-3-5-6zM635 1783l2-1 2 2 5 0 4 2-8 1zM691 1780l3-1 1 3 2 1-3 1-1-3zM480 1777l2-1 7 2 4 5 15 1 5 5 1 3-3 4-6-9-14-2zM462 1775l3 3 0 3 2 1-1 5 1 4 10 3 5 0 2 2 3 0 6 3-1 7-3 5-1-1 1-7-3 0-8-4-3-3-13-2 2-6-4-11zM460 1777l-4 5-12-3 13-4zM1047 1779l13-5 4 3 0 2 3-1 1-2 9 0 8 2 13 7 2 4 8 8 3-1 7 1 2 3 5 2 1 3-2 4 6 0 12 7 5 0 2 2 4 0 5 3 6 0 18 7 6 0 3 3 0 2 4 3 2 7-1 1-17-13-9-4-13-2-12-7-2 1-15-8-6 0-1-1 1-6-5-3-5 1-2-3-5 0-12-10-9-5-7-1-5 3-3 0-7-6-1-3-4 0-5 3zM519 1775l2-1 2 2 4-1 3 2-1 5-2 2-3-6-2 0zM1001 1774l4-1 4 4 5 0 5 6 5 2 3 4-3 1-10-10-6-1-2-3zM510 1774l1-1 9 1-1 1zM1138 1770l3-1 4 3-2 1zM410 1768l2 2-1 1 4-1 4 3-2 11-3-3 1-5-3-3-5-1zM454 1768l1-1 9 1-1 1zM875 1767l1-1 10 0 1 1 9-1 4 3 4 0 8 6 0 5 2 2 0 3-2 2 5 3 6 1 7 7-3 1-6-6-8-2-5-5 2-1 0-2-3-2-4 0-1-1 3-1-3-2-6-1-2-4-10-1-2-2-5 0zM543 1767l2-1 2 4 3 1-4 1zM559 1765l1-1 7 7 4 1 2 2 0 5 4-1 6 3 3 0 5 5 1-1 3 2 11 0 14 6 5 6 11 1 3 2-1 1-14-2-4-5-17-6-6 0-5 3-3 0-2-3 0-4-2-2-10-3-3 1-4-8-3-1-5-5zM472 1763l1 3 5 2 3 7-1 2-3-3-2-5-4-2zM993 1762l4 2 5 9-1 1-3-1 0-3-3-3 0-2-3-2zM428 1762l2 1 2 8 10 8-1 2-11-9-3-8zM1034 1761l6 6 4 7-1 2-10-13zM640 1761l4-1 3 3 5-1 6 3 2-1 9 3 6 0 2 3 6 0 8 8-2 1-5-4-5 0-5-5-9-1-4 1-1-2-3-1-5 2-2-4-1 1-4-1zM814 1759l3 3 5-1 10 1 6 4 3 4 1-1 2 4 3 1 6 6 0 2 5 1-6 1-7-8-14-11-2 1-4-2-8 1-4-3zM1063 1759l1-1 1 2 4 1 5-1 11 1 1-1 5 1 7 5 4-1 7 1 13 9 0 4 4 1 3 6 3 0 4 3-3 1-3-2-3 0-2-5-5-2-1-4-11-8-12-2-4 1-3-3-6-1-14 0-3-2-2 1zM982 1759l5-1 5 2 1 2-2 1-2-2-4 0zM486 1759l2-1 3 3 4 0 2 2-2 2 3 0 5 4 0 2 4 1-5 1-2-4-9-4 1-1-3-1zM426 1756l2 6-1 1-2-1zM1110 1756l8-1 7 7-2 1-3-4zM441 1756l1-1 5 3 3 0 4 8-5 1-1-1 2-5-7-1zM968 1755l7-1 8 4-2 1-3-2zM583 1756l2-2 1 2 4 2 20 3 5 4-1 3 2-1 2 2 0 4 2 3 7 0 9 6-2 1-8-5-8 0-4-5-4-2-1-3-5-5-12-2-8-3zM949 1753l10-1 6 2-10 1zM629 1752l3-1 3 4-2 1zM545 1752l1-1 6 2 4-1 1 4 4 2 2 5-1 1-2-1-1-4-4-1-1-2-4-2-4 0zM485 1751l2 1-1 7-2-2zM685 1751l8-1 11 7 5 0 3-2 7 2 2-1 16 8 1-1 7 1 3-1 6 5-1 1 3 2 1 7 3 2 5 8 6 0 11 4 5 5-1 2 3 6 16 3 8 4-5 1-8-4-10-1-6-4 0-6-5-5-17-4-3-6-7-6-1-4-8-7-8 0-6-4-6 1-2-2-20-2-5-2-4-4zM1087 1751l4-2 3 3-6 1zM888 1750l1-1 4 2 4-1 10 5 9-2 13 1 10 6 8 1 5 4 2-1 2 1 2-2 10 1 4 2 5 6 0 2 10 8 5 9 12 7 7 6 5-1 1 3 16 8-3 1-4-3-3 0-3-3-12-2-2-4-11-6-11-13-4-1-2-3-5-1-7 1-3-2-1-2 2-1-2-2-5 0-4-4-6-3-7-1-17-7-4 1-7-2-11 0-4-3-4 0-4-2zM437 1750l1-1 3 1 3 4-2 1zM580 1749l2-1 3 2 2 4-1 1zM523 1749l3-1 3 5-2 8 14 4-7 1-5-3-3 0-1-1 1-9-1-3zM676 1748l2-1 2 4 6 1-7 1zM993 1751l3-1 3-4 10 0 4 4 5 1 2 2 7 0 7 5 0 3-1 1-2-4-9-3-5 1-6-3-2-4-7 0-4 3zM577 1742l1-1 5 3 1 3-4 1-1-1 1-2zM466 1742l4-1 2 3 3 0 3 3-2 1-5-2-2-3zM664 1741l4-1 6 5-2 1-7-3 1-1zM499 1741l2-2 4 2 3-1 18 6-1 1-9-1-8 1-3-4-4 0zM734 1750l4-2 8 1-5-7 0-3 7-1 5 4-1 7 2 0 2-3 4 3-1 1 3-1 4 6 4 1 4 5-1 5 3 1 4 4 7 1 3-2 6-1 3 5 3 0 3 2 5 9 5 4 5-1 9 3-1 3 4 0 6 3 2 5 6 1-7 2-3-6-5-3-5 0-1-1 1-3-3-1-9 1-7-6-4-8-7-2-2-3-14 3-5-7-6-3 2-5-4-3-3 1-7-7-3-1-3 1-1-1-2 1-8-1-1 1zM555 1739l1-1 4 2 5 0 3 3-2 1-2-2-6 0zM1149 1742l0-3 2-2 4 3-5 3zM611 1735l10-1 4 4-1 3 3 2-2 1 1 4-1 3-8 1-2-2-1-3 1-2 7 1-2-4 2-3-4-3-3 0-3 2-2-2zM453 1734l2-1 1 3 11 5-1 1-7-1-2-3-4-1zM821 1730l1-1 5 1 5-1 1 1-1 4 10-1 6 1 5 4 2 0 8 9 2-1 2 1 2 7 4 1 6 6-1 3-4-5-6-3-12-12-11-4-2 1-4-4-4 0 3 3-1 3-3-2-3 1-1 2-5-1-7-7 3-1 2 2 7 1-3-3-5-2zM1067 1729l3-1 8 5 7-1 9 4 9-1 9 4 1 2-4 2 2 2-2 3-4 1-3-1-2 2 2 2 9 3-5 1-11-5 4-5-4-7-11-1-5-3-9-1-1-4zM486 1727l7 7-1 5 2 1-1 4-1-3-2-1 0-5-5-5zM1061 1727l6-1 1 2-3 1zM546 1727l3-1 3 4-1 1-4-2zM649 1725l5 3 2 6 3 3-3 4-2-1 2-3-4-3 0-2-4 1-2-1 1-5zM1026 1725l1-1 20 1 1 1-1 1-12 1 4 4 11 1 5 6 0 2-3 3 12 0 5 5 0 3-1 1-2-3-8-4-8 1-1-3 2-3-5-1-3-3-3 0-1-2-7-4-3-5zM965 1724l1-1 19 0 1 1-2 2-6 0 0 1 5 2 3 3-1 6 1-1 4 1 5 6 0 4-2 1 1 1-2 1-3-3 2-4-2-2-8-3 1-1-1-5-7-2-1-2-7-3zM517 1722l1-1 11 4 5-1 10 7 7 1 1 2 6 0 1 3-1 1-2-2-5 0-8-3-3-3-7 0-7-4-4 1zM902 1722l2-2 2 1 1-1 1 1-1 2 3-1 2 3 5 1 4-1 9 6 8-1 2 2 3 0 2 2 0 3-3 1-1 7 4-3 2 3-1 5 4 2-2 1-11-3-5 0-3-2 1-6-5-1 0 3 2 3-2 2-4-1-1-3-3-2 0-4-2-3 1-3-3-1 0-4-6-2zM613 1725l7-5 6 2 2 4 3 0 1 5-2 1-6-5zM496 1717l1-1 7 1 6 7-1 1-7-3 1-3-6 0zM850 1714l1-1 7 1 1 1-1 2 6 0 3 2 4 0 7 8 0 9-1 1-2-3 1-5-3-5-5-3-11-2zM564 1714l2-1 3 4-2 1zM670 1713l1-1 4 1 3 3 0 4 6 0 4 3 2-1-4-1 5-1-1-2 5-5 8 3 7 7-4 4 2 1-5 3 4-2 8 1 1-3 3-2 5 4 2 10 5 6 3 1 0 3-1 1-8-7-10-1-3-6-10-1-19-12-5 0-3-3-1-4-3-1zM634 1713l6-1 2 4-2 2zM836 1713l4-2 3 1-1 2-3 1zM659 1711l0 3-3 3-1-1 1-2-5-1 3-2 1 1 3-2zM830 1710l1-1 6 1-1 1zM640 1710l3-2 4 1-5 3zM672 1705l1 1-1 6-2-5zM519 1706l1-1 4 1 3 6-2 1-2-4zM653 1705l1-2 8 1-2 2zM771 1706l2-1 3 3 0-3 2-2 7 2-2-2 1-2 8 4 8 2 15 1 2 2-4 3 3 1-3 11 2 0 3 3 0 3-2 1-1-4-4-2 0-5-3-1 1-1-16 5-2-2 2-4 0-4-2-2-9-2-1 5-2 1-2-2 0-3zM559 1703l3-2 8 2 2 3 2-1 4 1 4 5 2 0 3 3 3-1 6 6 4 8-8 4-3 0-3-4-3 1-2-3 6-6-1 1-1-1 0-4-4 0-4-2-1-3-3-2-5 0-4-4zM552 1700l4-1 2 2 1-1 1 2-4 1-1-2zM509 1701l2-2 2 3 7 3-6 1zM666 1700l4-3 5 6-4 1zM650 1696l3 2 0 4-6 1-1-1 4-2-1-3zM544 1698l5-2 1-2 5 2-7 2-2 2zM588 1693l1-1 21 0 1 1-3 1-4 4zM700 1691l1-1 8 1 3 3 0 2 4-1 10 1 8 4 3 0 5 4 4 0 1 2 4-2 4 4 0 4-5 3 2 2 2-3 5 7 0 2 7 3 1 3 3 2 5 0 2 2 1-2 2 0 4 3-1 1 8 3 3 3 8 1 2 2 0 4 6 5 0 2 3 3-2 1-3-3 0-2-7-5-1-5-11 2-4-5-3-2-3 0-2-4-5-2-3 1-8-6 0-2-10-1-1-6-8-5-5-5-5-1-2 4-5-4 0-5-14-2-6-8zM550 1691l1-1 7 1-1 1zM559 1691l6-2 4 1 12-2 4 3-1 2 3 0 5 4 9 0 14 4 0-2 3-1 4 4 8-1 2 1 4-2 4 2 10 1 3 2-1 3-24-1-5-2-14-1-8-3-6 0-4-2-6 0-1 1 5 3-5 2-14-6-9 0-1-1 1-1 14-1 4 2-6-4-4-1-5 1-4-1zM556 1681l1-1 9 1 5 3-2 2-2-2 1 4-2 2-1-4-3-3-3 0zM645 1680l5-1 4 1 0 9-2 2-4 0-4-2 1-5-2-2zM1548 1636l-19 1-1 5 20-2zM1569 1634l-19 2 0 4 18-1zM1572 1634l0 4 19-1 0-4zM1360 1636l-1-3-9 0-1 1-13 0-1 3-2-2-24 1-1 3-1-3-25 2-1 3 1 3 10 0 1-1 13 0 2-3 1 2 24-1 1-3 2 2 23-1zM1385 1631l-23 2 0 5 23-1zM1434 1628l-22 1-1 3-1-3-23 2 0 6 23-2 1-3 1 3 22-2zM1458 1626l-21 2 0 5 18-1 3-1zM1461 1626l0 5 21-1 0-5zM1505 1623l-20 1-1 5 21-1zM1528 1621l-20 2 0 5 20-2zM1253 1621l0 5 3 0 0-5zM1550 1620l-20 1 0 5 20-1zM1236 1620l-4 1 0 3 4 0zM1281 1619l-11 1 0 5 11-1zM1572 1618l-20 2 0 5 20-2zM1293 1618l0 6 1-1 10 0 0-5zM1593 1617l-19 1 0 5 19-1zM1340 1615l0 5 8 0 0-5zM966 1615l0 3 4 0 0-3zM1365 1614l0 5 5 0 0-5zM1360 1614l0 5 3 0 0-5zM1267 1615l-4-1-3 1 0 14 2-5 5 0 1-2zM1284 1613l-1 1 1 8 6 1 1-9zM1306 1613l1 8 7 1 12-1 0-5-1 1-10 0-2-5zM1403 1611l0 5 9 0 0-5zM792 1611l0 3 4 0 0-3zM1329 1610l-1 1 1 8 6 1 1-9zM1255 1610l-22 1-1 1-2-1-1 1-15 0-1-1-1 1-10 0 0 14-1 1-2-1 0 5 2 0 1 2 6 0-5 0-1-1 1-2 21 1 0-16-20 0-2-2 1-1 31 0 1-1 3 4 1-4zM1351 1609l-1 1 1 8 6 0 1-8zM731 1609l0 3 4 0 0-3zM725 1609l0 3 4 0 0-3zM1453 1608l-9 1 0 5 9-1zM1372 1609l1 8 7 1 8-1 0-5-7 1-2-5zM1473 1607l-9 1 0 5 9-1zM1393 1607l1 8 6 1 1-8zM1487 1606l0 5 6 0 0-5zM1510 1605l0 5 2 0 0-5zM1504 1605l0 5 4 0 0-5zM1414 1606l1 8 18 1 0-5-10 0-2-5zM1523 1604l0 5 7-1 0-4zM1435 1604l1 9 5 0 1-8zM737 1604l0 15 19 0 0-5 6-1 0-3-5-1-1-5zM1455 1603l1 8 5 1 1-8zM704 1603l0 15 19 0 0-14zM1550 1602l-8 1 0 5 8-1zM1475 1602l1 8 5 0 1-8zM1495 1601l1 8 5 0 1-7zM1587 1600l-8 1 0 4 8 0zM1553 1601l0 4 16 1 0-5-3 1-7-1-1 1-1-2zM817 1600l-8 1 8 0zM1539 1599l-6 1 0 5 2 2 4 0 1-2zM1514 1599l1 9 5 0 1-8zM737 1602l26-1-4 0-1-3-6 1-3-1-1 3zM1421 1597l0 3 6-1 0-2zM1410 1597l0 3 8 0 0-3zM823 1595l0 6 8 0 0-6-6 1zM847 1594l0 5 2 2 6-1-1-6-6 1zM1196 1576l0 5 6 0 0-5zM1204 1576l1 5 23-1 0-5zM1231 1575l0 4 19 0 4-1 1-5 2 1 0 4 23-1 0-4-25 0-1 1zM1282 1573l0 4 23-1 0-4-22 0zM1329 1570l-22 1 0 5 22-1zM1354 1574l-1-5-1 1-1-1-19 1 0 5 1-1zM1377 1568l-21 1 0 5 21-1zM1217 1557l0 6 2-1 22 0 0-5zM1269 1555l0 6 23-1 0-5zM1266 1555l-23 1 0 6 24-1zM1294 1555l0 4 22 0 0-5zM1319 1554l0 5 22-1 0-5-21 0zM1343 1553l0 5 22-1-1-5-19 0zM1195 1541l0 5 6-1-1-5zM1202 1543l1 3 24-1 1-3 2 1 0 2 23-1 0-5-24 0-1 3-1-3-24 1zM1376 1537l-1-2-21 0-1 3-1-3-6 0-1 1-15 0-1 3-1-3-22 1-1 2-2-2-19 0-3 1-1 2-2-2-23 0 0 5 1 1 11 0 1-1 10 0 1-2 2 2 18 0 4-1 1-2 2 2 22 0 1-3 1 3 2-1 20 0 1-3 1 3 1-1 21 0-1-2zM1195 1523l0 5 18-1 0-5zM1242 1522l0 5 23-1 0-5zM1240 1524l-1-3-24 1 1 6 23-1zM1292 1520l1 5 22 0 0-5zM1291 1523l-1-3-23 1 1 5 22 0zM1236 1487l1 5 14 0 0-5zM1200 1490l1 3 24-1 1-2-1-3-24 0zM1278 1486l1 5 22 0 0-5zM1253 1486l0 6 12 0 1-1-1-3 1-2zM1314 1486l0 5 12 0 1-3 1 3 13 0 0-6-13 0-1 3-2-3zM1137 1482l3 5-1 10 53 0 2-5 4 0 0-5-4 0-2-5-29 0-1 1-1-1zM1075 1497l48 0 0-10 3-5-52 0 2 4 0 10zM1011 1482l2 3 0 11 46 0 1-11 2-3zM949 1481l2 3 0 12 23 0 1-1 2 1 20 0 0-10 2-4-46 0zM1213 1469l1 6 23-1 0-5zM1194 1469l0 6 17 0 0-6zM841 1456l24 0-6-1zM445 1456l-2-4-6-2-19 0-1 1-36 0-1-1-63 1-2-1-23 4-40 0-1 1-21 0-16-3-95 2 1 1 5-1 46 0 1 1 40 0 1 1zM1607 1456l359 0-46-5-32-1-1-1-37 0-1-1-129 0-1 1-22 0-11 2-29 0-11-2-24-1zM1264 1435l0 5 22 0 0-5zM1211 1437l1 3 24 0 1-3 1 3 23 0 1-3-1-2-10 0-1-1-12 0-1 3-2-3-23 0zM1348 1402l0 5 22 0-1-4-4-1-8 0-1 3-1-3zM1299 1403l1 3 22 1 1-3 1 2 3 1 19 0 0-5-17 0-1 2-8 0-1-3-19 0zM1275 1401l0 5 22 0 0-5-6 0-1 3-6 0-3-3zM1223 1399l1 6 23 0 2-2 1 2 23 1-1-6-19 0-1 3-9 0-1-3zM1197 1399l0 5 23 0 1 1 0-6zM1193 1399l0 5 2 0 0-5zM1335 1385l1 5 19 0 2 1 0-5zM1328 1385l0 5 5 0 0-5zM1290 1384l1 5 18 1 1-3 1 2 7 1 0-5-7 0-1 2-1-3zM1261 1383l1 5 19 1-1-5zM1252 1383l0 5 7 0 0-5zM1236 1382l0 6 6 0 0-4-3-2zM1193 1381l0 6 14 0 0-2 2-1 1 3 21 0 2 1 1-3-1-3-23 0-2 2-1-3zM1046 1378l1 1 0 13 47 0 0-10 2-4zM1033 1378l-49 1 1 1 0 13 12 0 1-1 1 1 32 0zM1191 1378l-1-2-6 1-60 0-1 1-14-1 2 5-1 10 81-1zM1159 1381l1 1-1 8-1-1zM1248 1366l0 5 23 0 0-5zM1222 1365l0 5 24 1-1-6zM1196 1364l0 5 24 1 0-4-2-2zM140 1325l24 4-10-4zM1296 1317l0 5 22 1 0-5zM1271 1315l0 5 23 1 0-5zM1192 1313l2 4 24 1-1-2 2-1 1 3 23 1 2-2 1 2 5 1 18 0 0-5-8-1-15 0-2 2-1-2-3-1-20-1 0 2-2 1-1-3-10 0-1-1-13 0zM1331 1304l1 3 21 1 1-2-1-3-10-1-2 2-7 0-2-2zM1307 1300l2 6 21 1-1-5zM1305 1284l1 5 11 0 1-2 1 3 13 0 0-5-13-1-1 3-2-3zM1267 1281l0 5 2-2 1 3 22 1 1-3-1-3-22-1-1 3zM1228 1278l0 6 14 1 1-3 2 3 12 1 0-6-13-1-1 3-1-3zM1192 1276l0 5 3 1 21 1 0-5-3-1zM1005 1276l-47 2 0 14 2-1 44-1zM1019 1276l1 3-1 11 47-1 0-13 1-1zM1130 1273l-49 1 1 15 1-1 46-1zM1189 1272l-8-1-1 1-23 0-1 1-8-1-3 1 0 14 44-1zM1342 1288l1 3 6 1 15 0 1-2 2 1 117 0 25 3 40 0 17-4 10-6 8-2 35-2 13-2 10 0 25 5 31 0 17-2 12-3 33 1 1-1 83-1 1 1 20 1 35 6 44 2 37 5 103 1 14-2 4-2 15-3 14-9 16 0 34 7 11 6 8 2 21-3-11 2-10 0-20-10-37-9-18 0-14 11-22 6-93 0-1-1-33-2-18-3-52-2-67-11-82 2-23-4-15 0-8 3-14 2-16-1-13-4-22 0-13 2-38-1-1-1-20 1-16 5-3 3 3 5-2 3-13 3-50 0-19-2-94 0-1 4-1-3-21-1zM1191 1259l1 5 87 6 0-5-23-2-1 3-1-3-21-1-1-1-3 3-1-3-23-1-1 2 1 2-2 1-1-6zM1191 1241l0 5 2 1 8 0 0-4 2-1 1 1-1 2 2 3 23 1 1-2 1 3 23 1 1-2-1-2 2-1 1 5 3 1 19 1 0-4 2-1 1 1-1 2 2 3 21 1 1-2 1 2 22 2 0-4 2-1 1 5 3 1 18 1 1-2 1 2 10 1 1 10-1 1-9-1-1 3-1-3-21-1-1-1-1 6-1-5-2-1-20-1-1 5-1-5-3-1-20-1 0 3 2 3 18 0 15 2 1-1 9 2 15 0 1 1 10 0 1-2 2 3 95-1 26 3 38-1 34-12 24-3 18 0 15 2 53-2 13 4 19 0 12-4 18 1 19 3 38 0 13-2 29 0 37 5 31 6 39 1 1 1 152 0 12-2 33-10 20 0 20 2 30 9 11 0 14-3 59 0 3-1-64 0-9 2-15 0-25-8-15-3-34 0-37 10-69-1-1-1-125 1-29-4-34-7-10-1-70 1-20-3-25-6-16 0-1 1-30-1-19 2-9 3-7 0-19-5-18 0-1 1-36 1-17 5-9 6-6 1-19-1-11 6-22 2-26-3-68 0-1-10 1-1 59 0 27 3 15-2 18-6 21 1 21-5 32-4 18 0 1 1 26-1 16 3 17-2 22 0 1-1 36 0 42 8 80 1 41 6 170-2 1-1 60 3 21-4 29-1 1-1 21 1 20 4 11 0 14-3 64 0-1-1-70 0-7 2-13 0-24-4-38 0-19 3-26 0-25-3-125 0-1 1-36 0-1 1-31 1-35-5-81-3-31-9-22 0-17-3-27 1-19-2-78 0-13 2-17 0-21 6-21 2-13 6-15 4-27 0-16-2-36 0-1 1-17-2-6 1-3-2-12 0-1-1-8 1-8-2-12 0-1-1-3 1-8-2-12 0-1-1-4 1-10-2-11 0-1-1-4 1-6-2-12 0-1-1-7 1-5-2zM1316 1237l1 3 21 1 1 1-1-6-21-2zM1267 1230l0 3 2 3 21 1 1-2 3 3 20 1 0-5-10 0-12-2-1 3-1-3zM1242 1228l0 5 23 2 0-5zM1328 1219l0 5 22 2-1-5zM1304 1217l0 5 22 2 0-5zM1279 1215l0 5 23 2-2-6zM1254 1212l0 5 23 2 0-5zM1202 1207l1 6 23 2 2-2 1 2 4 1 19 1 0-5-16-2-8 0 1 1-2 1-1-3zM1190 1206l1 6 9 0 0-5zM1291 1199l0 5 22 2 0-4zM1190 1189l0 5 2 1 20 1 2-2 1 3 23 2 2-2 3 3 10 0 11 2 1-3 1 3 23 2-1-2 1-1-3-3-5 1-15-3-1 3-2-3-19-2-5 2-1-2-23-3 0 2-2 1-1-3zM1281 1181l1 5 2 1 5-1 5 2 15 1 0-5-7-1-1 3-1-3zM1243 1177l0 6 20 2 1-2 1 2 7 0-1-5-18-2-1 3-2-3zM1039 1173l-47 2 0 14 46-2 0-13zM1101 1171l-48 1 1 1-1 14 13-1 1-2 5 2 28-1zM1116 1170l1 2-1 12 8-1 10 1 15-2 1 1 34-1 4-1 1-9 1 5 12 1 1-3 2 4 8-1 1 2 9 0 10 2 0-6-5-1-2 3-2-3-23-2-1 5-2-2 1-1-1-3-8 0-3-5-38 1-20 2-4-1-5 2zM1238 1143l1 5 22 3 0-2 2-1 1 3 22 3 1-3-1-3-22-2-2 2-1-3zM1213 1140l0 5 23 3 0-5-2-1zM1189 1137l0 5 2 1 19 2 1-3-1-3zM1275 1130l1 6 22 2 1-2 2 3 21 2 0-5-22-3-1 3-1-3zM1250 1127l2 6 21 2 0-5zM1225 1124l0 5 2 1 21 2 1-2-1-3zM1189 1120l0 5 7 1 2-2 3 3 21 2 1-2-1-3-2-1-21-2-2 2-1-3zM1237 1109l0 5 23 3 0-5zM1333 1088l0 6 11 1-1-5zM1296 1085l0 3 1-2 1 3 22 3 1-2 2 2 0-5-2 2-2-3-21-3-1 3zM1258 1078l0 5 11 2 4-2 1 2 12 2 0-5-12-2-2 2-1-2zM1011 1073l-46 3 0 14 3-2 18 1 1-1 23-1 0-13zM1219 1072l0 6 2-3 4 4 21 3 1-3 1 3 0-5-1 2-1-3-23-3-2 2zM1072 1070l-31 1-11 2-4-1 0 14 16 0 7-2 1 1 22-1zM1197 1069l0 6 12 1 0-5zM1188 1068l0 5 6 1 0-5zM1135 1066l-47 3 0 14 1-1 8 1 1-1 35-1 2-1zM1186 1063l-16 2-1-1-18 1 0 15 19-1 3-2 1 1 1-1 1 1 10 0zM1260 1062l0 5 13 1 10 2 1-2 2 3 21 3 1-3 2 3 21 3 0-5-17-3-5 0-1 2-2-3-20-3-2 3-2-3zM1235 1058l0 5 23 3 0-5zM1209 1054l0 5 22 4 2-3-1-3zM1188 1051l0 5 19 3 0-3-2-3zM1271 1049l1 3 10 1 7 2 5 0 2-2 1 3 11 1 10 2 2-2 2 3 20 2-1-5-19-3-2 3-4-4-20-3 1 2-2 1-1-3-17-3-5 0zM1247 1043l0 5 23 4-1-6zM1221 1039l0 5 24 4-2-6zM1308 1036l0 5 22 3-2-5zM1195 1035l0 5 24 4 0-5-2-1zM1284 1032l0 5 22 3-1-4zM1259 1029l0 4 22 3 0-4zM1233 1024l1 5 22 3 0-4zM1208 1020l0 5 23 3 0-4zM1028 1022l19-2-13 0-6 1zM1049 1019l0 1 12 0-1-1zM1187 1017l0 4 2 1 16 2 0-4-2-1zM1332 1014l4 0 1 1-1 1 6-1 1 1-1 1 9-1-4 0-1-1 1-1-6 1-1-1 1-1zM1188 1011l-30 1-9 2-37 1-24 3-8-1-5 2-7-1 0 1 44-2 1-1 14 0 1 1-1-1 1-1 15 0 14-2 1 1 1-1 15 0 1 1-1-1 1-1 12 0zM1240 1009l1 3 22 3 1-2 1 3 18 3 5 0 1-2 1 3 22 4 1-3 1 3 22 4 1-3 1 3 20 3 1 9 1-4 31-3 32-9 30-1 1-1 43 0 17 4 39-2 20 6 12 1 8-1 14-5 34-4 31 0 1 1 23-1 14 2 38 1 1 1 30-4 36 0 8 2 12 9 12 4 22 0 16-3 147 1 1-1 232-2-180-1-1-1-199 0-9 2-19 1-8-1-7-3-6-8-17-9-63 1-13 3-19 0-22-4-44 0-27 3-13 3-23-1-17 7-12-2-19-6-28 1-8-2-22-1-1-1-41 0-1 1-15 0-17 2-13 3-20 8-26 3-6-1-2-2 0-4 0 4-5 1-3-2-3 1-3-2-3 1-3-2-3 1-3-2-3 1-2-2-4 1-2-2-4 1-2-2-4 1-2-2-4 1-3-2-30-5-3 1-2-2-4 1-2-2zM1335 1005l0 4 21 4 0-5zM1311 1000l0 5 21 3 0-4zM1190 1000l0 3 14 2 8 2 1-3 1 3 2 1 22 3 0-3-6-1-4 1-2-2-4 1-2-2-4 1-3-2-6-1-1 2-2 0-3-3-2 1zM1238 998l12 2 10-1-6 1-1-1 1-1-6 1-1-1 1-1zM1286 996l1 5 21 3 0-4zM1358 1009l0 4 13 2 1 2-2 1 5-2 26-4 39-4 16 0 1-1 45 0 17 3 27 0 20 4 14 0 10-3 31 1 16-4 21-3 44 0 21 4 96-4 10 3 24 12 21 0 20-3 90 1 1-1 125 0 1-1 136-1-172-1-1-1-29 0-1 1-150-1-13 2-26 0-14-6-18-11-10-3-41 1-1-1-52 0-1-1-60 1-39 10-34-1-13-5-14 3-16 0-1-1-19 0-19-3-19 0-30 4-36 2-38 5-7 0-1-3-1 5zM122 1031l28 1 19 3 15 0 21-5 41 2 51-5 41 0 30-5 9 0 14 3 22 1 21-4 19-1 17 10 20 3 8-3 8-6 5-2 13-2 11 0 15 2 24 11 30 3 17 0 27-3 66 0 1-1 95 0 1 1 109-1 1 1-2 11-45 0-1-1-245 1-16 2-17 0-12-3-14-1-16-10-8-2-8 0-9-4-16 1-15 8-7 2-23-3-16-8-17 0-16 3-36 0-16-2-29 4-45 0-19 3-25 1-12 2-27 0-11 2-22 9-28 0-18-2 18 3 27 1 28-10 59-2 16-2 39 0 1 1 20 0 1 1 94-2 18 5 15 0 12 4 10 0 16-6 15-3 8 0 14 3 17 9 16 4 52-1 11-2 79 0 1-1 78 0 1 1 123-1 1 1-2 11-56 0-1-1-235 1-15 2-36 0-7-2-36-18-14 0-15 2-14 7-5 1-9 6-5-3-1-5-4-3-8 0-5 3-6 0-16-8-164 1-1 1-17 0-16 3-24 0-12 3-16 9-12 4-14 2-16-1 18 2 11-1 36-14 52-1 21 3 34 0 1 1 112-1 9 2 16 8 14-1 12 5 11 0 8-2 16-10 14-3 13 1 23 11 12 4 20 0 1-1 16 0 15-2 103 0 1-1 190 1 1 1-1 10-303 0-15 2-22 0-13-3-15-11-14-6-19 0-9 4-8 7-13 4-9-1-14-4-8 2-7 0-10-6-20-1-19-4-20 0-25 4-9 0-13 5-11 2-25-5-21 0-23-5-12 0-1 1-35 1-16 6-13 11-9 2-14-1 13 2 9-1 8-4 6-6 16-5 51 0 14 3 23 1 28 5 41-1 14-3 21 0 20 3 8 3 20 4 18 9 9-1 8-7 15-1 15-5 6-6 5-2 24 3 15 10 17 3 17 0 22-3 301 0 1 1 0 7-2 3-148 0-1 1-153-1-7 2-18 0-31-8-14-8-5 0-11-4-7 0-12 8-24 6-7 5-8 3-7 0-9-4-5-4-36-9-34-2-27 4-30 0-39-4-29 0-19 7-31 1-28 10-21 2 23-1 34-8 29 0 5-2 18-2 6-2 19 0 1 1 36 2 16 3 21 0 17-3 13 1 20 4 22 2 16 9 13 4 14 0 13-5 7-1 21-13 7-2 19 2 48 14 17 0 13-3 82 0 1 1 19 0 1-1 30 0 1 1 4-1 62 0 1 1 92-1 1 1-1 9-7 2-98-1-26 3-66 0-1-1-20 0-1-1-62-1-23 3-14-2-30-12-17-5-13-2-13 0-11 6-10 8-33 6-15-3-23-9-17-1-24-4-59 1-12-2-36 0-8 2-3 6-3 3-5 2-28 2-11 4-16 2-39 0 27 0 1 1 57-1 19-6 16-8 86 1 31 5 17 6 29 1 19 6 5 0 11 3 9 0 15-4 4-2 8-9 12-6 25 2 30 10 22 4 11 0 15-3 51 0 1 1 22 0 1 1 108 0 18-2 73 0 1 1-1 9-5 2-72-1-21 3-32 0-1-1-80 1-14-2-40 0-10 2-12 0-37-9-31-10-20-2-16 12-10 5-11 3-17 0-12-3-18-7-10-1-1 1-23 1-18-7-11-2-35-1-1 1-18 0-25 3-7 3-11 11-10 3-87-1 50 1 1 1 17 0 16 2 16 0 21-9 21-5 48-1 11 6 8 2 39-1 7 2 16 9 10 2 19 0 24-4 13-5 18-10 12-1 49 10 22 6 31-3 20 0 16 2 62 0 7-2 6 0 7 2 14 0 1 1 28 0 25-3 59 0 1 1 0 10-8 2-40-1-1 1-43 1-9-2-21 0-1 1-64 0-17 2-44 0-23-3-25-8-46-10-17 1-12 7-23 7-22 4-20 0-24-6-11-6-5-1-35 0-7-1-14-5-20 0-13 2-14 6-11 2-14 8-7 2-17 0-19-2-10 1-91 0-1 1-28 0-1 1-40 2 56-2 1-1 37 0 1 1 80 0 29 4 14 0 5-1 10-5 18-4 12-5 23-1 11 3 7 0 14 7 8 1 15 6 8 1 10 7 20 0 26-3 25-7 19-3 18-5 15-7 19-1 65 15 44 1 22-3 20 0 10 2 57-1 14 3 25-1 1-1 57 0 1 1 0 9-3 3-87 0-12-3-57 2-18-5-10 0-13 3-14 0-14-3-13 0-53-12-15-1-14 4-12 1-27 6-20 2-25 6-48 3-10-2-13-6-14-2-23-10-16-3-16 0-9 4-18 5-16 9-8 2-15 0-15-2-28 0-1 1-88 0-31 3-33 0 2 1 26 0 1-1 19 0 1-1 127 0 1 1 13 0 15 3 21 0 5-2 6-6 8-3 17-4 13 0 11 4 12 2 11 5 16 2 14 5 68 1 1-1 22-1 37-7 20-1 9-2 15-8 13-2 23 3 14 4 25 2 14 4 7 0 6-2 16 0 20 4 24-1 8 2 27 0 10 2 15 0 1-1 73 0 1 1 0 6-2 5-81 1-1-1-41 0-9-2-13 2-35 0-12-2-10-5-25-8-23-3-20 0-42 8-25 1-32 4-92 2-8-1-16-6-12-1-15-5-22-5-5 0-19 6-8 10-13 5-26 0-1-1-27-1-1 1-103 0-26 3-28 0 26 1 18-2 117 0 1 1 16 0 29 3 17 0 17-6 10-9 17 0 13 2 12 4 10 0 5 2 9 7 8 0 21-4 67 1 1-1 31-1 30-3 24-5 29 1 13-5 15-1 19 3 9 3 17 9 8 0 8 2 49 0 1 1 124-1 1 1-1 7-2 2-18 3-79 0-1-1-74 1-17-5-20-12-20-1-1-1-12 0-22 7-19 0-12-2-61 1-1 1-29 0-1 1-57-2-12 2-12 4-7 0-10-6-9-1-14-6-23-2-8 3-14 14-9 4-99-1-1 1-55 0-20 2 67-2 1 1 75 1 19 3 13 0 11-3 19-12 16 0 32 11 13 0 26-8 13 0 21 4 16 0 1-1 32-1 1-1 87 1 32-7 16 0 1 1 20 1 21 11 18 4 160-1 7-2 1 4-2 9-19 2-68 0-1-1-85 1-11-3-17-1-13-9-16-6-25 0-19 3-33 0-18-2-50 0-17 2-22 0-20-4-10 0-28 9-15 1-8-2-14-7-9-2-11 0-6 3-7 7-4 2-35 9-20-2-38 0-1 1-32 0-1 1-21 0-1 1-45 0-16-2 7 0 15 3 117-1 21 3 16 0 20-7 16-2 16-7 16 2 12 9 9 3 9 0 10-4 27-7 52 0 1-1 22 0 1-1 93 1 18-3 28 0 12 3 18 10 25 4 174-1 1 1 0 10-4 2-108 0-1-1-88 1-15-8-8-2-11-6-9-3-8-1-47 1-1-1-39 0-1-1-60 0-23 3-24 0-5 2-20 3-14 8-7-1-13-5-3-6-7-4-13 0-18 6-11 1-18 8-18 4-126 1-25-3-30-1 40 3 10 2 22 0 1 1 107 1 12-2 24-8 27-4 10 2 13 11 12 2 16-2 11-4 24-1 9-3 27-4 124 1 20-3 13 0 25 7 4 0 22 10 96 0 1-1 53 0 1-1 49 2 1 9-2 3-45 0-1-1-162 1-21-11-3 0-15-6-14-3-76 0-1-1-81 0-26 6-18 0-25 5-19 0-16-10-13-1-22 4-25 9-23 4-36-4-54 3-22 3-29 0-40-5-17 1 20 0 21 5 21 1 1 1 20 0 1-1 15 0 10-2 35-1 1-1 13 0 16 2 11 3 13 0 8-2 20-1 27-9 17 0 12 3 11 5 11 0 35-4 28 0 17-4 157-1 10 1 14 5 14 2 8 6 5 2 77 0 1-1 48-1 1-1 6 1 24-1 7 2 32 0 17 2-1 9-7 2-45 1-12-2-12 0-14-3-29 1-18 3-15 0-15-2-67 2-6-3 0-8-2-2-23-7-156-1-19 4-30-1-1 1-44 2-20-6-16 0-25 8-22 2-25 8-6 0-7-3-5-4-10-2-20 0-30 5-23 0-25 4-11 0-33-4-15 0 11 0 47 5 21-3 42 0 24-3 12 3 11 5 19 0 18-4 13-1 19-5 29-1 12 3 54-1 23 5 9 5 10 0 14-8 15-2 16 0 16-2 100-1 13 4 8 10 6 2 47-1 1-1 24 0 10 2 28 0 22-5 24-1 11 3 11 0 8 2 59 1 1 1-1 9-5 2-60 0-7-2-13-1-10-4-11 0-16 5-12 2-31 0-13-3-36 0-26 3-23 0-11-3-18-15-11-3-85 0-27 3-18 8-12 0-12-5-18-5-56 1-12-2-13 0-17 2-20 7-19 0-29 5-17 0-15-3-14 0-1-1-20 0-26 3-24-1 29 1 1 1 25-1 1 1 24 1 9 2 21 0 34-4 25 2 19-2 19-4 71 1 11 2 14 5 23 2 25-7 29-2 32 4 15 4 40 7 47 0 14-2 48 0 10 2 41 0 10-2 19-7 6 0 10 5 21 3 11 0 1 1 52-1 1 1-2 9-25 3-18 0-1-1-115 1-1-1-36-1-1-1-89 3-1-1-39 0-14-2-11-5-13-9-16-4-19 0-27 7-15 0-16-2-15-5-12 0-12 4-15 0-1 1-10 0-6-4-28 0-30 6-26-1-19 3-19 0-9 2-33 1-18 4-12 0-26-8-21-2 17 2 11 5 19 5 13-1 14-3 37 0 1-1 31 0 1-1 35 1 12-2 27 0 11 3 17 1 1-1 20 0 19-4 7 0 12 3 42 2 17-4 12-1 13 3 7 5 12 5 18 3 61 0 1-1 35-1 1-1 39 0 17 2 72 0 1-1 2 1 45 0 20-2 4 1 30 0 10-2 6 1-1 7-2 2-15 2-19-1-22 4-17 0-1 1-43-1-1-1-21 0-1 1-70 0-1-1-116 1-1-1-15 0-25-6-10-5-7-6-7-3-10 0-14 3-48-1-9-2-12 0-21 4-38 0-1-1-20 0-1-1-21 1-1 1-53 0-26 3-30 1-37 7-28-2-17-5-14 0 1 1 11 0 18 5 14 2 14 0 23-4 35 0 29-3 26 0 20 4 21-1 8 4 12 0 27-4 23 0 10-2 18 0 14 2 16-2 34 0 19 3 25 8 14 3 23 1 1 1 188-1 13-2 17 2 19 0 1-1 23 1 1-1 19 0 28-4 5 1 13 0 11-2 1 1-1 7-2 2-19 1-25 4-42 2-1 1-129 0-1-1-64 1-1-1-25 0-1-1-27 1-24-3-37-11-13 0-16 5-15 0-6-2-3-3-2-5-5-1-6 1-35-1-25 4-28 1-24 5-10-1-8-3-21 0-13-4-17 0-11 2-12 5-5 0-10-3-39 0-42 6-28-1 12 2 11 0 9-2 25-1 1-1 10 0 1 1 27-1 5 3-1 7 9 3 29 0 14-2 13 0 23-5 21 1 1 1 20-1 1-1 25 0 25-5 31 0 7 1 9 4 9 2 16 0 1 1 49-2 23 6 15 2 136-1 1 1 24 0 1 1 76 0 1-1 20 0 20-2 23 0 40-4 9 1-2 9-18 0-21 6-54 1-1 1-25 0-1 1-50 0-20-4-23-1-20-3-26 0-18 2-39 0-15 2-30 0-12-2-20-6-74-1-14-6-33 0-17 5-31-1-10 2-25 1-30 5-14 5-12 2-19 0-1-1-37-2 32 4 31 1 9-1 11-4 20-3 12 0 13-2 42 0 1-1 24-1 1 1 15 0 1 1 14-1 17 2 46 0 1 1 21 1 24 5 22 0 1 1 31-2 1-1 43-1 1-1 32-2 1 1 19 0 19 3 10 0 32 6 25 0 1-1 22 0 19-2 43 0 20-2 24-5 10 1-1 7-2 2-25 3-7 4-10 3-21 0-13-2-70 2-20-2-45-10-37-1-1-1-27 3-33 1-23 7-40 2-10-1-21-9-29-4-72 1-10-2-12 0-20 3-36 0-1 1-25 1-8 2-8 6-8 3-56-1-11-2-27-1 1 1 22 0 18 3 33 1 16 2 14-2 11-7 9-2 133-1 26 3 25 0 12 2 9 4 9 2 62 0 21-7 13-2 40-2 1-1 30 0 19 2 27 7 31 5 22 0 23-3 66 1 31-5 3 1 0 7-4 2-42 5-26 0-1 1-1-1-30-1-13 2-20 0-30-5-36-9-10 0-6 2-16 0-26-3-9 0-20 3-11 3-8 4-23 4-51-1-20-3-16-5-30-1-17-3-95 1-10 2-15 0-7 2 0 2 11 3 2 2-2 2-7-1-48 1-24-3-70-1-35-5-22-1 19 1 40 6 73 3 44 7 41-1 5-2 8-9 4-1 46 0 1-1 46 0 20 3 26 1 29 5 29 1 1 1 43-1 12-2 24-7 21 0 17 3 14 0 18-4 11 0 30 6 39 5 19-1 10-2 13 0 1 1 44-1 1-1 20-1 15-3 3 1-1 6-34 8-62 1-1 1-19-1-37-6-44-3-1-1-39 1-1-1-20-1-12 2-14 8-14 2-50-1-71-9-32 0-1-1-74 1-10-1-11 2-11 7-1 4-3 3-3 1-44-2-47-8-41 0-1-1-38-1-14-2-54 1 9 1 39-1 1 1 32 1 15 2 38 1 20 2 26 5 43 3 1 1 25-1 7-8 6-2 35-1 1-1 100 1 25 3 14 0 38 5 36-1 14-2 17-5 11 0 1-1 2 1 39-1 1 1 52 1 43 5 33 0 1-1 46 1 20-6 8-1 5 1-1 8-11 1-27 6-29 0-1-1-42 1-23-4-23-1-1-1-16 0-17 3-34 3-12-6-16 0-35 6-44 2-1 1-25 0-21-8-14-2-19 0-1-1-89 1-5 2-14 1-27 8-35 0-22-3-32 1-48-6-55 0-1 1-49-1-8 1 94 1 1 1 21 0 40 5 51 0 9 2 26 0 1 1 13 0 22-5 109-1 10 2 10 6 14 2 96-3 15-2 10 0 12 2 16 0 12-2 37 1 25-5 20 0 12 2 29 0 13-2 43 2 11-2 19 0 1-1 5 1-1 14-2 2-8-1-10-4-22-1-11-2-31 1-18 3-50-3-35 5-23-1-33 8-28 0-32 5-79-1-11-2-17-6-14-9-23 0-1-1-64 1-28 6-12-2-39 0-18 4-12 0-17-3-27-1-1-1-67 0 83 2 35 5 11 0 12-2 35 0 16 2 22-4 7 0 13 4 9 0 7-2 27 1 8-2 11 0 27 6 18 7 13 2 18 0 1 1 71 0 23-3 31-1 10-2 35-1 12-2 16-5 53 1 25-3 29 0 26 3 8 3 7 5 13 2 0 7-2 2-23-1-7-3-6-6-7-2-28-1-1 1-12 0-21 4-42-2-24 4-31 2-25 4-29 1-28 4-99-1-9-2-15-10-23-5-11 1-13 4-16 0-10 5-8-1-11-5-12-3-12 0-8 2-17 0-1 1-20 0-1 1-72-2-1 1-32 2-13-2-29 0 17 0 17 2 57-1 1 1 25 1 9 2 22 0 11-2 42 0 17 3 21 7 22-3 22-6 15 0 7 2 9 7 8 3 18 2 26 0 1 1 86-1 1-1 36-2 28-4 33-1 1-1 46 0 12-2 22 0 10-2 28 1 9 4 9 2 29 0 1 1-1 9-6-2-10 0-1-1-18 0-11-3-17 0-17 4-105 1-1 1-43 1-30 5-25 1-1 1-105 0-27-6-4-6-5-4-24 1-22 5-7 0-17-5-57 1-7-2-52 1-1 1-96 1 67 1 30 3 9 3 5 0 13-4 19 0 12 3 33 0 1-1 20-1 18 4 6 0 21-4 17-1 6 1 9 7 6 2 6 0 18 4 133 0 22-5 13 0 1-1 18 0 1 1 43 0 19-2 56 1 33-5 17 2 17 0 20 6-2 13-594 0-1 1-60 0-1 1-92 0 1 1 106 0 1 1 67 0 1 1 571 0 1 1-1 10-568 0-1 1-73 0-1 1-92 0 2 1 180 1 1 1 551 0 1 1 0 8-2 2-488 0-1 1-181 1 3 1 76 0 1 1 99 0 1 1 490 0 1 1 0 6-2 4-481 0-1 1-102 0-1 1-110 1 173 1 1 1 521 0 1 4-2 7-500 0-1 1-107 0-1 1-110 1 164 1 1 1 147 0 1 1 406 0 1 1-2 9-480 0-1 1-111 0-1 1-124 1 159 1 1 1 132 0 1 1 423 0 1 1-1 9-455 0-1 1-127 0-1 1-140 1 154 1 1 1 131 0 1 1 436 0 1 1-1 9-451 0-1 1-127 0-1 1-143 1 151 1 1 1 128 0 1 1 418 0 1 1-1 9-402 0-1 1-270 2 256 2 1 1 237 0 1 1-1 1-10 0-1 8 1 11-2 2-7 1-2-1 1-1-9-1 1-2 8 0 0-14-1 1-8-2 8-2 2 1 0-1-10 1-1 7-152 0-1 1-118 0-1 1-139 1 217 2 1 1 193 0 1 1-1 6-13 0-1 3-379 3 117 1 1 1 97 0 1 1 163 0 1 4 75 1 1 1 35 0 1 1 31 0 1 1 9-1 1 1 26 0 1 1 4-1 1 1 27 0 1 1 3-1 2 1 29 0 1 1 8-1 1 1 26 0 1 1 9-1 1 1 24 0 1 1 10-1 1 1 25 0 1 1 10-1 1 1 25 0 1 1 9-1 1 1 25 0 1 1 7-1 1 1 28 0 1 1 6-1 1 1 32 0 1 1 3-1 1 1 37 0 1 1 77 2 19-2-23 2-1-1 0-13-32 0-1-1 2-1-43 1-1-1 1-1 5 0-13 0-9-2 1-2 10-1 5 2 6-1 0-14-1-1-20 0-1-1 1-2 33 0 1 8-5 1 0 3 5 0 1-3-1-12-13 0-1-1-35 0-1 1-10-2-30 0-2 1-14-2-26 0-1 1-19-2-23 0-1 1-1-1-20 0-1-1-19 1-1-1-25 0-1-1-13 1-1-1-31 0-1-1-1 1-1-1-3 1-3-1-1 1-2-1-34 0-1 1-5-1-1-3 7-1 1 1 176 3 1 1 23 0 1-1 1 1 21 0 1 1 19-1 1 1 25 0 1 1 15-1 1 1 48 1 1-4 5-3 1 2 1-1 18 0 6-2 14 1 12-2 2 1 23-1 1-2 1 1 17 0 7-2 13 1 12-2 1 1 22-1 1-2 1 1 17 0 6-2 1 1 15 0 7-2 4 2 0 10-2 1 2 1-5 2-9-1-12 2-40 1-1 1-16 0-8 2-9-1-13 2-21 0-1 1-16 0-8 2-9 0 0 12-3 1 0 6 2 0 1 2 11 0-10 0-1-1 1-2 10 0 0-15-4-1-6 1-1-1 1-2 12 0 5-2 10 1 15-2 38-1 5-2 10 1 13-2 59-2 4-2 9 1 8-2 98-4 5-2 14 1 3-2 39-1 1-1 6 1 2-1 3 2 0 4-2 1 0 5 2 1 0 7 12 0 1 3-17 2 0 5 16-2 1 3-18 3-6-1-1 1-36 2 37-2 1-1 3 1 1 21-2 3-10-1-10 1-1 2-10-1 0 5 17-1 3-1 1-4 1 4 10-1 2 11-4 2-8 0 1 5 10-2 1 1 0 10 1 1-1 5 1 1-1-1 3-2 9 7-1 2 12 4 22 0 3 2 11 1 6 4 19 18 2 3-1 2-5-4-10-4-5-5 2-1 5 3-3-3-7-1-3-4 5-1-4-2-2 1 2 5-3 2-5-5-2 1-3-2-6 1-10-6-7-1-4-3-34-3-16 5-26 3-18 4-17 0-20 3-9 0-7 2-1-1-18 0-18 5-15 2 7 0 11 6 3-1 5 1 5 3 3-1 6 2 10 11 0 2 2 0 3 3 0 3 5-1-1-1 4-2 10 1 4 4 2 5 2-1 4 2 3-1 2 2-1 2-3-1-6 1 6 1 1 1-1 1 7 6-3 1-5-5-4 0-3-3-2 1-3-1-3 3 0 3-2 1-4-2-11-2-1-2 4-3-2-2-19-2 5 3-3 1-4-3-9 0-6-4 2-3 4 1 7-1-10-3-1-3-6-6-6-3-3 0-9-6-15-2-2-3-3-1-13 0 9 0 1 1-6 3 3 0 14 13-9-9 1-1 2 1 9-1 4 3 8 0 10 9 0 2 3 3-4 3-5-3-5 0-10-6-1 1 5 4 3-1 5 5 6 3-4 3-3 0-4-3-8 0-4-3-4 0-5-5-5 1-11-4-6 1-2-2-2-7-9-7-8 0-3 2 5 1 3 4 4 2 0 2 5 5 14 7 16 2 12 11 0 2 9 6 5-1 2 4 12 4-1 1-4 0-6-3-11-2-8-4-6-1-5 1-3-2-15-2-3-5-13-6-10-2-3-3 1-1-1-2-2-1-4 0-3-2-6 0-9-3-3 2 4 4 6 1 6 4 6 1 9 6 8 1 3 6 3 2 1 5-1 6 10 1-4 2-3-1-6 2-5-8-6 1-18-10-4 0-4-5-8-1-4-4-3-1 2-1 0-4-24 2 0 6 22-3 1 2-3 6 1-1 6 3 4 0 7 6 5-2 13 8 3 3 3 7 0 3-2 2 3 6-1 3 1-1 3 3 5-1 5-4 6 1-1-2 1-3 6 1 3 3-1 2 28-3 1 3-3 3 2 2-1 2 2 4 3 3 7-1 2 1 2 3-1 2 1 4 2-1 9 5 12 12 0 3 0-3 2-2 8 0 6-2 6 3 2 4 10 0 1-3 7 0 4-2 8 5 0 3 4 3 3-2 1 1 19-1 4 2 5 11 3 1 4 5-2 1-4-2-4-5-11-4-16-1-3 1-2 3-4-2-2 3-2 0-11-10-6-1-6-3-20-1-1-1-4 1-7-9-9-5-5 0-5-8-9-6-8-9-4-2 0-2-3 1-5-1-10 3-9-1-11 1-6-1-5-4 1-2-3-2 1-2-11 1-9-3-1 1-7-1-6-3-1 1-5-1-5-4-6-2-2 4 5 0 6 4 2 4 4 0 3 3-1 2 11 5 6 5-1 2 5 1 4 3 10 2 2-1-1-1 1-2 2 2 1-1 6 1 11 6 8-1 3 5 11 2 3 3-1 1 1 2-2 2-3 0-1 2 3 0 4 4 1-1 4 3 16 4 2 2 5-1 2 1 3-2 7 5 3-1 8 0 5 2 2-1 11 5 4 4 5-1 14 1 6 3 5-1 5 2 4-1 51 1 29-4 19 1 18-2 38 0 4 1-3-1 1-2 4 1 5-1 6 3 12-1-1-1 6-2 34 0 1-1 20 0 1 1 1-1 23 0 6-2 12 0 1-1 28 0 1-1 21-1-27 1-3-2-2 1-4-5-3-1-18 1-4-3-11-2-1-2-3 0-4-3-4 1-2-1-1-3 3-6-4-5-8-2-1-2-5 0-10-5-9 2-3-2-7 1-3-3-6-2-5 1-2-3-4 0-6-3-5 1-2-2-1 1-5-1-9-4-5 2-6-6-8-3 1-1-5-4-20-7-8-5-4 1-4-2-5 1-3-3-3 0-6-4-1 1-4-1-5-5-9-5-1 1-6-3-1 3-5-6-6 0-4-2-12 2-1-1 1-1-3-3-5 0-4-2 1-1 20 1-1-2 3-2 8 2 7 4 6 1 12 10-2-4 1-1 2 1 7 9 2-1 2 2 6 1 12 5 4 0 2 2 7-1 3 1 4 5 10 3 2-1 4 3 5 1-4-4 1-2 1 1-3-3 1-3 5 2-2-2 6-2 8 6 2-2 4 5 4 2 1 6 6 5 2-1 8 8 1 4 4 0-1-1 1-2 1 1 4-1 2 2 12 3 1 1-2 2 1 2 2 0 1-2 3 1 10-1 11 5 9-1 13 7 0 2-2 1 2 5-3 5 7 1-3-1 8-2 7 1 10 9-1 1 1 1 4-2 10 1 3-2 12 5 1-1 5 1 5 4 6 0 4-4 1 1-2-3 3-2 7 3-1-1 1-1 5 1 10-4 26 0 2-2 5-1 1 1 43 0 1 1 59-1-69 0-1-1-44-1-14-14-12-15 18-2 28 0-20-1-1-1-29 0-5-4 4-1 0-2-10-1-9-9 2-1 0-5-7 0 0 2-2 1-1-4-11-1-6-5-6-2-3-3 1-3 11 1 0-4-11-1-2-10 1 2-1 1-24 1-8-6 3-6 27 0 1 1-2-7-6-9 1-1 27 0 1-1-2 1-8-4-15 0-1-1 5-1-1-1 1-1 7 0-43 1-1 2-3-1-35 0-8 1-1 2-2 0-1-2-31 1-12-11 1-1 42-1 0-4-45 1-1 2-8-8-14-2-23 0-1-1 14-2 13 0-1-4-35 2-8-7-4-2 1-1 198-4 1-1 176 0 1-1 42 1-1-1 1-1 39 0 3 1-1-1 1-1 45 1-1-1 1-1 41 1 8-2 2 1 68-1-1-1-33-1-1-1 1-1 32 0-207 4-1 1-374-1-1-1-41 1-1-1 1-10 291 0 1-1 141 0 1-1 99 0 3-1-169-1-1-1-367 0-1-1 1-10 332 0 1-1 128 0 1-1 97-1-160-1-1-1-398 0-2-2 1-9 293 0 1-1 107 0 1-1 99-1-298-2-1-1-182 0-1-1 1-9 258 0 1-1 103 0 1-1 120-1-143-1-1-1-118 0-1-1-233 0-1-1 1-9 281 0 1-1 111 0 1-1 129-1-136-1-1-1-114 0-1-1-365 0 0 5-4 2-25 1-1-1 1-7 26 0-62-1-4 1-1 6-3 0 3 3-1 1-25 1-1 1-2-1 0-11 1-1 7-1 13 1-5-1-15 1-1-1 1-8 515 0 1-1 118 0 1-1 122-1-107-1-1-1-113 0-1-1-557 0-2-4 1-6 542 0 1-1 115 0 1-1 116-1-106-1-1-1-111 0-1-1-556 0-2-2 1-8 480 0 1-1 137 0 1-1 149-1-107-1-1-1-105 0-1-1-555 0-1-1 1-9 445 0 1-1 159 0 1-1 176-1-121-1-1-1-102 0-1-1-558 0-1-1 1-10 644 0 1-1 125 0 1-1 72 0 1-1-199-1-1-1-645 0-1-1 1-10 724 0 1-1 151-1 0-1-172-1-1-1-704 0-2-9 1-2 706 0 1-1 171-1 0-1-172-1-1-1-705 0-2-8 1-3 669 0 1-1 80 0 1-1 86 0-6-1-85 0-1-1-84 0-1-1-660 0-2-6 1-5 107-1 1 1 71 0 10 2 14 0 16-4 18-9 41 4 32 0 14-3 14 0 1-1 51 1 1 1 64 0 1 1 35 0 1 1 51 0 58 6 43 1 1 1 57-1 1-1 20 0 1-1 84-1-178 1-1-1-28-1-33-5-24-1-1-1-60 0-1-1-37 0-1-1-23 0-1-1-52 0-25-7-15 0-21 6-39 0-23-3-10-3-11 0-7 3-12 12-9 3-13 0-15-2-11 0-1 1-156-1-2-4 0-7 1-1 85 0 1 1 25 0 20 2 25 0 1-1 37 1 11-4 12-8 12-2 11 1 12 5 18 2 32-1 22-6 17-1 34 9 36 0 1 1 43 1 1 1 125-1 20 2 46 1 1-1 41 0 20-2 184-2-59 0-1-1-216 1-1-1-67 0-1-1-107 0-1-1-16 0-1-1-46-3-11-3-17-9-24 1-18 5-16 1-8 2-19 0-22-9-28 0-12 2-11 5 0 7-8 4-17 0-6-4-6 0-17 5-31 0-15-2-91 0-2-2 0-8 4-2 79 0 1 1 47 2 47-12 13-2 49 0 7 1 14 7 9 2 21-3 21-1 27-6 16 0 13 7 13 4 26 1 1 1 39 0 1 1 174 0 1-1 62 0 14-2 30 0 1-1 127-1-71 0-1-1-272 1-39-4-62 1-33-4-17-13-10 0-18 3-17 5-35 2-1 1-10-1-6-6-4-2-69-2-18 4-23 11-16 5-25 0-18-2-92 0-1-10 14-2 86 0 1 1 38 2 14-3 24-9 23-3 23 0 1 1 39 2 15 7 5 1 26-1 25-6 13-1 14-3 11 0 6 2 9 9 19 3 68-1 1 1 33 0 1 1 94 0 1-1 28 0 18-2 204-2-151-1-1-1-51 0-1 1-32 1-1 1-90-1-31-3-21-7-14-2-21 1-11 2-4-8-7-3-8-1-35 2-35 4-23 6-15 2-17-1-24-9-26-4-38 1-15 3-25 13-15 4-19 0-12-2-111 0-1-10 13-2 102 0 19 3 18 0 13-3 22-9 41-2 1-1 18 0 17 3 14 7 15 4 18 0 39-9 20-2 20 0 23-3 26 0 26 6 48 3 23 4 58 1 1 1 91-2 1-1 203-2-193-2-1 1-76 2-1-1-13 0-36-6-64-3-11-2-16-8-16-2-40 1-28 4-40-1-16 3-17 0-10 7-8 0-9-7-19-6-15-1-45 7-31 1-9 3-13 7-11 3-21 0-14-2-117 0-1-1 0-10 1-1 98 0 12 2 43 1 29-7 40-1 46-7 20 0 6 2 30-1 13 3 53 1 20-4 47-1 1-1 35 0 1 1 30 1 45 7 37 2 39 4 53 0 1-1 45-1 1-1 150-1-176-1-20 2-27 0-51-5-29-6-54-7-26-1-1-1-71-1-1-1-37 1-22 5-20-1-18-5-40 1-55 8-12 0-21 3-41 1-9 4-15 4-21 0-1-1-20 0-1-1-107 0-2-11 1-1 114 0 22 3 17 0 18-4 82-2 34-4 27-5 33 0 17 5 19 0 24-5 107-1 1-1 46 1 1 1 23 1 31 4 36 7 37 1 1 1 28 0 1-1 37-1 1-1 40 0 17 2 21-1 1-1 16 0 1 1 22-1-72 0-1-1-24 0-1-1-88 2-1-1-25-1-52-11-61-7-121-1-33 4-14 3-16 0-12-6-12-2-14 0-15 2-26 8-21 3-34 1-12-3-12 0-16 4-24 1-23 5-10 0-12-2-123 0-2-8 1-4 125 0 16 3 23 0 37-4 26 0 7 2 22 0 27-3 20-7 14-3 31 0 13 2 12 6 16 0 38-6 26-1 1-1 139-2 26 5 20 7 21 3 20 0 1 1 67-1 1-1 74 1 1-1 11 0 0-1-66 1-1-1-102-1-25-4-25-11-23-4-113 0-1 1-19 0-1 1-25 0-31 5-16 0-26-7-33-2-24 4-10 4-11 0-1-1-11 1-20 10-56-1-1 1-14 0-28 3-20-1-1-1-131 0-2-11 1-1 118 0 20 3 58 0 1-1 27 0 1-1 28-1 16-4 15-8 38 1 12-2 12 2 13 0 27 6 13 1 28-5 41 0 27-3 48-1 1-1 56 1 19 4 25 9 19 2 38 0 1-1 39 0 4 1 21-4 18 0 1-1 31 1 15 3 13 0 13-3-9 2-17 0-23-6-15 0-1-1-16 0-8 2-9 0-15 4-89-1-17-3-19-7-40-8-26-1-1-1-122 1-1 1-85 0-21-3-79 1-11 3-9 10-9 3-24 3-42 0-1 1-25-1-14-2-25 0-1 1-83-1-2-4 0-6 1-1 118 0 19 3 44 0 26-3 22-9 19-3 35-1 1 1 35 0 17 2 68 0 1-1 19 0 1-1 32-1 1-1 68 1 12 2 40 1 74 12 51 0 1-1 33 1 20-6 22 0 1-1 28 0 19 6 10 0 14-3 12 0-16 0-16 2-10-2-16-6-11-1-9-4-6 0-9 4-19 1-11 5-9 2-75-1-9-2-12 0-25-3-37-7-28-1-48-7-68 1-1-1-19 0-1-1-34 0-17 3-56 1-24-4-23 0-35 7-23 10-22 3-45 0-14-2-115 0-2-2 0-3 1 5-1 2-11-1 1 5 11 2 1 6-1 7-1-3-22-1-1 2-1-2-22-1 1 5 21 1 2-2 1 2 5 1 16 0 1-2 2 8-1 8-3-3-20 0-1 2-2-3-20 0-1-1-1 3-3-3-20 0-2 1-1-2-17 0-1-1-4 0-2 2-1-2-23-1 1 1-2 1-1-2-8-1-15 0-2 2-1-3-20 0-1-1-3 0-1 3-1-3 0 6 13 0 2-2 1 3 23 1 0-2 2-1 1 3 18 0 1 1 4 0 1-3 1 3 10 0 1 1 12 0 2-2 1 2 10 0 1 1 11 0 1-2 1 2 22 1 1-2 1 2 22 1 1-2 1 2 3 1 8 0 2 3 0 7-1 1-11 0-2 2-1-2-3-1-18 0-1 2-1-2-4-1-18 0-2 2-1-2-3-1-19 0-1 2-1-3-23 0-2 2-1-2-4-1-19 0-1 2-1-3-22 0-1-1-2 3-3-3-12 0-1 6-1-10-2-1-289 5-1-1 1-2 286-4 5-1 0-14-6 1-1-1-5 1-1-1-72 1-1 1-5-1-1 1-35 0-1 1-16-1-1 1-102 1-1 1-42 0-1-1 2-2 39 0 1-1 11 1 1-1 102-1 1-1 45 0 1-1 3 1 2-1 51 0 1-1 22 0 1-1 8 1 0-14-1-1-11 0-8 2-38-1-1 1-46 0-1 1-41 0-1 1-3-1-1 1-45 0-1 1-45 0-1 1-45 0-1-1 10-2 90-1 1-1 40 0 1-1 4 1 1-1 35 0 1-1 9 1 1-1 30 0 1-1 1 1 13 0 1-1 26 0 1-2 4 2 13 0 6-1 2-4 13 1 1-3 1 3 12 0 1 1 11 0 1-2 1 2 23 2 0-2 2-1 1 3 23 1 1-2 1 2 7 1 15 0 1-2-1-3-1 2-7 0-1-2-3-1-10 0-2 2-3-3-10 0-1 2-4-1-7 1-1-3-23-1-1 2-1-2-11 1-1-2-12-1 0 2-2 1-1-3-12-1-2-4-44 1-1 6-11 0-1 1-3-1 0-6-44 1-1 1-2-1-2 7-14 0-1-1 1-5-47 1-1 6-14 0-1-5-3-1-36 1-1 1-5-1-1 7-14 0-1-6-40 1-1-2 18-2 24 0 0-13 1-1-40 1-1-1 1-2 21 0 17-2 4 1 5-3 4 2 8 1 1-1 36 0 7-1 3-2 5 0 2 2 46-1 1-1 5 1 4-3 3 0 3 2 24 0 1-1 7 1 1-1 20 0 5-3 6 3 2-1 3 1 1-1 40-1 0-14-126 3-20 2-5-1-1 1-32 0-1 1-9-1-1 1-29 0-1 1-3-1-2 1-33 0-1 1-20 0-1-1 1-2 17 0 1-1 9 1 1-1 28 0 1-1 4 1 1-1 62-1 14-2 1 1 24 0 17-2 1 1 16 0 1-1 21 0 1-1 1 1 10 0 1-1 52-1 0-13-2-2-3 1-30 0-1 1-31 0-17 2-1-1-38 1-1 1-6-1-19 2-12-1-1 1-31 0-1 1-62 1-1 1-26 0-1-1 4-2 218-6 1-1 19 0 1-1 1 1 39-1 2-5 24 2 1-2 1 2 3 1 21 1 0-5-15-2-9 0-1 2-2-3-22-1-3-2 0-3-44 1-6 2-23-1-1 1-55 1-11 2-21-1-1 1-20 0-1 1-7-1-1 1-28 0-1 1-28 0-16 2-1-1-16 1-1-1 1-2 6-1 32 0 1-1 28 0 1-1 27 0 1-1 29 0 12-2 1 1 3-1 13 1 1-1 22 0 1-1 2 1 32-1 7-2 2 1 2-1 18 1 20-2 2 1 18-1 0-14-51 1-9 3-3-2-16 0-1 1-21 0-1 1-4-1-17 2-10-1-11 2-1-1-15 0-1 1-21 0-1 1-5-1-1 1-90 3-1-2 2-2 1 1 13 0 1-1 53-1 1-1 24 0 1-1 28 0 12-2 15 1 1-1 24 0 1-1 28 0 13-2 14 1 1-1 47-1 0-14-1-1-71 3-1 5-14 1-1-5-21 0-10 1-3 2-2-1 1-1-11 0-2 6-14 0-1-1 1-4-46 2-1 5-10 0-1 1-4-1 0-4-66 2-1-1 1-2 66-2 1-14-44 1-1 1-21 0-1-1 1-1 16-2 1 1 10 0 1-1 39-1 5-4 4 0 3 3 43-1 7-1 6-4 6 4 5 0 1-1 43-1 6-4 13 3 32-1 17-2 7 1 1-1 10 0 2-4 9 1 1-3 1 3 24 2 1-5 2 6 23 2 1-2 1 3 23 2 1-2 1 2 22 3 0-2 2-1 1 3 22 2-1-4 2-1 1 5 2 1 19 2 0-5-3-1-9 0-33-4-2 2-2-3-9-1-1 1-6-2-5 0-1 2-3-3-9-1-1 1-11-2-1 3-2-3-3-1-11 0-44-6-3 1-1-5-66 2-13 2-9-1-1 1-45 1-1 1-21 0-1 1-22 0-1 1-20 0-1 1-23 0-16 2-1-1-28 1-1 1-6-1 1-2 10 0 1-1 264-11 0-15-90 4-1 1-21 0-1 1-20 0-1 1-42 1-1 1-20 0-1 1-20 0-1 1-43 1-1 1-10 0-1-2 1-1 37-1 16-2 2 1 24-1 14-2 1 1 28-1 11-2 10 1 1-1 42-1 1-1 20 0 1-1 20 0 1-1 20 0 1-1 21 0 2-1 0-13-10-1-1 1-20 0-1 1-19 0-1 1-19 0-1 1-200 9-1-1 3-2 270-13 1-7 1 3 13 2 7 0 1-2 1 3 24 3-1-6-23-3-1 3-1-3-19-2-3-2-1-3-150 7-9 2-1-1-28 1-10 2-10-1-1 1-18 0-18 2-21 0-1 1-4-1 1-2 27-1 5-2 14 1 1-1 19 0 7-2 1 1 30-1 7-2 1 1 11 0 1-1 19 0 1-1 18 0 1-1 18 0 20-2 57-2 1-1 11 0 2-5 15 3 5 0 2-2 1 3 7 0 16 3 1-3 1 3 13 1 8 2 4-2 1 3 7 0 8 2 7 0 2-2 1 3 12 1 10 2 1-2 1 2 11 1 11 2-1-1 2-1 3 3 14 1 3 4-1 8-18-3 1 2-2 1-1-3-22-3 1 2-2 1-1-3-11-1-11-2-1 2-1-2-23-3 0 5 2 1 21 2 1-2 2 3 21 2 2-2 1 3 21 2 2-2 1 3 13 1 6 3 0 8-1 1-6-1-1 3-1-3-22-3 1 6 21 2 1-2 2 3 6 0 1 1-1 10-18-2-1 3-2-3-21-2-1 2-1-3-22-2 0 5 22 2 1-2 2 3 21 2 1-2 3 3 16 1 2 2 0 9-1 1-7-1 1 5 5 0 3 2 1 9-1 1-8-1-1 5-1-5-21-2-1 5-2-2 1-1-1-2-5-1 0 5 13 2 6-1 6 2 14 1 2 8-1 4-12-2-8 0-1 2-1-3-22-1 0 4 3 1 19 1 1-2 2 3 20 2 1 10-1 1-8-1 0 5 5 0 4 2 1 9-1 1-20-1 1 5 11 0 9 2 1-1 38 0 10 2 27 1 23-7 23-2 18-4 39-1 19-2 104 1 18 4 33 0 25 7 9 1 45 0 18 2 37 0 1-1 19 0 1-1 113 0 1-1 89 0 14 2 70 0 1-1 15 0 9-2 66-1-74 0-1 1-20 0-1 1-31 0-1-1-28 0-10-2-22 0-1-1-145 0-1 1-72 0-1 1-28 1-18-2-40-1-8-2-8-4-12-2-25 0-1 1-10-1-21-8-13-2-78 0-30 4-64 1-39 7-10 6-7 2-65-2-2-9 1-2 51 3 25-6 17 0 7-2 19-2 13 0 1-1 51 1 48-6 61 1 1 1 11 0 18 5 13 2 40-1 51 7 26 0 16-2 139 0 1-1 148 1 1-1 22 0 1-1 134-1-188-1-1-1-240 0-1 1-48 2-15-2-39-9-38-1-15 2-14-4-26-2-19-4-24 0-48 10-28 0-24-3-23 0-14 2-14 0-13-3-16 0-26 13-36 0-6-2 1-8 34-1 26-8 16-2 33 0 66 8 24 0 47-10 20-1 27 4 33 1 1 1 17-2 50 1 24 5 38 2 1 1 25 0 17-2 79 0 1-1 180 0 1-1 115-1-173-1-1-1-181 0-1 1-38 2-27-3-35-1-21-4-20-1-10-3-17 0-16 2-32 0-29-5-21 1-27 7-24 4-29 0-19-3-20-7-25-3-32 0-19 6-11 1-20 5-27 1-1 1-1-1-1-6 1-4 21 0 29-3 26-6 31 0 1 1 27 1 10 2 12 5 11 2 52-1 45-8 25-1 1-1 10 1 15 4 17 0 41-5 11 0 18 5 49 1 38 4 24 0 1-1 19 0 1-1 37 0 1-1 134 0 1-1 139-1-146-1-1-1-145 0-1 1-24 0-1 1-37 0-15-3-13 0-1-1-54 0-20-5-44 2-5-1-7-4-6-1-32 1-64 11-56 0-26-8-25-3-45 1-58 8-21 0-2-3 1-5 21 0 14-2 34-1 1-1 33-1 1-1 38 1 31 6 79-1 50-7 35-1 26-3 32 1 15 4 19 2 32 0 9-2 17-1 8 1 20 6 28 0 1-1 27 0 1-1 47 0 1-1 140 0 1-1 135-1-127-1-1-1-154 0-1 1-86 1-31-7-21 0-21 4-12 0-8-2-18 0-13-4-9-1-78 2-65 8-29 0-1-1-34 1-15-2-14-4-23-3-19 0-23 4-53-1-32 5-9-1-1-3 1-6 21-3 33 0 10 2 30 0 15-3 30-1 1 1 18 0 36 4 51 0 14-3 57 1 1-1 31-1 11-2 33 0 1-1 24-1 8 2 26 0 8 2 44 0 26 4 16 0 1-1 38-1 1-1 63 1 1-1 253-2-130-1-1-1-118 0-16 2-25-1-1-1-41 0-1 1-21 0-1 1-22 0-31-4-38 0-1-1-6 1-44-1-11 2-34-1-1 1-35 1-12-2-1-1 1-6-3-2-6-1-25 0-62 7-58-2-18 2-31 0-18 3-21 1-13-2-13-4-12 0-7 2-13 1-10 3-4-1 1-8 27-2 18-5 7 0 10 6 34 0 1-1 51 0 37-5 21 0 10 2 39 0 22-3 22-1 26 3 16 5 10 1 52-1 1-1 40 1 13-4 8 0 13 4 11 0 13 2 29 0 16-3 103 1 1-1 252-2-132-1-1-1-240 0-17 2-16 0-16-2-20-5-7 1-12 5-9 1-7-1-71 1-20-3-34-8-52-4-25-5-51 1-10 2-17 7-17 3-18 0-35-8-12 0-19 3-19 6-27 1-1-1 1-7 21 0 56-9 17 0 25 6 13 0 31-8 16-2 21 0 1-1 39 1 14 3 26 2 59 9 103 0 10-3 14 0 25 4 12 0 25-3 176 0 1-1 169-1-116-1-1-1-58 0-1 1-169-1-1 1-35 1-7-2-32-1-14 3-72 1-1-1-27 0-16-2-20-4-15-5-36-7-24-3-73 1-28 3-25 0-17-3-15 0-16 3-34 10-18 3-5-1 0-6 4-2 21-4 18-7 20-1 1-1 32 0 13 3 22 0 29-3 74 0 22 4 29 3 35 7 85-1 1 1 29 1 1-1 42-1 1 1 30 1 24-3 140 0 1 1 13 0 1-1 20 0 1-1 161-1-7-1-92 0-1-1-80 0-1 1-160-1-9 2-77-2-8 2-26 0-1-1-83 1-25-6-29-4-32-7-35 0-31-3-39 1-9-2-60 0-17 3-29 8-9 1-10 4-1-1-1-6 2-2 34-4 22-6 21-3 10 1 44-1 16 2 33 0 27 3 35 0 46 7 36 2 1 1 102 1 1-1 33-1 1 1 29 1 1-1 28 0 11-2 149 0 1-1 179-1-1-1-76 0-1-1-251 0-16 2-36 0-14-4-18 0-26 4-78 0-18-3-20-1-20-6-22-2-16-4-15 0-10 2-30 0-17-2-21-5-65 0-25 5-29 9-24 2-9 2-4-1-1-6 1-1 40-2 37-10 27-4 16 0 1 1 39-1 16 2 10 4 15 2 17 0 21-3 18 0 21 3 15 0 15 3 39-2 17 4 18 2 42 0 21-4 32 1 8 3 24 0 1-1 30-1 1-1 124 1 1-1 190-1 0-1-185-1-1-1-94 0-1 1-54 0-1 1-28 1-7-3-12-8-8-2-13 0-12 8-17 1-6-2-2-2-1-5-10-2-55 1-16 5-12 1-31-4-76 1-6-2-7-5-17-3-91 1-24 4-20 9-16 4-21 1-1 1-11 0-1-1-1-7 1-2 16 0 15-2 31-9 18-3 22 0 1-1 22 0 1-1 63 0 17 3 17 6 35 1 1-1 20 0 15-2 25 0 40-4 51-1 12-2 15 0 8 2 14 0 1-1 15 1 11 4 7 6 7 3 37-2 1-1 150 1 1-1 113 0 1-1 87 0 4-1-171-1-1-1-181 0-1 1-19 0-9 2-9 0-18-12-24-7-16-2-63 0-12 3-13 0-6-2-20-1-1 1-29 1-24 6-28-2-14 4-16-1-27-9-106 0-36 7-13 6-13 4-20 3-5-1-1-8 1-1 21-1 37-9 43-6 86 0 14 2 8 4 16 4 13-1 10-3 34 1 12-5 9-2 97 0 1 1 58-1 15 3 32 12 8 0 9-2 27 0 1-1 143 1 1-1 100 0 1-1 106 0 9-1-178-1-1-1-177 0-1 1-24 0-1 1-23 1-15-5-15-8-15-6-8-2-30 0-12 3-20-2-29 0-1-1-74 0-10 2-7 3-7 0-19 5-21 0-9-5-12-3-36 2-25-4-21 0-40 4-42 10-37 5-2-1-1-5-1 3-15-3 0 5 12 1 5 2 0 10-1 1-4-1 1 5 3 0 2 2 1 9-4 1-14-3 1 6 13 1 4 2 1 9-6 1 0 4 6 2 1 10-1 1-5-1 0 2-2 1-1-4-21-3 0 2-2 1-1-3-21-3-2 4-1-4-22-3-1 4-2-5-7 0-8-2-7 0-2 2-1-3-23-3-1 2-2-3-7 0-16-3-1 4-1-4-7-1-1 5-1-10-10 2-1-1-2 1-1-1-21 1-1 5-14 0-1-4-23 2-18 0-6 1-1 4-10 0-1 1-3 0-1-4-15 0-8 2-1-1-22 1-2 4-4 1-9 0-1-4-27 1-18 2-2 4-13 0-1-4-19 2-1-1-2 1-10 0-1-1 1-2 32-1 1-14-15 0-1 1-15 0-1-1 4-2 29-1 5-5 4 0 4 4 9 0 1-1 13 0 2-2 2 2 1-1 17 0 9-6 4 1 4 4 1-1 46-2 5-5 5 0 4 4 45-2 5-1 5-5 3 0 5 4 35-1 1-1 0-13-7-1-1 1-101 5-1 1-151 8-1 1-4 0-1-1 1-2 42-2 8-2 9 1 30-3 3 1 1-1 101-5 17-2 50-2 5-1 1-4 6 1 0-5-6-1-2-5-9 0-1 1-15 0-1 1-15 0-17 2-64 3-13 2-4-1-1 1-15 0-1 1-15 0-17 2-16 0-10 2-6-1-1 1-43 2-1-1 1-2 10-1 5 1 5-2 1 1 10 0 4-2 1 1 11 0 1-1 31-1 9-2 7 1 1-1 16 0 16-2 136-8 0-9-61 3-12 2-2-1-1 1-31 1-7 2-8-1-16 2-46 2-10 2-8-1-1 1-45 2-15 2-1-3-4-1 1-1 7 1-1-1 1-1 14 0 1 1-1-1 1-1 86-5-8-1-31 3-31 1-9 2-7-1-1 1-28 1-1-1 3-2 61-3 11-2 4 1 1-1 30-1 5-2 11 1 30-3 32-1 9-2 6 1 1-1 73-4 1-7-4-1-8 0-1 2-17-1-24 3-7-1-1 1-29 1-5 2-10-1-1 1-28 1-1 2-15-1-26 3-5-1-1 1-29 1-4 2-9-1-1 1-29 1-2 2-8-1-1-4-28 0-1-1-218 1-10 2-24-1-1-1-30 0-14-2-4-3-1-4-3-3-8-2-21-1-12-3-16 0-1-1-66 1-15 5-16 3-11 5-9 2-33-2-47 7-123 1-1 1-27 0-1 1-10-1-2 1 40 0 1-1 37 1 1 1 88-1 36-6 40 3 27-6 10-4 14 0 11 2 15 12 9-1 17-11 13-2 39 2 4 3 3 5 8 3 29 1 14 2 27 0 17-3 46 0 1-1 108 0 1 1 91-1 1 1-7 1-1 10-25 0-1-1-229 1-15 2-20 0-43-7-7-3-9-7-12-1-6-2-15 0-14 3-21 11-10-1-16-12-19-1-10 4-21 5-17 0-15-3-17 0-35 7-50 1-1 1-23 1-9 2-45-2-23 6zM1546 1841l1-1 6 1 6 6-2 1-1-2-3-1-2 2zM1654 1833l3-1 4 1 1 2 2-3 12 8-1 1-2-1 1 1-2 2-3 0-10-6-3 0zM1682 1828l4-2 7 3 25 1 8 5-2 3 10 2 4 4 6 2 2-1 1 1-1 1 5 1 5 5-4 1-10-6-6-1-6-3-5-4-12-1-1-1 1-1-9-3-2 2-4-3-4 0-1-2-4-1-4 1zM1744 1801l12-2 9 2 3-2 3 2 6 1 4 3 8 1 5 4 5 1 7 6 4 2 2-1 3 2-1-2 6-4 6 1 1-3 4 2 0-3 1-1 3 2-1-3 2-1 8 9 11 6-1 1 3 1 1 2 1-2 4 2 1-1 4 1-4-8 2-2 13 14-1 2 1 1-3 3-6-4-5 1-2-2-1 1-1-2-4 0-1 2-10-6 2 5-3 3-3-1-1 1-4-3-2 2-6-3-1 2-11-2-7-6-3-1-1 1-7-6-3 1-4-3-3 2-4-5-4 0-3-2-3 1-9-9-5-1-5 1-1-2-10 0zM1731 1799l2-3 1 2 11 4-4 1zM1489 1788l3 4-4 4-3-4zM1370 1776l12-3 11 6 4 0 17 5 6 0 7 5 8 3 1-1-4-2 4-2 9 1 9 6 7 2 4 4 7 3 4 5 3 2 1-1 3 3-1 2-1-1-1 6 4 3 6-6 4 0 2-2 4 1 2-2-1-1 1-3 20 7 4-1 2 2 1-3 17 10 2-1 6 1 2-4 7 1 1-2 5 0 8 5 7 7 5 2 9 8 2-1 3 2-1-2 1-2 7 7 16 1 11 8-1 1 1 2-8 1-8-3-1-2-19-1-6-4-1-3-3-2-5 3-3-4-4-1 1 1-2 1-10-6-5 1-9-1 1 2-2 1-4-6-9-6-3-1-5 1-5-3-2 0-1 4-4-5-3 3-6-4-5 2-6-1-3 2-8-3-8 3-6-5-2-10-3-4-4-2-9-1 1 1-1 2-3-3-4 2-5-2-4 4-4-5-2 1-2-1 1-6-6-3-8 0-4-7-10-1-5-3-14-4-7 0-2-2-6 1zM1760 1781l4-1 3 5 6 5-4-4 1-1 5 2 1 5 5 1-3-4 2-2-1 1-7-9 3-2 9 9 1-2 4 4 0-2 3-1 0-5-3-6 1-2 11 13-2-4-6-6 1-1 12 6 4-2 1 1-1 2 2-2 6 3 2-2 8 4 3-1 1 1-1 1 5 4-1 1 1 1 1-2 4 4-2 2 4 2-6 1-2 3-6-5-3 0-2 2-3-1-3 1 1 1-1 5-6-2-3 2-3-4-5 4-4-4-9-3 3 5-2 1-11-7-4 0-6-3-1-2-2 1-4-6 2-1zM1733 1769l3-2 3 2 3 0 11 9-2 1-6-5-3-1-1 1zM1508 1767l1-1 11 1 3 2 5-1 3 1 4 6 10 2-1-2 2-4 7 3 3 5 5 4 3 1-1-1 2-1 9 5 3 0 2-2 7-2 2 1 1-2 2 1 5-2 5 3 2-2 3 0 4 3 14 3 2 3-3 2 2 1 0 3-2 1 5 3 4 0 3 3 3-3 4 1 8 6 1-1 10 4 1 3-1-3 1-2 5 3 2 4 2 0-1-2 1-2 1 1 3-1 6 5-1-1 5-4 3 2 0 4-2 1 1 3-2 2-1-1-7 1 1 3-1 2-5-3-9 1-9-4-3-4-1 1-2-1-1 3-6-3-1 2-4 2-1-2 2-3 0-5-9-1 2 3-1 4-4-1-2-3-3-1-1-2 2-1 1-8-11-11-5 0 1 1-3 3-3-5-4 0 3 5-2 1-5-5-6-2 1 2 3 0 2 2 0 3 2 2 3 1-3 1-1 2-5 0-5-5 1-1 3 1 1-2-5 0-1 3-5-4-3 2-5-6-7-3-2 1-5-5-5 0-5-4-13-3-3-3-8-2-2-2-6-1-3 1zM1419 1761l2-2 4 0 3 2 4 0 4 3 5-3 23 10 1 2 3 1 1-1 3 2 1-2 9 5-8-6 3-3 4 0 11 6-7 4 7 3-1-2 1-1 4 0 3 2 2-1 3 1 7 7 6-1 3 4 3-1 4 3 6 0 6-2 6 3 10 0 7 3 1-1 17 13 2 0 1-3 8 2 3 3-3 2 2 2 10 3 2 2-4 1 6 5 8 4 2-1 2 2-2-2 2-2 5 6 2 0-1-2 1-2 3 3 5 2 3-2 10 6 7-1 9 6 5 0 2 2 6 0 1 1-1 2 6 4 4 1 1-2 9 3-9 3-10 0-4-1-2-4-9-2-17-9-6 0-2 3-6-5-9-1-6-5-5-1-4-4-11-6-3 0-3-3-3 0-5-4-4 0-2-2-4 1-5-1-3-3 1-4-6-6-6-2-5 1-7-1-1 2-4 0-1-4-3-1-5 1-1-1-4 1-8-1-1 1-6-5 1-1-2 1-6-2-5-4-4-1-1 1-2-1-8 1-2-2-1 2 5 4 0 2 5 5-6 6-2-4-12-5-7-6-4-1-6 1-4-4-14-5-2-2 1-1 9 4 12 3-5-2-7-6-12-1-4-5 0-2-5-3zM1789 1759l1-1 8 1 1 6-1 1zM1435 1757l4-2 5 1-1 2zM1781 1756l5-2 12 0 1 1-2 3-12 0zM1759 1752l-4 3-1 5-6-3-3 2-3-5-4-1-2-3 2-1 3 3 8 1-1-2 4-3zM1624 1754l3-2 11 3 0-3-4 0-2-2 10-3 2 1 5-1 5 5 5-1 6 6 1 3 8 6 9 1 4 3 1-2 5 4 4 0-1-3 2-2 12 6-2-3 3-1 6 3 4 4 0 4 2-1 3 1 10 11-1 2 1 1-2 3-2-4 1-2-4-3-4-1-2-3-4-2-3 1-4-3-5-1-1-2-2 1-1 3-2-3-4 0 1 6-4 1-4-3 1-2-2-4-3 0-7-5-8-2-9-6-5 0-3-4-6 2-4-2-6 1-1-2-12-2zM1415 1745l4-1 5 5-1 1zM1724 1743l2-2 5 0 4-2 8 4-2 1 1 1 10 0-2-1 3-1 6 6-1 1-3-2-12 0-13 2-1-1 3-2-1-1 4-2-3 1zM1769 1739l-4 8-15-7 14-2zM1770 1738l1-1 6 1-1 1zM1582 1744l1-1 3 2 6-1-7-5 1-1 4 1 1-2 7 4-2-2 3-1 2 3 2-1 3 2 1-1 3 3 1-1 5 3 2-1 6 5-2 5-10-5-2 2-6-4-3 0-3 2-3-2-2 2-1-1-2 1-1-2-4-1zM1505 1738l5-1 6 6-1 1zM1642 1736l2-2 4 2 4-3 6 0 5 3 1-1 7 5-1 1 6 5 4 7 2-1 4 3 2 0 2-3 9-1 3 1-1-2 3-3 5 0 10 5 1-1 2 2-1 1-5-1 2 3 1-1 4 5 3 1 1-1 2 3-2 2-5 0-1-1 3-2-8-1-4-4-3-1-3 1-4-2-1 3-3-3-6 6-1-2-1 2-1-1-2 1-3-1-8-8 0-2-6-5-11-3-1 1-2-2-6 0-7-3zM1650 1722l2-1 6 5 5 2 8 0-4-4 2-2 3 0 5 3 3 6 7 5 1-1 1 2 7 0 5 4-2 3-9-5-8-1-4-3-1 1-10-1-8-5-3 0zM1786 1723l1-2 3-1 3 1-6 3zM1589 1722l8-2 7 0 6 6 7 4 2 4-1 2-1-1 1 4-2 1-11-5-1-2-4-2 2-1-1-3-4-2 1-1-2 1-1-2zM1794 1735l-1 1-21 1-1-1 10-12-10 10-27 0-6 1-1 4-3-1 0-3-22 0-4 4-2-2-3 0-6-5-4 0-9-7 3-1-4 0-2-2 8-1 8 4 1-1 36 0 1-4 3 2-1 2 1-1 36 0 7-1 0-2 3-1 1 5 5 4zM1521 1720l7-1 6 3-1 1 4 0 3 2 4-1 4 2 3-1 9 5 2-2 4 2 7 7 3-1 2 1 5 6-3 2-2-3-4-2-5 0-9-5-3 1-5-4-4 2-8-4-3 1-4-6-8-2zM1633 1717l4-3 2 2 5 1 2-3 2 2-1 1 1 3-2 1-4-2-2 2zM1509 1714l2-1 10 5-4 4zM1540 1711l1-1 7 1 4 3-8 1zM1524 1712l4-2 4 2-1 1zM1503 1736l-5 1-3-2-1 1-6-3-7-1-4-5-19-8-4 1-18-1-3-2 4-1 1-2 12-3 23 1 6-2 11 0 1 2-3 2 5 2-4 4 1 4-1 1 2-3 2 3 2 0 6 8 0 2zM1503 1710l1-1 15 0 1 2-6 4-2-2-3 0zM1536 1708l-9 2-5 0-5-2 12-3zM1608 1708l2-2 5 1 2-1-2-1 1-1 6-1 8 5 6 7-1 1-4-2-2 1-6-4-2 3-3-4-3 4zM1543 1704l5-2 13-1 6-2 8 1 8 5-1 1 4 0 2 3 3 1-3 1 1 1-1 2 3 3-1 2-2 0 3 1-7 3-1-2 2-1-13-6-2 0 1 2-3 3-3-1-6-7-8-3-4 1zM1590 1697l1-1 6 2 10-1 8 6-4 3-4 0-3-3 1-2-10 0zM1744 1678l1-1 7 1-1 1zM1595 1679l1-2 146 0 1 1-1 1-120 2-1 1-24 0zM670 1612l1 7-3 1-1-4 2-1zM1126 1611l1-1 33 0 1 8-5 1 0 3 5-1 2 1 1 2-3 1 0 5 2 0 1 2 8 1-1 1-18 0-5-2-13 0-1-1-5 1-3-2 1-2 20 1 1-1 0-15-21 0zM1089 1611l3-2 30 0 1 8-5 1 0 3 8 1-1 2-2 0 0 5 2 0 1 2-1 1-14 0-1-1-20-1-1-1 1-2 20 1 0-16-3 1zM1052 1610l7-2 10 0 1 1 15-1 1 8-4 1-1 3 6-1 2 2-3 3 0 4 1 1 1-1 1 2-1 1-35-1-1-1 1-3 20 1 0-15-2-1-8 1zM1050 1608l0 7-5 2 0 2 7 1-2 2 0 5 2 1-1 2-35-1-1-1 1-3 20 1 1-5 5-2 0-2-5-1-1-5-9-1-7 1-5-2 1-1 27 0 1-1zM1013 1607l0 8-5 1 0 2 7 1-2 6 2 2-1 2-3-1-2 1-29-1-1-1 1-2 20-1 0-14-16 0-5-2 1-1 31 0 1-1zM944 1607l1-1 31 0 1 8-5 1 0 3 2-1 5 1-1 2 1 7-1 1-2-1-1 1-30-1-1-1 1-2 10 0 1-1 8 1 0-15-19 0zM908 1607l3-2 30 0 1 8-5 1 0 3 7 1-1 2-1-1 0 5 2 2-1 1-34-1-1-1 1-2 6-1 13 1 1-1 0-13-1-1-19 0zM873 1606l8-2 10 1 15-1 1 8-5 1 0 3 6 1-1 2 1 6-1 1-33-1-1-2 2-2 1 1 17 0 1-5 5-1 0-3-4 1-2-7-19 0zM872 1604l0 7-5 2 0 2 6 1-1 9-32-1-1-1 1-2 14 0 1 1 4-1 0-14-19-1-1-1 1-1 27 0 1-1zM682 1599l1-1 8 1-1 1zM1437 1598l5-1 1 3-5 1zM1546 1594l1-2 17 0 1 1-18 2zM1511 1596l1-4 5-1 23 0 1 1-1 3-9 0-9 2-3-1-7 1zM857 1592l0 11-1 1-3-1-14 1 0 7-7 1 0 2 6 1 1 3-1 6-9 1-10-2-28 1-20-3 1-2 18 1 0-15-18 1-1-1 1-3 32 0 1 10-1 1-1-3-5 1 0 2 6 1 0 6 10 0 1 1 9 0 0-15-17 0-2-2 1-1 39-1 0-3-9 0-3 1-1 3-24 0-1-7-8 1-1 5-14 0-1-5-7 1-2-1 0 4-3 1 0 12-1 1 1 7-1 1-29-1-1-1-4 1-45-1-20-2 3-3 1 1 15 0 0-14-16 0-3-2 1-1 58 1 3-2-7 1-2-1-1 2-5-1-10 1-15-2 9-2 6 1 17-2 71-2 1-1 20 0 1-1 23 0 1-1 14 0zM1443 1591l1-1 27 0 1 7-2 2-6 1-19 0-1 1-1-1 1-2 14 0-14-1zM918 1584l1-1 25 0 1-1 2 1 1-1 24 0 1-1 1 1 20 0 1 1-1 1-12 0 15 0 1-1 2 1 12-2 1 1 34 0 1 1-1 1 3 0 3-2 3 1 39 0 1-1 10 2 30 0 1-1 1 1 16 0 1 1-2 1 6-1 2 2-1 1-33 0-6-2-11 0-1 1-21 0-1 1-12-2-51 0-7-2-13 0-1 2-1-1-30 0-1-1 9-1-27 0-1 1-33 0zM866 1583l1-1 24 0-10 0-1-1 1-1 12 0 1 1-1 1 3-1 45 0 1 1-1 1-39 0-20 2zM1408 1583l-3 2-11 0-1 5-2-1 0-4-10 0-1 1-10 0-1 5-1-5-21 1-2 5-1-5-21 1-2 5-2-4-18 0-4 1-1 5-1-5-23 1-1 5-2-1 0-4-23 1-1 5-2-1 0-4-1 1-19 0-3 1-1 2 1 1-2 2-1-5-16 1-2-5-18 0-1-1 1-1 4 0-24 0-1-1 1-1 19 0 1-1 1 1 12 0 0-14-1-1-107-1-1-1-11 1-1-1-48 0-1-1-29 0-1 1-1-1-29 0-1-1-10 0-1 1-1-1-69-1-1-1 1-2 10 1 22-1 1 1 38 0 1 1 61 0 1 1 19-1 1 1 40 0 1 1 116 1 3-5 19 0-1-5-19 0-2-5-10 0-1 1-21-1-1 1-1-1-34 0-1-1-71 0-1-1-71 0-1-1-7 1-1-1-63 0-1-1-12 0-1 1-9-1-1 1-2-2 1-2 11 0 1 1 72 0 1 1 5-1 1 1 139 1 1 1 23 0 1-1 1 1 48 0 5 1 0-15-14 0-1-1-87 0-1-1-87 0-1-1-27 0-2 1-1-1-57 0-1-1-18 0-1 1-5-1-1 1-5-2 1-2 12 0 1 1 36 0 1-1 1 1 52 0 1 1 204 2 0-15-158-1-1-1-39 0-1 1-1-1-70 0-1-1-8 1-1-1-27 0-1-1 1-2 14 0 1 1 12 0 1-1 1 1 39 0 1-1 1 1 61 0 1 1 16 0 1-1 2 1 38 0 1-1 1 1 116 1 0-14-1-1-53 0 0 8-4 1-1-1-10 0-1-8-48-1-1 9-14 0-1-9-3 1-1-1-42 0 0 6-2 3-9 0-5-2 0-7-46 0-1 8-14 0-1-1 1-7-4-1-36 0-1 1-9-2 1-2 48 1 1-1 0-10 3-4-21 0-1 1-28-1-1-1 1-2 10 0 1 1 14 0 1-1 3 1 24 0 1-1 3 1 9-1 2 1 37 0 1-1 1 1 195 0 1 1 0-15-148 0-1-1-5 1-3-1-37 0-1 1-2-1-37 0-1 1-3-1-36 0-2 1-1-1-25 0-1-1 1-1 7-1 2 1 36 0 1-1 2 1 37 0 1-1 1 1 163 0 1-1 2 1 39 0 1-1 9 1 0-15-9 1-1-1-39 0-1 1-1-1-164 0-1 1-1-1-36 0-2 1-1-1-45 0-1-1 1-1 44 0 1-1 3 1 12 0 1-1 230 0 1-1 9 1 1-10 1 5 15 0 0-5-16 0-2-5-192 1-1 1-1-1-38 0-1 1-1-1-38 0-2 1-1-1-24 0-1-1 1-1 24 0 1-1 2 1 159-1 1-1 1 1 40 0 1-1 2 1 38 0 1-1 1 1 12 0 1-1 15 0 2-4 16 0 1-3 1 3 24 0 1-2 1 2 24 1 1-4 1 4 23 0 1-3 1 3 22 0 1-3 2 3 12 0 1 1 9 0 1-3 1 3 22 0 1-2 1 2 13 0 2 10-1 1-14 0 1 2-1 1-2-1 0-2-21 0-1 3-2-1 0-2-22 0 1 1-1 1-2-2-22 0 0 5 22 0 1-2 2 2 22 0-1-1 1-1 2 2 21 0 2-2 1 3 13 0 2 4 0 6-3 1-1 2-1-2-22 0-1 2-1-2-22 0-1 2-1-2-22 0-1 2-2-2-22 0-1 2-1-2-23 0-1 2-2-2-23 0-1 2-2-2-24 0-1 2-1-3-3 0 0 6 3 0 1-2 2 2 23 0 1-2 2 2 23 0 1-2 2 2 23 0 1-2 1 2 23 0 1-2 1 2 22 0 1-2 2 2 21 0 2-3 1 3 21 0 1-2 1 2 4 2-1 10-14 0-1 2-1-2-22 0-1 2-1-3-22 1-1 2-1-2-23 0-1 2-1-2-23 0-1 2-1-2-24 0 1 2-1 1 1 2 23 0 1-2 1 2 23 0 1-2 2 2 22 0 1-2 1 2 22 0 1-3 1 3 22 0 1-3 1 3 15-1 1 1 0 10-4 1 1 1-1 1-2-2-21 0-1 3 1 3 21-1 1-2 2 2 3 0 1 1 0 10-4 1-1 2-1-3-2 1-19 0-2 4-8 0-1-4-13 0-1 3-2-1 0-2-11 0-1 5-8 0-2-4-1 2-1-2-23 0-1 4-2-4 1 3-1 1-8 1-2-1 0-3-12 0-1 4-2-1 0-3-14 0-1 4-9 0-2-4-19 0-4 1-2 4-1-4-4 0 0 5 17 0 1-2 2 2 22 0 3-3 1 2 23 0 1-2 2 2 16 0 6-1 1-2 2 2 22 0 1-2 2 2 22 0-1-1 1-2 2 2 21 0 1-2 2 2 15 0 2 9-1 2-16 0-1 3-1-3-22 1 1 1-1 1-2-2-22 0 0 6 18 0 4-1 1-2 2 2 21 0 1-3 2 3 1-1 14 0 2 11-5 1 0 5 5 1 1 9-8 2-9 0 0 5 16-1 2 3 0 8-6 1 0 4 6 0 1 7 21 0zM1375 1418l-3 1 1 2-1 1-2-1 0-2-21 0-1 3-1-3-19 0-3-1-1 3-2-3-22 0-1 3-1-3-22 0-1 3-2-4-23 0-1 3-1-3-24 0-1 3-1-3-24 0-1 3-2-4-2 0-1 3-1-1 0-6-47 0-1 1-3-1-38 0-1 1-1-1-38 0-1 1-122 0-1 1-2-1-28 0-1 1-13 0-1-1 1-2 5-1 1 1 118-1 1-1 1 1 37 0 1-1 27 1 1-1 55 0 1-1 1 1 40 0 1-1 7 1 0-15-81 1-1 7-14 0-1-7-12 0-1 1-1-1-33 0-1 8-14 0-1-8-3 1-43 0-1 7-14 0-1-7-74 1-1-2 1-1 23 0 1-1 2 1 49-1 1-14-75 1-1-1 1-2 42 0 1-1 2 1 1-1 33 0 1-1 50 1 12-2 5 1 55 0 3-2 3 0 3 2 5-1 72 0 1-1 5 1 2-7 1 2 0-5-2-1-1-4-117 1-1 1-50 0-1 1-18-1-1 1-61 0-1 1-2-1-41 1-1-2 1-1 41 0 1-1 6 1 1-1 33 0 1-1 1 1 33 0 1-1 69 0 1-1 58 0 1-1 10 1 1-1 31 0 1-1 3 1 2-5 14 1 1-3 1 3 24 1 1-2 2 2 23 1 1-2 1 2 23 1 1-3 1 3 22 1 0-2 2-1 1 3 22 1 1-3 1 3 17 0 1 1 4 0-1-2 2-1 1 3 12 0 1 1 0 10-2 3-2-3-20 0-2 2-1-2-5-1-16 0-2 2-1-2-22-1-1 3-1-3-17 0-1-1-5 0 0 4 1 2 22 0 1-2 1 2 3 1 19 0 2-2 1 2 10 0 1 1 10 0 0-2 2-1 1 3 19 0 1 1 2-3 1 3 2 1 0 9-1 1-12 0 0 5 13 0 1 1 1 10-2 1 0 4 2 1zM1261 992l0 4 23 4-1-5zM1356 989l0 5 21 4 0-5zM1236 987l0 5 23 4 0-5zM1332 985l0 5 22 4 0-5zM1210 983l0 4 23 4 0-4-2-1zM1308 981l0 4 22 4-1-5zM1193 980l0 4 14 3 0-5zM176 999l22 1 10 2 17 0 1 1 15 0 1-1 54 0 1 1 24 0 1 1 37 0 13-2 40 1 23-6 11-1 15-5 11-2 77 0 16 5 33 3 7 5 9 3 59 0 21-3 23 0 1-1 117 0 1 1 59 0 1 5 5 1-1-1 1-1 10 0 1-1 76-4 16-2 19 1-5 0-1-1 1-1 13 0 9 2-8-2 1-1 20 1-6-1 1-1 13 0 29-3 101-6 0-7-59 3-10 2-1-1-19 1-1 1-204 14-1-5-1 1-47 0-1 1-200 1-1-1-17 0-21-5-24-2-16-8-13-3-44 0-1 1-46-1-14 3-26 13-18 3-36-2-15 3-33 0-1 1-47-1-1 1-33 0-1 1zM1366 976l0 4 5 1 0-4zM1284 976l0 5 22 4 0-5zM1341 973l0 2 14 3-1-5-5-1zM1258 971l1 6 22 3-1-5zM1331 969l0 5 7 1 0-5zM1233 967l0 5 23 4 0-5zM1318 966l0 5 3 1 0-5zM921 965l0 2 7 2 0-4-1 1zM1364 963l7 2-2-3zM1297 962l0 5 8 2 0-5zM1207 962l0 5 23 4 0-5zM1197 960l0 5 7 2 0-5zM1280 959l0 5 7 1 0-4zM1256 957l0 3 4-1 2 2 4 0-1-5zM1245 953l1 5 7 1 0-5zM1117 950l0 3 6 1 0-3zM1227 949l0 5 8 1 0-4zM1209 946l0 5 6 1 0-5zM1206 946l-5 1 0 7 1-4 4 0zM1196 944l0 4 3 1 0-5zM1196 930l6 3 4-1 1 5 1-5 2 2 8 2 8-1 2 2 1-2 1 3 4 0 3 2 0 5 5-2 0-3 2-1 1 2 9 1 1 6 2-1 3 1 2-4 5 0 5 3 0 4 6 0 1-5-1-1-6 1-1-2-16-2-2-5-20-4-2 2-2-3-20-3-6-4-2 0zM1245 938l-1 1-8-1 7-2zM1218 935l2-2 7 1-7 2zM1207 911l1 6 21 4 0-5zM1233 868l0 5 7 1 0-5zM1071 858l-31 3-6 4 0 14 7-5 20-1 2-2 1 1 10 0-4-1zM1078 871l19-1 10-2 2 1 7-1 1-2 1 1 6-1 1 1 11 0 1-1 1 1 11 0 3-1 0-9-20-1-1 2-2-2-12 0-1-2-27 2-3 1-1 13zM1167 841l2 3 0 7 6-1 13 2 13 0 1-1 2 1 1-2 3 0 6 2 0-4 2-1 1 5 6 2 0-5-18-4-1-2-2 1-3-2zM1076 841l-14 2-2-1-5 2-2-1-12 1-7 5 1 3-1 11 6-5 31-3 0-9zM1082 840l4 5 0 9 27-2 4-2 11 0 1-1 23 2 0-8 2-3-2 0-1 2-4-2-9 1-1-1-19 0-2-2zM1216 815l1 5 21 5 0-5zM1168 758l1 11 1-2 9 2 19 0 1-1 3 1 1-2 9 2 1-2 1 3 7 2-1-6-6-1-1 2-1-3-7-1-4-3-1 1-4-2zM1087 757l1 14 25-2 5-2 9-1 24 2 0-11-3 1-2-1-8 1-4-2-8 1-6-1-1 1-3-3-10 2zM1168 676l0 9 2 1 9-1 2 2 19 0 1-2 8 2 2-2 1 3 6 2 0-6-7-2 1 2-2 1-1-3-8-2-2-3-6 1-3-2-9 1-1-1zM1090 675l0 13 24-2 11-3 6 2 13 0 1-1 5 1 0-10-6 1-1-2-4 1-1-1-18 0-3-2zM1210 650l1 5 22 6 0-4zM1168 645l1 7 14 0 1 1 18-1 6 2 0-5-6-2zM141 678l45 1 27 5 25 2 32 7 40 1 13 2 55-1 16 2 43 0 1-1 108 1 1-1 27 0 1-1 85 0 1 1 27 0 1 1 37 0 1-1 29 0 1-1 64 0 1 1 25 0 1 1 76 0 1-1 22 0 1-1 28 0 21 3 15 0 17-3 3 1 0 8-2 4-8 0-17-3-30 3-41 0-1-1-21 0-1-1-64 0-1 1-27 0-1 1-333-1-1 1-24 0-24 3-56 0-1-1-31 0-14-2-27 0-15 2-15 0-1-1-16 0-31-3-28 0-20-3-14 0-5-1-5-5-13-2 1 2 14 8 24 0 23 3 30 0 1 1 17 0 18 2 69-1 13 2 36 0 1 1 34 0 1 1 59-1 1-1 62 0 1-1 85 0 1 1 31 0 1 1 40 0 1-1 31 0 1-1 62 0 1 1 28 0 1 1 81 0 1-1 51-1 25 3 15 0 20-3 6 1 0 11-1 1-15 0-8-2-26 0-13 2-48 0-1-1-22 0-1-1-59 0-1 1-30 0-1 1-94 0-1-1-229 1-17 2-95 1-1 1-27 0-1-1-22 0-19-2-57 0-1 1-50 1 112-1 30 3 62 0 1 1 52 0 1 1 26-1 13-2 34 0 1-1 84 0 1 1 34 0 1 1 40 0 1-1 39 0 1-1 57 0 1 1 34 0 1 1 86 0 1-1 49-1 30 3 15 0 10-2 21 0 1 1 0 10-1 1-21 0-9-2-24 0-14 2-132-2-1 1-34 0-1 1-108 0-1-1-185 1-15 2-175 1-1 1-114 0-18-2-21 0 16 0 1 1 31 1 1 1 184 0 1 1 38 0 1 1 61-1 9-2 19 0 1-1 60 0 1 1 40 0 1 1 112-1 1-1 67 1 1 1 162-1 13 2 16 0 11-2 26 0 1 7-3 5-26 0-10-2-22 0-14 2-60 0-1-1-33 0-1-1-37 0-1 1-89 1-1 1-10 0-1-1-33 1-1-1-26 0-1-1-66 0-1 1-66 1-12 2-85 0-1-1-173 1-1-1-45 0-1-1-64 1 60 0 1 1 98 1 1 1 98 1 1 1 8-1 110 0 13-2 59 0 1 1 360-1 13 2 17 0 12-2 30 0 2 2 0 8-5 2-30 0-11-2-20 0-15 2-67 0-1-1-49 0-2-1-1 1-57 0-1 1-193-1-1 1-22 0-21 3-74 0-1-1-43 1-1-1-41 0-1-1-217 1 131 1 1 1 95 1 1 1 60 0 1-1 103 1 1-1 75 0 1-1 142 0 1 1 179-1 15 2 57-2 10 2-1 10-17 2-17 0-16-3-34 0-1 1-182-1-1 1-66 0-1 1-22 0-1 1-92-3-1 1-51 2-1 1-109 0-1-1-39-1-1-1-225 2 129 1 1 1 110 0 18 2 86 0 1 1 52 0 1-1 66-1 1-1 44 1 1 1 20-1 1-1 69 0 1 1 185-1 27 3 59-1 7 2-2 7-15 3-29 0-12-2-64 1-1-1-54 0-1-1-100 0-1 1-32 0-14 2-62 0-16-2-40 0-1 1-43-1-1 1-58 1-1 1-57 0-1-1-21 0-18-2-241 2 135 1 1 1 121 0 14 2 72 0 1-1 93 1 15-2 46 0 11 2 60 0 12-2 7 1 184-1 29 3 35 0 1-1 46 1 1 8-10 2-20 1-1-1-21 0-13-2-74 1-1 1-51-1-1-1-94 0-21 3-52 0-1-1-48 0-1-1-147 0-1 1-26 0-1 1-101-1-1-1-201 2 123 1 1 1 148 0 1 1 245-1 1 1 44 1 1 1 23 0 8-2 183-1 20 2 60-1 11 2 16 0 1 1-1 8-281-1-15 3-87 0-1-1-50 0-1-1-411 2 11 0 1 1 137 0 1 1 135 0 1 1 162-1 21 3 49 0 1 1 36 0 5-2 9-1 161-1 1 1 19 0 1 1 25 0 17-2 27 0 20 4 6 0 1 1-1 7-1 1-6-1-39 1-1-1-21 0-1-1-36 0-1 1-61 1-1-1-104-1-15 3-43-1-1 1-38 0-1 1-38-1-1-1-60 0-1-1-358 2 2 1 242 1 1 1 162-1 1 1 18 0 15 2 55 0 1 1 51 0 6-2 11 0 1-1 135-1 1 1 22 0 1 1 27 0 19-2 22 0 23 4 11 0 1 7-1 1-14-1-1 1-20 0-1 1-19 0-1-1-19 0-1-1-34 0-1 1-27 0-1 1-122-2-17 3-35-1-1 1-46 0-1 1-61-1-1-1-67 1-16-2-309 2 0 1 127 0 1 1 188 1 1 1 19 0 16-2 33 0 1 1 38 1 17 2 42 0 1-1 53 1 7-2 14 0 1-1 63 0 1-1 54 0 1 1 25 0 1 1 73-2 15 2 22 0 1 1-1 8-23 0-18 2-22 0-1-1-19 0-1-1-29 0-1 1-28 0-1 1-121-1-14 2-13 0-18-4-25 0-45 5-25 0-18-2-81 1-1-1-20 0-1-1-320 2-3 1 131 0 1 1 208 1 1 1 25 0 15-2 34 0 11 2 29 1 1 1 17 0 23-4 21 0 1 1 23 1 13 3 30-3 114-2 1 1 23 0 1 1-1 5 2 3 1 0-3-5 13-4 2 3 1-2 64-2 19 2 27 0 1 4-2 6-25-1-16 2-71-2-3 2-6-1-25 0-1 1-95-1-1 1-55 1-13-4-18-3-22 0-39 8-40-1-1-1-85 1-1-1-27 0-1-1-87 0-1 1-71 0-1 1-145 0-1 1 126 0 1 1 201 1 1 1 74-2 1 1 61 3 20-6 31-1 13 5 13 3 40-1 1-1 34-1 1-1 106 0 4 2-5 9-20 0-1 1-100-1-1 1-64 1-9-2-15-10-12 0-18 3-17 8-16 2-33-1-1-1-135 1-1-1-33 0-1-1-238 3 173 1 1 1 46 1 16 2 70 0 18-3 12 0 8 2 59-2 23 3 31 0 20-6 8-1 5 1 10 5 15 2 15 0 9-2 28 0 18-2 115 0 14 2-1 9-23 0-1 1-118-1-1 1-66 1-12-2-8-6-11 0-29 7-24 1-1 1-13 0-1-1-119 1-1-1-28 0-1-1-57 1-1 1-33-1-1-1-165 2 150 1 25 4 44 0 1-1 90 1 10-2 20 0 12 2 85 0 15-4 12 0 13 5 25 0 14-2 58-1 1-1 124 0 1 1 14 0 2 6-1 4-32 0-1 1-158-1-1 1-20 0-1 1-25 0-26-6-32 5-35-1-1 1-20 0-20 2-49 0-1-1-20-1-18-4-54 2-24 4-16 0-1-1-173 1 137 1 1 1 26 1 9 2 22 0 18-4 25 0 1 1 21 1 8 2 86 0 27-3 47 1 14-2 16 0 16 5 25 0 11-2 55-1 1-1 136 0 1 1 16 0 1 1-1 9-28 0-1 1-177-1-16 2-24 0-24-8-28 0-1 1-51 0-8 2-26 0-27 3-16 0-9 2-20 0-9-3-17-1-7-2-16 0-37 7-19 0-1-1-168 1 124 1 16 2 17 0 9 2 26 0 19-3 16 0 14 3 48 0 16-4 25-3 48 0 17-2 39 0 13 4 12 1 13 5 24 0 25-3 50 0 1-1 158 1 1 5-4 1-1 4-28 0-1 1-164-1-1 1-22 0-1 1-41 0-7-1-11-5-10-2-15-7-20-1-37 4-45-1-14 2-24 8-14 3-34 0-18-5-12 0-38 6-28 0-1-1-150 1 75 1 12 2 58 0 18 2 37 0 11-2 19 0 8 2 39 0 10-2 13-6 22-6 55 1 17-2 19 0 11 2 28 11 31 3 33 0 12-2 49-1 1-1 125 0 1 1 32 0 1 7 3-2 42-2 8-2 2 1 20-2 7 1 10-3 5 2 6-2 9 1 6-2 8 1 6-2 8 1 6-2 9 1 6-2 8 1 4-2 10 1 6-2 7 1 8-2 42-2 9-2 5 1 30-3 7 1-1-1 3-2 1 2 4-1 7 1 3-2 0-13-1-1-38 3-1-1 4-3 1 1 13-1 0-14-8 0-6 2-3-3 3-2 1 1 13-1 1-6 6 1 6 6 0 3-4 1-1 5-6-1 0 3 10 1 1 3-4 1 12-1 0-14-8-1 1-2 7-1 0-6-5 1-1-1 1-2 4 0-2-2-5-2-4 1-3-3 4-3 2 1 11-5 4 1 1-4 1 1-1 11 0-3 4-2 0-10-3-1 0-4 3-1 1-2 9 2 2-2 2 3 22 4 1-2 2 3 8 1 1 1-1 10-21-4 0 5 21 4 1 3 1-7 95 0 7 1 1 2-4 8-10 1-84 0-4-1 0 5 97 0 1 1 0 10-1 1-63 0-1-2-7-1 8 4 0 5 6-1 1-5 2 2 5 1 2-2 2 3 0 5 5 0 1-6 1 2 7 1 2 2 1 3-1 1 6 0 1-5 8 2 2 2 0 4 5 0-1-1 3-3 4 1-1-2-10 0-1-2-9-2-7 1-1-2 1-1 30 1 2 4-1 2 1 2-1-12 2-1 1-3 2 1 0 2 13 0 2-3 2 4-3 15 6 0 4 3 0 10-1 1-2-1 0 5 2 0 1 5 4 2 0 4-1 1-6-1 0 4 7 2 0 4-2 1 8-3 46-3 39-6 71 1 1 1 18-4 11 0 15 5 22 1 52-8 140 0 17 5 22 10 14 0 10-2 27 0 1-1 4 1 104-1 1 1 19 0 1 1 24 0 12-2 35 0 1-1 161-1-198-1-1 1-22 1-1-1-18 0-16-2-85 0-1 1-38-1-17 2-17 0-9-3-21-11-19-5-35-1-1-1-30 1-10 2-26-1-18 3-20 1-20 3-17 0-1 1-12-1-9-3-21-3-23 0-16 2-15 0-21 3-28 1-26 6-29 3-14 0-1 1-17 0-1-7 1-1 47 0 42-7 28-1 20-4 26-1 1-1 36 1 13 2 9 3 17 1 15-2 28 0 25-4 26 0 21-3 53 1 46 14 80-1 1-1 73 0 1 1 23 0 1 1 27 0 1-1 46 0 1-1 55-1 1-1 136-1-61 0-5-1-1 1-188 1-1-1-42 0-1-1-29 0-1-1-20 0-20 2-12 0-1-1-59 1-21-6-15-9-15-3-17 0-1 1-44-1-1 1-29 1-24 7-23 0-10-2-9 0-14 3-9-1-18-5-10-1-14 1-13-2-16 0-19 2-20 7-16 2-20 0-31 4-53 0-1-1 1-9 68 1 1-1 21 0 1-1 22 0 20-6 22-1 1-1 21 0 1 1 35-1 23 4 29 0 10 2 16 0 19-6 34-2 1-1 26 0 1 1 66-1 3 1 4 6 17 5 103 0 1-1 84 1 1-1 60 0 1-1 50 0 1-1 76 0-189-1-9-1-5-7-4-1-14 2-19 6-106-1-11-3-3-3 0-3-4-4-14-7-25 0-15 6-51 0-33 4-34-2-20 7-43 1-29-6-18 0-7 2-37 0-1 1-26 1-18 5-28 1-1 1-43-1-1-1-41 0-1-1 1-6 2-3 114 1 12-2 57-1 16-3 20 1 18 3 24 0 17-4 19 0 14-2 20 2 27 0 31-4 32 0 8-1 9-4 72 1 12 3 4 3 12 1 10 3 26-1 11 3 6 0 16-5 25 2 14-2 24 0 8-2 8 0 11 5 13 2 121 0-1-1-76 0-1-1-31 1-22-5-12-7-14 0-7 2-17 0-1 1-23 0-6-2-15-1-11 3-17 0-21-3-16-8-10-3-28 0-1 1-64-1-39 10-30 4-21 0-24-3-17 0-19 3-20 1-18 4-23 0-28-4-14 0-8 2-17 0-18 2-27 0-14 2-27 0-1-1-71-2-1-1 1-9 4 1 80 0 1 1 65 1 20-3 16 0 13 2 61 0 1-1 19 0 13-3 19-2 53 3 1-1 23-1 7-2 9-5 21-3 23 0 1 1 88-1 17 7 14 3 25 0 15-2 25 1 21-6 17 0 8-2 7 0 15 6 23 6 33 0 1-1 27 1 30-5 19 1-14-2-14 0-7 3-12 2-14-2-43 1-8-2-5-4 2-7-3-2-12 1-9-4-19 0-5-2-12 0-1-1-20 0-11 8-12 4-22 3-21 0-12-3-18-10-16-3-36 0-1 1-68-1-23 3-20 8-24 4-14 0-10-3-12-1-42 8-38 1-1 1-48 0-21-3-32 1-1 1-39 0-1 1-98-3-3-9 1-1 3 1 74 0 1 1 35 0 1 1 43 0 1-1 25 0 1-1 41 1 3-1 1 1 42 1 26-3 20-6 21 0 9 2 16 0 15-2 24-6 33-1 1-1 2 1 98-1 15 3 20 10 21 1 18-2 9-3 15-9 43 0 7-2 8 1 7-1 82 0 7 3 6 0 10-2 23 0 16-2 39 0 9 3 10 7 19 3-14-3-15-9-8-2-85 0-8-2-144-1-5-2-8 0-7 3-7 6-11 4-15-2-21 2-15-10-9-3-44-1-10 2-13 0-7-2-30 0-10 2-15 0-25 3-18 5-13 2-55 1-18 6-7 1-222 1-1-1-34 0-1-1-32 0-1-1-6 1-105 0-1-1 1-10 12 0 1-1 81 1 8 1 3 3-2-4 4-5 7 0 4 5-1 3 1-2 93 0 16 2 24 0 1-1 22 0 1-1 125 1 22-4 59-2 48-6 23-1 24-3 10 0 12 2 15 0 14-2 67 0 16 8 9 2 8 0 8-3 10-7 12-1 10 3 18 0 1-1 1 1 20 0 20-3 20 0 16 2 25-3 12 0 9-2 70-1-60-1-16 2-48 2-10-2-40 0-12-3-24 1-16-3-15 0-8 2-7 0-11-3-26 3-20 0-26-3-60 0-40 6-15 1-14 3-17 1-21 4-48 2-28 3-83 0-1 1-56-1-1-1-95 1-1-1-47-1-1-1-9 2-69 1-1-1-34 0-1-1 1-10 49 0 1-1 15 0 1 1 70 0 1-1 124 1 1-1 19 0 1 1 55 0 1 1 22 0 1 1 42 0 1-1 24-1 16-3 63-1 28-3 19-4 12 0 22-3 51 0 30 5 18 0 18-2 12-3 16 0 1-1 17 1 9 2 34-3 21 3 33 1 1-1 12 0 13-3 79-1 1-1 41-2-129 1-16 2-12-3-22-1-11-3-78 0-13 2-11 4-11 2-20 0-19-7-7-1-74-1-1 1-34 1-14 7-12 0-24 3-35 0-29 7-20 1-1 1-38-1-1-1-105 0-1-1-22 0-1-1-42 1-1 1-96-2-20 2-70 1-6-2-1-8 2-2 16 0 1-1 109 1 1-1 22 0 1-1 34 0 1 1 25 0 1 1 50-2 1 1 50 0 1 1 82 2 1-1 26-1 16-3 38-1 30-5 15-1 7-2 30-1 1-1 25 0 1 1 32-1 11 2 17 0 17 3 14 6 16 0 29-8 21-3 87-1 1 1 10 0 15 4 16 0 10-2 10 0 44-5 20 0 1-1 54 1 1 1 7-1-38-2-12-2-26 0-53 7-26 1-5-2-7-6-11-2-47-1-1 1-36 1-10-2-12 0-28 10-14 3-8 0-28-8-23-4-99-1-22 7-25 5-25 3-23 0-35 5-52 0-17-2-81 1-1-1-24 0-1-1-25 0-1 1-23 0-1 1-27 0-1-1-25 0-1-1-125 2-1-10 18-2 101 1 1-1 20 0 1-1 38 0 1 1 22 0 1 1 38-1 1-1 37 0 11 2 25 0 18 2 90-1 1-1 44-1 1-1 24-1 24-5 19-6 38 0 1 1 53-1 1 1 10 0 35 10 16 2 12-1 8-3 9-7 10-2 13 0 9 2 22 0 1-1 20 0 1-1 58 0 20 2 10 5 14 0 33-5 22-5 84-1 17 6 9 1-4 0-20-8-45-1-1-1-44 0-14 3-14 0-19 3-9 0-24-5-52-2-14-2-12 0-20 3-20 0-12-3-19 0-15 2-13 5-30 0-28-7-30 0-21 3-20 0-21-3-20 0-9 2-12 9-14 5-18 2-64 2-1 1-68-1-14-2-74 1-1-1-24 0-1-1-29 0-1 1-23 0-1 1-87-2-1 1-63 1-1 1-11 0-5-2 0-10 1-1 59 0 20 2 39 0 18-2 72 1 1-1 19 0 1-1 47 0 1 1 24 0 1 1 19 0 1 1 19 0 1 1 130-1 8-2 17-10 8-2 37 0 1 1 21 1 17-3 50 0 11 2 14 5 22 0 20-5 17-2 25 0 22 3 30-4 17 0 15 3 73 1 56-6 17 0 9 2 8 0 12-3 19-1-17 0-8 2-16 0-1-1-79 1-1 1-23 1-1-1-11 0-13-3-16-1-14-3-70 2-28-3-23 0-11 2-12 5-12 0-10-5-9-2-10 0-19 3-22 0-9-2-26 0-10 2-16 0-13-2-32 0-8 2-8 9-11 5-23 3-72 1-1-1-34 0-21-3-50 1-1 1-72-1-1 1-19 0-1 1-40 0-1-1-24 0-1-1-37 0-1 1-60 0-1-1-1-9 1-3 55 1 28 3 75-1 1 1 23 0 1 1 33-1 23-3 77 0 10 2 111 0 20-3 6-6 6-3 31-3 71-1 21 3 29 0 16-3 10 0 8 2 64-1 13 2 26 0 1-1 35-1 14-2 16 0 1 1 80-1 1 1 32 2 1-1 26 0 7-2 32-1-31 0-7 2-15 0-1-1-21 0-21-5-46 0-1-1-43 0-1-1-15 0-22 4-44 0-1-1-18 0-25-3-10 1-37-1-21 5-25 0-30-4-30 0-1 1-27 0-1 1-27 1-25 4-25 9-31 1-17 2-24-1-9-2-6 0-7 2-12 0-8-2-15 0-1-1-40 1-18 2-25 0-10-2-30 0-16 2-47 0-16-2-95 1-7-2 0-10 1-1 41 0 1 1 18 0 20 2 51-1 1 1 37 1 1 1 29-1 1-1 23 0 1 1 59-1 12-2 20 0 10 2 31 0 1-1 68 1 58-10 31-2 1-1 15 0 1-1 17 0 1-1 33 0 25 4 13 0 23-4 26 0 1 1 19 0 31 3 21 0 15-2 36-1 25-3 105 0 12-2 53 0-44-1-1 1-36 2-15-2-71-3-33 5-18 0-1-1-54 1-1-1-18 0-31-3-23 0-13 4-15 1-8-1-16-5-18 0-21 4-38 1-19 3-35 2-46 7-25 0-19-3-31 2-1 1-21 0-19-2-52 1-1 1-36 0-1-1-80 1-31-3-95 1-2-2 1-10 43 0 20 2 60-2 38 5 41-1 18-2 112 1 14-4 14 0 6 2 18 2 33 0 10-2 62-2 29-4 29 0 32-7 7 0 24 5 21-3 15 0 17 3 46 1 1 1 75-1 15-4 70 1 19 2 42 0 1-1 15 0 26-3-26 3-57 0-19-2-39 0-13-2-76 1-13 2-26 0-1-1-38 0-23-5-22 0-7 2-9 0-10-4-11 0-37 10-27 0-23 3-42 0-1-1-68 1-19-4-14 0-24 6-36 0-1-1-24 0-1-1-77 2-16-2-47 1-1-1-27 0-17-2-19 0-19 2-43 0-2-11 1-1 39 0 19 2 21 0 15-2 38 0 25 5 29-1 1-1 50 0 1 1 100-1 15-2 21 0 15 2 124-1 29-4 15-5 14-1 20-4 9 0 10 2 22 0 31 7 24 1 1 1 38 0 1-1 19 0 17-2 83 3 1-1 38-1 17-3 36 0 25-8 37 2-14-1-13-3-18-1-8 1-8 7-9 2-29-1-26 4-22 0-1 1-46 0-1-1-40-2-1-1-44 2-1 1-27 0-60-10-41 0-13 3-21 1-20 6-20 3-43 0-1-1-20 0-1-1-75 0-1-1-27 0-15 2-61 0-1-1-70 1-1-1-42 0-1-1-66 0-15-2-24 0-17 2-36 0-1-1 0-10 1-1 34 0 17 2 20 0 14-2 34 0 28 5 28-1 1-1 43 0 1 1 228-1 1-1 33 0 1-1 40 1 1-1 17 0 22-4 14 0 11-2 65-1 15 2 22 6 44 0 1-1 85 1 27-3 10-3 14-7 14-2 30 1 1 1 64 0 24 3 11-2 14-5-7 1-14 5-15 0-15-3-45 0-1-1-32-1-12-2-26 0-12 3-20 9-20 3-22 0-23-3-71 3-9-1-24-7-10 1-30-1-11 2-19 0-9 2-24 2-7 2-57 0-1-1-38 1-1-1-60 0-1-1-89 1-1-1-28 0-1-1-101 2-19-2-69 0-14-2-71 2-2-4 1-8 29 0 17 2 52-2 1 1 27 1 9 2 27 0 1-1 85 1 15-3 50 1 1 1 108 0 1-1 33 0 1-1 116 0 19-3 42-2 14 3 15 0 19 3 121 0 1-1 24-1 29-7 21 0 15 2 26 0 20 2 43 0 1 1 17-1 12-3-14 3-48 0-19-2-39-1-23-3-18 0-27 6-18 0-17 2-43 0-1-1-58 1-1-1-37-1-13-3-19 0-49 6-9-1-5 1-130-1-1-1-18 0-19-2-56 0-1 1-118-1-1 1-48 1-18-2-57 1-26-3-25 0-15 2-21 0-1-1 0-10 1-1 24 0 15 2 57-2 22 4 32 0 1-1 78 1 1-1 31-1 8-2 23 0 1-1 9 0 22 4 74 0 1-1 37 0 1-1 152 0 17-2 34 0 16 3 13 0 11-2 76 0 1-1 16 0 19 3 29 0 23-3 29 1 1 1 92 0 1-1 27-1-99 1-1-1-27 0-15-2-22 1-1 1-32 0-22-3-17 0-1 1-71-1-17 3-77-1-1 1-29 0-1 1-8-1-54 1-1-1-134-1-1-1-22 0-16-2-14-7-5-1-32 3-10-2-13-5-8 0-5 2-12 1-19 5-19 1-7 2-19 1-10 2-82-1-12-2-30 0-15 2-14 0-1-1 0-10 1-1 51 2 10-2 20-1 1 1 14 0 23 4 18 0 62-6 18-5 4 1 18-1 12-4 11 0 5 3 16 0 1-1 22 1 13 3 6 0 12 6 8 2 72-1 1-1 122 0 1-1 100 2 1-1 30 0 11-2 96 0 17 3 174-2-68 0-1-1-68 0-1-1-33 1-23-3-97 0-13 2-27 0-1 1-76 0-1-1-168 1-1-1-24 0-18-2-11-4-16-9-12-1-19-5-14 0-1 1-69-1-20 4-24 12-18 4-20 0-11-2-54 1-11-2-25 0-13 2-12 0-2-6 1-5 24 1 1 1 51-2 22 3 28 0 35-4 20-10 16-3 94 1 17-2 1 1 31 2 14 9 9 2 51 0 1 1 201 0 1-1 63 0 1-1 104 0 10 2 41 0 1-1 129-1-159-1-13-2-164 0-1 1-34 1-1 1-163 0-1-1-62-2-5-2-11-11-16-4-30-1-13 2-23 0-1 1-52 0-1-1-19 0-31-3-33 0-3 1-1 2 6 8-4 5-5 2-24 0-13 2-33 0-21-3-26 1-1 1-9-1 0-10 1-1 23 3 43-1 15 2 19 0 8-4 0-7 4-4 7-2 36 1 1 1 12 0 26 3 17 0 1 1 17 0 1 1 29 0 41-4 13-4 44-1 10 2 22 12 8 2 169 0 1 1 17 0 1-1 77-1 1-1 163 0 1 1 163-1-11 0-1-1-23 0-1 1-103-1-1-1-24 0-1-1-175 0-1 1-42 0-1 1-25 0-1 1-3-1-165 1-12-2-8-6-10-3-13-7-14-3-44 1-21 6-27 4-34 0-9-2-32-1-27-5-26-2-9-2-16 0-16 5-10 5-10 8-6 2-24 0-16-3-17 0-1 1-11 0-1-1 1-8 16 2 23 0 1-1 20-1 20-5 11-8 9-2 17 0 60 10 38 1 12 3 17 2 26-2 43-11 34-2 9-2 16 0 13 8 32 7 91 0 1 1 102-1 1 1 18 0 23-3 128 0 1-1 29 0 1 1 25 0 1 1 59-1-51 0-1-1-58-1-1-1-146 0-13 2-47-1-1 1-142 1-1-1-12 0-11-3-8-7-24-10-21 0-43 8-39 4-23 7-19 0-25-5-19 0-1 1-15-1-24-5-19-6-33-4-32 0-11 4-4 9-8 5-45 1-1-7-1 6-7-2 0 5 8 3-1 10-19-5-1 2-1-3-19-5-3-3-4 1-3-2-6 1-10-2-6 1-1-1-10 0-1 1-5-2-7 0-2 2-2-2-11 0-1-1-8 1-5-3-18 3-34 3-5 2-1-1-11 1-10 10-2-1 11-11 3-1 67-7 2-2 4 0 1-2 2 2 9 1 4-1 1 1 14 0 1-1 10 1-1-7-18 0-4-2-13 0-1-1-3 1-2-2-4 1-2-3-4 0-3 2-5-1-9 1-3 2-5-1-9 1-3 2-5-1-8 1-4 2-5-1-4 2-1-1-2 2-2-1 1-1-12 11-1-1-1 1-18-1-19 3-23 0-1-1-17 0-19-2-31 0-1 1-22 0-1 1-21 0-1 1-53 0-1-1-20 0-1-1-42 0-1 1-22 0-1 1-164-1-1 1-72 0-1 1-17 0-16 2-58-2-17 2-82 0-1 1-16-1-11-3 8 3 15 2 14 0 1-1 75 1 1-1 19 0 1-1 22 0 1 1 295-1 1 1 20 0 1 1 34 0 1-1 23 0 1-1 63 0 1 1 62 2 1-1 24 0 19-2 31 0 17 3 13 0 7-2 1 1-1 10-10-2-14 0-20 3-29 0-1-1-41-1-1-1-47 1-1 1-23 0-1 1-62 0-1-1-22 0-1-1-37 0-1 1-24 0-1 1-171-1-1 1-41 0-1 1-33 0-1 1-145 1-29-3-32-8-16-1 19 2 33 9 28 3 81 0 1-1 39 1 1-1 25 0 1-1 60 0 1 1 173-1 1 1 23 0 1 1 35 0 1-1 26 0 1-1 64 0 1 1 64 2 1-1 30 0 1-1 19 0 1-1 30 0 19 3 13 0 13-2 1 1 0 10-1 1-17-3-11 0-22 3-35 0-20-2-68 0-1 1-25 0-1 1-72 0-1-1-54-1-1 1-29 0-1 1-167-1-1 1-45 0-28 3-29 0-1 1-25-1-1-1-51 1-15-2-35-1-17-3-17-5-30-4-24-1-1-1zM1096 957l0 3-3 3-13 0-1 1-9-1 4-2 13 0-1-3 2-3 4 0zM929 952l-1 10 0-4 2-1 1 1 0 14-3 1-1 2-23 1-1-1 5-2 8-1 5 1-2-1 0-13-2 1-7-1-6 1-1 9-2-1-1-5-1 1 0 10-1 1 2 1-4 2-11-2 7-2 0-13-6 0-1-2 7-1 1-6 4 0 2 3 4-1 1 3 8 0 5-2 2 1 1-6zM954 949l2 4 2 1 0 7-3 3-7-1 0 2 7 1 2-4 1 8-3 1 1 1-1 1-13 0-7 2-4-2 5-2 13 0-3-1 1-10-1-3-14 1-1-2 15-2 2-6zM982 947l1 7 3 1 0 8-3 1-3-3-4 0 0 2 6 1 1 6-8 2-3-1-13 1-1-1 5-2 13 0-2-1 0-13-15 1-1-2 16-2 1-6zM1038 943l1 1 0 11 3 2-2 2-4-2-4 0 0 2 6 1 1 6-26 3-1-1 7-3 13 0-3-1 1-1 0-11-1-1-14 1-1-2 6-2 9 0 2-6zM1066 941l1 1 0 12 2-1 1 3-3 1-2-2-5 0 0 2 6 1 1 6-12 2-2-1-10 1-1-1 5-2 12 0-1-1 0-14-15 2-1-2 5-2 11 0 1-6zM1095 940l0 12-1 1-5 0-2-2-1-5-2 1-13 0-1-1 4-2 12 0 2-6 4 0zM1092 937l6-1 1 2-5 1zM894 944l1-3 9-1 6-4 3 0 1-2 2 1 0 4 8-2 56 0 1 1 40-1 1 1-1 4-7 1 0 4-3 1 0 6 2-1 1 1-3 3-1 3-6-1 0 2 7 2-1 4 1 1-15 2-10-1 2-2 2 1 6-3 1 2 5-2 0-11-1-1-3 0-2 2-9-1-1-3 9-2 5 1 2-1 1-5 7 1-18-1-6 1-1 3-7-2-20 1-1 2-7-1-22 1-14-2-2 4-5 0-3-5-2-1-4 1zM1354 934l1-1 19 0 2 6 0 6-1 1-1-1-20 1-1-1zM1156 935l0 5-1 1-2-1 0 8-1 1-6-1 0 3 6 1 1-3 3 1 0 5-2 2-5 2-11 0-1 1-10-1 3-2 13 0 1-1 0-14-16 1-1-1 1-2 16-1 1-6zM1126 933l1 6-3 1 0 8 3 1 0 6-3 1 0 2-3 3-21 1-1-1 3-2 13-1 0-14-15 1-1-2 1-1 13 0 2-1 1-6 7 2 0-1-7-1-1-1 1-1 6-1zM915 923l14-2 56 0 1 1 35-1 1 10-1 1-27-1-1 1-19 0-1 1-56-1zM1356 926l2-4 4-2 7 1 3 3 1 4-1 1-15 0zM916 932l-4 1-11-6-7 1-1-2 6-2 2 1 12-5 3 5zM1179 922l-1 2-26 1-5-2-31 0-1-2-8 0-36 4-2-1-1 1-25 1-5 1-14 9-2-1 5-5 1 1 10-7 77-6 1-2 9 1 10-1 1 1 15 0 2-1 1 2 1-1 22 1zM1203 908l1 1-1 7-1-1zM897 910l12-3 4 8-2 1-7-5zM910 907l1-1 22 0 1-1 57 0 1 1 28 0 2-1 1 10-1 1-27-1-19 2-61-1zM1202 909l-5 1-3-3-6-2-10-1 2-2 14-2 5-3 2 2zM1178 897l0 10-1 1-3-1-23 1-6-2-9 1-12-1-1 1-6-1-2-2-17 2-24 1-5 2-8-1-1 1-21 1-15 10-1-1 3-4 2 0 12-8 23-1 5-2 8 1 13-2 24-1 3-2 7-1 1 1 8-1 8 2 17 0 1-1 16 2 2-2 0-3 1-1zM1182 887l2-2 11-1 4 8-1 1-7-5zM1198 887l7-4 22 5 2-2 2 3 20 4 1 10-2 1-7-2-1 2-2-3-22-4-1 2-2-3-9-1-1-3-5 0zM1182 886l-1 3-4 3-10-2-8 1-2-1-22 0-1-1-2 2-4-2-5 1-5-1-1 1-2-3-34 4-1-1-11 1-4 2-1-1-21 1-6 2-12 8-1 2-1-1 1-3 15-10 66-5 10-1 2-2 11 0 1 1 6-1 2 1 13 0 1-1 8 1 1-1 4 2 17 0zM1186 863l2-2 3 0 3 2-1 1zM1028 820l15-12 30-2 6-2 4 1 22-3 10 0 3-3 3 1 29-1 1 2 17-1 11 2 22-1 1 2 3-3 17 5 3 0 2-2 1 3 17 4 4 2 0 9-3 1-6-2 0 4 10 5 0 9-1 1-20-5 0 5 21 5 1 10-1 1-18-4 1 5 6 1 2-3 1 4 6 1 3 2 0 9-1 1-8-1 0 5 9 2 1 10-1 1-21-5-1 2-3-3-18-4-3 1-1-3-6-1-5 2-7 0-2-2 2-2 7-1-9 1-2-4 3-2 2 1 4-3 2 1 2-2 3 5 5-3 1 2 1-2 19 5 0-4-1-2-6-1-1 2-2-3-9-1-1-3-2 1-13-2-13 0-1 1-6-1 0 10 12 0 2 4-1 2-21 0-1 1-7-2-1 2-2 0-1-2-12 0-1 1-13-2-6 1-1-2-7 0-1 1-43 3-2 2-1-2-22 2-15 11-1-2 7-5-1-1 0-12-4 3-1-2 5-4 2-14-4 3-2-1 16-12 9 0 2-2 8 1 1-1 53-4 3-3 1 1 6-1 1 1 12 0 1-1 5 2 7-1 1 1 45 1 1 1 2-2 5-1 21 5 1-2-1-3-20-4-3-3-3 1-1-2-25 0-1-1-9 1-13-1-2 1-13-2-19 0-1-2-29 2-8 2-2-1-1 1-21 1-4 2-7-1-9 6-2-1 7-6 6-1 2-2 9 1 11-2 48-4 1-2 6 1 2-1 1 1 2-1 10 1 1-1 16 2 19-1 6 2 23 0 1-2 3 0 6 2 1-3-2-3-8-1-1-3-9-1-19 0-1 1-9-1-1 1-3-2-28 0-3-1 1 1-2 1-2-2-10 0-1-2-73 7-13 10zM1029 772l6-5 1-3 4-1 1 1-3 3 0 13 6-5 29-2 0-13 1-1-26 2-6 3-2-2 4-3 32-3 4-3 5 2 32-3 2-3 7 2 22-1 1 1 37 1 1 1 10-1 3 1 5-2 19 5 1-2 1 3 18 4 3 2-1 10-7-2-2 2-1-3-6-1 0 5 7 2-1-1 1-2 3 4 8 2-1 10-8-2-1 3-1-3-6-2 0 6 15 3 2 2 1 9-2 1-17-5-4 2-1-3-19-4-4-3-4 1-1-2-26 0-1-1-3 1-17-1-2 1-6-2-3 1-1-1-20 0-2-2-9 0-4 2-6-1-11 2-20 1-4 2-1-1-15 1-5 2-13 10-1-1 6-6 3-1 7-6 15-1 4-2 6 1 21-3 10 0 4-2 6 1 7-1 1-2 22 0 1 1 9-1 1 1 43 1 1 1 3 0 1-2 4 1 4-1 15 4 0-5-6-2-1 3 1 1-2 1-1-5-9-2-1-3-2 1-13-2-17 1-1-2-1 9-16 0-1-9-8-1-16 1-15-3-24 3-1 9-3 2-11 1-1-1 0-10-28 3-7 6 0 9-3 3-1-9-4 3-1-1 6-7 0-12-3 3zM1039 748l1 1-1 2-9 7-1-2zM1037 734l1 1-6 5-1-1zM1039 747l8-5 70-7 1-2 7 1 2-2 2 2 6-1 18 2 5-1 10 1 1-1 3 2 24 0 1 1 4 0 1-3 9 3 1-3 1 3 21 6 3-2 1 3 7 1 2 11-2 1-16-5-3 0-1 2-1-3-21-5-2-3-2 2-6-3-25 0-1-1-21 1-1-2-21 0-7-2-72 7-4 4zM1044 728l1 1-6 7-2-2 1-2zM1044 728l2-2 71-7 1-3 1 1 20 0 1 1 25 0 1 1 4-1 8 2 3-1 20 1 1-2 18 5 3 0 1-2 1 3 20 5 1 1 0 10-1 1-7-2-1 2-3-4-21-5-1 2-1-3-9-2-1-3-12 0-1-1-4 1-5-1-9 1-10-1-1 1-10-2-21 0-1 1-2-2-7 1-2-3-67 8zM1044 712l1 1-2 3-6 4-1-1 2-3zM1044 712l6-3 67-7 1-2 1 1 5-1 9 1 1-1 6 2 7-1 18 2 11-1 18 2 2-2 3 2 3-3 19 6 3-2 1 3 19 5 1 10-3 1-17-5-1 2-4-4-18-4-2-3-4 1-2-2-14 0-1 1-4-2-23 0-1 1-4-1-2 1-1-2-8 1-25-3-45 5-5 2-1-1-14 2zM1244 682l-1 10-4-2-3 0-1 2-1-3-6-2 1 6 5 1 1-2 1 3 6 1 2 2 1 6-1 4-6-2-3 2-1-3-6-2-1 3-7-2-3-4-4-1-2 2-1-3-9-2-1-3-11 0-1 1-5-2-13 0-2 1-1 4-11 0-5-1-1-5-14 0-1-1-4 1-8-1-1 1-5-2-7 0-21 3 0 5-4 2-10 1-1-6-22 2-4 2-2-1-2 2-2-1 5-6 27-2 1-13-28 3-6 5 0 14 1 1-2 8-3 3-1-1 1-5-2 2-2-1 4-4 0-13-4 4-1-2 5-5 1-5 2-2 1 4 6-6 28-3 5-6 3-1 3 1 3 4 24-2 6-3 2 1 5-1 1 1 16 0 2-2 1 3 1-1 5 1 5-4 4 0 8 5 1-1 1 1 25-1 3 2 2-3 18 6 4-2 3 4 16 4zM1042 651l1 1-9 9-1-2zM1206 629l0 2 22 7-1-3zM1154 627l0 2 11 0 1 1-1 1 4-1 33 1 0-2zM1150 626l-26-1-6-3-1 1-1-3-6 2-2-1-67 9-2-1 2-2 5 0 0-1-6 1-15 15-5-1-20 3-32-1-16-2-39 0-1 1-39 1-1 1-45 0-19-2-47 0-1 1-20 0-1 1-60 0-1-1-56-1-1 1-38 0-1 1-237 0-1 1-34 1-1 1-29 0-1 1-23-1 5 1 80 0 1-1 143 0 1-1 14 0 1 1 82 0 1 1 155-1 19 2 33 0 1-1 20 0 1-1 62 0 1 1 39 1 1 1 41-1 17-2 30 0 19 3 1 3 7-7 2 1 6-1 2-2-6-1 6-6 57-6 9-2 8 1 1-2 6 1 1 1-1 2 3-4 18 0 1 1-1 1 7-1zM1156 519l0 10 4-1 12 1 2-3 3 3 8 1 7 3 0-5-13-4-6 1-2-3zM1095 533l23-2 8-2 1 1 1-1 2 1 11-1 0-11-1-1-15 0-1 1-10-1-16 2-2 1 0 12zM1196 514l2 7 0 10 1 1-1 2 1 1 8 0 9-2 21 0 12-3 43-1 35 10 36 0 1-1 30 0 1-1 40 0 1 1 43 0 1-1 49 1 2-1 17 2 40 0 1-1 71 1 9-1 33-9 18 0 15 5 19 0 21 4 20-4 98 1 17-2 60 1 1 1 10 0 1-1 143 1-84-1-1-1-39 1-1-1-42 0-1-1-55 0-1 1-110-1-13 2-10-1-21-5-10 0-15-5-20 1-34 8-53 0-1-1-25 1-17-2-73 0-1 1-46 1-1 1-81 0-1-1-27-1-29-5-38-1-1-1-15 0-6 2-27 0-1 1-14 0-13-2 1-3 7 0 4-2 10 0 4 2 11 0 4-2 12 0 1 1 43-1 19 3 32 0 1-1 46-1 1-1 21 0 1-1 171 1 10 2 60-2 8 2 13 0 33-5 10 0 21 4 31 0 22-3 58 0 8 2 25 0 11-2 25 0 1-1 52 0 1 1 59-1 1 1 89 1-20-2-207-1-13 2-22 0-12-2-54 0-1 1-34 1-1-1-22-1-20-4-21 1-23 4-33-1-1-1-82-1-1-1-94 0-1 1-30 0-1 1-33 1-1 1-53 0-38-4-32 1-21-6-25 1-4-2-1 1-10 0-4 2-13-1 1 5-1 1zM1182 444l0 2 16 4 6 4-6-5-12-5zM1085 436l1 1 22 0 1 1-1-1 1-1 10 1-1-1 1-1 36 0 1 1-1 1 10-1 1 1-1 1 1-1 22 0 1-1-6 1-6-1-1-1 1-1-1 1-79 0-1-1 1-1 5 0-6 0 1 2-1 1-5 0-1-1 1-1 3 0-4 0-1 1 2 1-1 1zM234 632l336-2 1 1 46 0 1 1 146-1 16 2 33 0 20-2 59 0 16 2 41 1 1-1 18 0 16-2 24 0 1 6 7-7 9 1 9-1 2-2-16 0-1-1 8-9 28-4 12 1-4 0-1-1 1-1 36 1 2 2-3 1 20-3 1 1 21 0 1 1 0-1-18 0-1-1 2-2 20 0 1 1-1 1 2-1 21 0 1 1 45 0 1 1 5 0 4-2 1 1-1 1 1-1 4 1 0-1-12-3-4-4-19 0-1 1-3-2-17 0-19-2-10 1-8-2-5 1-1-1-14 0-2-2-29 4-24 2-5 2-3-1-24 3-11 11-3 5-2-2 2-4 13-13 2 1 64-8 5-2 1 1 14-2 1-2 2 1 20 0 1 1 5 0 2-2 1 2 2-1 17 2 12-1 13 2 1-2 1 1 1-1 1 2 21 0 1-2 12 4 0-4-13-2-1-1 1-1-2-1-4 1-2-2 1 1-3 1-4-2 1-6 11-2 1 6 1-2 5 0 0-11 1-1 13 5-1 3-11-4 1 5 11 4 0 10-1 1-2-1 0 4 22 7 1-4-1 1-4-2-6 0-7-3 1-1 5 1-3-1-1-3 8-3-1-5 2-5 10 3 2 2-1 2-10-3 0 4 9 3 2-3 1 1 0 10 3 2 0 3-4 1-2-3-1 4 10 3 2 2 0 9-2 1-10-3 10 3 2 2-2 2-5-2-17 0 1 2 13 0 7 2-11 8-1-4-10-3 10 4-1 6-20-6 0 2 9 3-4 2 3 1-1 1 3-1 1 1-1 1 6-3 3 1-1 1 2-1 1 3-5 4 5 1 16-1 10-3 10-8 6-3 28-3 22 0 36 7 18 6 14 3 19 2 26 0 19 4 21 0 24-7 25-2 41-10 31-4 16 1 27 5 23 8 40 1 1 1 126 0 1-1 38 0 12-2 98 0 1-1 77 0 1 1 47 1 8-1-34 0-19-2-45 0-1-1-105 0-1-1-28 0-12 2-49 0-1 1-94 0-12-2-15-10-18 0-16-3-33-2-16-4-24 0-27 3-22 5-20 2-12 3-14 1-23 8-32 2-20-3-15 0-17-2-32-10-19-8-57-2-33 5-1-8 12-2 11 0 1 1 25-1 1 1 33 1 21 4 10 5 31 10 30 2 18 3 25-2 8-2 12-6 28-7 6 0 38-7 38-1 1-1 58 1 26 6 28 2 25 6 112 0 1-1 19 0 13-2 92 0 1-1 149 1-20 0-13-2-173-1-1-1-41 0-15 2-57 0-9-2-56 1-38-7-11-7-22-5-46 0-1 1-37 2-49 6-36 0-5 1-11 7-7 2-25 4-9 0-17-5-18 0-10-7-7-2-18 0-11-2-29-1-54-6-31 0-1-5 1-1 12 0 10 2 17 0 59 7 45-1 12 3 8 5 16 3 14 0 6-2 27 1 10-5 13-3 24 0 1 1 24-1 58-8 36-1 1-1 34 0 21 5 17 8 25 3 30 0 1-1 39 1 1-1 32 0 1-1 50-1 1-1 242-2-220-1-1-1-81 0-1 1-19 0-1 1-20 0-1-1-56 1-15-3-28-14-22-4-30 1-1 1-79 1-44 7-6-1-2-2 1-1-1-2-14-3-41 0-31 6-18 0-16-5-12-1-12 2-5 5-3 1-8 0-15-3-28 0-35-6-26 0-2-4 1-1 43 1 10 2 16 0 12-3 52 0 16 2 12 4 13 0 22-5 39-1 1-1 162 1 1 1 36-1 13 4 14 2 13 7 12 3 50 0 1-1 46-2 1-1 95 0 1-1 203 1 1-1 32 0-64 0-1-1-55 0-1-1-149 0-1-1-154 1-8-3-10-9-3-1-10 1-11-5-11-2-38 0-27 3-81 0-1 1-29 0-23-3-42-1-1-1-4 1-49-1-1 1-13 0-29 3-28-1-13-3-15 0-1 1-49-1-1 1-16 0-6 2-5-2 5-3 13-3 19 0 2 1 15-2 50 1 24 3 32 0 22-3 65 0 1 1 19 0 37 4 111-1 26-3 41 0 12 3 16-1 9 9 12 4 19 0 37-4 73 0 1-1 190 0 11 2 51 0 1-1 65 1-9-1-109 0-11-2-25 0-1-1-241-1-1 1-30 1-1-1-10 0-6-2-8-7-10-5-23 0-10-3-11 0-1-1-18 1-34 6-58-1-1 1-14 0-31 3-18-1-11-3-27-1-12-3-31 1-1 1-79 1-1-1-14 0-41-4-12 0-12 2-29-2-7 2-21 2-14 7-8 6-3-1 0-5-26-1-2 2 0 17-1 1-1-7-3 0-1-1 1-1-4 0 1 1-1 2-3-3-6 0-2-2 0-3 3-2 15 0 1-4-9-3-26-3-6 1-21-1-26 5-6 4-1-2 8-5 19-4 21-1 3-1 1-2 2 1 41-1 14 2 4 2 0-5-29-7-7 1-2-2-8-1-43 1-17 4-6 4-1-1 2-3 6-3 12-3 30-3 2-2 1 2 15-2 7 1 1-2 4 2 6-1 10 1 1-1 16 4 1-4 1 5 8 4 0 9-1 1-7-3 1 5 4 1 4 4 17-4 14-7 20 0 15-3 10 0 16 3 45-1 20 3 82 0 2 1 1-1 33-1 18 3 24 0 15 3 19 0 1-1 36-1 1-1 51 2 18-2 30-6 21 0 15 4 18-1 19 8 21 3 27-2 19-3 119 0 1-1 40 0 1 1 74-1 10 1-9-1-95 0-1-1-178 1-8-2-10-5-13 1-26-8-25-4-24 3-19 6-20 3-23 0-17-2-23 0-26 3-9 0-8-2-39 1-9-2-52 2-1-1-12 0-26-3-19 0-1-1-73 0-22-7-22 0-1-1-19 0-8 3-21 0-8 2-6 5-1-1 1-7 26-5 21-1 5-2 16 0 12 3 17 1 11 3 23 1 11 2 68-1 30 3 158-1 1 1 44 1 1-1 13 0 13-4 33-6 11 0 12 2 18 5 27 0 12 5 10 0 17-4 153-1 12 2 49 1 1-1 44 0 19-2-24 1-1 1-90-1-12-2-162 0-1 1-16 0-18-7-6-1-18 1-28-8-12 1-8 3-31 7-80-1-1 1-13 0-29 3-87 0-1-1-32 0-1-1-52 0-12-2-35 0-38-11-36 1-20 4-10-1-14 1-2 11-4-2-1-3-15-4-5 1-2-3-4-1-1 1-4-2-1 1-4-2-2 4-13 0-1-5-3-1-8 1-14-1-21 3-1 7-4 0-4 2-1-1 1-6-7 4-2-1 3-3 6-2 0-14-8 5-1-2 3-3 6-2 1-8 4-4 4 2 1 7 10-2 10 0 6-2 3 1 15-1 4-8 6-1 5 4 1 4 19 0 10 3 3 0 1-2 1 3 2 1 2-4-4-2-1 2-1-3-30-7-8 1-1-2-4-1-7 1-8-2-10 2-8-1-19 3-7 2-7 4-1-1 1-2 8-4 18-4 9 0 4-2 11 1 8-2 7 1 5-2 1 1 11 0 1-1 9 1 1-2 5 3 14 3 4 3 2-1 1 3 21-1 6-2 12 0 12 2 10-1 31 6 19 0 14-3 47-2 1-1 119 2 1-1 58 0 1-1 40 0 1-1 58 0 14 3 15 1 18-2 87 1 21-3 39 0 17 2 17 0 13-2 155 0 1-1 16 0-257-1-14 2-21 0-1-1-40 0-15-2-57 2-1-1-23 0-1-1-70 0-1-1-40 0-1-1-110 0-1 1-22 0-1 1-22 0-1 1-46 0-25-3-35-1-10-2-36 1-13 2-1-1 1-4 8 1 11-2 40-1 18 3 15 0 12-4 17-2 147 2 1-1 32 0 1-1 30 0 1-1 104 0 25 3 117 0 1-1 22 1 19-3 12 0 1 1 41-1 1 1 25 0 1 1 17 0 9-2 10 0 1 1 106-1-33 0-1-1-26 0-1-1-98 1-12-2-23 0-1 1-26-1-14 2-13 0-8-3-7 0-10 3-70-1-1-1-17 0-10 2-31 0-1-1-46 0-1-1-82 0-1-1-34 0-1-1-32 0-1-1-61 0-1 1-51 1-1 1-80-2-4 2-6 0-7-2-21 1-13-2 1-3 8-1 22 0 1-1 40 1 9-3 32-1 1-1 43 1 1 1 70 0 1-1 44-1 1-1 148 0 37 4 58-1 1-1 16 2 24 0 1-1 10 1 25-1 3 1 11-3 11 0 1-1 117 0 10 2 17 0 1-1 76-1 1-1-5 1-85 0-13-2-25 0-1-1-111 0-12 2-1-1-53 0-10-3-22 1-1 1-34 0-1 1-26 1-1-1-32 0-1-1-149 0-1-1-28 0-1-1-48-1-1-1-38 0-1 1-17 0-19 2-22 0-1-1-15 0-9-2-38 1-11-2 1-3 29 0 30-3 98 2 1-1 15 0 1-1 30-1 1-1 145 0 1 1 22 0 1 1 21 0 1 1 20 0 1 1 149 0 25-4 73 0 1-1 75 0 1 1 33-1 1 1 21 0 1 1 43-1-42 0-1-1-22 0-1-1-93 0-1-1-104 0-1 1-225-1-1-1-155 1-1-1-23 0-1-1-17 0-1-1-30-1-1-1-84 2-12-2-14 0-1-3 1-1 21 0 1-1 30 1 1 1 56-1 32-4 100 0 1 1 96 1 1 1 46 1 1 1 51 0 1-1 106 0 1-1 13 0 15-3 46 1 8-2 147 0-57 0-1-1-112 1-13-2-24 1-1 1-124-1-1-1-29 1-1-1-59 0-1-1-57 0-1-1-75 0-1 1-70 1-1-1-49-1-24-3-79 0-5-2 0 5 6 3 4 4 0 10-9 1 1 3 5 1-6 4-1-5 1 10-2 3-7 0-1 5-1-4-3-3-5-2 1 5 7 4 1 7-1 4-6-4-2 2-1-3-32-8-6 1-1-2-2 1-9-2-1 1-1-1-7 1-8-1-1 1-10 0-5 2-2-1-13 3-9 5-1-1 2-3 10-5 2 1 4-2 24-3 3 1 7-2 1 1 16-1 1-2 3 2 4 0 2-2 7 0 22 5-1-5-12-3-2 1-4-2-16-1 0 2-3 1-1-3-8-1-38 1-9 2-12 5-3 6-2-3-5 0-2-2 0-5 3-3 12-5 1 1 2-2 8 3-1-1 1-1 3 0-5-1 4-2 3 2 4 0-5-1 13-3 5 1 5-2 9-1 3 1 2-2 1 1 15 0 2-2 25 2 0-2-4-1-6 1-1-1 1-1-11 0-1-1-52 1-17 3-12 4-6 5-2 5-41 2-20 4-4-1-21 1-23 4-14-1-17-4-15 0-1 1-11 0-35 4-16 0-1 1-121 0-1-1-70-1-1-1-391 2-1 1 106 0 1 1 331 0 1 1 36 0 1 1 35 0 1 1 25-1 1 1 24 0 17 2 42 0 20-3 30 0 9 1 12 4 15 0 14-3 30-1 8-2 11 0 17-4 13 0 14 4 1 5-1 1-12-5-11-1-15 5-30 1-24 7-17 0-9-3-10 0-27 4-35 0-27-3-70 2-1 1-62 0-1-1-35 0-1-1-428 1 0 1 99 0 1 1 351 0 1 1 20 0 31 3 52 1 1 1 37-1 18-2 37 0 11 3 54-2 8 3 15 0 14-3 17 0 8 3 39-1 1 1-1 5-43-1-15 3-13 0-12-3-15 0-18 3-14 0-23-3-37 4-40 0-16-2-54 0-1 1-38 0-1 1-5-1-183 0-1-1-271 1 1 1 110 0 1 1 315 0 1 1 12 0 40 4 34 0 1-1 35-1 1-1 45 0 1 1 31 2 28-4 20 0 13 4 16 0 9-2 24 0 11 3 30 0 11-2 10 1 1 4-3 2-15 0-7-2-28 0-17 3-25 0-12-3-9 0-24 4-56-2-24 3-158-2-1 1-55 0-1 1-316 0-1 1-11 0 353 1 1 1 32 0 1 1 82 0 1-1 30-1 1 1 34 1 10 2 23 0 21-3 30 0 10 3 16 0 19-3 18 0 20 4 25 0 21-3 7 1 7 3-1 3-5 0-5 2-19 0-6-2-30 0-16 3-25 1-25-4-30 4-31 0-10-2-29 0-17 2-72 0-1-1-26 0-1-1-29 0-1 1-101 1-1 1-326 1 342 1 1 1 41 0 1 1 71 0 1-1 28 0 1-1 51 0 24 3 24 0 28-3 18 0 23 4 12 0 20-3 28 0 22 4 21 0 17-3 17 0 6 3 10 1-1 3-11 0-9 3-16 0-15-3-24 0-29 4-27 0-15-3-18 0-19 3-40 0-10-2-32 0-1 1-39 1-1 1-32 0-1-1-31 0-1-1-94 0-1 1-60 0-1 1-283 1 291 1 1 1 50 0 1 1 162-2 29 3 23 0 1-1 30-1 1-1 21 0 29 4 29-3 36 0 29 4 23-1 8-2 24 0 7 3 10 0 4-2 1 1-1 7-5-2-11 0-9 3-25 0-19-3-13 0-33 4-37 0-9-2-20-1-24 3-22 0-1 1-25-1-13-2-27 0-1 1-42 1-1 1-48 0-1-1-36 0-1-1-80 0-1 1-66 0-1 1-233 1 230 1 1 1 62 0 1 1 169-2 1 1 17 0 18 2 79-3 22 3 30 0 12-2 43 0 19 3 32 0 10-2 24-1 7 1 7 3 8 0 8-3 4 0 1 9-1 1-7-1 1 1-1 7 3-2 3 0 1 6-6 3-1-1 1 3-2 2-5 0-1-4-13 2-7-1 2-3 18-2 1-9 1 4 3 1 0-3-2 0-3-4 3-1-3-1-7 0-16 4-18 0-19-3-31 0-24 3-46 0-10-2-30 0-31 3-22 0-1-1-50-2-1 1-48 1-1 1-166-2-1 1-75 0-1 1-205 1 190 1 1 1 74 0 1 1 172-2 1 1 22 0 1 1 21 0 1 1 79-3 28 3 30 0 14-2 47 0 23 3 29 0 24-3 10 1-3 3 0 4-5 1-3 3-30-3-24 0-1 1-13 0-14 2-24 0-1 1-30-1-12-2-27 0-1 1-30 1-1 1-32 0-19-2-54 0-1 1-25 0-1 1-244-1-1 1-79 0-1 1-82 0 225 2 1 1 99-1 1-1 154 2 1-1 40-1 1 1 23 0 13 2 31 0 15-2 52 0 27 3 27 0 1-1 34-2 1 1 0 10-1 1-19 0-12-2-26-1-1 1-20 0-1 1-35 1-1 1-25 0-1-1-17 0-15-2-20 0-1 1-34 1-1 1-111-2-1 1-28 0-1 1-224-1-1 1-71 0-1 1-69 0-2 1 111 0 1 1 203-1 1 1 60 0 1 1 137-1 14 2 32 0 17-2 56 0 31 3 25 0 30-3 18 0 1 1-4 4-1 7-27 0-14-2-44 0-1 1-36 1-1 1-35 0-1-1-38-1-1-1-48 2-1 1-49 0-1-1-23 0-1-1-41 0-1 1-32 0-1 1-226-1-1 1-29 0-1 1-68 0-1 1-11-1-1 1zM1238 644l2-2 7 2-2 2zM1099 614l8-1 2 2-8 1zM1107 613l8-1 2 2-8 1zM1070 613l1-1 8 1-1 1zM1211 613l2-2 5 1-2 2zM1078 612l1-1 8 1-1 1zM1189 612l2-2 18 2-1 1-18 0zM1086 611l25-4 63 2 13 2-1 1-64 0-2 2-3 0-2-2-28 0zM1022 602l1 3-4 4-2-4 2-3zM1236 591l1 7-3 3-1-7zM1040 584l1 8-4 2-1-9zM1034 583l2 3-1 1-6-1 0 5 5 0 2 2 1 4-1 2-8 2-1-3-4 4-1-2 5-5 0-11zM1172 587l6-5 1 1 1-1 12 0 2 2 5 0 1 6-1 1-23-1-1-2-2 1zM1127 582l4-2 1 1 14 0 5 1 1 5-7 2-11-2-3 1-4-2zM1127 579l-1 3-20 1-1 8-3-1 0-3-17 3-4-1 1-4 20-3 0-10 1-1 3 1 0 3-2 1 0 3 2 1 19-2zM1128 571l1-1 10 0 1 1-1 1-10 0zM1198 501l-1 1-3-5-6-3-14-3-1 2-4-4-23-4-1 1-14-2-4 2-16-1-25 5-7 5-1-2 2-3 9-4 15-2 1-2 7 1 9-1 5-2 14 1 16-2 1 1 16-1 13 4 2-2 1 3 5 2 3 3zM1147 443l1-1 6 1-1 1zM1928 406l92 1-5-1-84 0-1-1zM1090 334l0 3 9 1 0-3zM1201 341l0-4-6-4-6 2-12 1 0 3 19-2 3 3-1 1 1-1zM1153 327l-3 1-3 3 0 2 5-3 2 1zM1175 325l0 2 11 0 1-1-4 1-1-1 1-1-1 1-4 0-1-1 1-1zM1126 301l0 1 19 0zM536 245l61 0 1-1 16 1 6 4 4 10 7 4 30-1 14-2 34 0-27-1-18 2-30 0-9-7-6-9-3-1zM733 243l5 1 98 0 2-1-35 0-1-1zM1747 228l32 0 23 3 130-1-142-1-1-1-34 0-1-1zM706 227l9 1 67 0 5-1zM1799 213l4 1 26 0 1-1 30 1zM686 213l62-2-47 0zM808 211l8 1 64-1-24 0-1-1zM783 195l12 0 1 1 50-1-20 0-1-1zM1434 179l23 0 1 1 162-1-39 0-1-1zM754 179l20 0 1 1 46-1-17 0-1-1zM611 169l22 0 14 7-5-4-8-3zM1457 163l32 0 1 1 154-1-41 0-1-1zM719 163l17 0 1 1 65-1-16 0-1-1zM1318 147l9 1 20-1-6-1zM1264 147l8 1 21-1-5-1zM1083 147l5 1 18-1-4-1zM1044 147l7 1 18-1-5-1zM975 147l21 0 1 1 22-1-10-1zM1121 131l29 0-3-1-24 0zM1080 131l9 1 14-1-2-1-19 0zM1040 131l23 0-2-1-19 0zM971 131l36 0-5-1zM1203 115l26 0-8-1zM1116 115l10 1 30-1-3-1-34 0zM1031 115l6 1 25-1-3-1zM1005 115l-15-1-1 1-39 1zM802 115l63 0-10-1zM1073 115l8 1 23-1-14-2zM2078 374l-128 0-1-1-68 0-14-2-40 0-1-1-121 0-1-1-378 1-1-1-25 0-14-3-89 0-1-1 1-3 105 0 31-3 50-1 1-1 31 0 1 1 26 0 1 1 322-1 1-1 132 0 10 2 133 0 0-1-117 0-30-3-134 0-1-1-349 1-1-1-36-1-23-3-50 0-1 1-33 1-1-1-19 0-1-1-43 0-1-1 2-3 46 0 31-3 25 0 15 2 61 0 1-1 84-2 1-1 185 0 1-1 57 1 1-1 23 0 1 1 39 0 1 1 23 0 1 1 20 0 20-2 122 1-38-1-1-1-133 1-1-1-33 0-1-1-121 0-1 1-129-1-1-1-30 0-1-1-48-1-1-1-132 2-19-3-61 0-1-1 2-3 63 0 36-4 74 0 1 1 21 0 1 1 54 0 1-1 145-2 1-1 53 0 1 1 19 0 1 1 61 0 1-1 138 1 8-1-15 0-1 1-188-1-1-1-25 0-1-1-72 0-1-1-48 0-1-1-34 0-1-1-173 2-1-1-23-1-8-2-68 1-13-2 1-3 12 0 6-2 62 2 12-2 44-2 1-1 86 0 1 1 35 0 1 1 178-2 1 1 40 1 1 1 64-1 1-1 115 1 1-1 69 0 14-2 0-1-14 2-72 0-1 1-191-1-1-1-18 0-19-2-43 0-1-1-121 0-1 1-88 1-1-1-34 0-36-4-43 0-11 2-19 0-4-2-19 0-1 1-23-1-1 1-4-2 6 3 4 0 11 11 0 7-1 1-1-2-3 0 0 5 2 1-3 3-1-1 0 9-1 1-1-2-3 0 1 7-4 3-4-1-1-2-1 7-12 0-1-1-1-7 1-1-1 1-3-2-3 1-1-6-4-1 3-2-1-6-16-2 0 5 17 2-6 4-1 8-5-4-4 0-3 3-1-7-7-1-22 1-1 8-8-6-2 1-3-1 1-2 4 0 4-3-6 0-3 2-4-2 4-2 13-1 0-7-19 2 0 7 4 3-6 1-1 6-2-1 1-1-4 1-2 3-1 7-8-5-4 1-1-1 1-2 4-2 0-2-6 3-2-2 5-4 5 0 0-3-2-1-3 1-1-3-7 4 0 8 6 1-1 9-3-2 2-2 0-3-4 0-3-2 1-7-4 1-1-1 2-4 9-5 6-2 18 1 0-2-10 2-5-1 5-2 20-3 12 0 9 6 12 0 6-4-1-1 1-2-10 0 9 0 1 1-1 1-25 0-1-1 1-1 12 0-5-1-26 1-21 4-14 6-3 3-1-1 6-6 17-6 17-2 4-2 4 1 23-3 22 1 3-2 18 2 1-2 5 4 14 4 7 6 0-4-3-4-4-2-3 2-1-4-18-5-15-2-1 4-2-4-8-1-32 0-4 2-7-1-11 2-6-4 7-2 22-2-1-1-17 1-18 3-13 4-8 4-4 4-1-1 9-9 9-3 1 1 1-2 2 1-1-1 1-1 5 1 19-4 9 0 7-2 4 1 4-2 2 1 19 0 1-1 15 1 3-1 13 2-20-6-24-3-30 1-19 4-8 4-2-1 6-4 9-3 17-3 10 0 5-2 1 1 2-1 10 1 6-2 1 1 12 0 1 1 6-1 16 2 12 5 3 3 1 5 1 0-1-1 1-2 21 0 1-1 28 1 6-2 23 0 8 2 43 0 31-3 65-1 1-1 237 3 1 1 172-1 1-1 79-1 28-7 14-1 0-1-13 1-29 7-12 0-1 1-78 0-1 1-110-1-1-1-109-1-1-1-188 1-1-1-29 0-1-1-51-2-1-1-32 1-13 2-20 0-8-3-17 0-5 2-7 0-3-2-13 0-1 1-20-1-4-5 1-1 18 1 7-2 3 2 13 0 4-2 10 0 3 2 16 0 11-3 30 0 10 2 47 0 1-1 81-2 1-1 128 0 28 3 202 0 1-1 31 1 1-1 54 0 15-2 14-4 25-1-20 0-31 6-27 0-1 1-166-2-1-1-71 0-1 1-176-1-1-1-31 0-1-1-22 0-1-1-22 0-1-1-33 0-1 1-46 2-9-1-7-3-13 0-11 3-6 0-6-3-11 0-4 2-8 0-3-2-13 0-5 2-5 0-5-2-7 0-7-5 1-1 16 0 10-2 6 3 12 0 8-3 3 0 6 3 10 0 7-3 12 0 6 3 11 0 19-4 30 0 12 2 67 0 1-1 62-1 1-1 179 0 1 1 50 0 1 1 62-1 20 2 55 0 1-1 54 0 1-1 12 0 27-5-13 1-19 4-31 0-1 1-91-1-20-2-275 0-1-1-34 0-1-1-25 0-1-1-69 0-18 2-31 0-15-4-7 0-12 3-14 0-5-3-9 0-8 3-7 0-5-3-11 0-5 2-11 1-6-2-35 1-1-9 1-1 10 0 1 1 10 0 1 2 3 0 1-2 28-1 6 3 10 0 7-3 11 0 5 3 7 0 13-4 10 0 8 3 14 0 14-3 16 0 1-1 43 2 1 1 55 0 1-1 69-1 1-1 264 0 1 1 30 1 1 1 33 0 1-1 49 0 24-3 41 0-49 0-12 2-96 0-18-2-247 0-1-1-38 0-1-1-31 0-1-1-70 0-19 2-40 0-18-4-23 4-7 0-10-4-8 0-8 3-11 0-5-3-11 0-9 3-31-1-1-3 2-7 18 0 1 1 19-1 7 3 6 0 12-4 9 0 6 3 6 1 14-4 17 0 8 3 11 0 26-4 30 0 17 2 46 1 1-1 51 0 1-1 38 0 1-1 121-1-93 0-1-1-89-1-1-1-124 2-13-3-13 0-14 3-14 0-8-3-11 0-5 2-12 1-11-4-6 0-10 3-16 0-5-2-2 2-18-1-1-1 1-9 23 1 6-2 17 0 8 3 7 0 9-3 12-1 15 4 18-4 14 0 11 3 15 0 19-3 137 2 1-1 137-2-53 0-1-1-50 0-1-1-99 0-1 1-54 1-24-3-50 2-10-3-11 1-6 2-13 0-9-3-9 0-12 3-11 0-13-3-22 2-1-1 0-10 1-1 21 2 15-3 19 0 14 3 13-3 17 0 5 2 13 0 8-2 25 0 8 2 16 0 31-3 72 1 1 1 158-2-44 0-1-1-191 1-15-2-26 0-13 2-40-2-15 2-17-3-14 2-26 0-9-2-25 1-1-1 0-10 1-1 11 0 1 1 14 0 12-2 49 1 10-2 9 0 10 2 18 0 11-2 16 0 12 2 24 0 18-2 18 0-16 0-16-2-24 0-14 2-17 0-9-2-18 0-10 2-11 0-8-2-19 0-15 2-27-3-29 1-1-10 2-2 31 1 24-3 11 0 10 2 20 0 10-2 12 0 9 2 19 0 11-2 56 2 19-2 18 0-32-1-1-1-24 0-16 2-17 0-10-2-20 0-12 2-9 0-10-2-21 0-15 2-32-2-1-1-30 1-2-2 0-11 1-1 6 1 48-1-7-1-44 0-3 1-1-1 0-14 1-1 49 0-9-1-40 1-1-1 0-14 1-1 18 1 0-2-18 1-1-1 0-12-1 3-2-4-1 1 0 44-2 1 2 1 0 11-5 3-23 0-1-8-4-6 10-1-28-1-5 1 6 0 7 2-4 6 1 5-6 2-18 0-11-2-7 2-35-1-11 2-20-2-30 0-1 1-19 0-1 1-100-2-1 1-36 1 39 1 1 1 50-1 1-1 50 0 20 2 29 0 11-2 10 0 16 3 11-2 17 0 6 2 6 0 5-2 18 0 9 2 1 1-5 9-4 2-18 0-8-2-15 3-10-2-14 0-9 2-10 0-12-2-24 0-18 2-51 0-1-1-75 1 12 0 1 1 115-1 20 2 22 0 13-2 9 0 10 2 64-1 1 2-3 12-58-1-16 2-12-2-25 0-16 2-47 0-1-1-70 1 30 1 1 1 81-2 1 1 19 0 15 2 17-2 22 0 8 2 9-2 14 0 5 2 5 0 5-2 12 0 1 1 0 12-1 1-10 0-1-1-63 1-18-2-28 3-35 0-1-1-26 0-1-1-53 2 34 1 1 1 93-1 12 2 20 0 7-2 15 0 6 2 22-2 5 2 9 0 5-2 7 0 2 4 1 8-1 2-9 0-4-2-7 0-4 2-10 0-1-1-32 1-8-2-14 0-10 2-20 0-1 1-40-1-1-1-21 0-16 2-39 0-1-1-54 1 28 1 1 1 46-1 1-1 1 1 28 0 1 1 83-1 12 2 24 0 7-2 7 0 7 2 47-1 5 10-3 2-22-1-7 2-6-2-11 0-5 2-7 0-8-2-19 0-10 2-76-1-12 2-29 0-16-2-18 0-14 2-22 0 30 1 14 2 17 0 11-2 34 0 11 2 74-1 9 2 21 0 5-2 7 0 5 2 38-1 1 1-1 9-13-1-6 2-5-2-11 0-4 2-7 0-5-2-19 0-19 3-56-2-18 3-49-3-20 3-35 0-1-1-95 1 1 1 39 0 1 1 24 0 1 1 18 0 17-2 37 0 22 3 14 0 16-3 15 0 26 4 16 0 20-3 22 1 6 2 23 0 1-1 10 0 1 1 17-1 1 1-9 6-6 0-5 2-7-2-21 0-5 2-15 0-1 1-18-2-28 0-11 3-16 0-20-3-10 0-13 3-37 0-17-2-22 0-30 3-166-1-1 1-45 2-8-2-8-6-2-7-6-2-33 0-1 1-46-1-3 2 3 3 4 1 11 0 8-2 4 0 4 2-2 4-7 2-33-1-15-3-4-3-4 1 9 5 28 5 35-1 8-3 8-7 19 0 6 3 7 7 10 4 37 0 1-1 23 0 1-1 164-1 1 1 17 0 1 1 31 1 1 1 18-1 7-2 32 0 15 3 16 1 9-3 10-1 1 1 12 0 12 3 25 0 7-2 17 0 8 2 23 0 1 1-3 4-18 0-1 1-54-1-8 3-15 0-16-3-11 0-12 4-24 0-23-3-17 0-31 4-170-2-1 1-23 0-23 3-41 0-1-1-27 0-1-1-20 0-1-1-10 1-38-1-21-3-27-9-13 0-1-1-24 1-4 6-5 2-9 0-20-6-3 1 19 5 18 0 14-7 1 1 27 0 19 8 13 3 16 0 15 2 34-1 1 1 44 1 1 1 45 0 2 1 1-1 21 0 1-1 124 0 1-1 67-1 1 1 33 1 12 2 27 0 12-3 14 0 22 4 40-2 6 2 45-1 12 2-2 4-7 1-42-1-4 2-15 0-7-2-18 0-6 3-23 0-27-3-22 4-18 0-1 1-53-1-1-1-113 0-1 1-30 0-12 3-59 0-28-4-65 0-36 4-20-1-1-1-26 0-1 1-45-1-1 1 28-1 12 2 39 0 1 1 48-1 12-2 15 0 1 1 41-1 36 4 62 0 8-2 67 1 1 1 78 0 20-2 50 0 39 5 11 0 12-4 9 0 20 4 17 0 3-2 12 0 5 2 18 0 1 3-18 2-34-1-3 2-49-2-14 4-39 0-1-1-22 0-1-1-78 0-1 1-62 1-15 3-31 0-30-5-64-1-1 1-43 1-16 3-40-1-13 2-26-1-1 1-23 0-1 1-35 0-1-1-10 0-1 1 28 0 1 1 23 0 1-1 22 0 1-1 4 1 32 0 1-1 39 1 28-4 89-1 42 6 38 0 1-1 24-1 1 1 44 0 1 1 32 0 1 1 68 0 13-2 39 0 24 4 23 0 3-2 13 0 6 2 27-1 11 2-1 3-33 0-1 1-41-1-8 3-29 0-20-2-57 0-1 1-19 0-1 1-46 1-1 1-15 0-1 1-31 1-1 1-25 0-1-1-20 0-48-5-19-5-12-1-18 3-41 0-47 7-18-2-22 0-11 2-27 0-10 2-29 0 37 0 1-1 32 0 1-1 49 1 11-2 24-1 13-2 17 0 1-1 46 0 15 3 31 1 37 4 142-1 1 1 25 0 1 1 20 0 1 1 19 0 1 1 35 0 8-2 15-1 1 1 15 0 8 2 53 0 1 1-1 3-46 0-1 1-82-1-39 4-35 0-1 1-26 0-17 2-43 1-38-5-68-2-38-6-19 0-32 4-38 0-14 2-25 0-19-2-29 5-14 4-28 0 0 1 31 0 40-8 20 2 29 0 1-1 47 0 1-1 46-2 33 4 72 1 31 5 56 0 20-2 47 0 1 1 57 1 1 1 16 0 15 2 94 0 1 1-1 3-81 0-9 2-38 1-1 1-55 0-1 1-49 0-17 2-32 0-1-1-34-2-27-5-26-3-91-1-1 1-44 2-1 1-67-1-23 7-16 3-42 0 47 1 30-7 24 1 8-2 13 0 1 1 23 1 1-1 13 0 41-4 75 0 18 2 31 6 41 2 13 2 32 0 1-1 32-1 1-1 82 1 1 1 33 0 1 1 24 0 1 1 21 0 1 1 47 0 1 3-1 1-47 0-1 1-66 1-1 1-61 0-1 1-38 0-13 2-25 0-38-5-52-1-26-6-35-4-42 0-67 7-34 1-8 2-30-1-13 7-12 2-98 0-2 1 114 1 8-2 9-5 26 0 11-2 46-2 28-3 40-1 1 1 39 1 30 6 19 2 49 0 42 7 16 0 18-3 30 0 1 1 143 3 1 1 39-1 1 1-1 4-37 1-1-1-31 0-1-1-61 0-1 1-20 0-1 1-57 0-17 2-16 0-1-1-20-1-23-7-25 0-9 2-13 0-9-2-19-1-35-6-31-1-20 2-63 2-13 3-16 8-24 4-74 0-1 1-74-1-1 1-38 1 77-1 1 1 73 0 1 1 57 1 21-3 56-1 29-7 18-2 34 0 27 3 19 7 10 2 28 1 1 1 82 1 1 1 77 0 1 1 101-1 1 1 37 0 1 1-1 3-55 0-1 1-24 0-1 1-38-1-1-1-209 2-15-2-7-5-15-6-23-3-14 0-20 3-14 6-9 2-11 0-24 4-29 1-1 1-109-1-1 1-68 0-1 1-113 2 184-2 1 1 37 0 27 3 25 0 1 1 166 0 1 1 21 0 1-1 89 1 15-2 66 1 1-1 36-1 18 2 19 0 9 1 4 2 44-1 1 1 21 0 1 1-4 3-75 0-14 2-13 0-1-1-46 1-36-4-22 0-24 4-189-1-1 1-70 0-1 1-40 0-1-1-197 1 127 1 1 1 58 0 1 1 92 0 1 1 65-1 1 1 52 0 1 1 31 0 1 1 164-2 1 1 21 1 8 2 70-1 1-1 24 0 10 2-1 2-30-1-32 5-19 0-5-2-23 0-1 1-38 1-20 3-134-1-1-1-31 0-1-1-199 0-1 1-107 0-1 1-96 0-1 1 406 2 1 1 112-1 1 1 22 0 1 1 41 1 1 1 71-2 11 3 7 0 29-6 10 0 1 1 34-1 1-3-9-1 1-4 5-4-4 3-1-2 4-4 26-9 7 1 25-4 2 1 23-1 1-1 19 1 1-2 2 0 1 2 13 0 19 5 1-6 79 0 6-2 10 0 1-1 69 0 1 1 63 0 1 1 50-1 19 2 33 0 1-1 117 1 1-1 55 0 1-1 64 1 11-3 12 0 1-1 18 0 1 1 122-1 1 1 26 0 1 1 50 0 4-1-20 1-1-1-51 0-1-1-119 0-1-1-201 1-1-1-109 0-1-1-21 0-16-2-43 0-1-1-40 0-1-1-82 0-1 1-20 0-1 1-19 0-20-2-52 0-3-1-1-2 1-1 50 0 1-1 103 0 1-1 30-1 1-1 71-1 1-1 20 0 37 4 5-1 77 1 10-2 47 1 11-2 33 0 1-1 19 0 9 2 30 0 1-1 25 0 1-1 10 1 18 0 1-1 86 1 1-1 10 0-21 0-1 1-28 0-1-1-20 0-1-1-96 1-1-1-29 0-1-1-54 1-1 1-24 0-1-1-127 1-19-2-140-1-1-1-29 0-1-1-22 0-1-1-19 0-1-1-71 1-1-1 1-4 53 0 20-2 105-1 1-1 102 0 26 3 16 0 1-1 66 1 15-2 35 0 1-1 19 0 1-1 192 0 9 2 179-1-169 0-27-3-132 0-1-1-172 2-1-1-50 0-1-1-32-1-1-1-54 0-1-1-39 0-1-1-160 0-1-1 1-3 218-1 1-1 30 0 1 1 22 0 1 1 108 0 9-2 17 0 1-1 214-1 1-1 37 0 23 3zM1182 420l1-1 1 1 1-1 8 1 2-1 2 4-2 2-3 0-4-2 1-2-6 1zM1094 420l-9 3-4-1 1-2 8-1zM1131 417l-26 3-1-1 1-3 5-1 6 1 6-1 1-2zM1094 416l1-3 12 0 1 1-4 1-1 2zM1151 416l3-1-1-2 1-1 8 2 4-1 1 2 5 0 1 4-3 2-3-2-15-1zM1167 411l1-1 12 0 1 3-1 1-12 0zM1183 405l3-2 9 1 1 1 0 10-1 1-11 0-2-2zM1094 405l-1 10-2 0-4-4-7-1 1-2 5-1 5-4zM1153 402l13-5 1 1 0 10-2 1-4-4-7-1zM1167 395l1-1 12 0 1 3-1 1-12 0zM1110 402l6-3 1 1 5-4 1 1 2-3 25 0 1 1-1 3-25 0 0 12 13-3 3-3 1 1 4-1 7 3 0 7-7 4-5-1-6-4-16 1-1-1 2-2 3 0 0-3-5-4-3-1-4 1zM1094 395l1-1 14 0 1 3-15 2zM1152 391l1 1-1 7-1-1zM1183 389l3-2 8 1 2 2 0 9-1 1-1-1-9 1-3-3zM1094 389l-1 10-2 0-4-4-7-1 1-2 5-1 5-4zM1167 382l-1 10-2 0-4-4-7-1 1-2 5-1 5-4zM1124 381l0 10-1 1-6-5-6 1-1-1 4-4 2 1 6-4zM1167 379l1-1 12 0 1 3-1 1-12 0zM1124 379l1-1 25 0 1 3-1 1-25 0zM1094 379l1-1 14 0 1 3-1 1-14 0zM1152 376l1 1-1 7-1-1zM1182 374l3-3 10 1 1 1 0 10-1 1-1-1-8 1-3-1zM1094 373l0 8-2 2-6-5-5 1-1-1 1-2 5-1 5-4zM1167 366l-1 10-7-5-1 1-5-1 1-2 5-1 5-3zM1167 363l1-1 12 0 1 3-1 1-12 0zM1094 363l1-1 14 0 1 3-1 1-14 0zM1146 357l7 1-1 10-1-6-6-4zM1104 359l4-3 2 1-1 4-4 0zM1182 358l3-3 10 1 1 1 0 10-1 1-1-1-8 1-3-1zM1094 357l0 8-2 2-6-5-5 1-1-1 1-2 10-5zM1094 351l4-1 1 3-4 1zM1180 349l2 1-1 5-5-3 2-2 2 1-1-1zM1153 354l12-6 2 2 0 9-1 1-6-5zM1110 354l2-2 4 0 5-4 2 0 2 9 4 1-4 4 25 0 1 3-1 1-25 0 0 9-2 1-6-5-7-1 2-2 4 0 7-4 0-4-4-4-4-2-1 1zM1124 345l1-1 27 0 1 7-7 1-1 5-2-1 0-3-11 0 0 3-3 2-1-6-4-1zM1168 340l1 4 9-2 4 2-1 2-3 0-2 2 0 4-2 2-1-1-2 4-4-3 0-13zM1109 337l1 1 0 14-6 4-1-1 1-2-1 1-3-1-1-6-5-2 3-3 5 2 3-1 3 1zM1095 308l-23 8-3 3-3 11-3-3 2-1 0-5-4 1-1-3 4-4 13-6 4 1-1-1 1-1 4 1-1-1 1-1 4 1-1-1 1-1 4 0zM1153 275l7-1 21 5 5-1 6 8-2 1-7-4-14-5-10-2-2 1zM1142 274l1-1 7 1-1 1zM1177 270l-3 1-12-2-11 0-1 1-1-1-46 0-1-1 2-2 66-1zM1153 250l-1 8-8-1-6-3-6 1-4-1-4 2-1-1 1-2 6-2 1-2 1 2 17-4zM1178 237l1 1-1 6-2-3zM1131 237l10-5 3 0 3 2-4 9-1-2-4 0zM1145 240l5-11 18 0 8 2-1 9-8 1-21 0zM1151 217l-1 10-2 3-11-6-8 1-3-2 3-4 1 1 14-5zM1151 213l1-1 23 1 1 1 0 10-10 2-15 0-1-1 2-8zM1179 203l1 1 0 25-1 1-3-5 2-6 0-6-2-6zM1152 197l1-1 20 0 3 2 0 10-4 2-19 0-1-1zM1179 185l1 1 0 11-1 1-3-5zM1150 186l2 8-1 3 1 15-1 1-13-6-8 1-6-1 1-2 5-1 2-2 1 1 5-2 1 1 7-3 3 1 0-4-9-5-1 1-3-2-5 0-5 2-1-1 1-2 12-2 8-3zM1150 186l9-6 16 0 1 1 0 12-1 1-22 0-2-2zM1176 171l-1 7-10 0-1-1 11-7zM1179 169l1 1 0 14-1 1-3-7 0-3zM1166 165l-16 10-2 6-8-5-2 1-1-2-5 1-2-1 1-2 5 0 1-2 1 1 6-1 3 5-1-4-5-6 1-1 6-1 17 0zM1182 162l0 2-3 1 1 1-4 4-4 1-9 6-5 1-7 7-2-1 3-4-2-4 1-1 13-3 11-5 2-5-3-1 3-2 2 0zM1147 154l0 5-2 2-7-1-7 1-1-1 1-3 14-5zM1179 138l1 1 0 10-1 1-3-4zM1179 124l1 1 0 10-1 1-3-6zM1179 108l1 1-1 10-3-5zM1441 99l31 0 2-1-32 0zM1361 99l21 0 1-1-22 0zM1293 98l0 1 26 0 0-1zM1200 98l0 1 51 0 0-1zM1310 83l11 0-2-1zM1202 83l48 0-1-1-45 0z"};
  const MOTTO = {"d":"M5.4 -14L5.4 0L2.4 0L2.4 -14ZM10.7 -0.9L11.1 0L5.3 0L5.3 -0.9ZM12.1 -4.1L11.2 0L7.3 0L8 -0.9Q9 -0.9 9.8 -1.2Q10.5 -1.6 11.1 -2.4Q11.6 -3.1 11.9 -4.1ZM2.4 -1.5L2.4 0L0.8 0L0.8 -0.2Q0.8 -0.2 1 -0.2Q1.1 -0.2 1.1 -0.2Q1.6 -0.2 2 -0.6Q2.4 -0.9 2.4 -1.5ZM2.4 -12.5L2.4 -12.5Q2.4 -13.1 2 -13.4Q1.6 -13.8 1.1 -13.8Q1.1 -13.8 1 -13.8Q0.8 -13.8 0.8 -13.8L0.8 -14L2.4 -14ZM5.3 -12.5L5.3 -14L6.9 -14L6.9 -13.8Q6.9 -13.8 6.8 -13.8Q6.7 -13.8 6.7 -13.8Q6.1 -13.8 5.8 -13.4Q5.4 -13.1 5.4 -12.5ZM24.5 -14L24.5 -5.2Q24.5 -3.8 25 -2.7Q25.4 -1.7 26.3 -1.1Q27.2 -0.6 28.4 -0.6Q29.6 -0.6 30.5 -1.1Q31.4 -1.6 31.8 -2.6Q32.3 -3.6 32.3 -4.9L32.3 -14L33.8 -14L33.8 -5.1Q33.8 -3.4 33.1 -2.2Q32.4 -1 31.1 -0.4Q29.8 0.3 28 0.3Q25.9 0.3 24.4 -0.4Q22.9 -1 22.2 -2.2Q21.5 -3.4 21.5 -5L21.5 -14ZM21.5 -14L21.5 -12.8L21.5 -12.8Q21.5 -13.2 21.2 -13.5Q20.9 -13.8 20.4 -13.8Q20.4 -13.8 20.3 -13.8Q20.1 -13.8 20.1 -13.8L20.1 -14ZM25.9 -14L25.9 -13.8Q25.9 -13.8 25.7 -13.8Q25.5 -13.8 25.5 -13.8Q25.1 -13.8 24.8 -13.5Q24.5 -13.2 24.5 -12.8L24.4 -12.8L24.4 -14ZM32.4 -14L32.4 -12.8L32.3 -12.8Q32.3 -13.2 32 -13.5Q31.7 -13.8 31.3 -13.8Q31.3 -13.8 31.1 -13.8Q30.9 -13.8 30.9 -13.8L30.9 -14ZM35.1 -14L35.1 -13.8Q35.1 -13.8 35 -13.8Q34.8 -13.8 34.8 -13.8Q34.4 -13.8 34.1 -13.5Q33.8 -13.2 33.8 -12.8L33.7 -12.8L33.7 -14ZM47.4 -14L56.5 -0L52.9 -0L43.9 -14ZM46.3 -1.4Q46.1 -1.2 46.2 -0.9Q46.2 -0.6 46.5 -0.4Q46.7 -0.2 47 -0.2Q47 -0.2 47.1 -0.2Q47.2 -0.2 47.2 -0.2L47.2 0L42.3 0L42.3 -0.2L42.6 -0.2Q43.2 -0.2 43.7 -0.6Q44.2 -0.9 44.6 -1.4ZM48.7 -7.2L49.7 -6.5L45.3 0L43.6 0ZM52 -1.4L55.6 -1.4Q55.9 -0.9 56.4 -0.6Q57 -0.2 57.6 -0.2L57.9 -0.2L57.9 0L51.1 0L51.1 -0.2Q51.1 -0.2 51.2 -0.2Q51.3 -0.2 51.3 -0.2Q51.7 -0.2 52 -0.6Q52.3 -1 52 -1.4ZM49.3 -14L49.3 -13.8Q49.3 -13.8 49.2 -13.8Q49 -13.8 49 -13.8Q48.8 -13.8 48.5 -13.6Q48.3 -13.4 48.2 -13.1Q48.2 -12.8 48.3 -12.6L44.8 -12.6Q44.5 -13.1 43.9 -13.4Q43.4 -13.8 42.8 -13.8L42.5 -13.8L42.5 -14ZM55.9 -14L51 -6.8L50.2 -7.8L54.2 -14ZM57.2 -14L57.2 -13.8L57 -13.8Q56.3 -13.8 55.8 -13.4Q55.3 -13.1 54.9 -12.6L53.3 -12.6Q53.4 -12.8 53.4 -13.1Q53.3 -13.4 53.1 -13.6Q52.9 -13.8 52.6 -13.8Q52.6 -13.8 52.5 -13.8Q52.3 -13.8 52.3 -13.8L52.3 -14ZM81.9 -14.3Q82.3 -14.3 82.9 -14.2Q83.5 -14.2 84.1 -14.1Q84.7 -14.1 85.2 -14Q85.7 -13.9 85.8 -13.8L85.6 -11.1L85.4 -11.1Q85.4 -12.2 84.6 -12.8Q83.9 -13.4 82.6 -13.4Q81.4 -13.4 80.7 -12.9Q80 -12.3 80 -11.5Q79.9 -10.9 80.3 -10.5Q80.7 -10 81.4 -9.7L85.2 -7.2Q86.1 -6.7 86.6 -5.8Q87 -5 87 -3.9Q86.9 -1.9 85.5 -0.8Q84.1 0.3 81.7 0.3Q80.8 0.3 80 0.1Q79.1 -0 78.5 -0.3Q77.9 -0.6 77.5 -0.9Q77.3 -1.4 77.3 -2Q77.4 -2.6 77.5 -3.3Q77.7 -3.9 78 -4.3L78.1 -4.3Q78.1 -3.3 78.5 -2.4Q79 -1.6 79.8 -1.1Q80.7 -0.5 81.9 -0.6Q83.2 -0.6 83.9 -1.2Q84.7 -1.9 84.7 -2.8Q84.7 -3.4 84.3 -3.9Q83.9 -4.4 83.1 -4.9L79.6 -7.2Q78.5 -7.8 78 -8.7Q77.6 -9.7 77.7 -10.8Q77.8 -11.8 78.3 -12.6Q78.8 -13.4 79.7 -13.8Q80.6 -14.3 81.9 -14.3ZM85.9 -14.1L85.8 -13.7L83.5 -13.7L83.5 -14.1ZM100 -14L100 -5.2Q100 -3.8 100.5 -2.7Q101 -1.7 101.8 -1.1Q102.7 -0.6 103.9 -0.6Q105.1 -0.6 106 -1.1Q106.9 -1.6 107.4 -2.6Q107.9 -3.6 107.9 -4.9L107.9 -14L109.3 -14L109.3 -5.1Q109.3 -3.4 108.6 -2.2Q107.9 -1 106.7 -0.4Q105.4 0.3 103.5 0.3Q101.4 0.3 100 -0.4Q98.5 -1 97.8 -2.2Q97 -3.4 97 -5L97 -14ZM97.1 -14L97.1 -12.8L97 -12.8Q97 -13.2 96.7 -13.5Q96.4 -13.8 96 -13.8Q96 -13.8 95.8 -13.8Q95.7 -13.8 95.7 -13.8L95.7 -14ZM101.4 -14L101.4 -13.8Q101.4 -13.8 101.3 -13.8Q101.1 -13.8 101.1 -13.8Q100.7 -13.8 100.4 -13.5Q100 -13.2 100 -12.8L100 -12.8L100 -14ZM107.9 -14L107.9 -12.8L107.9 -12.8Q107.9 -13.2 107.6 -13.5Q107.3 -13.8 106.8 -13.8Q106.8 -13.8 106.7 -13.8Q106.5 -13.8 106.5 -13.8L106.5 -14ZM110.7 -14L110.7 -13.8Q110.7 -13.8 110.5 -13.8Q110.4 -13.8 110.4 -13.8Q109.9 -13.8 109.6 -13.5Q109.3 -13.2 109.3 -12.8L109.3 -12.8L109.3 -14ZM123.5 -14L125.9 -14Q127.6 -14 128.7 -13.5Q129.8 -13 130.3 -12.1Q130.8 -11.3 130.9 -10.2Q130.9 -9.1 130.5 -8.3Q130.1 -7.5 129.5 -6.9Q128.8 -6.3 128 -6.1Q127.1 -5.8 126.2 -6Q125.3 -6.1 124.4 -6.7L124.4 -6.9Q124.4 -6.9 124.7 -6.9Q124.9 -6.9 125.3 -6.9Q125.7 -7 126.2 -7.2Q126.6 -7.5 127 -7.9Q127.3 -8.4 127.5 -9.1Q127.6 -9.4 127.7 -9.7Q127.7 -10.1 127.7 -10.3Q127.6 -11.6 127 -12.4Q126.3 -13.2 125.1 -13.2L123.7 -13.2Q123.7 -13.2 123.7 -13.4Q123.6 -13.6 123.6 -13.8Q123.5 -14 123.5 -14ZM123.8 -14L123.8 0L120.8 0L120.8 -14ZM120.8 -1.5L120.8 0L119.2 0L119.2 -0.2Q119.2 -0.2 119.4 -0.2Q119.5 -0.2 119.5 -0.2Q120 -0.2 120.4 -0.6Q120.7 -0.9 120.8 -1.5ZM120.8 -12.5L120.8 -12.5Q120.8 -13.1 120.4 -13.4Q120 -13.8 119.5 -13.8Q119.5 -13.8 119.4 -13.8Q119.3 -13.8 119.2 -13.8L119.2 -14L120.8 -14ZM123.7 -1.5L123.8 -1.5Q123.8 -0.9 124.2 -0.6Q124.5 -0.2 125 -0.2Q125.1 -0.2 125.2 -0.2Q125.3 -0.2 125.3 -0.2L125.3 0L123.7 0ZM143.8 -14L143.8 0L140.8 0L140.8 -14ZM149.1 -0.9L149.6 0L143.8 0L143.8 -0.9ZM148.4 -7.3L148.4 -6.5L143.8 -6.5L143.8 -7.3ZM149.3 -14L149.3 -13.1L143.8 -13.1L143.8 -14ZM150.6 -4.1L149.6 0L145.7 0L146.4 -0.9Q147.4 -0.9 148.2 -1.2Q149 -1.6 149.5 -2.4Q150 -3.1 150.4 -4.1ZM148.4 -6.5L148.4 -4.6L148.2 -4.6L148.2 -4.8Q148.2 -5.5 147.7 -6Q147.2 -6.5 146.5 -6.5L146.5 -6.5ZM148.4 -9.2L148.4 -7.3L146.5 -7.3L146.5 -7.3Q147.2 -7.3 147.7 -7.8Q148.2 -8.3 148.2 -9.1L148.2 -9.2ZM149.3 -13.2L149.3 -10.9L149.1 -10.9L149.1 -11.1Q149.1 -12 148.6 -12.6Q148 -13.1 147.1 -13.2L147.1 -13.2ZM149.3 -14.4L149.3 -13.8L146.9 -14Q147.3 -14 147.8 -14.1Q148.3 -14.1 148.7 -14.2Q149.2 -14.3 149.3 -14.4ZM140.9 -1.5L140.9 0L139.3 0L139.3 -0.2Q139.3 -0.2 139.4 -0.2Q139.5 -0.2 139.5 -0.2Q140.1 -0.2 140.4 -0.6Q140.8 -0.9 140.8 -1.5ZM140.9 -12.5L140.8 -12.5Q140.8 -13.1 140.4 -13.4Q140.1 -13.8 139.5 -13.8Q139.5 -13.8 139.4 -13.8Q139.3 -13.8 139.3 -13.8L139.3 -14L140.9 -14ZM163.3 -14L165.8 -14Q166.7 -14 167.6 -13.8Q168.5 -13.6 169.1 -13.2Q169.8 -12.7 170.2 -12Q170.6 -11.3 170.6 -10.2Q170.6 -9.4 170.2 -8.6Q169.9 -7.7 169.2 -7.1Q168.5 -6.5 167.3 -6.4Q168 -6.2 168.5 -5.7Q169 -5.2 169.4 -4.7Q169.4 -4.6 169.6 -4.3Q169.8 -4 170.1 -3.5Q170.4 -3 170.8 -2.6Q171.1 -2.1 171.4 -1.7Q171.8 -1.2 172.2 -0.8Q172.5 -0.5 172.9 -0.4Q173.3 -0.2 173.9 -0.2L173.9 0L171.9 0Q170.8 0 169.9 -0.2Q169.1 -0.4 168.4 -0.8Q167.7 -1.3 167.2 -2.1Q167 -2.3 166.8 -2.7Q166.7 -3.1 166.5 -3.5Q166.3 -3.9 166.1 -4.3Q165.9 -4.7 165.7 -5Q165.6 -5.3 165.5 -5.5Q165.3 -6.1 164.9 -6.5Q164.6 -6.8 164.2 -6.8L164.2 -7Q164.2 -7 164.4 -7Q164.6 -7 164.8 -7Q165.3 -7 165.8 -7.3Q166.4 -7.5 166.8 -8Q167.2 -8.5 167.3 -9.4Q167.4 -9.5 167.4 -9.8Q167.4 -10 167.4 -10.3Q167.3 -11.8 166.7 -12.4Q166 -13.1 165 -13.1Q164.8 -13.1 164.4 -13.1Q164.1 -13.1 163.8 -13.1Q163.6 -13.1 163.5 -13.1Q163.5 -13.1 163.4 -13.4Q163.4 -13.6 163.3 -13.8Q163.3 -14 163.3 -14ZM163.5 -14L163.5 0L160.5 0L160.5 -14ZM160.6 -1.5L160.6 0L159 0L159 -0.2Q159 -0.2 159.1 -0.2Q159.2 -0.2 159.2 -0.2Q159.8 -0.2 160.1 -0.6Q160.5 -0.9 160.5 -1.5ZM160.6 -12.5L160.5 -12.5Q160.5 -13.1 160.1 -13.4Q159.8 -13.8 159.2 -13.8Q159.2 -13.8 159.1 -13.8Q159 -13.8 159 -13.8L159 -14L160.6 -14ZM163.5 -1.5L163.5 -1.5Q163.5 -0.9 163.9 -0.6Q164.3 -0.2 164.8 -0.2Q164.8 -0.2 164.9 -0.2Q165 -0.2 165 -0.2L165 0L163.5 0ZM197.2 -14L197.2 -5.2Q197.2 -3.8 197.6 -2.7Q198.1 -1.7 199 -1.1Q199.8 -0.6 201 -0.6Q202.3 -0.6 203.1 -1.1Q204 -1.6 204.5 -2.6Q205 -3.6 205 -4.9L205 -14L206.4 -14L206.4 -5.1Q206.4 -3.4 205.7 -2.2Q205.1 -1 203.8 -0.4Q202.5 0.3 200.7 0.3Q198.5 0.3 197.1 -0.4Q195.6 -1 194.9 -2.2Q194.2 -3.4 194.2 -5L194.2 -14ZM194.2 -14L194.2 -12.8L194.2 -12.8Q194.2 -13.2 193.8 -13.5Q193.5 -13.8 193.1 -13.8Q193.1 -13.8 192.9 -13.8Q192.8 -13.8 192.8 -13.8L192.8 -14ZM198.5 -14L198.5 -13.8Q198.5 -13.8 198.4 -13.8Q198.2 -13.8 198.2 -13.8Q197.8 -13.8 197.5 -13.5Q197.2 -13.2 197.2 -12.8L197.1 -12.8L197.1 -14ZM205.1 -14L205.1 -12.8L205 -12.8Q205 -13.2 204.7 -13.5Q204.4 -13.8 203.9 -13.8Q203.9 -13.8 203.8 -13.8Q203.6 -13.8 203.6 -13.8L203.6 -14ZM207.8 -14L207.8 -13.8Q207.8 -13.8 207.7 -13.8Q207.5 -13.8 207.5 -13.8Q207.1 -13.8 206.7 -13.5Q206.4 -13.2 206.4 -12.8L206.4 -12.8L206.4 -14ZM217.6 -14.3L230.4 -2.1L230.6 0.3L217.8 -11.9ZM217.7 -1.4L217.7 0L216 0L216 -0.2Q216 -0.2 216.2 -0.2Q216.4 -0.2 216.4 -0.2Q216.9 -0.2 217.3 -0.6Q217.6 -0.9 217.6 -1.4ZM220.5 -1.4Q220.5 -0.9 220.9 -0.6Q221.2 -0.2 221.7 -0.2Q221.7 -0.2 221.9 -0.2Q222.1 -0.2 222.1 -0.2L222.1 0L220.4 0L220.4 -1.4ZM217.6 -14.3L220.5 -11.2L220.5 0L217.6 0L217.6 -11.8Q217.6 -12.9 217.5 -13.6Q217.4 -14.3 217.4 -14.3ZM230.5 -14L230.5 -2.3Q230.5 -1.5 230.6 -0.9Q230.7 -0.4 230.7 -0Q230.8 0.3 230.8 0.3L230.6 0.3L227.7 -3L227.7 -14ZM232.1 -14L232.1 -13.8Q232.1 -13.8 232 -13.8Q231.8 -13.8 231.8 -13.8Q231.3 -13.8 230.9 -13.4Q230.6 -13.1 230.5 -12.6L230.5 -12.6L230.5 -14ZM226.1 -14L227.7 -14L227.7 -12.6L227.7 -12.6Q227.7 -13.1 227.3 -13.4Q227 -13.8 226.5 -13.8Q226.5 -13.8 226.3 -13.8Q226.1 -13.8 226.1 -13.8ZM247.8 -14Q250.2 -14 251.9 -13.2Q253.6 -12.3 254.6 -10.7Q255.5 -9.2 255.5 -7Q255.5 -4.8 254.6 -3.3Q253.6 -1.7 251.9 -0.8Q250.2 0 247.8 0L243.1 0L243.1 -0.8Q243.6 -0.8 244.3 -0.8Q244.9 -0.8 245.5 -0.8Q246.1 -0.8 246.6 -0.8Q247 -0.8 247.3 -0.8Q247.6 -0.8 247.6 -0.8Q249 -0.8 250.1 -1.6Q251.1 -2.3 251.7 -3.7Q252.2 -5.1 252.2 -7Q252.2 -8.9 251.7 -10.3Q251.1 -11.7 250.1 -12.4Q249 -13.2 247.6 -13.2Q247.6 -13.2 247.3 -13.2Q247 -13.2 246.5 -13.2Q246 -13.2 245.4 -13.2Q244.8 -13.2 244.1 -13.2Q243.5 -13.2 242.9 -13.2L242.9 -14ZM245.1 -14L245.1 0L242.1 0L242.1 -14ZM242.2 -1.5L242.2 0L240.6 0L240.6 -0.2Q240.6 -0.2 240.7 -0.2Q240.8 -0.2 240.8 -0.2Q241.4 -0.2 241.7 -0.6Q242.1 -0.9 242.1 -1.5ZM242.2 -12.5L242.1 -12.5Q242.1 -13.1 241.7 -13.4Q241.4 -13.8 240.8 -13.8Q240.8 -13.8 240.7 -13.8Q240.6 -13.8 240.6 -13.8L240.6 -14L242.2 -14ZM270.4 -14.4L276.9 -0.1L273.3 -0.1L269.2 -10.5ZM266.1 -1.5Q265.9 -1.1 266 -0.8Q266.1 -0.5 266.4 -0.3Q266.6 -0.2 266.8 -0.2L267 -0.2L267 0L262.7 0L262.7 -0.2Q262.7 -0.2 262.8 -0.2Q262.9 -0.2 262.9 -0.2Q263.4 -0.2 263.9 -0.5Q264.4 -0.8 264.7 -1.5ZM270.4 -14.4L270.5 -12L265.5 -0.1L264 -0.1L269.2 -11.8Q269.3 -11.9 269.4 -12.2Q269.6 -12.6 269.8 -13Q269.9 -13.4 270.1 -13.8Q270.2 -14.2 270.2 -14.4ZM272.5 -4.8L272.5 -3.9L266.6 -3.9L266.6 -4.8ZM272.8 -1.5L276.3 -1.5Q276.6 -0.8 277.1 -0.5Q277.6 -0.2 278 -0.2Q278 -0.2 278.1 -0.2Q278.2 -0.2 278.2 -0.2L278.2 0L271.8 0L271.8 -0.2L272 -0.2Q272.4 -0.2 272.7 -0.5Q273 -0.9 272.8 -1.5ZM290.2 -14.3Q290.6 -14.3 291.2 -14.2Q291.8 -14.2 292.4 -14.1Q293 -14.1 293.5 -14Q294 -13.9 294.1 -13.8L293.9 -11.1L293.7 -11.1Q293.7 -12.2 292.9 -12.8Q292.2 -13.4 290.9 -13.4Q289.7 -13.4 289 -12.9Q288.3 -12.3 288.3 -11.5Q288.2 -10.9 288.6 -10.5Q289 -10 289.7 -9.7L293.5 -7.2Q294.4 -6.7 294.9 -5.8Q295.3 -5 295.3 -3.9Q295.2 -1.9 293.8 -0.8Q292.4 0.3 290 0.3Q289.1 0.3 288.3 0.1Q287.4 -0 286.8 -0.3Q286.2 -0.6 285.8 -0.9Q285.6 -1.4 285.6 -2Q285.7 -2.6 285.8 -3.3Q286 -3.9 286.3 -4.3L286.4 -4.3Q286.4 -3.3 286.8 -2.4Q287.3 -1.6 288.1 -1.1Q289 -0.5 290.2 -0.6Q291.5 -0.6 292.2 -1.2Q293 -1.9 293 -2.8Q293 -3.4 292.6 -3.9Q292.2 -4.4 291.4 -4.9L287.9 -7.2Q286.8 -7.8 286.3 -8.7Q285.9 -9.7 286 -10.8Q286.1 -11.8 286.6 -12.6Q287.1 -13.4 288 -13.8Q288.9 -14.3 290.2 -14.3ZM294.2 -14.1L294.1 -13.7L291.8 -13.7L291.8 -14.1Z","w":296.2};
  const WORD = {"d":"M25.9 -70L37.9 -70Q46.5 -70 51.9 -67.5Q57.2 -65 59.9 -60.7Q62.5 -56.3 62.7 -50.8Q62.9 -45.7 61 -41.5Q59.1 -37.3 55.8 -34.5Q52.5 -31.7 48.2 -30.5Q44 -29.2 39.5 -29.9Q34.9 -30.5 30.6 -33.3L30.6 -34.3Q30.6 -34.3 31.9 -34.3Q33.1 -34.3 35 -34.7Q37 -35.1 39.2 -36.2Q41.3 -37.3 43.2 -39.6Q45.1 -41.9 46.1 -45.7Q46.5 -47 46.7 -48.7Q46.8 -50.3 46.7 -51.7Q46.6 -58.1 43.2 -62Q39.9 -65.8 33.8 -65.8L26.9 -65.8Q26.9 -65.8 26.7 -66.8Q26.4 -67.9 26.2 -69Q25.9 -70 25.9 -70ZM27.2 -70L27.2 0L12.2 0L12.2 -70ZM12.5 -7.3L12.5 0L4.5 0L4.5 -1Q4.6 -1 5.2 -1Q5.7 -1 5.8 -1Q8.4 -1 10.2 -2.9Q12.1 -4.7 12.2 -7.3ZM12.5 -62.7L12.2 -62.7Q12.2 -65.3 10.3 -67.2Q8.4 -69 5.8 -69Q5.7 -69 5.2 -69Q4.7 -69 4.6 -69L4.5 -70L12.5 -70ZM26.9 -7.3L27.2 -7.3Q27.3 -4.7 29.1 -2.9Q31 -1 33.6 -1Q33.7 -1 34.2 -1Q34.8 -1 34.9 -1L34.9 0L26.9 0ZM144.9 -70L144.9 0L129.9 0L129.9 -70ZM97.5 -70L97.5 0L82.5 0L82.5 -70ZM130.8 -37L130.8 -32.7L96.5 -32.7L96.5 -37ZM82.8 -7.3L82.8 0L74.8 0L74.8 -1Q74.8 -1 75.5 -1Q76.1 -1 76.1 -1Q78.7 -1 80.6 -2.9Q82.4 -4.7 82.5 -7.3ZM82.8 -62.7L82.5 -62.7Q82.4 -65.3 80.6 -67.2Q78.7 -69 76.1 -69Q76.1 -69 75.5 -69Q74.8 -69 74.8 -69L74.8 -70L82.8 -70ZM97.2 -7.3L97.5 -7.3Q97.6 -4.7 99.5 -2.9Q101.3 -1 103.9 -1Q103.9 -1 104.5 -1Q105.1 -1 105.2 -1L105.2 0L97.2 0ZM97.2 -62.7L97.2 -70L105.2 -70L105.2 -69Q105.1 -69 104.5 -69Q103.9 -69 103.9 -69Q101.3 -69 99.5 -67.2Q97.6 -65.3 97.5 -62.7ZM130.2 -7.3L130.2 0L122.2 0L122.2 -1Q122.3 -1 122.9 -1Q123.5 -1 123.5 -1Q126.1 -1 128 -2.9Q129.9 -4.7 129.9 -7.3ZM130.2 -62.7L129.9 -62.7Q129.9 -65.3 128 -67.2Q126.1 -69 123.5 -69Q123.5 -69 122.9 -69Q122.3 -69 122.2 -69L122.2 -70L130.2 -70ZM144.6 -7.3L144.9 -7.3Q145 -4.7 146.9 -2.9Q148.7 -1 151.3 -1Q151.3 -1 152 -1Q152.6 -1 152.6 -1L152.6 0L144.6 0ZM144.6 -62.7L144.6 -70L152.6 -70L152.6 -69Q152.6 -69 152 -69Q151.3 -69 151.3 -69Q148.7 -69 146.9 -67.2Q145 -65.3 144.9 -62.7ZM197.2 -72L229.9 -0.6L211.9 -0.6L191.1 -52.7ZM175.7 -7.3Q174.9 -5.3 175.4 -3.9Q175.9 -2.5 177.1 -1.8Q178.3 -1 179.5 -1L180.4 -1L180.4 0L159 0L159 -1Q159 -1 159.4 -1Q159.9 -1 159.9 -1Q162.2 -1 164.7 -2.5Q167.1 -3.9 168.7 -7.3ZM197.2 -72L197.6 -59.8L172.8 -0.3L165.5 -0.3L191.4 -58.9Q191.7 -59.5 192.5 -61.2Q193.2 -62.8 194.1 -64.9Q194.9 -67 195.6 -69Q196.3 -70.9 196.3 -72ZM207.7 -23.8L207.7 -19.6L178.3 -19.6L178.3 -23.8ZM209.2 -7.3L226.7 -7.3Q228.4 -3.9 230.8 -2.5Q233.2 -1 235.5 -1Q235.5 -1 235.9 -1Q236.3 -1 236.3 -1L236.3 0L204.5 0L204.5 -1L205.4 -1Q207.4 -1 208.9 -2.6Q210.4 -4.3 209.2 -7.3ZM264.4 -70L277.3 -70Q281.8 -70 286.1 -69Q290.4 -68 293.8 -65.8Q297.1 -63.6 299.1 -60Q301.1 -56.4 301.1 -51.1Q301.1 -46.9 299.4 -42.8Q297.6 -38.6 294 -35.7Q290.4 -32.7 284.7 -32.1Q287.9 -31.1 290.5 -28.5Q293.2 -25.9 294.9 -23.3Q295 -23.1 296.1 -21.5Q297.1 -19.9 298.6 -17.6Q300.2 -15.2 301.9 -12.8Q303.6 -10.4 305 -8.6Q307.2 -5.9 309 -4.2Q310.8 -2.6 312.8 -1.9Q314.8 -1.1 317.4 -1L317.4 0L307.6 0Q302.2 0 297.8 -1Q293.4 -1.9 290 -4.2Q286.6 -6.5 284.1 -10.4Q283.3 -11.6 282.4 -13.5Q281.4 -15.3 280.4 -17.4Q279.4 -19.5 278.4 -21.5Q277.5 -23.4 276.8 -25Q276.1 -26.6 275.8 -27.5Q274.5 -30.7 272.8 -32.3Q271 -33.9 269 -34.2L269 -35.2Q269.3 -35.2 270.2 -35.2Q271.1 -35.2 272.1 -35.2Q274.8 -35.2 277.4 -36.3Q279.9 -37.4 281.9 -39.9Q283.9 -42.4 284.7 -46.8Q284.9 -47.7 285 -48.9Q285.2 -50.1 285.1 -51.6Q284.8 -58.8 281.5 -62.2Q278.2 -65.5 273.3 -65.6Q271.9 -65.7 270.2 -65.7Q268.6 -65.6 267.2 -65.6Q265.9 -65.6 265.4 -65.6Q265.4 -65.7 265.1 -66.8Q264.9 -67.8 264.6 -68.9Q264.4 -70 264.4 -70ZM265.7 -70L265.7 0L250.7 0L250.7 -70ZM251 -7.3L251 0L243 0L243 -1Q243.1 -1 243.6 -1Q244.2 -1 244.3 -1Q246.9 -1 248.8 -2.9Q250.6 -4.7 250.7 -7.3ZM251 -62.7L250.7 -62.7Q250.6 -65.3 248.8 -67.2Q246.9 -69 244.3 -69Q244.2 -69 243.6 -69Q243.1 -69 243 -69L243 -70L251 -70ZM265.4 -7.3L265.7 -7.3Q265.7 -4.7 267.6 -2.9Q269.5 -1 272.1 -1Q272.3 -1 272.8 -1Q273.3 -1 273.3 -1L273.3 0L265.4 0ZM362.4 -71.4Q374.4 -71.4 383.2 -67Q392.1 -62.5 397 -54.4Q401.8 -46.3 401.8 -35Q401.8 -23.8 397 -15.7Q392.1 -7.5 383.2 -3Q374.4 1.4 362.4 1.4Q350.4 1.4 341.5 -3Q332.7 -7.5 327.9 -15.6Q323.1 -23.7 323.1 -35Q323.1 -46.2 327.9 -54.4Q332.7 -62.5 341.5 -67Q350.4 -71.4 362.4 -71.4ZM362.4 -2.8Q369.5 -2.8 374.6 -6.8Q379.7 -10.7 382.5 -17.9Q385.3 -25.1 385.3 -35Q385.3 -44.9 382.5 -52.1Q379.7 -59.3 374.6 -63.2Q369.5 -67.2 362.4 -67.2Q355.4 -67.2 350.2 -63.2Q345.1 -59.3 342.3 -52.1Q339.5 -44.9 339.5 -35Q339.5 -25.1 342.3 -17.9Q345.1 -10.7 350.2 -6.8Q355.4 -2.8 362.4 -2.8ZM438.8 -71.4Q440.8 -71.4 443.8 -71.2Q446.7 -71 449.9 -70.7Q453 -70.3 455.4 -70Q457.7 -69.6 458.6 -69.2L457.4 -55.7L456.4 -55.7Q456.4 -60.9 452.6 -64.1Q448.7 -67.2 442.3 -67.2Q436.5 -67.2 433 -64.4Q429.4 -61.6 429.2 -57.6Q429.1 -54.6 431.1 -52.4Q433.1 -50.2 436.2 -48.3L455.3 -35.9Q459.9 -33.3 462.2 -29.1Q464.6 -24.9 464.3 -19.3Q463.8 -9.5 456.8 -4Q449.8 1.4 437.8 1.4Q433.4 1.4 429.2 0.7Q425.1 -0.1 421.9 -1.5Q418.7 -2.8 416.8 -4.7Q416 -6.9 416.1 -10Q416.2 -13.1 417.1 -16.3Q417.9 -19.5 419.2 -21.6L420.1 -21.6Q419.7 -16.5 422 -12.2Q424.2 -7.8 428.6 -5.2Q432.9 -2.7 438.9 -2.8Q445.5 -2.9 449.1 -6.2Q452.7 -9.4 452.7 -14Q452.7 -17.1 450.9 -19.6Q449 -22.1 444.8 -24.4L427.3 -36Q422 -39 419.6 -43.7Q417.2 -48.4 417.7 -53.9Q418.2 -59.1 420.8 -63Q423.4 -67 428 -69.2Q432.5 -71.4 438.8 -71.4ZM458.7 -70.4L458.5 -68.3L446.7 -68.3L446.7 -70.4Z","w":468.9};
  function svgNode(tag, props, ...kids) { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); n.append(...kids); return n; }
  const crest = () => svgNode('svg', { viewBox: '100 70 2230 1990', class: 'sog-crest', role: 'img', 'aria-label': 'Kupferstich: der Leuchtturm von Alexandria' },
    ...['t', 'n'].map((k) => svgNode('path', { d: PLATE[k], class: 'sog-plate-' + k, fill: 'currentColor', 'fill-rule': 'evenodd' })));
  const motto = () => svgNode('svg', { viewBox: `0 -16 ${MOTTO.w} 18`, class: 'sog-motto', role: 'img', 'aria-label': 'Lux super undas' }, svgNode('path', { d: MOTTO.d, fill: 'currentColor' }));
  const paperName = () => load('offline', {}).name || 'Pharos';
  // „Pharos“ ist gezeichnet, ein eigener Name wird gesetzt
  const nameplate = () => (norm(paperName()) === 'pharos' ? svgNode('svg', { viewBox: `-3 -76 ${WORD.w + 6} 79`, class: 'sog-word', role: 'img', 'aria-label': 'Pharos' }, svgNode('path', { d: WORD.d, fill: 'currentColor' })) : paperName());

  // ───────────── Mein Geschmack: ein eigener kleiner Algorithmus ─────────────
  // Er kennt nur deine Daumen. Klicks, Lesezeit und das, was andere mögen, zählen nicht.
  // Alles liegt auf deinem Gerät, du kannst jede Bewertung ansehen und löschen.
  const STOP = new Set(('aber alle allem allen alles also andere anderen beim bist dabei damit dann darf dass dein deine deinen dem denn deren dich dies diese diesem diesen dieser dieses doch dort durch eine einem einen einer eines erst etwas euch euer für ganz gegen geht gibt habe haben hast hatte hier hinter ihre ihren immer jede jeden jeder jetzt kann kein keine keinen könnte machen macht mehr mein meine meinen meiner mich nach neue neuen neuer nicht nichts noch nur oder ohne über schon sehr seid sein seine seinen seit selbst sich sind solche soll sollte sondern teil unser unsere unter viel viele wann warum wegen weil welche wenn werden wieder will wird wirklich wurde zwei zwischen jahr jahre tage heute video folge '
    + 'about after again against been before being best could does doing done down each ever every from getting going good have here into itself just know like made make many more most much need never only other over people really same should some someone something still such than that their them then there these they thing things think this those through today under until very want week well were what when where which while will with without would year years your youre anyone first after finally guys help question').split(' '));
  const wordsOf = (t) => [...new Set((t || '').match(/[\p{L}][\p{L}\d-]{3,}|\b[A-Z][A-Z\d]{2,}\b/gu) || [])].filter((x) => !STOP.has(x.toLowerCase()));
  const verdicts = () => load('liking', []);
  const rated = (id) => verdicts().find((x) => x.id === id)?.r || 0;
  let model = null;
  function learn() {
    const all = verdicts();
    if (model && model.of === all.length && model.last === JSON.stringify(all[all.length - 1] || 0)) return model;
    model = { of: all.length, last: JSON.stringify(all[all.length - 1] || 0), ch: new Map(), word: new Map() };
    const put = (map, k, name, r, w) => { const x = map.get(k) || { name, sum: 0, n: 0, w: 0 }; x.sum += r * w; x.w += w; x.n += 1; map.set(k, x); };
    for (const x of all) {
      const w = 0.5 ** ((Date.now() - x.at) / 864e5 / 90); // nach drei Monaten zählt eine Bewertung nur noch halb
      put(model.ch, norm(x.c), x.c, x.r, w);
      for (const t of wordsOf(x.t)) put(model.word, t.toLowerCase(), t, x.r, w);
    }
    return model;
  }
  const lean = (x, calm0) => (x ? x.sum / (x.w + calm0) : 0);
  // Zwischen -1 und 1: erst der Kanal, dann die Wörter im Titel
  function like(v) {
    const m = learn();
    const words = wordsOf(v.title).map((t) => lean(m.word.get(t.toLowerCase()), 2)).filter(Boolean).sort((a, b) => Math.abs(b) - Math.abs(a)).slice(0, 3);
    return Math.max(-1, Math.min(1, 0.65 * lean(m.ch.get(norm(v.channel)), 1.2) + 0.6 * (words.length ? words.reduce((a, b) => a + b, 0) / Math.sqrt(words.length) : 0) + 0.8 * kShared(v)));
  }
  const isNew = (v) => !learn().ch.has(norm(v.channel));
  // Ein Thema wird erst genannt, wenn es mindestens zweimal gut ankam
  function topicOf(v) {
    const m = learn();
    const best = wordsOf(v.title).map((t) => m.word.get(t.toLowerCase())).filter((x) => x && x.n > 1 && lean(x, 2) >= 0.35).sort((a, b) => b.sum - a.sum)[0];
    return best ? best.name : '';
  }
  function rate(v, r) {
    const rest = verdicts().filter((x) => x.id !== v.id);
    save('liking', (r ? [...rest, { id: v.id, t: v.title, c: v.channel, r, at: Date.now() }] : rest).slice(-600));
    if (v.title) kNote('daumen', v, { v: r });
    model = null;
  }
  const THUMB = { 1: 'M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.280a2 2 0 0 0 2-1.700l1.380-9a2 2 0 0 0-2-2.300zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3', '-1': 'M10 15v4a3 3 0 0 0 3 3l4-9V2H5.720a2 2 0 0 0-2 1.700l-1.380 9a2 2 0 0 0 2 2.300zm7-13h2.670A2.310 2.310 0 0 1 22 4v7a2.310 2.310 0 0 1-2.330 2H17' };
  function thumb(r) {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    const p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', THUMB[r]);
    s.append(p);
    return s;
  }
  const SAID = { 1: 'Mehr davon', '-1': 'Weniger davon' };
  // Nochmal antippen nimmt die Bewertung zurück. Es wird nichts neu geladen, nur die Zeile ändert sich.
  function thumbs(v, big, after) {
    const box = el('span', { className: big ? 'sog-verdict' : 'sog-thumbs', role: 'group', 'aria-label': 'War das interessant?' });
    const b = [1, -1].map((r) => {
      const name = r > 0 ? 'Interessant' : 'Nicht so interessant';
      const x = el('button', { type: 'button', 'aria-label': `${name}: ${v.title}` }, thumb(r), ...(big ? [r > 0 ? 'Interessant' : 'Nicht so'] : []));
      x.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); rate(v, rated(v.id) === r ? 0 : r); paint(); after?.(rated(v.id)); });
      return x;
    });
    const paint = () => { const now = rated(v.id); b.forEach((x, i) => x.setAttribute('aria-pressed', String(now === [1, -1][i]))); };
    paint();
    box.append(...b);
    return box;
  }
  // Lesezeichen: leer heißt frei, gefüllt heißt vorgemerkt. Der Text bleibt für die Sprachausgabe erhalten.
  const burst = (b) => { b.classList.remove('sog-burst'); void b.offsetWidth; b.classList.add('sog-burst'); setTimeout(() => b.classList.remove('sog-burst'), 700); };
  function saveButton(v, flip) {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    const p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', 'M18.500 21 12 16.300 5.500 21V5A2.300 2.300 0 0 1 7.800 2.700h8.400A2.300 2.300 0 0 1 18.500 5z');
    s.append(p);
    const text = el('span', { className: 'sog-vh' });
    const b = el('button', { type: 'button', className: 'sog-save' }, s, text);
    const paint = () => { const on = onList(v.id); b.setAttribute('aria-pressed', String(on)); text.textContent = on ? '✓ Vorgemerkt' : 'Vormerken'; };
    paint();
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); burst(b); flip(paint); });
    return b;
  }
  // Teilen: das gewohnte iPhone-Symbol, ruft navigator.share direkt im Tipp auf, sonst Link kopieren
  function shareButton(title, url) {
    const kId = (/\/comments\/([a-z0-9]+)/i.exec(url) || [])[1];
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    const box = document.createElementNS(ns, 'path');
    box.setAttribute('d', 'M8.500 9.500H7.300A2.300 2.300 0 0 0 5 11.800v6.900A2.300 2.300 0 0 0 7.300 21h9.400A2.300 2.300 0 0 0 19 18.700v-6.900a2.300 2.300 0 0 0-2.300-2.300h-1.200');
    const arrow = document.createElementNS(ns, 'path');
    arrow.setAttribute('d', 'M12 14.500V2.800M8.300 6.400 12 2.700l3.700 3.700');
    s.append(box, arrow);
    const b = el('button', { type: 'button', className: 'sog-save sog-share', 'aria-label': 'Teilen' }, s);
    const copied = () => { b.setAttribute('aria-label', 'Link kopiert'); box.setAttribute('d', 'M5.500 12.500 10 17l8.500-9'); arrow.setAttribute('d', ''); setTimeout(() => { b.setAttribute('aria-label', 'Teilen'); box.setAttribute('d', 'M8.500 9.500H7.300A2.300 2.300 0 0 0 5 11.800v6.900A2.300 2.300 0 0 0 7.300 21h9.400A2.300 2.300 0 0 0 19 18.700v-6.900a2.300 2.300 0 0 0-2.300-2.300h-1.200'); arrow.setAttribute('d', 'M12 14.500V2.800M8.300 6.400 12 2.700l3.700 3.700'); }, 1600); };
    const copy = () => navigator.clipboard?.writeText(url).then(copied, () => {});
    b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation(); burst(b);
      if (kId) kNote('teilen', { id: kId, title, channel: '' });
      if (typeof navigator.share !== 'function') { copy(); return; }
      navigator.share({ title, url }).catch((err) => { if (err?.name !== 'AbortError') copy(); });
    });
    return b;
  }
  const askVerdict = (v) => el('div', { className: 'sog-ask' }, el('p', {}, 'War das interessant?'), thumbs(v, true));
  function tasteView() {
    const m = learn();
    const rows = (dir) => [...[...m.ch.values()].map((x) => [x.name, lean(x, 1.2), x.n]), ...[...m.word.values()].filter((x) => x.n > 1).map((x) => [`„${x.name}“`, lean(x, 2), x.n])]
      .filter((x) => x[1] * dir > 0.2).sort((a, b) => dir * (b[1] - a[1])).slice(0, 10);
    const part = (title, dir) => { const l = rows(dir); return l.length ? [el('h3', {}, title), ...l.map(([name, , n]) => el('div', { className: 'sog-row' }, el('span', {}, name), el('small', {}, n === 1 ? '1 Bewertung' : `${n} Bewertungen`)))] : []; };
    const all = verdicts().slice().reverse();
    const log = all.slice(0, 30).map((x) => { const row = el('div', { className: 'sog-row' }, el('span', {}, x.t, el('small', {}, `${x.c}, ${x.r > 0 ? 'interessant' : 'nicht so'}`))); row.append(el('button', { type: 'button', 'aria-label': `Bewertung löschen: ${x.t}`, onclick: () => { rate({ id: x.id }, 0); row.remove(); } }, 'Löschen')); return row; });
    openLayer(el('h2', {}, 'Mein Geschmack'),
      el('p', {}, kompass() ? 'Deine Daumen zählen am meisten. Dazu lernt die App still mit, was du liest, merkst und suchst, und nutzt dein Profil aus dem Kompass. Ein Teil bleibt immer für Neues frei.' : all.length ? 'Nur deine Daumen zählen, keine Klicks und keine Zeit. Ein Teil bleibt immer für Neues frei, damit es nicht eintönig wird.' : 'Noch leer. Tipp bei einem Beitrag auf einen Daumen, dann lernt deine Auswahl mit.'),
      ...part('Davon mehr', 1), ...part('Davon weniger', -1),
      ...(log.length ? [el('h3', {}, 'Deine letzten Bewertungen'), ...log] : []), el('h3', {}, ''),
      ...(all.length ? [btn('Alles vergessen', () => { save('liking', []); model = null; tasteView(); })] : []),
      ...kompassSection(tasteView),
      btn('Fertig', () => { closeLayer(); refreshView(); }, true));
  }

  const refreshView = () => { if (view.page !== 'original') render(); };

  // ───────────── KI und Werbung ─────────────
  // Punkte für typische Merkmale. Ab 4 raus, ab 2 nach hinten mit Hinweis.
  const count = (re, t) => (t.match(re) || []).length;
  function aiPoints(title, text) {
    let n = 0;
    if (/(written|made|created|generated|drafted) (entirely |fully )?(with|by|using) (the help of )?(ai|chatgpt|claude|gemini|an? llm)\b|\bai[- ]generated (post|text|story|image|art|video|song)|(mit|von) (ki|chatgpt) (erstellt|geschrieben|generiert)|as an ai language model/i.test(text)) n += 4;
    n += Math.min(2, Math.floor(count(/—/g, text) / 3));
    n += Math.min(2, count(/\b(it|this|that)['’]?s not (just |only |about )?[^.!?\n]{2,60}[,;.—–-]+ ?(it|this|that)['’]?s\b|\bnot because [^.\n]{3,60}, but because\b|\bes geht nicht (nur )?um [^.\n]{3,60}, sondern um\b/gi, text));
    n += Math.min(3, count(/\b(let that sink in|here['’]s the (thing|kicker|truth)|the best part\?|the result\?|in today['’]s (fast-paced|digital)|game[- ]changer|delve|a testament to|rich tapestry|ever-evolving|unlock (the|your) (power|potential)|needle-mover|in der heutigen schnelllebigen)\b/gi, text));
    if (count(/^\s*(#+\s*|\*\*)?[\p{Extended_Pictographic}]/gmu, text) >= 3) n += 2;
    if (count(/^\s*(#{1,4} |\*\*[^*\n]{3,60}\*\*:?\s*$)/gm, text) >= 4 && text.length < 5000) n += 1;
    if (/(would love to hear|curious (to hear|how|what|if)|what are your thoughts|let me know in the comments)[^\n]{0,120}$/i.test(text.trim()) && n > 0) n += 1;
    return n;
  }
  function adPoints(d, title, text) {
    let n = 0;
    const all = title + ' ' + text;
    if (/\b(sponsored|promo(tion)?|advert(isement)?|affiliate|anzeige|werbung|self[- ]promo)/i.test(d.link_flair_text || '')) n += 4;
    if (/[?&](ref|aff|affiliate|tag|via|partner)=|amzn\.to|\butm_(source|campaign)=|linktr\.ee/i.test((d.url || '') + ' ' + text)) n += 2;
    if (/\b(promo|discount|coupon|referral|rabatt|gutschein)[- ]?code\b|\buse (my )?code\b|\baffiliate link|\d+ ?% off\b|limited[- ]time offer/i.test(all)) n += 3;
    n += Math.min(4, 2 * count(/\b(join (the|our) waitlist|sign up (for free|here|now)|free trial|check out (my|our) (app|tool|site|website|saas|newsletter|channel|course|startup|product)|link in (bio|profile|comments)|dm me (for|if)|early access|we just launched|I (built|made) (an? )?(app|tool|saas|platform|extension) (that|to|for))\b/gi, all));
    const host = (d.domain || '').replace(/^www\./, '').split('.')[0].toLowerCase();
    if (!d.is_self && host.length > 4 && norm(d.author).replace(/[^a-z0-9]/g, '').includes(host.replace(/[^a-z0-9]/g, ''))) n += 4; // verlinkt die eigene Seite
    return n;
  }
  const WHY = { ad: 'Werbung', ai: 'KI-Text', you: 'von dir gesperrt', bot: 'Bot' };
  function judge(d, title, text) {
    if (load('allowed', []).includes(d.id)) return {};
    if (load('authors', []).includes(norm(d.author))) return { out: 'you' };
    if (d.promoted || d.is_created_from_ads_ui || d.adserver_click_url) return { out: 'ad', hard: true };
    const ad = adPoints(d, title, text);
    const ai = aiPoints(title, text) + (/^(ai|ki)([- ](generated|art|video|content|slop|generiert))?$/i.test((d.link_flair_text || '').trim()) ? 4 : 0);
    if (ad >= 4) return { out: 'ad' };
    if (ai >= 4) return { out: 'ai' };
    return ad >= 2 ? { doubt: 'Werbeverdacht' } : ai >= 2 ? { doubt: 'KI-Verdacht' } : {};
  }
  const cleanComment = (c) => !/bot$/i.test(c.author || '') && !judge(c, '', c.body || '').out;
  function logBlocked(v) {
    const all = load('blocked', []);
    if (!all.some((x) => x.id === v.id)) save('blocked', [{ id: v.id, title: v.title, channel: v.channel, why: v.out }, ...all].slice(0, 60));
  }
  // Aussortiertes nachprüfen: ok = der Filter lag richtig
  const unchecked = () => load('blocked', []).filter((x) => !x.sure);
  function verdictOn(id, ok) {
    const all = load('blocked', []);
    if (ok) save('blocked', all.map((y) => (y.id === id ? { ...y, sure: true } : y)));
    else { save('allowed', [...load('allowed', []), id].slice(-300)); save('blocked', all.filter((y) => y.id !== id)); feeds.clear(); }
  }
  function checkBox(p) {
    const x = load('blocked', []).find((y) => y.id === p.id && !y.sure);
    if (!x) return null;
    const box = el('div', { className: 'sog-check', role: 'note' });
    const say = (t) => box.replaceChildren(el('p', {}, t));
    box.append(el('p', {}, el('strong', {}, `Aussortiert: ${WHY[x.why] || 'unpassend'}.`), ' Stimmt das?'),
      el('div', { className: 'sog-check-do' },
        btn('Ja, aussortiert lassen', () => { verdictOn(p.id, true); say('Danke. Der Beitrag bleibt aussortiert.'); }),
        btn('Nein, zulassen', () => { verdictOn(p.id, false); say('Zugelassen. Der Filter lässt ihn ab jetzt durch.'); })));
    return box;
  }
  function banAuthor(v) {
    if (v.author) save('authors', [...new Set([...load('authors', []), norm(v.author)])].slice(-500));
    logBlocked({ ...v, out: 'you' });
    save('seen', [...load('seen', []), v.id].slice(-2000));
  }

  function readPost(d) {
    const text = d.selftext || '';
    const words = text.split(/\s+/).filter(Boolean).length;
    const media = d.is_video || d.is_gallery || /^(image|hosted:video|rich:video)$/.test(d.post_hint || '') || /\.(jpe?g|png|gif|gifv|webp|mp4)(\?|$)/i.test(d.url || '') || /(^|\.)(redgifs|gfycat|imgur|v\.redd\.it|i\.redd\.it)/.test(d.domain || '');
    const type = words >= (media ? 60 : 20) ? 'text' : media ? 'media' : d.is_self ? 'text' : 'link';
    const verdict = judge(d, d.title || '', text);
    const v = { id: d.id, author: d.author, ...verdict, title: calm(d.title || '').trim(), channel: 'r/' + d.subreddit, words, type, domain: d.is_self ? '' : (d.domain || '').replace(/^www\./, ''),
      at: d.created_utc * 1000, snippet: text.replace(/[#*_>`~|]|\[|\]\([^)]*\)/g, '').replace(/&#x200B;|\u200B/g, '').replace(/\s+/g, ' ').trim().slice(0, 420),
      skip: !!(d.over_18 || d.stickied || d.hidden || d.removed_by_category || /^u_/i.test(d.subreddit)) };
    if (v.out && !v.skip) { logBlocked(v); v.skip = true; }
    if (!d.spoiler) {
      const first = d.gallery_data?.items?.[0]?.media_id;
      const sizes = [...(d.preview?.images?.[0]?.resolutions || []), ...((first && d.media_metadata?.[first]?.p) || []).map((x) => ({ url: x.u, width: x.x, height: x.y }))].filter((x) => x.width >= 300 && x.width <= 1100);
      const big = sizes.sort((a, b) => b.width - a.width)[0];
      const img = safeUrl(big?.url);
      if (img) { v.img = img; if (big.height) v.ratio = +(big.width / big.height).toFixed(3); }
    }
    return v;
  }
  function ago(t) {
    if (!t) return 'ohne Datum';
    const h = (Date.now() - t) / 36e5;
    const say = (n, one, many) => `vor ${n} ${n === 1 ? one : many}`;
    if (h < 1) return 'gerade eben';
    if (h < 24) return say(Math.floor(h), 'Stunde', 'Stunden');
    if (h < 24 * 30) return say(Math.floor(h / 24), 'Tag', 'Tagen');
    if (h < 24 * 365) return say(Math.floor(h / 720), 'Monat', 'Monaten');
    return say(Math.floor(h / 8760), 'Jahr', 'Jahren');
  }
  function what(v) {
    if (v.type === 'media') return 'Bild oder Clip';
    if (v.type === 'link') return `Link zu ${v.domain}`;
    const m = Math.round(v.words / 200);
    return v.words < 20 ? 'Kurze Frage' : m < 1 ? 'Unter 1 Minute' : `${m} ${m === 1 ? 'Minute' : 'Minuten'} lesen`;
  }

  // ───────────── Deine Communitys ─────────────
  const communities = () => load('subs', { at: 0, all: [] }).all;
  async function loadCommunities(force) {
    const old = load('subs', { at: 0, all: [] });
    // Ältere Fassungen haben die Beschreibungen nicht gespeichert, dann einmal neu holen
    if (!force && old.all.length && Date.now() - old.at < 864e5 && old.all.every((c) => c.local || c.icon !== undefined)) return old.all;
    const all = [];
    let after = '';
    for (let i = 0; i < 8; i++) {
      const x = await api('/subreddits/mine/subscriber.json?limit=100' + (after ? '&after=' + after : ''));
      for (const { data: d } of x.data.children) {
        if (d.over18 || /^u_/i.test(d.display_name)) continue;
        const name = 'r/' + d.display_name;
        all.push({ name, icon: safeUrl(String(d.community_icon || d.icon_img || '').replace(/&amp;/g, '&')) || '', about: [d.title, d.public_description, d.advertiser_category].filter(Boolean).join(' ').slice(0, 400), since: old.all.find((c) => c.name === name)?.since || Date.now() });
      }
      after = x.data.after;
      if (!after) break;
    }
    for (const c of old.all) if (c.local && !all.some((x) => norm(x.name) === norm(c.name))) all.push(c);
    save('subs', { at: Date.now(), all });
    return all;
  }
  async function subscribe(name, on) {
    const s = load('subs', { at: 0, all: [] });
    if (!on && s.all.find((c) => c.name === name)?.local) { save('subs', { ...s, all: s.all.filter((c) => c.name !== name) }); return; }
    try { await tellReddit(name, on); } catch (e) {
      if (!on) throw e;
      // Dann steht sie nur in deiner Zeitung, nicht in deinen Reddit-Abos
      const t = load('subs', { at: 0, all: [] });
      if (!t.all.some((c) => norm(c.name) === norm(name))) save('subs', { ...t, all: [...t.all, { name, since: Date.now(), local: true }] });
    }
  }
  async function tellReddit(name, on) {
    const me = await api('/api/me.json');
    const uh = me?.data?.modhash;
    if (!uh) throw new Error('nicht angemeldet');
    const x = await fetch('/api/subscribe', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Modhash': uh },
      body: new URLSearchParams({ action: on ? 'sub' : 'unsub', sr_name: name.slice(2), uh }).toString() });
    if (!x.ok) throw new Error(String(x.status));
    const body = await x.json().catch(() => ({}));
    if (body.error || body.success === false) throw new Error('abgelehnt');
    const s = load('subs', { at: 0, all: [] });
    save('subs', { ...s, all: on ? [...s.all, { name, since: Date.now() }] : s.all.filter((c) => c.name !== name) });
  }
  function leaveRow(c, info) {
    const row = el('div', { className: 'sog-row' }, el('span', {}, c.name, ...(info ? [] : [deskPicker(c.name)]), ...(info || c.local ? [el('small', {}, info || 'Nur in deiner Zeitung, nicht bei Reddit abonniert')] : [])));
    let gone = false;
    let failed = false;
    const b = el('button', { type: 'button', 'aria-label': `${c.name} verlassen` }, 'Verlassen');
    b.addEventListener('click', async () => {
      if (failed) { goOriginal('/' + c.name + '/'); return; }
      b.disabled = true;
      b.textContent = 'Moment';
      try {
        await subscribe(c.name, gone);
        gone = !gone;
        b.textContent = gone ? 'Rückgängig' : 'Verlassen';
        row.toggleAttribute('data-sog-gone', gone);
      } catch { failed = true; b.textContent = 'Auf Reddit öffnen'; }
      b.disabled = false;
    });
    row.append(b);
    return row;
  }

  const subscribed = (name) => communities().some((c) => norm(c.name) === norm(name));
  // Zwei klar verschiedene Zustände: leerer Rahmen mit Plus, gefüllt mit Haken. Noch ein Tipp nimmt zurück.
  function joinButton(name, what = '') {
    let failed = false;
    const b = el('button', { type: 'button', className: 'sog-join' });
    const paint = () => {
      const has = subscribed(name);
      b.setAttribute('aria-pressed', String(has));
      b.setAttribute('aria-label', has ? `${name} ist dabei, antippen zum Entfernen` : `${name} hinzufügen`);
      b.textContent = has ? `✓ ${what}${what ? ' dabei' : 'Dabei'}` : `+ ${what}${what ? ' hinzufügen' : 'Hinzufügen'}`;
    };
    paint();
    b.addEventListener('click', async () => {
      if (failed) { goOriginal(`/${name}/`); return; }
      const has = subscribed(name);
      b.disabled = true;
      b.textContent = 'Moment';
      try {
        const real = communities().find((c) => norm(c.name) === norm(name))?.name || name;
        await subscribe(has ? real : name, !has);
        paint();
        if (!has) welcome(name);
      } catch { failed = true; b.textContent = 'Auf Reddit öffnen'; }
      b.disabled = false;
    });
    return b;
  }
  // Neue Communitys suchen und aufnehmen. Fällt ein Weg aus, hilft der nächste.
  const TOPICS = [
    [/rad|fahrrad|bike|cycl|velo|gravel|rennrad/i, ['cycling', 'peloton', 'gravelcycling', 'bikepacking', 'bicycletouring', 'Velo', 'Fahrrad']],
    [/kubernetes|k8s|devops|cloud|container|docker/i, ['kubernetes', 'devops', 'selfhosted', 'homelab', 'docker', 'linux']],
    [/homelab|server|linux|selfhost/i, ['homelab', 'selfhosted', 'linux', 'homeautomation']],
    [/program|cod(e|ing)|software|entwickl/i, ['programming', 'learnprogramming', 'ExperiencedDevs', 'webdev']],
    [/astro|weltraum|space|stern/i, ['astronomy', 'space', 'askastronomy']],
    [/gesch?ichte|histor/i, ['AskHistorians', 'history']],
    [/wissen|scien|physik|chemie|biolog/i, ['askscience', 'science', 'explainlikeimfive', 'Physics']],
    [/koch|essen|cook|food|rezept/i, ['Cooking', 'AskCulinary', 'Kochen', 'Breadit']],
    [/kaffee|coffee|espresso/i, ['Coffee', 'espresso']],
    [/reise|travel|urlaub|backpack/i, ['solotravel', 'travel', 'backpacking', 'Ultralight']],
    [/schreib|krimi|writ|buch|b[üu]cher|book|lesen/i, ['writing', 'books', 'suggestmeabook', 'worldbuilding']],
    [/musik|music|klavier|piano|gitarre|guitar/i, ['piano', 'guitar', 'WeAreTheMusicMakers']],
    [/fitness|sport|training|lauf|running/i, ['running', 'Fitness', 'bodyweightfitness']],
    [/schlaf|biohack|gesund/i, ['Biohackers', 'sleep']],
    [/adhs|adhd/i, ['ADHD']],
    [/geld|finan|invest/i, ['Finanzen', 'personalfinance']],
    [/holz|wood|diy|bastel|handwerk|3d/i, ['woodworking', 'DIY', '3Dprinting']],
    [/garten|garden|pflanz/i, ['gardening', 'houseplants']],
    [/philosoph|psycholog|denken/i, ['philosophy', 'askphilosophy', 'psychology']],
    [/spiel|game|gaming/i, ['truegaming', 'patientgamers', 'boardgames', 'reddeadredemption2']],
    [/fu(ß|ss)ball|vfb|soccer/i, ['soccer', 'VfB', 'Bundesliga']],
  ];
  async function findCommunities(q, show) {
    const hits = new Map();
    const add = (name, info) => {
      if (!name || /^u_/i.test(name)) return;
      const k = norm(name);
      if (!hits.has(k)) hits.set(k, { name, info: '' });
      if (info && !hits.get(k).info) hits.get(k).info = info;
    };
    const about = (d) => { if (d && !d.over18 && !d.over_18 && d.subreddit_type !== 'private') add(d.display_name, d.public_description || d.title); };
    const tight = q.replace(/\s+/g, '');
    if (/^[A-Za-z0-9_]{2,21}$/.test(tight)) await api(`/r/${tight}/about.json`).then((x) => { if (x.kind === 't5') about(x.data); }).catch(() => {});
    for (const [re, names] of TOPICS) if (re.test(q)) names.forEach((n) => add(n));
    const guess = similar(tight);
    if (guess) { const old = [...hits.values()]; hits.clear(); add(guess, 'Meintest du das?'); old.forEach((h) => add(h.name, h.info)); }
    if (hits.size) show([...hits.values()]);
    const e = encodeURIComponent(q);
    const ways = [
      async () => { for (const c of (await api(`/subreddits/search.json?limit=10&q=${e}`)).data.children) about(c.data); },
      async () => { for (const c of (await api(`/api/subreddit_autocomplete_v2.json?limit=10&include_over_18=false&include_profiles=false&query=${e}`)).data.children) if (c.kind === 't5') about(c.data); },
      async () => { for (const c of (await api(`/search.json?type=sr&limit=10&q=${e}`)).data.children) if (c.kind === 't5') about(c.data); },
      // Wo wird über das Thema geschrieben? Die häufigsten Communitys der Treffer
      async () => {
        const n = {};
        for (const c of (await api(`/search.json?type=link&sort=relevance&t=year&limit=100&q=${e}`)).data.children) if (c.kind === 't3' && !c.data.over_18) n[c.data.subreddit] = (n[c.data.subreddit] || 0) + 1;
        Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 10).forEach(([name]) => add(name));
      },
      async () => {
        const x = await fetch(`/search/?type=communities&q=${e}`, { credentials: 'include' });
        if (!x.ok) throw new Error(String(x.status));
        const page = new DOMParser().parseFromString(await x.text(), 'text/html');
        for (const a of page.querySelectorAll('a[href^="/r/"]')) add(/^\/r\/([A-Za-z0-9_]{2,24})\/?$/.exec(a.getAttribute('href'))?.[1]);
      },
    ];
    for (const way of ways) {
      const before = hits.size;
      try { await way(); } catch { continue; }
      if (hits.size > before) { show([...hits.values()]); if (hits.size - before >= 3) break; }
    }
    return [...hits.values()];
  }
  function brief(t) {
    const x = t.replace(/[*_`#>]+/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
    return x.length <= 100 ? x : x.slice(0, 100).replace(/\s+\S*$/, '') + ' …';
  }
  function finder() {
    const input = el('input', { type: 'search', autocapitalize: 'none', autocomplete: 'off', autocorrect: 'off', spellcheck: false, placeholder: 'Name oder Thema', 'aria-label': 'Community suchen' });
    const box = el('div');
    const form = el('form', {}, input, el('button', { type: 'submit' }, 'Suchen'));
    let run = 0;
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const q = input.value.replace(/\s+/g, ' ').trim().replace(/^\/?r\//i, '');
      if (!q) return;
      const mine = ++run;
      const show = (rows) => { if (mine === run) box.replaceChildren(...rows.slice(0, 14).map((h) => el('div', { className: 'sog-row' }, el('span', {}, el('a', { href: `/r/${h.name}/` }, 'r/' + h.name), ...(h.info ? [el('small', {}, brief(h.info))] : [])), joinButton('r/' + h.name)))); };
      box.replaceChildren(el('p', {}, 'Wird gesucht.'));
        const rows = await findCommunities(q, show);
      if (mine === run && !rows.length) box.replaceChildren(el('p', {}, 'Nichts gefunden. Versuch es auf Englisch oder mit dem genauen Namen.'), ...trail.map((t) => el('p', { className: 'sog-trail' }, t)));
    });
    return [form, box];
  }

  // ───────────── Überrasch mich: sieben Beiträge am Tag von außerhalb deiner Abos ─────────────
  const MIX = [
    ['Rabbit Hole', 2, ['AskHistorians', 'explainlikeimfive', 'askscience', 'HobbyDrama', 'TrueReddit', 'DepthHub', 'philosophy', 'linguistics', 'history', 'space', 'todayilearned', 'Foodforthought']],
    ['Was andere machen', 4, ['AskEngineers', 'IWantToLearn', 'solotravel', 'bicycletouring', 'languagelearning', 'simpleliving', 'Cooking', 'AskCulinary', 'woodworking', 'writing', 'astronomy',
      'ExperiencedDevs', 'gardening', 'boardgames', 'Coffee', 'DIY', 'electronics', 'Ultralight', 'getdisciplined', 'CasualConversation', 'IAmA', 'Beekeeping', 'worldbuilding']],
    ['Nachrichten', 1, ['worldnews', 'europe', 'de', 'science', 'technology', 'UpliftingNews']],
  ];
  // Leute, die etwas gemacht, ausprobiert oder herausgefunden haben, kommen eher dran
  const DID = /\b(i|we|my|ich|mein\w*)\b.*\b(built|made|finished|learned|learnt|tried|spent|quit|walked|rode|cycled|started|launched|restored|discovered|wrote|visited|gebaut|gelernt|ausprobiert|geschafft)\b|\bafter \d+ (days|weeks|months|years)\b|\bnach \d+ (Tagen|Wochen|Monaten|Jahren)\b/i;
  async function loadSurprise() {
    const old = load('surprise', null);
    if (old?.day === dayKey() && old.items.length) return old;
    await loadCommunities().catch(() => []);
    const past = new Set([...load('seen', []), ...printedIds(), ...(old?.past || []), ...(old?.items || []).map((v) => v.id)]);
    const items = [];
    let broken = null;
    for (const [label, want, names] of MIX) {
      const queue = shuffled(names.filter((n) => !subscribed('r/' + n)), label);
      let got = 0;
      while (got < want && queue.length) {
        const part = queue.splice(0, want - got);
        const pages = await pooled(part, 3, (n) => api(TOP(n, 'week', 20).path).catch((e) => { broken = e; return null; }));
        for (const x of pages) {
          const pool = (x?.data?.children || []).filter((c) => c.kind === 't3').map((c) => ({ ...readPost(c.data), rank: c.data.score || 0 }))
            .filter((v) => !v.skip && !past.has(v.id) && Date.now() - v.at >= 864e5 && v.type !== 'media' && !v.doubt && (label !== 'Was andere machen' || (v.type === 'text' && v.words >= 100)));
          const best = Math.max(1, ...pool.map((v) => v.rank));
          const pick = pool.sort((a, b) => (b.rank / best + (DID.test(b.title) ? 0.5 : 0)) - (a.rank / best + (DID.test(a.title) ? 0.5 : 0)))[0];
          if (pick) { items.push({ ...pick, label }); got += 1; }
        }
        if (broken?.wait) break;
      }
    }
    if (!items.length) throw broken || new Error('leer');
    const s = { day: dayKey(), items, past: [...past].slice(-300) };
    if (items.length >= 4) save('surprise', s);
    return s;
  }
  // ───────────── Die Tageszeitung: eine feste Ausgabe am Morgen ─────────────
  function editionDay() {
    const d = new Date();
    if (d.getHours() < EDITION_HOUR) d.setDate(d.getDate() - 1);
    return dayKey(d);
  }
  // Ressorts: Jede Community wird anhand von Name, Beschreibung und Überschriften eingeordnet.
  // Die Wortanfänge gelten für Deutsch und Englisch.
  const DESKS = Object.entries({
    'Technik': 'kube k8s devops homelab homeassistant selfhost linux ubuntu program software develop entwickl docker container cloud server hosting android iphone apple tech comput coding code coder sysadmin terraform python golang rust javascript electron elektronik 3dprint raspberry arduino engineer hardware network netzwerk open-source automation cyber security gadget',
    'KI': '=ai =ki claude gpt chatgpt openai llm localllama artificial künstlich machine-learning deep-learning neural prompt singularity gemini copilot stable-diffusion',
    'Sport': 'cycl bicycl bike biking bikepack velo peloton fahrrad radsport rennrad gravel strava zwift triath mountainbike mtb tour-de-france sport fußball fussball football soccer bundesliga vfb fcbayern bvb premierleague championsleague fifa uefa basketball nba nfl nhl mlb hockey handball volleyball tennis tischtennis badminton golf baseball cricket rugby boxing boxen mma ufc wrestling judo karate formula1 formel motorsport motogp racing climbing klettern boulder swimming schwimm running runner laufen marathon triathlon athlet leichtathlet ski skiing snowboard surfing skate rowing rudern fitness workout gym crossfit calisthenic bodybuild weightlift kraftsport training olymp league liga tournament turnier wettkampf match matchday championship stadium',
    'Reise': 'travel reise mexic panama backpack hiking hiker wander vanlife camping trekking destination itinerar solotravel digitalnomad flights hotel urlaub interrail',
    'Kultur': 'kultur culture art artist kunst painting paint drawing zeichn museum theater opera poetry design typograph architect architekt',
    'Bücher': 'book buch bücher literat novel reading writing writer schreib author autor fantasy scifi goodreads kindle audiobook',
    'Musik': 'music musik piano klavier guitar gitarre vinyl song album band hiphop techno jazz concert spotify synth drums',
    'Film und Serien': 'film movie cinema kino series serien fernseh television netflix anime documentar starwars marvel',
    'Fotografie': 'photograph fotograf camera kamera lightroom fujifilm sonyalpha',
    'Spiele': 'gaming games gamer videogam spiele zocken nintendo playstation xbox steam reddead boardgam brettspiel chess schach rpg minecraft rdr zelda pokemon eldenring witcher valorant leagueoflegends fortnite',
    'Wissen': 'science wissenschaft research forschung physics physik chemist biolog explain askscience evolution math mathemat learn language sprache linguist',
    'Weltraum': 'space weltraum astronom astrophys universe nasa spacex telescop planet',
    'Geschichte': 'histor geschichte archaeolog antike ancient medieval mittelalter genealog',
    'Natur und Umwelt': 'nature natur garden garten plants pflanzen gärtner animal tiere birds vögel fishing angeln climate klima environment umwelt energie solar wildlife',
    'Geld': 'finanz financ invest aktien stocks etf money geld budget econom fire frugal steuer trading retirement crypto bitcoin immobilien',
    'Beruf': 'career karriere jobs salary gehalt business startup entrepreneur freelanc management leadership arbeitsleben experienced',
    'Essen': 'cook koch culinary recipe rezept food essen baking backen bread sourdough coffee kaffee espresso tea grill bbq vegan vegetar wine mealprep',
    'Auto und Verkehr': 'car cars auto autos electricvehicle tesla bmw volkswagen porsche motorrad motorcycle train bahn aviation flugzeug',
    'Haus und Werkstatt': 'diy woodwork holz heimwerk renov interior einricht möbel furniture haushalt cleaning workshop werkstatt handwerk crochet häkeln knitting stricken sewing',
    'Nachrichten': '=de =europe news nachricht politic politik europa germany deutschland german current-events weltgeschehen worldnews journalis government regierung election',
    'Region': 'stuttgart heilbronn baden württemberg schwaben berlin hamburg münchen köln local stadt city',
    'Gesundheit': 'sleep schlaf nutrit ernähr biohack quantified health gesund adhd adhs mental medizin medicine doctor supplement longevity',
    'Leben': 'stoic disciplin selfimprove better meditat achtsam mindful habit gewohnheit productiv produktiv simple minimalis relationship beziehung parent eltern advice ratgeber motivation lifestyle philosoph psycholog',
  }).map(([name, words]) => [name, words.split(' ')]);
  const LATE = ['Vermischtes', 'Unterhaltung', 'Überraschungen'];
  // Jedes Ressort hat seine feste Farbe, eigene bekommen eine aus ihrem Namen
  const TONES = ['#0060c7 #5aa9ff', '#b34700 #ff9f45', '#0b7a4b #4fd18b', '#8a3ab9 #cf8dff', '#c8102e #ff6b70', '#00757f #4fd0da', '#c2185b #ff7eb0', '#8a6100 #f2c14e', '#5b3fd1 #a594ff', '#3d7300 #a0d95b'];
  const toneOf = (name) => { const i = DESKS.findIndex((x) => x[0] === name); const n = i >= 0 ? i : [...name].reduce((a, c) => a + c.charCodeAt(0), 0); return (name === 'Vermischtes' ? '#4a4a52 #c4c4cc' : TONES[n % TONES.length]).split(' '); };
  const plainText = (t) => (t || '').replace(/([a-zäöü\d])([A-Z])(?=[a-zäöü])/g, '$1 $2').toLowerCase().replace(/[_/]+/g, ' ');
  // Wie viele verschiedene Wortanfänge eines Ressorts kommen vor?
  const hits = (text, words) => { const t = ' ' + text.replace(/[^\p{L}\d]+/gu, ' ') + ' '; return words.filter((w) => (w[0] === '=' ? t.trim() === w.slice(1) : t.includes(' ' + w.replace(/-/g, ' ')))).length; };
  function deskScores(name, about, titles) {
    const n = plainText(name.replace(/^r\//, ''));
    const whole = plainText(name.replace(/^r\//, '').toLowerCase()); // „VfB“ nicht zu „Vf B“ zerlegen
    const glued = n.replace(/\s/g, '');
    // Ein Ortsname sagt wenig: r/VfB_Stuttgart ist Sport, erst r/stuttgart allein ist Region
    return DESKS.map(([desk, words]) => [desk, (desk === 'Region' ? 0.7 : 1) * (
      5 * Math.min(2, words.filter((w) => hits(n, [w]) || hits(whole, [w]) || (w.length > 4 && w[0] !== '=' && glued.includes(w.replace(/-/g, '')))).length)
      + 2.5 * Math.min(4, hits(plainText(about), words))
      + 1.2 * Math.min(5, titles.reduce((a, t) => a + Math.min(1, hits(plainText(t), words)), 0)))]).sort((a, b) => b[1] - a[1]);
  }
  const deskBook = () => load('desk', {});
  // Merkt sich die Einordnung. Sie wechselt nur, wenn ein anderes Ressort klar besser passt, sonst springt eine Community hin und her.
  function sortDesks(found) {
    const book = deskBook();
    const titles = new Map();
    for (const v of found) { const k = norm(v.channel); titles.set(k, [...(titles.get(k) || []), v.title]); }
    const about = new Map(communities().map((c) => [norm(c.name), c]));
    for (const k of new Set([...titles.keys(), ...about.keys()])) {
      const old = book[k] || {};
      const t = [...new Set([...(titles.get(k) || []), ...(old.t || [])])].slice(0, 20);
      const name = about.get(k)?.name || found.find((v) => norm(v.channel) === k).channel;
      const scores = deskScores(name, about.get(k)?.about || '', t);
      const [best, points] = scores[0];
      const sure = points >= 4 && points - scores[1][1] >= 1.2;
      const had = scores.find((x) => x[0] === old.auto)?.[1] || 0;
      const auto = points < 2.4 ? 'Vermischtes' : old.auto && old.auto !== 'Vermischtes' && had >= 2.4 && points < had + 3 ? old.auto : best;
      book[k] = { ...old, name, t, auto, sure };
    }
    save('desk', book);
  }
  function deskOf(name) {
    const x = deskBook()[norm(name)];
    if (x?.you) return x.you;
    if (x?.auto) return x.auto;
    const [best, points] = deskScores(name, communities().find((c) => norm(c.name) === norm(name))?.about || '', [])[0];
    return points < 2.4 ? 'Vermischtes' : best;
  }
  function setDesk(name, desk) {
    const book = deskBook();
    const k = norm(name);
    book[k] = { ...book[k] };
    if (desk) book[k].you = desk; else delete book[k].you;
    save('desk', book);
  }
  function rubricOf(v) {
    if (v.label) return 'Überraschungen';
    const you = deskBook()[norm(v.channel)]?.you;
    if (you) return you;
    return kindOf(v) === 'fun' ? 'Unterhaltung' : deskOf(v.channel);
  }
  const ownDesks = () => [...new Set(Object.values(deskBook()).map((x) => x.you).filter((d) => d && d !== 'Vermischtes' && d !== 'Unterhaltung' && !DESKS.some((x) => x[0] === d)))];
  const allDesks = () => [...ownDesks(), ...DESKS.map((x) => x[0]), 'Vermischtes', 'Unterhaltung'];
  function newDesk(name, done) {
    const input = el('input', { type: 'text', placeholder: 'Zum Beispiel Panama', 'aria-label': 'Name des Ressorts', maxLength: 24, autocomplete: 'off' });
    const form = el('form', { className: 'sog-newdesk' }, input, el('button', { type: 'submit' }, 'Anlegen'));
    form.addEventListener('submit', (e) => { e.preventDefault(); const d = input.value.replace(/\s+/g, ' ').trim(); if (!d) return; const same = allDesks().find((x) => norm(x) === norm(d)) || d; setDesk(name, same); closeLayer(); done(same); });
    openLayer(el('h2', {}, 'Eigenes Ressort'), el('p', {}, `${name} zieht dort als Erstes ein.`), form, btn('Abbrechen', () => { closeLayer(); done(''); }));
  }
  // Die passendsten Ressorts zuerst, zum schnellen Antippen
  function deskChips(name, done) {
    const k = norm(name);
    const guess = deskScores(name, communities().find((c) => norm(c.name) === k)?.about || '', deskBook()[k]?.t || []).filter((x) => x[1] > 0).slice(0, 2).map((x) => x[0]);
    return el('div', { className: 'sog-chips' }, ...[...guess, ...allDesks().filter((d) => !guess.includes(d))].map((d) => el('button', { type: 'button', 'data-guess': String(guess.includes(d)), onclick: () => { setDesk(name, d); done(d); } }, d)),
      el('button', { type: 'button', onclick: () => newDesk(name, (d) => { if (d) done(d); }) }, 'Eigenes …'));
  }
  // Wo sich das Skript nicht sicher ist, fragt es nach. Selbst Eingeordnetes und Unterhaltung bleiben in Ruhe.
  function unsure() {
    const book = deskBook();
    return communities().filter((c) => { const x = book[norm(c.name)]; return x && !x.you && !x.sure && kindOf({ channel: c.name }) !== 'fun'; });
  }
  function deskQuestion() {
    if (loadLocal('deskLater', '') === dayKey()) return null;
    const open = unsure();
    if (!open.length) return null;
    const c = open[0];
    const box = el('aside', { className: 'sog-question' }, el('strong', {}, `Wohin gehört ${c.name}?`), ...(c.about ? [el('p', {}, c.about.length > 90 ? c.about.slice(0, 90).replace(/\s+\S*$/, '') + ' …' : c.about)] : []),
      deskChips(c.name, () => render()), el('button', { type: 'button', className: 'sog-later', onclick: () => { save('deskLater', dayKey()); box.remove(); } }, open.length > 1 ? `Später, noch ${open.length - 1} weitere offen` : 'Später'));
    return box;
  }
  let toast = null;
  function say(text, action, onAction) {
    toast?.remove();
    const mine = el('div', { className: 'sog-ui sog-toast', role: 'status' }, el('span', {}, text), el('button', { type: 'button', onclick: () => { mine.remove(); onAction(); } }, action));
    toast = mine;
    document.documentElement.append(mine);
    setTimeout(() => mine.remove(), 7000);
  }
  const askDesk = (name) => openLayer(el('h2', {}, `Wohin gehört ${name}?`), el('p', {}, 'In diesem Ressort stehen die Beiträge künftig in deiner Zeitung.'), deskChips(name, (d) => { closeLayer(); refreshView(); say(`${name} steht jetzt unter ${d}.`, 'Ändern', () => askDesk(name)); }), btn('Später entscheiden', closeLayer));
  // Neue Community: Beschreibung holen, einordnen, im Zweifel fragen
  async function welcome(name) {
    const d = (await api(`/${name}/about.json`).catch(() => null))?.data;
    const s0 = load('subs', { at: 0, all: [] });
    const about = d ? [d.title, d.public_description, d.advertiser_category].filter(Boolean).join(' ').slice(0, 400) : '';
    save('subs', { ...s0, all: s0.all.map((c) => (norm(c.name) === norm(name) ? { ...c, about } : c)) });
    sortDesks([]);
    const x = deskBook()[norm(name)];
    if (!x || x.you || !subscribed(name)) return;
    if (x.sure) say(`${name} steht jetzt unter ${x.auto}.`, 'Ändern', () => askDesk(name)); else askDesk(name);
  }
  // Falls das Skript danebenliegt: antippen und selbst wählen
  function deskPicker(name) {
    const mine = deskBook()[norm(name)]?.you || '';
    const pick = el('select', { className: 'sog-desk', 'aria-label': `Ressort für ${name}` });
    const fill = () => {
      const you = deskBook()[norm(name)]?.you || '';
      setDesk(name, '');
      const auto = deskOf(name);
      setDesk(name, you);
      pick.replaceChildren(el('option', { value: '' }, `${auto}, automatisch`), ...allDesks().map((d) => el('option', { value: d }, d)), el('option', { value: '+' }, 'Eigenes Ressort …'));
      pick.value = you;
    };
    fill();
    pick.value = mine;
    pick.addEventListener('change', () => { if (pick.value === '+') { fill(); newDesk(name, fill); return; } setDesk(name, pick.value); fill(); });
    return pick;
  }
  const edition = () => load('edition', null);
  const isCurrent = (e) => !!e && e.day === editionDay();
  // Alles, was je in der Zeitung stand: kommt nie wieder hinein. Eigene Liste, damit sie eine neue Ausgabe überlebt.
  const printedIds = () => new Set([...load('printed', []), ...(edition()?.printed || [])]);
  const isSurprise = (id) => !!edition()?.items.some((v) => v.id === id && v.label);
  // Aus doppelt so vielen Beiträgen kommen die besten für dich. Jeder fünfte Platz gehört Communitys, die du noch nie bewertet hast.
  function favour(list, n) {
    if (verdicts().length < 3) return list.slice(0, n);
    const free = Math.max(1, Math.round(n / 5));
    const fresh = list.filter(isNew).slice(0, free);
    const rest = list.filter((v) => !fresh.includes(v)).slice(0, n - fresh.length);
    return list.filter((v) => rest.includes(v) || fresh.includes(v));
  }
  // Abwechslung: Kein Ressort bekommt mehr als ein Viertel der Plätze. Reicht es sonst nicht, wird aufgefüllt.
  function mixed(list, n) {
    const cap = Math.max(2, Math.ceil(n / 4));
    const count = {};
    const out = [];
    const later = [];
    for (const v of list) { const k = rubricOf(v); if ((count[k] || 0) < cap) { out.push(v); count[k] = (count[k] || 0) + 1; } else later.push(v); }
    return [...out, ...later];
  }
  // Reihum aus jeder Gruppe, damit beim Kürzen nichts ganz wegfällt
  const roundRobin = (list) => { const g = new Map(); for (const v of list) g.set(v.label, [...(g.get(v.label) || []), v]); const q = [...g.values()]; const out = []; while (q.some((x) => x.length)) for (const x of q) if (x.length) out.push(x.shift()); return out; };
  async function printEdition() {
    const old = edition();
    if (isCurrent(old)) return;
    const names = (await loadCommunities()).map((c) => c.name);
    let items = [];
    let deskFood = []; // auch was nicht in die Zeitung kommt, verrät etwas über seine Community
    let broken = null;
    if (names.length) {
      const order = shuffled(names, 'abos');
      const f = { ...feed('', []), sources: [{ path: '/top.json?t=week&limit=100' }, ...order.map((n) => TOP(n, 'week', 15))], only: new Set(names.map(norm)), want: cfg.edition * (verdicts().length >= 3 ? 2 : 1) };
      feeds.delete('');
      f.ids = printedIds(); // nichts steht zweimal in der Zeitung
      try {
        await fillBatch(f, true);
        if (f.batches.flat().length < Math.min(8, cfg.edition)) {
          f.sources.push(...order.slice(0, 14).map((n) => TOP(n, 'month', 25)));
          await fillBatch(f, true);
        }
      } catch (e) { broken = e; }
      deskFood = f.pool.slice(0, 400);
      items = favour(mixed(f.batches.flat(), cfg.edition), cfg.edition);
    }
    // Letzte Kontrolle: Was schon einmal gedruckt war oder doppelt dasteht, fliegt raus
    const before = printedIds();
    const fresh = (v) => { if (before.has(v.id)) return false; before.add(v.id); return true; };
    items = items.filter(fresh);
    const extra = (broken?.wait ? [] : await loadSurprise().then((x) => roundRobin(x.items)).catch((e) => { broken = broken || e; return []; })).filter(fresh);
    sortDesks([...items, ...deskFood]);
    if (!items.length && !extra.length) {
      if (old && !broken?.login) return; // lieber die Zeitung von gestern als gar keine
      throw broken || Object.assign(new Error('leer'), { login: !(await api('/api/me.json').catch(() => null))?.data?.name });
    }
    const could = items.slice(0, 8).filter((v) => v.img && v.type === 'text' && !v.doubt && kindOf(v) !== 'fun');
    const looks = await Promise.all(could.map(photoScore));
    const best = could.map((v, i) => [v, looks[i] - i * 0.05]).sort((a, b) => b[1] - a[1])[0];
    const lead = (best && best[1] > 0 ? best[0] : null) || items.find((v) => v.type === 'text' && !v.doubt && kindOf(v) !== 'fun') || items[0] || extra[0];
    extra.splice(Math.max(3, 20 - items.length)); // zusammen 15 bis 20 Beiträge
    // Ein paar echte Fotos im Blatt, mehr nicht: Grafiken, Bildschirmfotos und Unterhaltung bleiben reiner Text
    const maybe = [...items, ...extra].filter((v) => v.img && v !== lead && !v.doubt && kindOf(v) !== 'fun').slice(0, 14);
    const good = await Promise.all(maybe.map(photoScore));
    const keep = new Set(maybe.filter((v, i) => good[i] > 0).slice(0, 6));
    if (best && best[0] === lead) keep.add(lead);
    const all = [...items, ...extra].map((v) => { const { rel, rank, skip, ...x } = v; return keep.has(v) ? x : { ...x, img: undefined, ratio: undefined }; });
    const printed = [...new Set([...load('printed', []), ...(old?.printed || []), ...all.map((v) => v.id)])].slice(-4000);
    save('printed', printed);
    save('edition', { day: editionDay(), no: (old?.no || 0) + 1, lead: lead.id, items: all, printed: printed.slice(-600) });
  }
  const isGerman = (t) => /[äöüß]|\b(der|die|das|und|nicht|ist|ein|ich|mit)\b/i.test(t);
  // Foto oder Grafik? Grafiken und Bildschirmfotos haben große Flächen in genau einer Farbe.
  // null: nicht lesbar, weil der Bilderserver die Pixel nicht freigibt
  function flatness(src) {
    return new Promise((ok) => {
      const i = new Image();
      const t = setTimeout(() => ok(null), 2500);
      i.crossOrigin = 'anonymous';
      i.onerror = () => { clearTimeout(t); ok(null); };
      i.onload = () => {
        clearTimeout(t);
        try {
          const c = document.createElement('canvas');
          c.width = c.height = 64;
          const x = c.getContext('2d', { willReadFrequently: true });
          x.drawImage(i, 0, 0, 64, 64);
          const d = x.getImageData(0, 0, 64, 64).data;
          const n = new Map();
          let top = 0;
          for (let k = 0; k < d.length; k += 4) { const key = (d[k] >> 3) << 10 | (d[k + 1] >> 3) << 5 | d[k + 2] >> 3; const m = (n.get(key) || 0) + 1; n.set(key, m); if (m > top) top = m; }
          ok({ share: top / 4096, light: [0, 1, 2].reduce((a, o) => { let q = 0; for (let k = o; k < d.length; k += 4) q += d[k]; return a + q / 4096 / 3; }, 0) });
        } catch { ok(null); }
      };
      i.src = src;
    });
  }
  // Vorschaukarten fremder Seiten sind fast immer doppelt so breit wie hoch
  const CARDS = /(^|\.)(github|gitlab|codeberg|huggingface|arxiv|npmjs|pypi|docker|stackoverflow|x|twitter|linkedin|wikipedia|google|apple|producthunt)\.(com|org|co|io)$/i;
  const looksLikeCard = (v) => /external-preview/.test(v.img) && v.ratio > 1.8 && v.ratio < 2.1 && (v.type !== 'link' || CARDS.test(v.domain || ''));
  async function photoScore(v) {
    const f = await flatness(v.img);
    if (f) return f.share > 0.3 ? 0 : 2;
    return looksLikeCard(v) ? 0 : 1;
  }
  // Bilder blenden sich beim ersten Mal weich ein, danach stehen sie einfach da
  const met = new Set();
  let eye = null;
  function reveal(node, id) {
    node.dataset.shot = id;
    if (met.has(id) || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    node.dataset.wait = '';
    eye = eye || new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { eye.unobserve(e.target); met.add(e.target.dataset.shot); delete e.target.dataset.wait; } }, { threshold: 0.12 });
    eye.observe(node);
  }
  function frame(v, still) {
    const box = el('span', { className: 'sog-frame' });
    if (still) met.add(v.id);
    reveal(box, v.id);
    const fit = (r) => box.style.setProperty('--r', String(Math.min(2.2, Math.max(0.8, r)))); // nur sehr hohe Bilder werden unten gekürzt
    if (v.ratio) fit(v.ratio);
    const pic = el('img', { src: v.img, alt: '' });
    const glow = el('img', { className: 'sog-glow', src: v.img, alt: '' });
    pic.addEventListener('error', () => box.remove());
    pic.addEventListener('load', () => { if (pic.naturalHeight && !v.ratio) { v.ratio = +(pic.naturalWidth / pic.naturalHeight).toFixed(3); fit(v.ratio); const e = edition(); const x = e?.items.find((y) => y.id === v.id); if (x) { x.ratio = v.ratio; save('edition', e); } } });
    box.append(glow, pic);
    // Helle Grafiken werden abends umgekehrt, damit sie nicht blenden
    const paint = (f) => { if (f) box.setAttribute('data-flat', ''); };
    if (flats.has(v.img)) paint(flats.get(v.img));
    else flatness(v.img).then((f) => { flats.set(v.img, !!f && f.share > 0.3 && f.light > 150); paint(flats.get(v.img)); });
    return box;
  }
  const flats = new Map();
  // Kleines rundes Zeichen der Community, sonst ihr Anfangsbuchstabe
  function badge(name) {
    const icon = communities().find((c) => norm(c.name) === norm(name))?.icon;
    const box = el('span', { className: 'sog-badge', 'aria-hidden': 'true' }, name.replace(/^r\//, '').charAt(0).toUpperCase());
    if (icon) { const i = el('img', { src: icon, alt: '', loading: 'lazy' }); i.addEventListener('error', () => i.remove()); box.append(i); }
    return box;
  }
  function article(v, place, seen) {
    const read = seen.has(v.id);
    const a = el('a', { href: postUrl(v) },
      el('span', { className: 'sog-m' }, badge(v.channel), v.label && place !== 'col' ? `${v.label}, ${v.channel}` : v.channel + (v.doubt ? `, ${v.doubt}` : topicOf(v) ? `, dein Thema: ${topicOf(v)}` : '')),
      el('span', { className: 'sog-t', lang: isGerman(v.title) ? 'de' : 'en' }, v.title));
    if (v.img && place !== 'col') a.append(frame(v));
    if (v.img && place === 'col') { const pic = el('img', { className: 'sog-thumb', src: v.img, alt: '', loading: 'lazy' }); pic.addEventListener('error', () => { pic.remove(); a.removeAttribute('data-pic'); }); reveal(pic, v.id); a.append(pic); a.setAttribute('data-pic', ''); }
    if (v.snippet && v.type === 'text') a.append(el('span', { className: 'sog-x', lang: isGerman(v.snippet) ? 'de' : 'en' }, place === 'lead' && v.snippet.length >= 400 ? v.snippet.replace(/\s+\S*$/, '') + ' …' : v.snippet));
    a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open(v); });
    const state = el('span', {}, SAID[rated(v.id)] || (read ? '✓ Gelesen' : what(v)));
    const card = el('article', { className: 'sog-news', 'data-mood': String(rated(v.id)), 'data-place': place, 'data-kind': kindOf(v) || '', 'data-read': String(read), 'data-long': String(v.title.length > 60) }, a,
      el('div', { className: 'sog-foot' }, state, thumbs(v, false, (r) => { card.dataset.mood = String(r); state.textContent = SAID[r] || (read ? '✓ Gelesen' : what(v)); }), shareButton(v.title, 'https://www.reddit.com' + postUrl(v)), saveButton(v, (paint) => toggleList(v, paint))));
    return card;
  }
  function paperView() {
    const e = edition();
    const seen = new Set(load('seen', []));
    const banned = new Set(load('authors', []));
    const items = e.items.filter((v) => !banned.has(norm(v.author)));
    const lead = items.find((v) => v.id === e.lead);
    const groups = new Map();
    for (const v of items) if (v !== lead) { const k = rubricOf(v); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(v); }
    const order = [...groups.keys()].sort((a, b) => LATE.indexOf(a) - LATE.indexOf(b));
    const done = items.filter((v) => seen.has(v.id)).length;
    const date = new Date(e.day + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return [
      el('header', { className: 'sog-mast' }, crest(), el('h1', {}, nameplate()), motto(), el('div', {}, el('span', {}, date), el('span', {}, `Nr. ${e.no}`))),
      ...(lead ? [article(lead, 'lead', seen)] : []),
      ...[deskQuestion()].filter(Boolean),
      ...order.map((k) => {
        const line = groups.get(k);
        const at = Math.max(0, line.slice(0, 3).findIndex((v) => v.img));
        const first = line[at];
        const rest = line.filter((v) => v !== first);
        return el('section', { className: 'sog-rubric', 'data-r': k, style: `--tone:${toneOf(k)[0]};--tone-n:${toneOf(k)[1]}` }, el('h2', {}, k), article(first, 'main', seen), ...(rest.length ? [el('div', { className: 'sog-cols' }, ...rest.map((v) => article(v, 'col', seen)))] : []));
      }),
      el('div', { className: 'sog-end' }, dawn(), el('strong', {}, done === items.length ? 'Ausgabe gelesen.' : 'Ende der Ausgabe.'),
        el('p', {}, `${done === items.length ? '' : `${done} von ${items.length} gelesen. `}Die nächste erscheint morgen früh um ${EDITION_HOUR} Uhr.`),
        btn('Reddit schließen', leave, true), btn('Communitys verwalten', () => go('/?ansicht=aufraeumen')))];
  }

  // ───────────── Listen: das Beste der Woche statt Endlos-Feed ─────────────
  // Zwei Kontingente am Tag. Was vormittags übrig bleibt, verfällt. Neuladen ändert nichts.
  const isMorning = () => new Date().getHours() < 12;
  const olderSlot = () => dayKey() + (isMorning() ? ' am' : ' pm');
  function olderLeft() {
    const o = load('older', null);
    const max = isMorning() ? OLDER_AM : OLDER_PM;
    return o?.slot === olderSlot() ? Math.max(0, max - o.n) : max;
  }
  const feeds = new Map(); // bleibt bis zum Neuladen, deshalb steht die Liste beim Zurückgehen noch
  const scrolls = new Map();
  function feed(key, sources) {
    if (!feeds.has(key)) feeds.set(key, { sources, pool: [], batches: [], media: [], ids: new Set(), fresh: new Set(), stats: { all: 0, out: 0, old: 0, other: 0 }, pages: 0, showMedia: false, empty: false });
    return feeds.get(key);
  }
  async function pooled(items, width, work) {
    const out = new Array(items.length);
    let next = 0;
    await Promise.all([...Array(Math.min(width, items.length))].map(async () => { while (next < items.length) { const k = next++; out[k] = await work(items[k]); } }));
    return out;
  }
  // Jeden Tag andere Reihenfolge, damit auch kleine Communitys drankommen
  function shuffled(items, salt) {
    const seed = [...(dayKey() + salt)].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7);
    const key = (x) => { let h = seed; for (const c of x) h = Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0; return h; };
    return items.slice().sort((a, b) => key(a) - key(b));
  }
  // Notweg: Reddits normale Seite lesen, dort stehen die Angaben an jedem Beitrag
  async function fromPage(path) {
    const x = await fetch(path, { credentials: 'include' });
    if (!x.ok) { note('seite', path, x.status); throw new Error(String(x.status)); }
    const page = new DOMParser().parseFromString(await x.text(), 'text/html');
    const children = [...page.querySelectorAll('shreddit-post')].map((n) => {
      const a = (k) => n.getAttribute(k) || '';
      const type = a('post-type');
      return { kind: 't3', data: { id: a('id').replace(/^t3_/, ''), title: a('post-title'), subreddit: a('subreddit-prefixed-name').replace(/^r\//, ''), author: a('author'), created_utc: Date.parse(a('created-timestamp')) / 1000,
        score: Number(a('score')) || 0, domain: a('domain'), url: a('content-href'), is_self: type === 'text', is_video: type === 'video', is_gallery: type === 'gallery', post_hint: type === 'image' ? 'image' : '',
        over_18: n.hasAttribute('nsfw'), stickied: n.hasAttribute('stickied'), selftext: n.querySelector('[slot="text-body"]')?.textContent.trim() || '' } };
    }).filter((c) => c.data.id && c.data.title && c.data.created_utc);
    note('seite', path, children.length + ' Beiträge');
    return { data: { after: null, children } };
  }
  // Eine einzelne Community: erst das Beste des Monats, sonst ein immer größerer Zeitraum
  async function fillSub(f, name) {
    const steps = [[], [TOP(name, 'year', 100)], [{ path: `/r/${name}/hot.json?limit=100` }], [{ html: true, path: `/r/${name}/top/?t=month` }]];
    let last = null;
    for (const more of steps) {
      f.sources.push(...more);
      try { await fillBatch(f, false); } catch (e) { last = e; if (e.wait) throw e; }
      if (f.batches.length) return;
    }
    if (last && !f.stats.all) throw last;
  }
  // Tippfehler: gibt es eine bekannte Community, die fast genauso heißt?
  function similar(name) {
    const a = norm(name);
    const far = (b) => {
      let row = [...Array(b.length + 1).keys()];
      for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        row = next;
      }
      return row[b.length];
    };
    const known = [...new Set([...TOPICS.flatMap((x) => x[1]), ...MIX.flatMap((x) => x[2]), ...communities().map((c) => c.name.slice(2))])].filter((n) => norm(n) !== a);
    const best = known.map((n) => [n, far(norm(n))]).sort((x, y) => x[1] - y[1])[0];
    return a.length >= 5 && best && best[1] <= (a.length >= 8 ? 2 : 1) ? best[0] : '';
  }
  function whyEmpty(f) {
    const { all, out, old, other } = f.stats;
    if (!all) return 'Reddit hat für diese Community keine Beiträge geliefert.';
    const parts = [[f.media.length, 'nur Bild oder Clip'], [f.fresh.size, 'noch zu neu'], [out, 'als Werbung oder KI aussortiert'], [old, 'schon gelesen'], [other, 'angeheftet, nicht jugendfrei oder gelöscht']].filter((x) => x[0]).map((x) => `${x[0]} ${x[1]}`);
    return `${all} Beiträge geprüft: ${parts.join(', ')}.`;
  }
  async function fillBatch(f, capped) {
    const batch = [];
    const count = {};
    const seen = new Set(load('seen', []));
    const take = () => {
      f.pool = f.pool.filter((v) => {
        if (batch.length >= (f.want || cfg.feedMax)) return true;
        const cap = !capped ? Infinity : isRare(v) || like(v) < -0.45 ? 1 : cfg.perSub;
        if ((count[v.channel] || 0) >= cap) return true; // kommt frühestens in der nächsten Ladung
        count[v.channel] = (count[v.channel] || 0) + 1;
        batch.push(v);
        return false;
      });
    };
    take();
    let broken = null;
    for (let i = 0; i < 6 && batch.length < (f.want || cfg.feedMax); i++) {
      // Erst alle noch nicht gelesenen Quellen, dann die nächsten Seiten
      const open = f.sources.filter((x) => x.after !== null).sort((a, b) => (a.reads || 0) - (b.reads || 0)).slice(0, 14);
      if (!open.length) break;
      const pages = await pooled(open, 4, async (x) => {
        x.reads = (x.reads || 0) + 1;
        try { return x.html ? await fromPage(x.path) : await api(x.path + (x.after ? '&after=' + x.after : '')); } catch (e) {
          if (!broken || e.wait) broken = e;
          if (!e.wait) x.after = null;
          return null;
        }
      });
      if (pages.every((x) => !x)) break;
      f.pages += 1;
      const found = [];
      pages.forEach((x, k) => {
        if (!x) return;
        open[k].after = x.data?.after || null;
        for (const c of x.data?.children || []) if (c.kind === 't3' && (!f.only || f.only.has(norm('r/' + c.data.subreddit)))) found.push({ ...readPost(c.data), rank: c.data.score || 0 });
      });
      // Fliegt aus einer Community mehr als die Hälfte raus, irrt eher der Filter: dann nur nach hinten stellen
      const share = {};
      for (const v of found) { const c = share[v.channel] = share[v.channel] || [0, 0]; c[0] += 1; if (v.out) c[1] += 1; }
      for (const v of found) {
        if (!v.out || !v.skip || v.out === 'you' || v.hard || share[v.channel][0] < 6 || share[v.channel][1] <= share[v.channel][0] / 2) continue;
        v.skip = false;
        v.doubt = v.out === 'ad' ? 'Werbeverdacht' : 'KI-Verdacht';
        v.out = undefined;
        save('blocked', load('blocked', []).filter((x) => x.id !== v.id));
      }
      const best = {};
      for (const v of found) if (!v.skip && v.type !== 'media' && Date.now() - v.at >= cfg.delayH * 36e5) best[v.channel] = Math.max(best[v.channel] || 1, v.rank);
      for (const v of found) v.rel = Math.min(1, v.rank / (best[v.channel] || 1));
      for (const v of found) if (v.doubt) v.rel *= 0.2;
      for (const v of found.sort((a, b) => b.rel + like(b) - a.rel - like(a) || b.rank - a.rank)) {
        if (f.ids.has(v.id)) continue;
        f.ids.add(v.id);
        f.stats.all += 1;
        if (v.skip) { f.stats[v.out ? 'out' : 'other'] += 1; continue; }
        if (seen.has(v.id)) { f.stats.old += 1; continue; }
        if (Date.now() - v.at < cfg.delayH * 36e5) f.fresh.add(v.id);
        else if (v.type === 'media') f.media.push(v);
        else f.pool.push(v);
      }
      take();
    }
    if (!batch.length && !f.batches.length && broken && !f.media.length && !f.fresh.size) throw broken;
    // Vorn steht, was in seiner Community am meisten bewegt hat. Texte vor Links, Unterhaltung zuletzt.
    const weight = (v) => (kindOf(v) === 'fun' ? -10 : 0) + (v.type === 'text' ? 0.3 : 0) - (v.doubt ? 5 : 0) + v.rel + 1.4 * like(v);
    batch.sort((a, b) => weight(b) - weight(a) || b.rank - a.rank);
    if (batch.length) f.batches.push(batch);
    f.empty = !f.pool.length && f.sources.every((x) => x.after === null);
  }
  function listView(f, capped) {
    const items = f.batches.flat();
    const seen = new Set(load('seen', []));
    const left = olderLeft();
    const media = f.media.filter((v) => !seen.has(v.id)).slice(0, 30);
    const older = btn(`Ältere laden (${isMorning() ? 'heute Vormittag' : 'heute'} noch ${left}-mal)`, async () => {
      if (olderLeft() <= 0) { render(); return; }
      older.disabled = true;
      older.textContent = 'Wird geladen';
      const had = f.batches.length;
      try { await fillBatch(f, capped); } catch { /* unten steht dann einfach nichts Neues */ }
      if (f.batches.length > had) {
        const o = load('older', null);
        save('older', { slot: olderSlot(), n: (o?.slot === olderSlot() ? o.n : 0) + 1 });
      }
      render();
    });
    const n = f.fresh.size;
    return [
      ...items.filter((v) => !seen.has(v.id)).map((v) => makeCard(v)),
      ...(f.showMedia ? media.map((v) => makeCard(v)) : []),
      el('div', { className: 'sog-end' }, el('strong', {}, 'Das war’s.'),
        el('p', {}, items.length ? 'Du bist auf dem neuesten Stand.' : 'Gerade gibt es hier nichts zu lesen.'),
        ...(!items.length && view.page === 'sub' && similar(view.sub) ? [btn(`Meintest du r/${similar(view.sub)}?`, () => go(`/r/${similar(view.sub)}/`), true)] : []),
        ...(items.length ? [] : [el('p', {}, whyEmpty(f)), ...(f.stats.all ? [] : trail.map((t) => el('p', { className: 'sog-trail' }, t)))]),
        ...(n ? [el('p', {}, `${n === 1 ? 'Ein neuer Beitrag wartet' : `${n} neue Beiträge warten`} noch, bis ${n === 1 ? 'er' : 'sie'} ${cfg.delayH} Stunden alt ${n === 1 ? 'ist' : 'sind'}.`)] : []),
        ...(media.length ? [btn(f.showMedia ? 'Bilder und Clips zuklappen' : `${media.length} ${media.length === 1 ? 'Bild oder Clip' : 'Bilder und Clips'} zeigen`, () => { f.showMedia = !f.showMedia; render(); })] : []),
        ...(f.empty ? [] : left ? [older] : [el('p', {}, isMorning() ? 'Mehr ältere Beiträge gibt es ab 12 Uhr wieder.' : 'Mehr ältere Beiträge gibt es morgen wieder.')]))];
  }

  // ───────────── Merkliste und Karteikarten ─────────────
  const list = () => load('list', []);
  const onList = (id) => list().some((x) => x.id === id);
  const drop = (id) => save('list', list().filter((x) => x.id !== id));
  function toggleList(v, done = render) {
    if (onList(v.id)) { drop(v.id); done(); updateBar(); return; }
    const add = () => { save('list', [...list(), { id: v.id, title: v.title, channel: v.channel, type: v.type, words: v.words, domain: v.domain, at: v.at, author: v.author, kept: v.kept || Date.now(), snippet: (v.snippet || '').slice(0, 260), ...(v.img && !looksLikeCard(v) ? { img: v.img } : {}) }]); kNote('merken', v); done(); updateBar(); };
    if (list().length < LIST_MAX) { add(); return; }
    openLayer(
      el('h2', {}, 'Deine Merkliste ist voll.'), el('p', {}, 'Welcher Beitrag soll dafür raus?'),
      ...list().map((x) => btn([x.title, el('small', {}, x.channel)], () => { drop(x.id); closeLayer(); add(); })),
      btn('Keiner, dann eben nicht', closeLayer, true));
  }
  const postUrl = (v) => `/${v.channel}/comments/${v.id}/`;
  function open(v, direct) {
    const start = () => {
      try { sessionStorage.setItem(KEY + 'opened', JSON.stringify({ id: v.id, q: view.page === 'search' ? view.q : '' })); } catch { /* egal */ }
      peek = v;
      // Das Bild wandert von der Titelseite in den Artikel. Ohne passende Safari-Version wechselt die Seite einfach.
      const from = v.img && [...document.querySelectorAll('.sog-room [data-shot]')].find((x) => x.dataset.shot === v.id);
      if (!from || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { go(postUrl(v)); return; }
      from.style.viewTransitionName = 'sog-shot';
      document.documentElement.dataset.sogMorph = '';
      const t = document.startViewTransition(() => { go(postUrl(v)); room?.classList.remove('sog-in'); const to = room?.querySelector('[data-shot]'); if (to) to.style.viewTransitionName = 'sog-shot'; });
      t.finished.catch(() => {}).finally(() => { delete document.documentElement.dataset.sogMorph; const to = room?.querySelector('[data-shot]'); if (to) to.style.viewTransitionName = ''; });
    };
    if (direct || kindOf(v) !== 'fun') { start(); return; }
    let left = 3;
    const yes = btn(`Ja, lesen (${left})`, start);
    yes.disabled = true;
    openLayer(el('h2', {}, 'Das ist Unterhaltung. Bewusst gewählt?'), el('p', {}, v.title), btn('Nein, zurück', closeLayer, true), yes);
    layerTimer = setInterval(() => {
      left -= 1;
      yes.textContent = left > 0 ? `Ja, lesen (${left})` : 'Ja, lesen';
      if (left <= 0) { clearInterval(layerTimer); yes.disabled = false; }
    }, 1000);
  }
  function makeCard(v, direct) {
    const kind = kindOf(v);
    const a = el('a', { href: postUrl(v) },
      el('span', { className: 'sog-m' }, (view.page === 'sub' ? ago(v.at) : `${v.channel}, ${ago(v.at)}`) + (kind ? `, ${LABEL[kind]}` : '') + (v.doubt ? `, ${v.doubt}` : '')),
      el('span', { className: 'sog-t' }, v.title),
      ...(v.snippet && v.type === 'text' ? [el('span', { className: 'sog-x' }, v.snippet)] : []));
    a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open(v, direct); });
    const foot = el('div', { className: 'sog-foot' }, el('span', {}, what(v)), thumbs(v, false), shareButton(v.title, 'https://www.reddit.com' + postUrl(v)),
      saveButton(v, (paint) => toggleList(v, view.page === 'home' ? undefined : paint)));
    return el('article', { className: 'sog-news', 'data-kind': kind || '' }, a, foot);
  }

  // ───────────── Ein Beitrag ─────────────
  // Fremdes HTML wird nie direkt eingesetzt, nur erlaubte Elemente werden nachgebaut
  const TAGS = { P: 'p', A: 'a', UL: 'ul', OL: 'ol', LI: 'li', STRONG: 'strong', EM: 'em', DEL: 'del', CODE: 'code', PRE: 'pre', BLOCKQUOTE: 'blockquote', BR: 'br', HR: 'hr', SUP: 'sup',
    H1: 'h3', H2: 'h3', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', TABLE: 'table', THEAD: 'thead', TBODY: 'tbody', TR: 'tr', TD: 'td', TH: 'th' };
  function clean(html) {
    const out = el('div', { className: 'sog-text' });
    const walk = (from, to) => {
      for (const n of from.childNodes) {
        if (n.nodeType === 3) { to.append(n.nodeValue.replace(/\u200B/g, '')); continue; }
        if (n.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|OBJECT)$/.test(n.tagName)) continue;
        const tag = TAGS[n.tagName];
        const next = tag ? document.createElement(tag) : to;
        if (tag === 'a') {
          let u = null;
          try { u = new URL(n.getAttribute('href'), 'https://www.reddit.com'); } catch { /* egal */ }
          if (u && /^https?:$/.test(u.protocol)) { next.href = u.href; next.rel = 'noopener noreferrer'; if (!/(^|\.)reddit\.com$/.test(u.hostname)) next.target = '_blank'; }
        }
        walk(n, next);
        if (tag) to.append(next);
      }
    };
    if (html) walk(new DOMParser().parseFromString(html, 'text/html').body, out);
    return out;
  }
  const safeUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; } catch { return ''; } };
  function mediaOf(d) {
    const img = (src, alt) => el('img', { className: 'sog-media', src, alt: alt || '', loading: 'lazy' });
    const video = d.media?.reddit_video || d.secure_media?.reddit_video || d.preview?.reddit_video_preview;
    if (video) {
      const v = el('video', { className: 'sog-media', controls: true, playsInline: true, preload: 'none' });
      const poster = safeUrl(d.preview?.images?.[0]?.source?.url);
      if (poster) v.poster = poster;
      for (const [src, type] of [[video.hls_url, 'application/vnd.apple.mpegurl'], [video.fallback_url, 'video/mp4']]) if (safeUrl(src)) v.append(el('source', { src: safeUrl(src), type }));
      return [v];
    }
    if (d.gallery_data?.items && d.media_metadata) return d.gallery_data.items.map((g) => [safeUrl(d.media_metadata[g.media_id]?.s?.u), g.caption]).filter((x) => x[0]).slice(0, 20).map((x) => img(...x));
    if (d.post_hint === 'image' || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(d.url || '')) return safeUrl(d.url) ? [img(safeUrl(d.url), d.title)] : [];
    return [];
  }
  let post = null;
  // Baut aus Reddits Antworten einen Gesprächsbaum. more: so viele Antworten hat Reddit noch nicht mitgeschickt
  function talk(children) {
    const list = [];
    let more = 0;
    for (const { kind, data: c } of children || []) {
      if (kind === 'more') { more += c.count || 1; continue; }
      if (kind !== 't1' || !c.body_html || c.stickied || c.author === 'AutoModerator' || !cleanComment(c)) continue;
      const kids = talk(c.replies?.data?.children);
      list.push({ c, kids: kids.list, more: kids.more });
    }
    return { list, more };
  }
  const size = (t) => 1 + t.more + t.kids.reduce((a, k) => a + size(k), 0);
  async function loadPost(id) {
    const x = await api(`/comments/${id}.json?sort=top&limit=300&depth=8`);
    const d = x[0].data.children[0].data;
    const all = talk(x[1].data.children);
    // Die am besten bewerteten, dazu die Gespräche, in denen am meisten passiert ist
    const max = cfg.commentMax;
    const top = all.list.slice().sort((a, b) => b.c.score - a.c.score).slice(0, Math.ceil(max * 2 / 3));
    const lively = all.list.filter((t) => !top.includes(t)).sort((a, b) => size(b) - size(a)).slice(0, max - top.length);
    const comments = [...top, ...lively].sort((a, b) => b.c.score - a.c.score);
    let q = '';
    try { const o = JSON.parse(sessionStorage.getItem(KEY + 'opened')); if (o?.id === id) q = o.q; } catch { /* egal */ }
    post = { ...readPost(d), d, comments, left: all.list.length - comments.length + all.more, q };
    if (d.over_18) post.adult = true;
  }
  // Fragen leben von den Antworten, deshalb stehen die dort gleich offen
  const isQuestion = (p) => /\?\s*$/.test(p.title) || (p.type === 'text' && p.words < 40) || /^r\/(ask|explainlikeimfive|answers|nostupidquestions|finanzen$)/i.test(p.channel);
  let peek = null;
  const heroOf = (p) => { const v = p.img ? p : peek?.id === p.id && peek.img ? peek : p; return p.type === 'text' && v.img && !looksLikeCard(v) ? frame(v, true) : null; };
  const headOf = (p) => [el('h1', { lang: isGerman(p.title) ? 'de' : 'en' }, p.title), el('p', { className: 'sog-by' }, badge(p.channel), el('span', {}, el('a', { href: `/${p.channel}/` }, p.channel), el('span', {}, `${what(p)}, ${ago(p.at)}${p.out ? `, vermutlich ${WHY[p.out]}` : p.doubt ? `, ${p.doubt}` : ''}`)), saveButton(p, (paint) => toggleList(p, paint)))];
  // Was die Titelseite schon weiß, steht sofort da. Der Rest kommt nach, ohne dass etwas springt.
  const peekView = (v) => [...headOf(v), ...[heroOf(v)].filter(Boolean), ...(v.snippet && v.type === 'text' ? [el('div', { className: 'sog-text sog-soon' }, el('p', {}, v.snippet))] : [el('p', {}, 'Wird geladen.')])];
  function postView() {
    const p = post;
    const one = (t, depth = 0) => {
      const box = el('div', { className: 'sog-comment', 'data-depth': String(Math.min(depth, 4)) }, el('small', {}, t.c.author + (t.c.is_submitter ? ', hat den Beitrag geschrieben' : '')), clean(t.c.body_html), ...t.kids.map((k) => one(k, depth + 1)));
      if (t.more) {
        const b = el('button', { type: 'button', className: 'sog-more' }, t.more === 1 ? 'Eine weitere Antwort zeigen' : `${t.more} weitere Antworten zeigen`);
        b.addEventListener('click', async () => {
          b.disabled = true;
          b.textContent = 'Wird geladen';
          try {
            const x = await api(`/comments/${p.id}.json?comment=${t.c.id}&sort=top&limit=300&depth=8`);
            const fresh = talk(x[1].data.children).list[0];
            if (!fresh) throw new Error('leer');
            t.kids = fresh.kids;
            t.more = size(fresh) > 1 && fresh.more < t.more ? fresh.more : 0;
            box.replaceWith(one(t, depth));
          } catch { b.disabled = false; b.textContent = 'Hat nicht geklappt, nochmal versuchen'; }
        });
        box.append(b);
      }
      return box;
    };
    const link = p.type === 'link' && safeUrl(p.d.url);
    // Zugeklappt, bis du sie bewusst aufmachst
    const talkBox = () => {
      if (!p.comments.length) return el('p', { className: 'sog-quiet' }, 'Noch keine Antworten.');
      const box = el('section', { className: 'sog-talkbox' });
      const title = p.comments.length === 1 ? 'Eine Antwort' : `Die ${p.comments.length} besten Gespräche`;
      const show1 = () => { p.open = true; box.replaceChildren(el('h3', { className: 'sog-talk' }, title), ...p.comments.map((t) => one(t)), el('p', { className: 'sog-comment' }, p.left > 0 ? `Das waren die besten. ${p.left} weitere gibt es auf Reddit.` : 'Das waren alle Antworten.')); };
      if (p.open || isQuestion(p)) show1(); else box.append(el('button', { type: 'button', className: 'sog-unfold', 'aria-expanded': 'false', onclick: show1 }, el('span', {}, title), el('small', {}, 'Antippen zum Aufklappen')));
      return box;
    };
    return [
      ...[checkBox(p)].filter(Boolean),
      ...headOf(p),
      ...(mediaOf(p.d).length ? [] : [heroOf(p)].filter(Boolean)),
      ...mediaOf(p.d),
      ...(link ? [el('a', { className: 'sog-main', href: link, target: '_blank', rel: 'noopener noreferrer' }, `Lesen auf ${p.domain}`)] : []),
      ...(p.d.selftext_html ? [clean(p.d.selftext_html)] : []),
      askVerdict(p), talkBox(),
      btn('Fertig gelesen', endCard, true),
      btn('Selbst antworten, auf Reddit', () => goOriginal()),
      ...(subscribed(p.channel) ? [] : [Object.assign(joinButton(p.channel, 'Community'), { className: 'sog-join sog-alt' })]),
      btn('Ist KI oder Werbung, Autor sperren', () => {
        banAuthor(p);
        for (const f of feeds.values()) { f.batches = f.batches.map((b) => b.filter((v) => v.author !== p.author)); f.pool = f.pool.filter((v) => v.author !== p.author); }
        if (history.length > 1) history.back(); else goHome();
      })];
  }

  // Nach dem Lesen: Community einsortieren, eine Frage zum Nachdenken, Schluss
  function endCard() {
    stopMedia();
    flushStats();
    const v = post;
    save('seen', [...load('seen', []).filter((x) => x !== v.id), v.id].slice(-2000));
    if (onList(v.id)) drop(v.id);
    const b = visit();
    save('visit', { ...b, videos: b.videos + 1 });
    const finish = () => openLayer(
      el('h2', {}, 'Fertig.'),
      el('p', {}, `${b.videos ? `Das war Beitrag ${b.videos + 1} in diesem Besuch. ` : ''}Es ist ${hhmm(Date.now())}, heute bisher ${mins(today().watch + today().browse)}`),
      ...(rated(v.id) ? [] : [askVerdict(v)]), btn('Reddit schließen', leave, true), btn('Zum Eingang', goHome), btn('Zurück zur Liste', () => { closeLayer(); if (history.length > 1) history.back(); else goSubs(); }));
    const pause = () => { if (breathDue()) breathe(finish); else finish(); };
    if (isSurprise(v.id)) { openLayer(el('h2', {}, 'Macht dir das Lust auf etwas?'), btn('Weiter', pause, true)); return; }
    const reflect = () => {
      if (kindOf(v) !== 'know') { pause(); return; }
      openLayer(...(v.q ? [el('p', {}, `Du wolltest wissen: „${v.q}“`), el('h2', {}, 'Hast du deine Antwort?')] : [el('h2', {}, 'Was nimmst du mit?')]), btn('Weiter', pause, true));
    };
    if (kindOf(v)) { reflect(); return; }
    const pick = (kind) => () => { patchChannel(v.channel, { kind }); reflect(); };
    openLayer(el('h2', {}, 'Wissen oder Unterhaltung?'), el('p', {}, `So wird ${v.channel} künftig einsortiert.`),
      btn('Wissen', pick('know')), btn('Unterhaltung', pick('fun')), btn('Später entscheiden', reflect));
  }

  function askIntent() {
    openLayer(el('h2', {}, 'Was willst du hier?'), btn('Diesen Beitrag lesen', closeLayer, true), btn('Zum Eingang', goHome), btn('Eigentlich nichts, wieder raus', leave));
  }
  function newVisit() {
    freshVisit();
    if (view.page === 'post') askIntent();
    else if (view.page !== 'home' && view.page !== 'original') go('/');
  }

  // ───────────── Der Eingang ─────────────
  let doorView = 'door';
  const show = (x) => () => { doorView = x; render(); };
  function issueState() {
    const e = edition();
    if (!isCurrent(e)) return 'Frisch erschienen';
    const seen = new Set(load('seen', []));
    const done = e.items.filter((v) => seen.has(v.id)).length;
    return done === e.items.length ? 'Gelesen, die nächste kommt morgen früh' : `Nr. ${e.no}, ${done} von ${e.items.length} gelesen`;
  }
  // ───────────── Deine Merkliste: der Anlaufpunkt, wenn du etwas Gutes lesen willst ─────────────
  const places = (n) => [el('div', { className: 'sog-strokes', role: 'img', 'aria-label': `${n} von ${LIST_MAX} Plätzen belegt` }, ...Array.from({ length: LIST_MAX }, (_, i) => el('i', i < n ? { 'data-on': '' } : {}))),
    el('p', { className: 'sog-count' }, n ? `${n} von ${LIST_MAX} Plätzen belegt` : 'Alle Plätze sind frei')];
  // Was du hier abwählst, bleibt blass stehen, bis du gehst. So ist ein Fehlgriff schnell zurückgenommen.
  let shelfNow = [];
  function openShelf() { shelfNow = [...list()].reverse(); show('list')(); }
  function pileState() {
    const a = list();
    const m = Math.round(a.reduce((n, v) => n + (v.type === 'text' ? v.words || 0 : 0), 0) / 200);
    return !a.length ? 'Noch leer' : `${a.length === 1 ? 'Ein Beitrag' : `${a.length} Beiträge`}${m ? `, ${m} Min. lesen` : ''}`;
  }
  function shelf() {
    const seen = new Set(load('seen', []));
    const count = el('div', {}, ...places(list().length));
    const cards = shelfNow.map((v) => {
      const card = article(v, 'col', seen);
      const weeks = v.kept ? Math.floor((Date.now() - v.kept) / 6048e5) : 0;
      if (weeks >= 3) card.querySelector('.sog-m').append(`, liegt seit ${weeks} Wochen hier`);
      const paint = () => { card.dataset.gone = String(!onList(v.id)); };
      paint();
      card.querySelector('.sog-save:not(.sog-share)').replaceWith(saveButton(v, (p) => toggleList(v, () => { p(); paint(); count.replaceChildren(...places(list().length)); })));
      return card;
    });
    return [el('h1', {}, 'Deine Merkliste'), count, ...(cards.length ? [...cards, el('p', { className: 'sog-count sog-last' }, 'Was du fertig gelesen hast, verschwindet von selbst.')]
      : [el('p', {}, 'Hier sammelst du Beiträge, die du in Ruhe lesen willst. Tipp in der Zeitung oder in der Suche auf das Lesezeichen, dann liegen sie hier.')]), btn('Zurück zum Eingang', show('door'))];
  }
  // ───────────── Neue Fassungen ─────────────
  // Tampermonkey sieht selbst regelmäßig nach. Hier steht es früher, und ein Tipp öffnet die Installation.
  const VERSION = '5.15';
  const SOURCE = 'https://raw.githubusercontent.com/Julian1612/lighthouse/main/reddit';
  const newer = (a, b) => { const x = a.split('.').map(Number); const y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  const readVersion = (t) => /@version\s+([\d.]+)/.exec(t)?.[1] || '';
  const viaTool = (url) => new Promise((ok, no) => { if (typeof GM_xmlhttpRequest !== 'function') { no(new Error('ohne')); return; } GM_xmlhttpRequest({ method: 'GET', url, timeout: 12000, onload: (r) => (r.status === 200 ? ok(r.responseText) : no(new Error(String(r.status)))), onerror: () => no(new Error('netz')), ontimeout: () => no(new Error('zeit')) }); });
  async function latest(force) {
    const known = load('fresh', { at: 0, v: '' });
    if (!force && Date.now() - known.at < 3600e3) return known.v;
    const v = readVersion(await viaTool(`${SOURCE}.meta.js?t=${Math.floor(Date.now() / 6e4)}`));
    if (!v) throw new Error('leer');
    save('fresh', { at: Date.now(), v });
    return v;
  }
  // Im selben Tab. Die Datei kommt von GitHub Pages: Dort darf das Skript laufen und nach dem Update zurückspringen
  // (auf raw.githubusercontent.com blockt GitHub jedes Skript, darum blieb man dort auf dem Code hängen)
  const PAGES = 'https://julian1612.github.io/lighthouse/reddit';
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
    const fill = (v) => { if (v && newer(v, VERSION)) box.replaceChildren(el('button', { type: 'button', className: 'sog-main', onclick: install }, 'Neue Fassung da', el('small', {}, `Tippen, um ${v} zu installieren`))); };
    fill(load('fresh', { v: '' }).v);
    latest().then(fill).catch(() => {});
    return box;
  }
  function freshButton() {
    const note = el('small', {}, `Du hast Fassung ${VERSION}`);
    return el('button', { type: 'button', className: 'sog-alt', onclick: async () => {
      note.textContent = 'Ich schaue nach';
      try { const v = await latest(true); if (newer(v, VERSION)) { note.textContent = `Fassung ${v} wird geöffnet`; install(); } else { note.textContent = `Du hast schon die neueste, ${VERSION}`; } } catch { note.textContent = 'Gerade nicht erreichbar, versuch es gleich noch mal'; }
    } }, 'Neueste Fassung holen', note);
  }

  // ───────────── Schlag irgendwo auf: ein guter Beitrag aus sorgfältig gewählten Communitys ─────────────
  // Nur Orte, an denen gründlich geschrieben und streng moderiert wird. Dazu müssen viele Leute den Beitrag gut gefunden haben.
  const LUCK_MAX = 10;
  const LUCK_SUBS = ['AskHistorians', 'askscience', 'AskEconomics', 'AskSocialScience', 'askphilosophy', 'AskAnthropology', 'linguistics',
    'DepthHub', 'TrueReddit', 'longreads', 'Foodforthought', 'AskEngineers', 'explainlikeimfive', 'TrueAskReddit'];
  const luckNow = () => { const o = load('luck', null); return o?.day === dayKey() ? o : { day: dayKey(), n: 0, had: o?.had || [] }; };
  let luckPool = [];
  const worthIt = (d, v) => !v.skip && !v.out && !v.doubt && v.type !== 'media' && !d.distinguished && (d.score || 0) >= 300 && (d.num_comments || 0) >= 15
    && (d.upvote_ratio ?? 1) >= 0.85 && !/meta|announce|mod ?post|ankündigung/i.test(`${d.link_flair_text || ''} ${d.title || ''}`);
  async function drawLuck() {
    const had = new Set([...luckNow().had, ...load('seen', [])]);
    luckPool = luckPool.filter((v) => !had.has(v.id));
    for (let tries = 0; !luckPool.length && tries < 3; tries += 1) {
      const sub = LUCK_SUBS[Math.floor(Math.random() * LUCK_SUBS.length)];
      const r = await api(TOP(sub, Math.random() < 0.5 ? 'year' : 'all', 50).path);
      luckPool = (r?.data?.children || []).map((c) => c.data).filter(Boolean).map((d) => [d, readPost(d)])
        .filter(([d, v]) => worthIt(d, v) && !had.has(v.id)).map(([, v]) => v).sort(() => Math.random() - 0.5);
    }
    return luckPool.shift() || null;
  }
  const luckState = (n) => (n >= LUCK_MAX ? `Alle ${LUCK_MAX} für heute gesehen` : n ? `Heute ${n} von ${LUCK_MAX} gesehen` : 'Ein guter Beitrag aus ruhigen, gründlichen Communitys');
  function luckButton() {
    const state = el('small', {}, luckState(luckNow().n));
    const b = btn(['Schlag irgendwo auf', state], async () => {
      const o = luckNow();
      if (o.n >= LUCK_MAX || b.disabled) return;
      b.disabled = true;
      state.textContent = 'Ich suche dir etwas Gutes';
      try {
        const v = await drawLuck();
        if (!v) throw new Error('leer');
        save('luck', { day: o.day, n: o.n + 1, had: [...o.had, v.id].slice(-500) });
        open(v, true);
      } catch { state.textContent = 'Gerade nichts gefunden, versuch es gleich noch mal'; }
      b.disabled = false;
    });
    b.disabled = luckNow().n >= LUCK_MAX;
    return b;
  }

  function door() {
    const input = el('input', { type: 'search', autocapitalize: 'none', autocomplete: 'off', autocorrect: 'off', spellcheck: false, placeholder: 'Thema oder Frage', 'aria-label': 'Suche', enterkeyhint: 'search' });
    const form = el('form', {}, input, el('button', { type: 'submit' }, 'Suchen'));
    form.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.replace(/\s+/g, ' ').trim(); const sub = /^\/?r\/([A-Za-z0-9_]{2,24})\/?$/i.exec(q); if (sub) nightAsk(() => go(`/r/${sub[1]}/`)); else if (q) nightAsk(() => go('/search/?q=' + encodeURIComponent(q))); });
    if (isNight()) return nightDoor(form);
    return [el('h1', {}, 'Was möchtest du wissen?'), freshCard(), form, el('button', { type: 'button', className: 'sog-issue', onclick: goSubs }, crest(), el('span', { className: 'sog-name', 'aria-hidden': 'true' }, nameplate()), el('b', {}, 'Heutige Ausgabe'), el('small', {}, issueState())), luckButton(),
      el('button', { type: 'button', className: 'sog-ticket', onclick: openShelf }, shelfArt(), el('span', {}, 'Deine Merkliste', el('small', {}, pileState()))),
      ...(reviewDue() ? [btn('Deine Woche im Rückblick', review)] : [])];
  }

  // ───────────── Mein Rückblick ─────────────
  function review() {
    flushStats();
        save('reviewed', weekKey());
    const days = load('days', {});
    const sum = (offset) => {
      let n = 0;
      let known = false;
      const d = new Date(weekKey(offset) + 'T12:00:00');
      const out = [...Array(7)].map(() => {
        const e = days[dayKey(d)];
        const x = e ? e.watch + e.browse : 0;
        if (e) known = true;
        n += x;
        const row = [d.toLocaleDateString('de-DE', { weekday: 'short' }), x];
        d.setDate(d.getDate() + 1);
        return row;
      });
      return { n, known, out };
    };
    const now = sum(0);
    const before = sum(1);
    const diff = Math.round((now.n - before.n) / 60);
    const compare = !before.known ? 'Einen Vergleich gibt es ab nächster Woche.'
      : Math.abs(diff) < 1 ? 'Genauso viel wie in der ganzen letzten Woche.'
        : `${mins(Math.abs(diff) * 60)} ${diff < 0 ? 'weniger' : 'mehr'} als in der ganzen letzten Woche.`;

    // Eine Farbe, jede Zeile direkt beschriftet: Name, Balken, Minuten
    const bars = (rows) => {
      const top = Math.max(60, ...rows.map((x) => x[1]));
      return el('div', { className: 'sog-bars' }, ...rows.map(([name, sec]) => {
        const bar = el('i', { 'aria-hidden': 'true' });
        bar.style.width = sec ? Math.max(1, (sec / top) * 100) + '%' : '0';
        return el('div', {}, el('span', {}, name), el('b', {}, mins(sec)), el('div', {}, bar));
      }));
    };
    const stats = load('stats', { since: dayKey(), ch: {} });
    const recent = [0, 1, 2, 3].map((x) => weekKey(x));
    const channels = Object.entries(stats.ch).map(([k, c]) => ({ k, ...c, week: c.weeks[weekKey()] || 0, month: recent.reduce((a, w) => a + (c.weeks[w] || 0), 0) }));
    const known = load('channels', {});
    const kind = (want) => channels.filter((c) => (known[c.k]?.kind || '') === want).reduce((a, c) => a + c.week, 0);
    const kinds = [['Wissen', kind('know')], ['Unterhaltung', kind('fun')], ['Noch nicht einsortiert', kind('')]];
    const top = channels.filter((c) => c.month >= 30).sort((a, b) => b.month - a.month).slice(0, 7);

    const MONTH = 30 * 864e5;
    const idle = communities().map((c) => ({ ...c, last: stats.ch[norm(c.name)]?.last || 0 }))
      .filter((c) => Date.now() - Math.max(c.last, c.since) > MONTH).sort((a, b) => Math.max(a.last, a.since) - Math.max(b.last, b.since));
    const first = Math.min(...communities().map((c) => c.since));
    const day = (t) => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
    const idleRows = idle.slice(0, 12).map((c) => leaveRow(c, c.last ? `Zuletzt gelesen am ${day(c.last)}` : `Seit ${day(c.since)} nie gelesen`));
    const note = (t) => el('p', {}, t);
    openLayer(
      el('h2', {}, 'Mein Rückblick'),
      el('strong', { className: 'sog-hero' }, mins(now.n)), note(`Diese Woche. ${compare}`),
      bars(now.out),
      el('h3', {}, 'Womit, diese Woche'), channels.some((c) => c.week) ? bars(kinds) : note('Noch nichts gelesen.'),
      el('h3', {}, 'Was dich wirklich interessiert, letzte 4 Wochen'), top.length ? bars(top.map((c) => [c.name, c.month])) : note('Noch zu wenig gelesen.'),
      el('h3', {}, 'Kaum noch beachtet'),
      ...(idleRows.length ? idleRows : [note(isFinite(first) && Date.now() - first > MONTH ? 'Du liest in allen deinen Communitys.'
        : `Das Skript zählt erst seit ${day(isFinite(first) ? first : Date.now())} mit. Ab ${day((isFinite(first) ? first : Date.now()) + MONTH)} stehen hier Communitys, die du einen Monat lang nicht gelesen hast.`)]),
      ...(idle.length > 12 ? [note(`Und ${idle.length - 12} weitere.`)] : []),
      el('h3', {}, ''),
      btn('Fertig', () => { closeLayer(); render(); }, true));
  }
  const reviewDue = () => new Date().getDay() === 0 && loadLocal('reviewed', '') !== weekKey();

  // ───────────── Einstellungen ─────────────
  function settings() {
    stopMedia();
    const rows = FIELDS.map(([k, label, unit, , min, max, step]) => {
      const out = el('output', {}, `${cfg[k]} ${unit}`);
      const change = (dir) => () => { cfg[k] = Math.min(max, Math.max(min, cfg[k] + dir * step)); out.textContent = `${cfg[k]} ${unit}`; save('cfg', cfg); updateLight(); };
      return el('div', { className: 'sog-row' }, el('span', {}, label), el('div', { className: 'sog-step' },
        el('button', { type: 'button', 'aria-label': label + ' weniger', onclick: change(-1) }, '−'), out, el('button', { type: 'button', 'aria-label': label + ' mehr', onclick: change(1) }, '+')));
    });
    const o = load('offline', {});
    const keep = (k) => (e) => { o[k] = e.target.value.trim(); save('offline', o); };
    const field = (label, k, placeholder) => { const i = el('input', { type: 'text', value: o[k] || '', placeholder, autocapitalize: 'sentences' }); i.addEventListener('input', keep(k)); return el('label', {}, label, i); };
    const none = (t) => [el('p', {}, t)];
    const channels = Object.values(load('channels', {})).sort((a, b) => a.name.localeCompare(b.name, 'de')).map((c) => {
      const b = el('button', { type: 'button' }, LABEL[c.kind] || 'Neutral');
      b.addEventListener('click', () => { c.kind = c.kind === 'know' ? 'fun' : 'know'; patchChannel(c.name, { kind: c.kind }); b.textContent = LABEL[c.kind]; });
      const f = el('button', { type: 'button', 'aria-label': `${c.name}, Häufigkeit` }, c.rare ? 'Seltener' : 'Normal');
      f.addEventListener('click', () => { c.rare = !c.rare; patchChannel(c.name, { rare: c.rare }); f.textContent = c.rare ? 'Seltener' : 'Normal'; });
      return el('div', { className: 'sog-row' }, el('span', {}, c.name), el('div', { className: 'sog-pair' }, b, f));
    });
    const marked = list().map((v) => { const row = el('div', { className: 'sog-row' }, el('span', {}, v.title)); row.append(el('button', { type: 'button', onclick: () => { drop(v.id); row.remove(); } }, 'Entfernen')); return row; });
    openLayer(
      el('h2', {}, 'Einstellungen'), freshButton(), btn('Mein Rückblick', review), btn('Mein Geschmack', tasteView), btn('Communitys verwalten', () => go('/?ansicht=aufraeumen')), ...rows,
      el('h3', {}, 'Deine Zeitung'), field('Name deiner Reddit-Zeitung', 'name', 'Pharos'),
      el('h3', {}, `Merkliste, ${list().length} von ${LIST_MAX}`), ...(marked.length ? marked : none('Noch leer.')),
      el('h3', {}, 'Communitys, zum Umsortieren antippen'), ...(channels.length ? channels : none('Noch keine einsortiert.')),
      el('h3', {}, 'KI und Werbung, zuletzt aussortiert. Zum Prüfen antippen'),
      ...(unchecked().length ? unchecked().slice(0, 20).map((x) => el('div', { className: 'sog-row' },
        el('span', { className: 'sog-peek', role: 'link', tabIndex: 0, onclick: () => go(postUrl(x)), onkeydown: (e) => { if (e.key === 'Enter') go(postUrl(x)); } }, x.title, el('small', {}, `${x.channel}, ${WHY[x.why] || ''} · Ansehen ›`)),
        el('button', { type: 'button', onclick: (e) => { verdictOn(x.id, false); e.target.textContent = 'Zugelassen'; e.target.disabled = true; } }, 'Zulassen'))) : none('Bisher nichts, oder alles geprüft.')),
      ...(load('authors', []).length ? [btn(`${load('authors', []).length} gesperrte Autoren freigeben`, (e) => { save('authors', []); feeds.clear(); e.currentTarget.remove(); })] : []),
      ...nightSection(),
      ...lookSection(updateLight, { dim: true }),
      el('h3', {}, ''), btn('Fertig', () => { closeLayer(); if (view.page !== 'original') route(); }, true));
    tidySettings(layer);
  }

  const EMOJI = /(?![©®™])[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F\u20E3]/gu;
  function calm(text) {
    let t = text.replace(EMOJI, '').replace(/([!?])[!?]+/g, '$1');
    const words = t.match(/\p{L}{2,}/gu) || [];
    const loud = words.filter((w) => w === w.toUpperCase() && w !== w.toLowerCase());
    const shouting = loud.length >= 2 && loud.length > words.length / 2;
    t = t.replace(/\p{L}+/gu, (w) => {
      if (w.length < (shouting ? 2 : 99) || w !== w.toUpperCase() || w === w.toLowerCase() || KEEP_CAPS.has(w)) return w;
      return w[0] + w.slice(1).toLowerCase();
    });
    return t === text ? text : t.replace(/ {2,}/g, ' ').replace(/ +([!?])/g, '$1');
  }

  // ───────────── Anzeigen ─────────────
  let room = null;
  let ticket = 0;
  let problem = null;
  let loading = false;
  let searchHits = null;
  const TOP = (name, t, limit) => ({ path: `/r/${name.replace(/^r\//, '')}/top.json?t=${t}&limit=${limit}` });

  function content() {
    if (view.page === 'home') return doorView === 'list' && !isNight() ? shelf() : door();
    if (isNight() && (view.page === 'subs' || view.page === 'sub')) return nightPage();
    const title = { subs: 'Heutige Ausgabe', sub: 'r/' + (view.sub || ''), tidy: 'Deine Communitys', search: view.q || '' }[view.page];
    if (problem) {
      return [el('h1', {}, problem.login ? 'Bitte anmelden' : problem.gone ? 'Nicht gefunden' : 'Das hat nicht geklappt'),
        ...(problem.gone && view.page === 'sub' && similar(view.sub) ? [btn(`Meintest du r/${similar(view.sub)}?`, () => go(`/r/${similar(view.sub)}/`), true)] : []),
        el('p', {}, problem.login ? 'Reddit gibt Beiträge nur noch an angemeldete Nutzer heraus.' : problem.gone ? 'Diesen Beitrag oder diese Community gibt es nicht mehr, oder sie ist privat.'
          : problem.wait ? 'Reddit bremst gerade. Warte ein paar Minuten.' : 'Reddit hat die Daten nicht herausgegeben.'),
        problem.login ? btn('Anmelden', () => location.assign('/login/'), true) : btn('Nochmal versuchen', () => { feeds.delete(location.href); route(); }, true),
        ...(view.page === 'post' ? [btn('Reddits eigene Seite zeigen', () => goOriginal())] : view.page === 'search' ? [btn('Auf Reddits eigener Seite suchen', () => goOriginal())] : []), btn('Zum Eingang', goHome),
        ...(trail.length ? [el('h3', {}, 'Für die Fehlersuche'), ...trail.map((t) => el('p', { className: 'sog-trail' }, t))] : [])];
    }
    if (loading && view.page === 'post' && peek?.id === view.id) return peekView(peek);
    if (loading) return [...(title ? [el('h1', {}, title)] : []), el('p', {}, view.page === 'search' ? 'Wird gesucht. Das kann ein paar Sekunden dauern.' : view.page === 'subs' ? 'Die Ausgabe wird gerade zusammengestellt. Das dauert ein paar Sekunden.' : 'Wird geladen.')];
    if (view.page === 'post') return postView();
    if (view.page === 'subs') return paperView();
    if (view.page === 'tidy') return [el('h1', {}, title), el('h3', {}, 'Neue finden'), ...finder(), el('p', { className: 'sog-hint' }, 'Neue Communitys stehen ab der nächsten Ausgabe in deiner Zeitung.'), el('h3', {}, `${communities().length} hast du abonniert`), el('p', { className: 'sog-hint sog-desks' }, 'Das Ressort erkennt deine Zeitung selbst, an Beschreibung und Überschriften. Passt eins nicht, tipp es an.'), ...communities().slice().sort((a, b) => a.name.localeCompare(b.name, 'de')).map((c) => leaveRow(c))];
    if (view.page === 'search') return [el('h1', {}, title), ...(searchHits.items.length ? searchHits.items.map((v) => makeCard(v)) : [el('p', {}, 'Keine Treffer.'), btn('Auf Reddits eigener Seite suchen', () => goOriginal())]),
      ...(searchHits.after ? [btn('Weitere Treffer', moreHits)] : [])];
    return [el('h1', {}, title), ...listView(feeds.get(location.href), false)];
  }
  let lastShown = '';
  function render() {
    if (view.page === 'original') { updateBar(); return; }
    const top = room?.dataset.href === location.href ? room.scrollTop : scrolls.get(location.href) || 0;
    const next = el('main', { className: 'sog-ui sog-room', 'data-page': view.page, 'data-href': location.href }, el('div', { className: 'sog-box' }, ...content()));
    // Nur beim Wechsel der Seite, nie beim Antippen
    const early = loading && view.page === 'post' && peek?.id === view.id;
    const now = loading && !early ? '' : `${location.href} ${view.page === 'home' ? doorView : ''}`;
    if (now && now !== lastShown) next.classList.add('sog-in');
    if (now) lastShown = now;
    room?.remove();
    if (view.page === 'sub' && !loading && !problem) { const j = joinButton('r/' + view.sub, 'Community'); j.classList.add('sog-alt'); next.querySelector('h1').after(j); }
    room = next;
    document.documentElement.append(room);
    room.scrollTop = top;
    updateBar();
  }
  // ───────────── Suche: Reddit sperrt den Datenweg, deshalb lesen wir zur Not die normale Suchseite ─────────────
  function* deep(root, sel) {
    yield* root.querySelectorAll(sel);
    for (const n of root.querySelectorAll('*')) if (n.shadowRoot) yield* deep(n.shadowRoot, sel);
  }
  // Treffer einer Suchseite, egal wie Reddit sie gerade baut: jeder Link auf einen Beitrag zählt
  function readHits(doc) {
    const hits = new Map();
    for (const a of deep(doc, 'a[href*="/comments/"]')) {
      const m = /\/r\/([A-Za-z0-9_]{2,24})\/comments\/([a-z0-9]+)(?:\/[^/?#]*)?\/?(?:[?#]|$)/i.exec(a.getAttribute('href'));
      if (!m) continue;
      const id = m[2].toLowerCase();
      if (!hits.has(id)) hits.set(id, { id, subreddit: m[1], title: '', selftext: '', author: '', is_self: true, created_utc: 0 });
      const h = hits.get(id);
      const t = (a.getAttribute('aria-label') || a.textContent || '').replace(/\s+/g, ' ').trim();
      if (t.length > h.title.length && t.length <= 300 && !/^\d+ (comments?|kommentare?)$/i.test(t)) h.title = t;
      const when = Date.parse(a.closest('[data-testid],article,li,.search-result')?.querySelector('time[datetime],faceplate-timeago[ts]')?.getAttribute('datetime') || '');
      if (when) h.created_utc = when / 1000;
    }
    return [...hits.values()].slice(0, 40);
  }
  // Die Suchseite nennt nur Titel. Text, Alter und Bewertung kommen in einem Rutsch hinterher.
  async function fillHits(hits) {
    if (!hits.length) return [];
    const ids = hits.map((h) => 't3_' + h.id).join(',');
    const x = await api(`/api/info.json?id=${ids}`).catch(() => api(`/by_id/${ids}.json`)).catch(() => null);
    const full = new Map((x?.data?.children || []).filter((c) => c.kind === 't3').map((c) => [c.data.id, c.data]));
    return hits.map((h) => full.get(h.id) || h).filter((d) => d.title);
  }
  const searchPath = () => `${view.sub ? `/r/${view.sub}` : ''}/search/?type=posts&q=${encodeURIComponent(view.q)}${view.sub ? '&restrict_sr=1' : ''}`;
  const SEARCH_WAYS = [
    async () => {
      const x = await api(`${view.sub ? `/r/${view.sub}/search.json?restrict_sr=1&` : '/search.json?'}type=link&sort=relevance&t=all&limit=25&q=${encodeURIComponent(view.q)}${searchHits.after ? '&after=' + searchHits.after : ''}`);
      return { after: x.data.after, data: x.data.children.map((c) => c.data) };
    },
    async () => {
      const x = await fetch(searchPath(), { credentials: 'include' });
      if (!x.ok) { note('seite', '/search/', x.status); throw new Error(String(x.status)); }
      const hits = readHits(new DOMParser().parseFromString(await x.text(), 'text/html'));
      note('seite', '/search/', hits.length + ' Treffer');
      return { data: await fillHits(hits) };
    },
    () => new Promise((ok, no) => {
      // Dieselbe Seite unsichtbar öffnen, so wie du sie selbst öffnen würdest, und die Treffer ablesen
      const f = el('iframe', { src: searchPath(), title: '', tabIndex: -1, 'aria-hidden': 'true', style: 'position:fixed;left:0;top:0;width:390px;height:800px;opacity:0;pointer-events:none;border:0;z-index:-1' });
      const start = Date.now();
      let last = 0;
      let same = 0;
      const timer = setInterval(() => {
        let hits = [];
        try { hits = readHits(f.contentDocument); } catch { /* noch nicht da */ }
        same = hits.length && hits.length === last ? same + 1 : 0;
        last = hits.length;
        if (same < 3 && Date.now() - start < 14e3) return;
        clearInterval(timer);
        f.remove();
        note('fenster', '/search/', hits.length + ' Treffer');
        if (hits.length) fillHits(hits).then((data) => ok({ data }), no); else no(new Error('leer'));
      }, 400);
      document.documentElement.append(f);
    }),
    () => new Promise((ok, no) => {
      if (typeof GM_xmlhttpRequest !== 'function') { no(new Error('gesperrt')); return; }
      GM_xmlhttpRequest({ method: 'GET', url: 'https://old.reddit.com' + searchPath().replace('/search/', '/search'), timeout: 15000, onerror: () => no(new Error('old')), ontimeout: () => no(new Error('old')),
        onload: (x) => {
          const hits = x.status === 200 ? readHits(new DOMParser().parseFromString(x.responseText, 'text/html')) : [];
          note('old', '/search', x.status === 200 ? hits.length + ' Treffer' : x.status);
          if (hits.length) fillHits(hits).then((data) => ok({ data }), no); else no(new Error('leer'));
        } });
    }),
  ];
  async function moreHits() {
    const mine = searchHits;
    // Was heute schon einmal geklappt hat, kommt zuerst dran
    const known = load('searchWay', null);
    const order = SEARCH_WAYS.map((_, i) => i);
    if (known?.day === dayKey() && !mine.after) order.unshift(...order.splice(known.way, 1));
    let last = null;
    let answered = false;
    for (const i of mine.after ? [0] : order) {
      let x;
      try { x = await SEARCH_WAYS[i](); } catch (e) { last = e; if (e.wait) throw e; continue; }
      if (mine !== searchHits) return;
      if (i === 0) answered = true;
      if (!x.data.length && i !== 0) continue;
      save('searchWay', { way: i, day: dayKey() });
      const had = new Set(mine.items.map((v) => v.id));
      mine.after = x.after || '';
      mine.items.push(...x.data.map(readPost).filter((v) => !v.skip && !had.has(v.id)));
      answered = true;
      break;
    }
    if (mine !== searchHits) return;
    if (!answered) throw last || new Error('leer');
    mine.key = location.href;
    if (!loading) render();
  }
  async function route() {
    view = parse();
    document.documentElement.dataset.sogPage = view.page;
    if (view.page === 'original') { location.reload(); return; }
    document.title = 'Reddit ohne Sog';
    problem = null;
    const mine = ++ticket;
    const key = location.href;
    const ready = view.page === 'home' || (view.page === 'search' && searchHits?.key === key) || (view.page === 'subs' && isCurrent(edition())) || (view.page === 'sub' && feeds.get(key)?.batches.length);
    loading = !ready;
    updateLight();
    render();
    if (ready) return;
    try {
      if (view.page === 'post') { post = null; await loadPost(view.id); }
      else if (view.page === 'tidy') { await loadCommunities(true); sortDesks([]); }
      else if (view.page === 'search') { searchHits = { items: [], after: '' }; await moreHits(); }
      else if (view.page === 'sub') await fillSub(feed(key, [TOP(view.sub, 'month', 100)]), view.sub);
      else await printEdition();
    } catch (e) {
      if (!e.gone && !e.wait && !e.login) { const me = await api('/api/me.json').catch(() => null); if (!me?.data?.name) e.login = true; }
      if (mine === ticket) problem = e;
    }
    if (mine !== ticket) return;
    loading = false;
    render();
  }

  // ───────────── Leiste unten ─────────────
  // Haus-Symbol: zurück zum Eingang
  function homeIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    for (const d of ['M3.500 11 12 3.800 20.500 11', 'M5.800 9.300V20.200h4.400v-5.600h3.600v5.600h4.400V9.300']) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p); }
    return s;
  }
  // Merkliste auf dem Eingang: links eine Farbfläche mit Lesezeichen, wie bei allen Apps
  function shelfArt() {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', 'M18.500 21 12 16.300 5.500 21V5A2.300 2.300 0 0 1 7.800 2.700h8.400A2.300 2.300 0 0 1 18.500 5z');
    s.append(p);
    return el('span', { className: 'sog-art' }, s);
  }
  function gear() {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'sog-gear');
    s.setAttribute('aria-hidden', 'true');
    for (const d of ['M10.15 4.89L10.40 2.38L13.60 2.38L13.85 4.89L15.72 5.66L17.67 4.07L19.93 6.33L18.34 8.28L19.11 10.15L21.62 10.40L21.62 13.60L19.11 13.85L18.34 15.72L19.93 17.67L17.67 19.93L15.72 18.34L13.85 19.11L13.60 21.62L10.40 21.62L10.15 19.11L8.28 18.34L6.33 19.93L4.07 17.67L5.66 15.72L4.89 13.85L2.38 13.60L2.38 10.40L4.89 10.15L5.66 8.28L4.07 6.33L6.33 4.07L8.28 5.66Z', 'M12 8.700a3.300 3.300 0 1 0 0 6.600a3.300 3.300 0 1 0 0-6.600Z']) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p); }
    return s;
  }
  // Kein Fortschrittsbalken mehr: der sah aus wie das Laden der Seite. Kurz vor der Atempause steht es in Worten da.
  const soon = (reading) => { const run = load('run', { watch: 0, browse: 0 }); return (reading ? cfg.watchMin * 60 - run.watch : cfg.browseMin * 60 - run.browse) <= 60; };
  let bar = null;
  let clock = null;
  let mark = null;
  let goal = null;
  const breathDue = () => load('run', { watch: 0 }).watch >= cfg.watchMin * 60;
  function updateBar() {
    if (!bar) {
      clock = el('span', { className: 'sog-clock' });
      mark = el('span', { className: 'sog-mark' });
      goal = el('div', { className: 'sog-goal' });
      bar = el('nav', { className: 'sog-ui sog-bar', 'aria-label': 'Bibliothek' }, goal,
        el('div', { className: 'sog-strip' }, el('button', { type: 'button', className: 'sog-home', 'aria-label': 'Eingang', onclick: goHome }, homeIcon()), clock, mark, el('button', { type: 'button', 'aria-label': 'Einstellungen', onclick: settings }, gear())));
    }
    if (!bar.isConnected) document.documentElement.append(bar);
    const t = today();
    const reading = view.page === 'post' && post && !loading;
    const kind = reading ? kindOf(post) : null;
    bar.dataset.open = reading ? '1' : '';
    clock.textContent = reading ? (soon(true) ? 'Atempause' : shortMins(t.watch + t.browse)) : soon(false) ? 'Gleich Atempause' : (kind ? LABEL[kind] + ', heute ' : 'Heute ') + mins(t.watch + t.browse);
    const q = view.page === 'search' ? view.q : reading ? post.q : '';
    goal.textContent = q ? `Deine Frage: ${q}` : '';
    goal.style.display = q ? '' : 'none';
    mark.style.display = reading ? '' : 'none';
    const shown = reading ? post.id + onList(post.id) : '';
    if (mark.dataset.for !== shown) { mark.dataset.for = shown; const now = post; mark.replaceChildren(...(reading ? [shareButton(now.title, 'https://www.reddit.com' + postUrl(now)), saveButton(now, () => toggleList(now))] : [])); }
  }

  // Links innerhalb von Reddit bleiben in der Bibliothek
  window.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a || e.defaultPrevented) return;
    const u = new URL(a.href, location.href);
    if (!/^(www\.|old\.|new\.)?reddit\.com$/.test(u.hostname)) return;
    if (a.closest('.sog-ui')) { e.preventDefault(); if (view.page === 'original') location.assign(u.pathname + u.search); else go(u.pathname + u.search); return; }
    if (/^\/(r\/(popular|all)|explore|best|hot|new|top|rising)?\/?$/.test(u.pathname)) { e.preventDefault(); e.stopImmediatePropagation(); location.assign('/'); }
  });
  window.addEventListener('popstate', () => { if (view.page !== 'original') { closeLayer(); route(); } });

  // ───────────── Tippen auf dem iPhone: nicht heranzoomen, danach alles wieder gerade ─────────────
  const isField = (n) => n instanceof Element && n.matches('.sog-ui input:not([type="checkbox"]), .sog-ui select');
  function steady() {
    const metas = document.querySelectorAll('meta[name="viewport"]');
    const m = metas[metas.length - 1];
    if (!m) return;
    const rest = m.content.split(',').map((x) => x.trim()).filter((x) => x && !/^(maximum-scale|user-scalable)/.test(x));
    m.content = [...rest, 'maximum-scale=1'].join(', ');
  }
  window.addEventListener('touchstart', (e) => { if (isField(e.target)) steady(); }, { capture: true, passive: true });
  window.addEventListener('focusin', (e) => { if (isField(e.target)) { steady(); document.documentElement.setAttribute('data-sog-typing', ''); } }, true);
  window.addEventListener('focusout', (e) => {
    if (!isField(e.target)) return;
    setTimeout(() => {
      if (isField(document.activeElement)) return;
      document.documentElement.removeAttribute('data-sog-typing');
      if (document.querySelector('.sog-room, .sog-layer')) window.scrollTo(0, 0); // die Tastatur lässt die Seite sonst verschoben zurück
    }, 60);
  }, true);
  window.addEventListener('submit', (e) => { if (e.target.closest?.('.sog-ui')) document.activeElement?.blur?.(); }, true);

  // ───────────── Aktivität und Takt ─────────────
  let lastTouch = 0;
  function active() {
    const now = Date.now();
    const gap = now - load('last', 0);
    lastTouch = now;
    save('last', now);
    if (gap > INTENT_GAP && !layer) newVisit();
    else if (gap > RESET_GAP) freshVisit();
  }
  for (const t of ['touchstart', 'pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(t, () => { if (Date.now() - lastTouch > 1000) active(); }, { capture: true, passive: true });
  }


  const startHref = location.href;
  const startPost = parse().id;
  const HOLD = 'shreddit-comment-tree,shreddit-comment,shreddit-post[view-context="CommentsPage"],comment-body-header,shreddit-composer';
  function purge() {
    if (view.page !== 'original' || !startPost) return;
    const other = (href) => { const m = /\/comments\/([a-z0-9]+)/i.exec(href || ''); return m ? m[1].toLowerCase() !== startPost : /\/(search|answers)\b/.test(href || ''); };
    for (const n of document.querySelectorAll('a[href*="/comments/"],a[href*="/search"],a[href*="/answers"],shreddit-post[permalink]')) {
      if (n.closest('[data-sog-gone-for-good],.sog-ui,header,nav,reddit-header-large,reddit-header-small,reddit-sidebar-nav,shreddit-comment,' + HOLD) || !other(n.getAttribute('href') || n.getAttribute('permalink'))) continue;
      let x = n;
      while (x.parentElement && !x.parentElement.matches('body,main,shreddit-app') && !x.parentElement.querySelector(HOLD)) x = x.parentElement;
      x.setAttribute('data-sog-gone-for-good', '');
      x.style.setProperty('display', 'none', 'important');
    }
  }
  function takeBack() {
    if (view.page !== 'original' || location.href === startHref) return;
    const next = parse();
    if (next.page !== 'original' && !(next.page === 'post' && next.id === startPost)) location.reload();
  }
  // Falls Reddits Seite doch noch startet: sie bleibt verdeckt und unsere Ansicht oben
  function holdPage() {
    if (view.page === 'original') return;
    if (document.body && document.body.style.getPropertyValue('display') !== 'none') {
      document.body.style.setProperty('display', 'none', 'important');
      for (const v of document.body.querySelectorAll('video,audio')) v.pause();
    }
    for (const n of document.querySelectorAll('link[rel~="stylesheet"],style:not(#sog-style),meta[name="viewport"]:not([data-sog])')) if (!n.textContent.includes('--sog-ok')) { const isView = n.matches('meta'); n.remove(); if (isView) { const own = document.querySelector('meta[data-sog]'); if (own) own.replaceWith(own.cloneNode()); } }
    if (document.documentElement.dataset.sogPage !== view.page) document.documentElement.dataset.sogPage = view.page;
    if (room && !room.isConnected) document.documentElement.append(room);
    if (!styled()) addStyle();
  }
  let lastTick = Date.now();
  function tick() {
    const now = Date.now();
    const sec = Math.min(5, (now - lastTick) / 1000);
    lastTick = now;
    updateLight();
    takeBack();
    holdPage();
    purge();
    if (view.page === 'post' && post && !loading) kRead({ id: post.id, title: post.title, channel: post.channel }, Math.min(600, 60 + (post.comments?.length || 0) * 8)); else kReadDone();
    if (view.page === 'search') kSearch(view.q);
    if (layer) return;
    const reading = view.page === 'post' || view.page === 'original';
    const playing = [...document.querySelectorAll('.sog-media')].some((v) => v.paused === false);
    // Beim Lesen vergeht auch ohne Tippen Zeit, nach anderthalb Minuten Stille zählt es nicht mehr
    if (!document.hidden && (playing || now - lastTouch < (reading ? 90e3 : 30e3))) {
      addTime(reading ? 'watch' : 'browse', sec);
      if (view.page === 'post' && post) logWatch(post, sec);
      save('last', now);
    }
    updateBar();
    const run = load('run', { watch: 0, browse: 0 });
    if (run.browse >= cfg.browseMin * 60 && !reading) breathe();
    else if (run.watch >= cfg.watchMin * 120 || (run.watch >= cfg.watchMin * 60 && !reading)) breathe();
  }

  // ───────────── Start ─────────────
  // Zeigt die Originalseite ein Menü, Blatt oder einen Dialog, macht unsere Leiste Platz, damit nichts verdeckt ist
  const SHEETS = 'dialog[open],[role="dialog"],[role="menu"],[role="listbox"],[aria-modal="true"],faceplate-menu,faceplate-dialog,rpl-dialog,shreddit-share-menu,shreddit-async-loader[bundlename*="dialog"] > *,#share-menu,.bottom-sheet,[slot="dropdown-items"]';
  function watchSheets() {
    let open = false;
    if (document.documentElement.dataset.sogPage === 'original') for (const n of document.querySelectorAll(SHEETS)) {
      if (n.closest('.sog-ui')) continue;
      const r = n.getBoundingClientRect();
      if (r.width < 40 || r.height < 40 || r.bottom < innerHeight - 140 || r.right <= 0 || r.left >= innerWidth || r.top >= innerHeight || r.bottom <= 0) continue;
      const st = getComputedStyle(n);
      if (st.display === 'none' || st.visibility === 'hidden' || +st.opacity === 0) continue;
      open = true;
      break;
    }
    if (open !== document.documentElement.hasAttribute('data-sog-sheet')) document.documentElement.toggleAttribute('data-sog-sheet', open);
  }
  setInterval(watchSheets, 300);
  function start() {
    if (view.page !== 'original') {
      window.stop(); // Reddits eigene Oberfläche lädt gar nicht erst
      if (!document.head) document.documentElement.prepend(document.createElement('head'));
      for (const m of document.querySelectorAll('meta[name="viewport"]')) m.remove();
      for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.remove();
      document.head.append(el('meta', { name: 'theme-color', content: '#e6e5e0' }));
      document.head.append(el('meta', { name: 'viewport', 'data-sog': '', content: 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover' }));
    }
    document.documentElement.dataset.sogPage = view.page;
    addStyle();
    updateLight();
    setInterval(tick, 1000);
    const gap = Date.now() - load('last', 0);
    save('last', Date.now());
    lastTouch = Date.now();
    if (gap > RESET_GAP) freshVisit();
    if (gap > INTENT_GAP && (view.page === 'subs' || view.page === 'sub')) history.replaceState(null, '', '/');
    new MutationObserver(() => { takeBack(); holdPage(); }).observe(document.documentElement, { childList: true });
    if (view.page === 'original') {
      updateBar();
      let soon = 0;
      new MutationObserver(() => { if (!soon) soon = setTimeout(() => { soon = 0; purge(); }, 150); }).observe(document.documentElement, { childList: true, subtree: true });
    } else route();
    holdPage();
    if (gap > INTENT_GAP && view.page === 'post') askIntent();
  }
  if (document.documentElement) start();
  else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); start(); } }).observe(document, { childList: true });
})();
