// ==UserScript==
// @name         YouTube ohne Sog
// @namespace    julian.youtube.ohne-sog
// @version      6.11
// @updateURL    https://raw.githubusercontent.com/Julian1612/lighthouse/main/youtube.meta.js
// @downloadURL  https://raw.githubusercontent.com/Julian1612/lighthouse/main/youtube.user.js
// @homepageURL  https://github.com/Julian1612/lighthouse
// @description  YouTube als Fernsehprogramm: jeden Morgen eine feste Auswahl aus deinen Abos, dazu Suche und Merkliste. Keine Shorts, keine Vorschläge, kein Autoplay.
// @match        *://m.youtube.com/*
// @match        *://www.youtube.com/*
// @match        https://raw.githubusercontent.com/Julian1612/lighthouse/*
// @match        https://julian1612.github.io/lighthouse/*
// @exclude      *://*.youtube.com/embed/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// @connect      www.youtube.com
// @connect      script.google.com
// @connect      script.googleusercontent.com
// @run-at       document-start
// @noframes
// ==/UserScript==

(function () {
  'use strict';
  // Nach „Neueste Fassung holen“ steht man auf der rohen Code-Seite: zurück zur App, sobald die neue Fassung drin ist
  if (location.hostname === 'raw.githubusercontent.com' || location.hostname === 'julian1612.github.io') {
    if (!location.pathname.endsWith('/youtube.user.js') || typeof GM_getValue !== 'function') return;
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
  if (window.top !== window.self || window.__ohneSog) return;
  window.__ohneSog = true;

  // ───────────── Einstellungen (über das Zahnrad änderbar) ─────────────
  const FIELDS = [
    // Schlüssel, Beschriftung, Einheit, Standard, Min, Max, Schritt
    ['browseMin', 'Atempause beim Stöbern alle', 'Min.', 5, 1, 15, 1],
    ['watchMin', 'Atempause beim Schauen alle', 'Min.', 20, 5, 45, 5],
    ['breathSec', 'Dauer der Atempause', 'Sek.', 10, 5, 60, 5],
    ['program', 'Videos im Tagesprogramm', '', 5, 3, 10, 1],
    ['minLen', 'Kurze Videos weglassen unter', 'Min.', 3, 1, 10, 1],
    ['delayH', 'Neue Videos erst nach', 'Std.', 24, 12, 48, 12],
    ['idleMon', 'Abo-Check: nichts Neues seit', 'Mon.', 12, 6, 36, 6],
    ['commentMax', 'Kommentare pro Video', '', 20, 5, 50, 5],
    ['dimFrom', 'Licht wird schwächer ab (tagsüber halb so spät)', 'Min.', 20, 5, 60, 5],
    ['nightFrom', 'Abendbibliothek ab', 'Uhr', 19, 16, 23, 1],
  ];
  const DAY_FROM = 7;           // ab 7 Uhr wieder heller Lesesaal
  const DIM_SPAN = 40;          // so viele Minuten dauert es, bis das Licht fast aus ist
  const LIST_MAX = 15;          // Plätze auf der Merkliste
  const PROGRAM_HOUR = 6;       // dann beginnt ein neues Programm
  const LONGEST = 150 * 60;     // längere Videos kommen nicht ins Programm
  const INTENT_GAP = 30 * 60e3; // nach so langer Pause beginnt der Besuch wieder am Eingang
  const RESET_GAP = 15 * 60e3;  // danach zählt die Atempause wieder ab null
  const KEEP_CAPS = new Set(['NASA', 'HTML', 'HTTP', 'HTTPS', 'JSON', 'YAML', 'CKAD', 'CKA', 'CKS', 'CNCF', 'AWS',
    'GCP', 'API', 'CPU', 'GPU', 'USB', 'SSD', 'RAM', 'DIY', 'USA', 'EU', 'UK', 'UN', 'KI', 'AI', 'TV', 'PC', 'VfB',
    'BMW', 'VW', 'ARD', 'ZDF', 'SWR', 'WDR', 'NDR', 'ARTE', 'FTP', 'VO2', 'UCI', 'ADHS', 'ADHD', 'DNA', 'II', 'III', 'IV']);


  const SUBS = '/feed/subscriptions';
  const KEY = 'ohneSog.';
  // Was du behalten willst, liegt fest in Tampermonkey (alte Browser-Daten werden beim ersten Speichern übernommen). Nur kurzlebige Zähler und Zwischenspeicher bleiben im Browser.
  const DURABLE = new Set(['cfg', 'days', 'seen', 'reviewed', 'list', 'channels', 'offline', 'blocked', 'stats', 'subs', 'program', 'printed', 'check', 'films', 'liking', 'stamm', 'look', 'night', 'kompass', 'kq', 'kprof', 'kstate']);
  const hasGM = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  const loadLocal = (k, d) => { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? d; } catch { return d; } };
  // ───────────── Ruhezeit: die App fährt herunter, nur die Suche bleibt ─────────────
  // Programm und Merkliste schlafen dann. Eine konkrete Frage darf man noch suchen, nach einer Rückfrage.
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
  const nightNote = () => el('p', { className: 'sog-hint' }, `Ruhezeit bis ${nightCfg().to} Uhr. Programm und Merkliste machen Pause. Eine konkrete Frage kannst du noch suchen.`);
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
    return [el('h3', {}, 'Ruhezeit'), el('div', { className: 'sog-row' }, el('span', {}, 'Ruhezeit einschalten', el('small', {}, 'Programm und Merkliste machen Pause, nur die Suche bleibt')), b), time('Ab', 'from'), time('Bis', 'to')];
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
    if (nightWas !== null && n !== nightWas) renderRoom(true);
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

  // ───────────── Seiten: was erlaubt ist und was zum Eingang führt ─────────────
  let showOriginal = false; // „Mein Regal“ und das Programm zeigen auf Wunsch die Originalseite
  const isWatch = () => location.pathname === '/watch';
  const isSubs = () => location.pathname.startsWith(SUBS);
  const pageName = () => (isWatch() ? 'watch' : isSubs() ? (showOriginal ? 'other' : 'subs')
    : location.pathname === '/results' ? 'search' : location.pathname === '/' ? 'home'
      : /^\/feed\/(library|you)\/?$/.test(location.pathname) && !showOriginal ? 'shelf'
        : /^\/(@[^/]+|channel\/UC[\w-]{22}|c\/[^/]+|user\/[^/]+)(?:\/(?:featured|videos))?\/?$/.test(location.pathname) && !showOriginal ? 'channel' : 'other');
  const watchId = () => (isWatch() ? new URLSearchParams(location.search).get('v') : null);

  function guard() {
    const p = location.pathname;
    const q = new URLSearchParams(location.search);
    let target = null;
    if (/^\/(shorts|gaming|hashtag)(\/|$)/.test(p) || /^\/feed\/(explore|trending|storefront|news|recommended)/.test(p)) target = '/';
    else if (/^\/(@|c\/|channel\/|user\/).*\/shorts\/?$/.test(p)) target = p.replace(/\/shorts\/?$/, '/videos');
    // Automatisch erzeugte Mixe: nur das eine Video, nicht die endlose Liste
    else if (p === '/watch' && /^RD/.test(q.get('list') || '') && q.get('v')) target = '/watch?v=' + encodeURIComponent(q.get('v'));
    if (!target) return false;
    location.replace(target);
    return true;
  }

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
    const poles = [rgb('#100d08'), rgb('#fff6e0')];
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
    const paper = mix(rgb(night ? '#1b2b24' : '#e6e5e0'), rgb(night ? '#0f1412' : '#35352f'), dim);
    const card = mix(paper, night || dim > 0.7 ? [255, 246, 224] : [255, 255, 255], night || dim > 0.7 ? 0.06 : 0.5 * (1 - dim));
    const strong = 11 - 6 * dim;
    // Schrift muss auf Papier und auf Karte lesbar sein
    const inkFor = (target) => {
      const worst = (c) => Math.min(contrast(c, paper), contrast(c, card));
      const [a, b] = [inkOn(paper, target), inkOn(card, target)];
      return worst(a) >= worst(b) ? a : b;
    };
    let accent = mix(rgb(night ? '#e2bd74' : '#4b5650'), paper, 0.35 * dim);
    if (contrast(accent, paper) < 2) accent = mix(paper, inkFor(11), 0.4);
    const vars = {
      paper: css(paper), card: css(card), line: css(mix(paper, inkOn(paper, 5), 0.25)),
      ink: css(inkFor(strong)), soft: css(inkFor(Math.max(4.6, strong * 0.55))),
      link: css(contrast(accent, card) >= 4.5 ? accent : inkFor(strong)),
      accent: css(accent), 'on-accent': css(inkOn(accent, 7)), dim: dim.toFixed(2),
    };
    const root = document.documentElement;
    if (root.dataset.sogNight !== (night ? '1' : '0')) root.dataset.sogNight = night ? '1' : '0';
    for (const [k, v] of Object.entries(vars)) {
      if (root.style.getPropertyValue('--sog-' + k) !== v) root.style.setProperty('--sog-' + k, v);
    }
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) if (m.content !== vars.paper) m.content = vars.paper;
  }

  // ───────────── Aussehen ─────────────
  const ITEMS = ['ytm-rich-item-renderer', 'ytd-rich-item-renderer', 'ytm-video-with-context-renderer',
    'ytm-compact-video-renderer', 'ytd-video-renderer', 'ytd-compact-video-renderer', 'ytd-grid-video-renderer',
    'yt-lockup-view-model', 'ytm-shorts-lockup-view-model', 'ytm-shorts-lockup-view-model-v2',
    'ytm-compact-radio-renderer', 'ytd-radio-renderer', 'ytd-compact-radio-renderer',
    'ytm-playlist-video-renderer', 'ytd-playlist-video-renderer', 'ytm-compact-playlist-renderer',
    'ytm-playlist-with-context-renderer', 'ytd-playlist-renderer', 'ytd-grid-playlist-renderer'].join(',');
  const TITLES = ['.media-item-headline', '#video-title', '.yt-lockup-metadata-view-model__title',
    '.yt-lockup-metadata-view-model-wiz__title', '.ytLockupMetadataViewModelTitle', '.compact-media-item-headline',
    '.slim-video-information-title', '.slim-video-metadata-title', 'ytd-watch-metadata h1'].join(',');
  const BYLINES = ['.ytm-badge-and-byline-item-byline', '.YtmBadgeAndBylineRendererItemByline', 'ytd-channel-name #text',
    '.yt-content-metadata-view-model__metadata-row', '.yt-content-metadata-view-model-wiz__metadata-row',
    '.ytContentMetadataViewModelMetadataRow', '.compact-media-item-byline', '.media-item-byline'].join(',');
  const CONT = 'ytm-continuation-item-renderer,ytd-continuation-item-renderer';
  const THREADS = 'ytm-comment-thread-renderer,ytd-comment-thread-renderer';
  const W = 'html[data-sog-page="watch"] ';
  const S = 'html[data-sog-page="search"] ';
  const F = 'html[data-sog-page="subs"] ';
  const NOTPLAYER = ':not(.html5-video-player *, #player-control-overlay *, #player-control-container *, .sog-ui, .sog-ui *)';

  const SHEETS = '[class*="BottomSheetLayoutHost"],[class*="bottom-sheet-layout"],.ytSpecBottomSheetLayoutHost,bottom-sheet-container,ytm-bottom-sheet-renderer,.bottom-sheet-layout,ytm-menu-popup-renderer,ytm-menu-service-item-renderer,ytd-popup-container,tp-yt-iron-dropdown,tp-yt-paper-dialog,ytd-menu-popup-renderer,yt-sheet-view-model,yt-contextual-sheet-layout,yt-list-view-model,ytm-dialog,yt-dialog-view-model,dialog,[role="dialog"],[role="menu"],[aria-modal="true"],ytm-engagement-panel,ytd-engagement-panel-section-list-renderer,you-chat-item-view-model,yt-chat-input-view-model,ytm-mobile-topbar-renderer .topbar-menu-button-avatar-button';
  const CSS = `

  html[data-sog-sleep] .sog-save{display:none!important}
  .sog-night-time{display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:space-between!important;text-align:left!important}
  .sog-night-time > span{font-size:17px;text-align:left}
  .sog-night-time input{flex:none!important;width:auto!important;min-width:0!important;min-height:36px!important;margin:0!important;padding:4px 12px!important;border-radius:10px!important;border:0!important;background:color-mix(in srgb,var(--sog-ink) 10%,transparent)!important;color:var(--sog-ink)!important;font:inherit;font-size:17px!important;font-variant-numeric:tabular-nums;text-align:center}
  html [data-sog-hide][data-sog-hide][data-sog-hide]{display:none!important}
  html:is([data-sog-page="home"],[data-sog-page="shelf"],[data-sog-page="subs"],[data-sog-page="channel"]) body{visibility:hidden!important}
  html:is([data-sog-page="home"],[data-sog-page="shelf"],[data-sog-page="subs"],[data-sog-page="channel"]){overflow:hidden!important}

  /* Papier und Buchschrift auf den YouTube-Seiten selbst */
  html{--yt-spec-base-background:var(--sog-paper)!important;--yt-spec-general-background-a:var(--sog-paper)!important;
    --yt-spec-general-background-b:var(--sog-paper)!important;--yt-spec-raised-background:var(--sog-card)!important;
    --yt-spec-menu-background:var(--sog-card)!important;--yt-spec-text-primary:var(--sog-ink)!important;
    --yt-spec-text-secondary:var(--sog-soft)!important;--yt-spec-10-percent-layer:var(--sog-line)!important;
    --yt-sys-color-baseline--text-primary:var(--sog-ink)!important;--yt-sys-color-baseline--text-secondary:var(--sog-soft)!important;
    --yt-sys-color-baseline--base-background:var(--sog-paper)!important;--yt-sys-color-baseline--raised-background:var(--sog-card)!important;
    --yt-sys-color-baseline--menu-background:var(--sog-card)!important;--yt-spec-icon-active-other:var(--sog-ink)!important;--yt-spec-icon-inactive:var(--sog-soft)!important}
  /* Menüs, Blätter und Dialoge (die drei Punkte, oben rechts, Gemini) hängen außerhalb der App: gleiche Farben, damit die Schrift lesbar bleibt */
  :is(${SHEETS}):not(.sog-ui){background-color:var(--sog-card)!important;color:var(--sog-ink)!important}
  :is(${SHEETS}):not(.sog-ui) :is(h1,h2,h3,h4,p,span,a,div,button,li,label,yt-formatted-string,input,textarea):not(.sog-ui *){color:var(--sog-ink)!important}
  :is(${SHEETS}):not(.sog-ui) :is(input,textarea){background-color:var(--sog-paper)!important;caret-color:var(--sog-ink)}
  :is(${SHEETS}):not(.sog-ui) :is(input,textarea)::placeholder{color:var(--sog-soft)!important}
  :is(${SHEETS}):not(.sog-ui) :is(svg,c3-icon,yt-icon){color:var(--sog-ink)!important;fill:var(--sog-ink)!important}
  /* Ist so ein Menü offen, macht unsere Leiste Platz */
  html[data-sog-sheet] .sog-bar{display:none!important}
  html,body,ytm-app,ytm-browse,ytm-search,ytm-watch,ytd-app,ytd-browse,ytd-search,ytd-watch-flexy,ytm-engagement-panel,
  ytm-engagement-panel-section-list-renderer,.engagement-panel-container,ytm-mobile-topbar-renderer,.mobile-topbar-header,
  #masthead-container,ytd-masthead,ytd-masthead #background,ytm-comments-entry-point-header-renderer,
  .slim-video-information-renderer,ytm-item-section-renderer,ytm-section-list-renderer,ytm-rich-grid-renderer{background-color:var(--sog-paper)!important}
  :is(ytm-app,ytd-app) :is(h1,h2,h3,h4,p,span,a,div,button,yt-formatted-string,input)${NOTPLAYER}{
    color:var(--sog-ink)!important;font-family:'Avenir Next','Helvetica Neue',Arial,sans-serif!important}
  :is(ytm-app,ytd-app) :is(svg,c3-icon)${NOTPLAYER}{color:var(--sog-soft)!important;fill:var(--sog-soft)!important}
  html [data-sog-paper]:not(#sog-x):not(#sog-y){background-color:var(--sog-paper)!important;background-image:none!important}
  :is(${TITLES}){font-weight:400!important}
  .mobile-topbar-logo,ytm-home-logo,ytm-logo,.mobile-topbar-header-endpoint ytm-logo,ytd-topbar-logo-renderer{visibility:hidden!important}

  /* Navigation */
  ytm-pivot-bar-renderer,ytd-mini-guide-renderer,ytd-guide-renderer,#guide-button,tp-yt-app-drawer#guide{display:none!important}
  ytd-page-manager{margin-left:0!important}
  body{padding-bottom:calc(100px + env(safe-area-inset-bottom))!important}

  /* Shorts */
  ytm-reel-shelf-renderer,ytd-reel-shelf-renderer,ytm-shorts-lockup-view-model,ytm-shorts-lockup-view-model-v2,
  ytd-shorts,ytm-shorts,[is-shorts]{display:none!important}

  /* Vorschläge in Abo-Box und Suche */
  ${F}ytd-rich-section-renderer,${F}ytm-rich-section-renderer,
  ${S}ytd-shelf-renderer,${S}ytm-shelf-renderer,${S}ytd-horizontal-card-list-renderer,${S}ytm-horizontal-card-list-renderer{display:none!important}

  /* Vorschläge neben und unter dem Video */
  ${W}[section-identifier="related-items"],
  ${W}#related,${W}#secondary ytd-watch-next-secondary-results-renderer,
  ${W}ytm-watch :is(ytm-video-with-context-renderer,ytm-compact-video-renderer,ytm-rich-item-renderer,ytm-compact-radio-renderer),
  ${W}ytm-watch yt-lockup-view-model,
  ${W}ytm-watch :is(ytm-chip-cloud-renderer,ytm-related-chip-cloud-renderer,ytm-feed-filter-chip-bar-renderer){display:none!important}

  /* Im Player: Endkarten, Autoplay, Einblendungen */
  .ytp-ce-element,.ytp-endscreen-content,.ytp-videowall-still,.ytp-autonav-endscreen-countdown-overlay,
  .ytp-autonav-toggle,.ytp-autonav-toggle-button-container,button[data-tooltip-target-id="ytp-autonav-toggle-button"],
  .ytm-autonav-bar,.ytm-autonav-toggle-button-container,.ytp-cards-teaser,.ytp-cards-button,.ytp-pause-overlay,
  .ytp-pause-overlay-container,.ytp-suggested-action,.ytp-fullscreen-grid,.ytp-next-button,
  ytd-video-preview,#video-preview,#mouseover-overlay,img[src*="an_webp"]{display:none!important}
  .ytp-cued-thumbnail-overlay-image{background-image:none!important}

  /* App-Werbung */
  ytm-open-app-promo-renderer,ytm-app-promo,ytm-promoted-app,.open-app-button,ytm-upsell-dialog-renderer,
  ytd-popup-container ytd-mealbar-promo-renderer{display:none!important}

  /* Keine Vorschaubilder */
  img[src*="ytimg.com/vi"]:not(.sog-pic){display:none!important}

  /* Lockzahlen */
  :is(like-button-view-model,dislike-button-view-model,segmented-like-dislike-button-view-model) :is(.yt-spec-button-shape-next__button-text-content,.ytSpecButtonShapeNextButtonTextContent),
  .yt-spec-icon-badge-shape__badge,.ytSpecIconBadgeShapeBadge,.notification-button-badge,
  view-count-factoid-renderer,ytm-factoid-renderer,ytd-comment-engagement-bar #vote-count-middle{display:none!important}

  /* Kommentare am Computer zugeklappt */
  ${W}ytd-comments#comments:not([data-sog-open]) > *:not(.sog-toggle){display:none!important}

  /* Karteikarten: das Original bleibt versteckt in der Seite, sichtbar ist nur unsere Karte */
  :is(html[data-sog-page="subs"],html[data-sog-page="search"],html[data-sog-page="other"]) :is(${ITEMS}):has(a[href*="/watch?"]):not([data-sog-card],[data-sog-card] *){visibility:hidden!important}
  [data-sog-card="1"]{display:block!important;width:auto!important;max-width:680px!important;margin:0 auto!important;padding:0!important;height:auto!important;min-height:0!important;border:0!important;background:none!important}
  [data-sog-card="1"] > *:not(.sog-card){display:none!important}
  /* Bis die Abo-Box voll ist, liegt der Nachlade-Punkt unsichtbar im Bild. So steht die Reihenfolge, bevor du liest. */
  :is(html[data-sog-page="subs"],html[data-sog-check]) :is(${CONT}):not([data-sog-hide]){position:fixed!important;left:0;bottom:0;width:100%;opacity:0!important;pointer-events:none!important}

  /* Waagerechte Reihen werden zu normalen Listen, sonst sind die Karten gequetscht */
  [data-sog-stack]{display:block!important;width:100%!important;max-width:none!important;height:auto!important;max-height:none!important;
    overflow:visible!important;transform:none!important;white-space:normal!important}
  /* Was keine Karte werden konnte, verliert wenigstens die leeren Bildflächen */
  [data-sog-card="raw"] :is(yt-thumbnail-view-model,yt-collection-thumbnail-view-model,yt-collections-stack,ytm-thumbnail-cover,ytd-thumbnail,
    ytd-playlist-thumbnail,.media-item-thumbnail-container,.compact-media-item-image,.yt-lockup-view-model__content-image,
    .yt-lockup-view-model-wiz__content-image,.ytLockupViewModelContentImage){display:none!important}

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

  .sog-room:is([data-view="shelf"],[data-view="program"]){align-items:flex-start}
  .sog-room:is([data-view="shelf"],[data-view="program"]) .sog-box{margin:0 auto}
  .sog-room :is(.sog-box,.sog-mast,.sog-part,.sog-show,.sog-mast > div){height:auto!important;min-height:0!important;max-height:none!important;position:static!important;overflow:visible!important}
  .sog-mast{border-bottom:1px solid var(--sog-ink);margin-bottom:26px}
  .sog-box .sog-mast h1{font-family:'Avenir Next Condensed','Avenir Next','Helvetica Neue',Arial,sans-serif;font-weight:700;font-size:clamp(29px,9vw,44px);line-height:1.05;letter-spacing:-.02em;margin:4px 0 12px;white-space:nowrap}
  .sog-mast div{display:flex;justify-content:space-between;gap:12px;border-top:4px solid var(--sog-ink);padding:8px 0;font-size:16px;color:var(--sog-ink)}
  .sog-part{margin:0 0 30px}
  .sog-box .sog-part h2{font-family:'Avenir Next','Helvetica Neue',Arial,sans-serif;font-size:17px;font-weight:600;line-height:1.3;margin:0;padding:8px 12px;background:var(--sog-ink);color:var(--sog-paper);text-align:left}
  .sog-show{border-bottom:1px solid var(--sog-line);padding:16px 0 4px}
  .sog-show a{display:block}
  .sog-show .sog-len{display:block;font-family:'Avenir Next','Helvetica Neue',Arial,sans-serif;font-size:16px;font-weight:600;color:var(--sog-ink)}
  .sog-show .sog-t{display:block;font-size:21px;line-height:1.28;color:var(--sog-ink);margin-top:4px;overflow-wrap:anywhere}
  .sog-show .sog-c{display:block;font-size:16px;color:var(--sog-soft);margin-top:5px}
  .sog-show .sog-x{display:block;font-size:17px;line-height:1.45;color:var(--sog-soft);margin-top:9px}
  .sog-show .sog-m{display:block;font-size:15px;color:var(--sog-soft);margin-top:6px}
  .sog-show .sog-pic{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;filter:grayscale(1) contrast(.9);opacity:.85;margin-bottom:14px}
  .sog-show[data-place="film"] .sog-t{font-size:27px;line-height:1.2}
  .sog-show .sog-foot{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:48px;font-size:16px;color:var(--sog-soft)}
  .sog-show .sog-foot button{min-height:48px;padding:0;font-size:16px;color:var(--sog-link)}
  .sog-show .sog-foot button:last-child:not(:first-child){color:var(--sog-soft)}
  .sog-show[data-done="true"] :is(.sog-t,.sog-len){color:var(--sog-soft)}
  .sog-show[data-done="true"] .sog-x{display:none}
  .sog-room .sog-end{margin:0 0 20px}
  .sog-room .sog-end button{text-align:center;margin:0 0 12px;border:1px solid var(--sog-line)!important}
  .sog-room h1{margin-top:8px}
  .sog-reg{border:1px solid var(--sog-line);border-radius:3px;background:var(--sog-card)}
  .sog-reg a{display:flex;align-items:baseline;justify-content:space-between;gap:16px;min-height:54px;padding:15px 16px;line-height:1.35;color:var(--sog-ink)}
  .sog-reg a + a{border-top:1px solid var(--sog-line)}
  .sog-reg a span{min-width:0;overflow-wrap:anywhere}
  .sog-reg a small{flex:none;margin:0;font-size:15px;color:var(--sog-soft)}
  .sog-reg + button{margin-top:12px}
  .sog-chead{margin:0 0 6px;text-align:left}
  .sog-cbanner{height:clamp(92px,28vw,150px);border-radius:20px;background:var(--sog-card) center/cover no-repeat;overflow:hidden;margin:4px 0 0}
  .sog-cbanner svg{display:block;width:100%;height:100%}
  .sog-cwait{background:color-mix(in srgb,var(--sog-ink) 8%,transparent)}
  .sog-cavatar{display:flex;align-items:center;justify-content:center;box-sizing:content-box;width:88px;height:88px;border-radius:50%;object-fit:cover;margin:-44px 0 0 16px;border:4px solid var(--sog-paper);background:var(--sog-card);color:var(--sog-ink);font-size:38px;font-weight:700;position:relative}
  .sog-chead h1{margin:12px 0 4px!important;text-align:left;overflow-wrap:anywhere}
  .sog-chead .sog-cmeta{font-size:15px;line-height:1.4;color:var(--sog-soft);margin:0 0 12px;text-align:left}
  .sog-chead .sog-cabout{font-size:16px;line-height:1.45;margin:0 0 10px;text-align:left;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer}
  .sog-chead .sog-cabout[data-open="true"]{display:block;-webkit-line-clamp:unset}
  .sog-chead .sog-cmine{font-size:15px;color:var(--sog-soft);margin:0;text-align:left}
  .sog-room[data-view="channel"] .sog-c{display:none}
  .sog-room[data-view="channel"] .sog-card[data-seen="true"]{opacity:.62}

  [data-sog-channel]{position:relative!important;padding-right:134px!important;box-sizing:border-box!important}
  .sog-unsub{position:absolute;right:12px;top:50%;transform:translateY(-50%);min-height:44px;width:112px;border:1px solid var(--sog-line)!important;border-radius:3px;
    background:var(--sog-card)!important;color:var(--sog-ink)!important;font-size:15px!important}
  .sog-nap{text-align:left;font-size:19px;line-height:1.3;padding:16px 0;border-bottom:1px solid var(--sog-line);overflow-wrap:anywhere}
  .sog-nap .sog-pair{margin-top:12px;gap:10px}
  .sog-nap .sog-pair > button{flex:1;min-height:48px;width:auto;font-size:17px!important}
  .sog-nap .sog-unsub{position:static!important;transform:none!important;border-color:var(--sog-ink)!important}
  .sog-nap[data-sog-off] > span{opacity:.5}
  .sog-box .sog-unclear{margin-top:24px;text-align:left}
  .sog-checkup{margin:16px 12px!important}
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
  .sog-mark .sog-save{color:inherit!important}.sog-mark .sog-save svg{width:25px;height:25px}
  .sog-gear{display:block;width:30px;height:30px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round}
  .sog-strip{flex:1 1 100%;min-width:0;display:flex;flex-wrap:nowrap;align-items:center;justify-content:space-between;gap:4px}
  .sog-strip > button,.sog-mark{flex:none}.sog-mark{display:flex;align-items:center}
  .sog-bar span.sog-clock{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sog-share svg{stroke-linecap:round}
  .sog-ui.sog-bar[data-open="1"] .sog-strip{gap:2px}
  .sog-ui.sog-bar[data-open="1"] .sog-mark button.sog-save{width:42px;min-width:42px}
  html[data-sog-typing] .sog-bar{display:none!important}
  .sog-bar::after{content:'';position:absolute;top:100%;left:0;right:0;height:160px;background:inherit}
  .sog-ui input[type="search"]::-webkit-search-decoration,.sog-ui input[type="search"]::-webkit-search-results-button{display:none}
  .sog-ui input{margin:0;text-indent:0;line-height:1.3}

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
  .sog-end button + button{margin-left:8px;margin-top:8px}
  .sog-end button,.sog-toggle{min-height:48px;padding:10px 20px;border-radius:3px;border:1px solid var(--sog-line)!important}
  /* ── Fassung 4: ein Programmheft ── */
  .sog-ui,.sog-ui *{font-family:'Avenir Next','Helvetica Neue',Arial,sans-serif}
  .sog-ui{--big:'Avenir Next Condensed','Avenir Next','Helvetica Neue',Arial,sans-serif;-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
  .sog-box h1,.sog-box h2{font-weight:700;font-size:clamp(34px,10vw,46px);line-height:1.02;letter-spacing:-.025em;margin:0 0 22px}
  .sog-layer .sog-box h2{font-size:clamp(31px,8.6vw,40px);line-height:1.06}
  .sog-box h3{font-size:21px;font-weight:700;letter-spacing:-.01em;color:var(--sog-ink);margin:44px 0 12px}
  .sog-box p{line-height:1.5;text-wrap:pretty}
  .sog-box :is(.sog-main,.sog-alt){min-height:60px;border-radius:18px;padding:16px 20px;font-weight:600;margin:0 0 10px;transition:transform .15s}
  .sog-box :is(.sog-main,.sog-alt):active{transform:scale(.985)}
  .sog-box .sog-alt{border-color:transparent}
  .sog-box :is(.sog-main,.sog-alt) small{font-weight:400;font-size:16px;margin-top:2px}
  .sog-box form{position:relative;margin:0 0 30px}
  .sog-box form input{min-height:64px;border-radius:32px;border:0;padding:0 124px 0 24px;font-size:19px;background:var(--sog-card)}
  .sog-box form button{position:absolute;right:7px;top:7px;height:50px;border-radius:25px;padding:0 20px;font-weight:600}
  .sog-box :is(input,select){border-radius:14px}
  .sog-row{padding:12px 0}
  :is(.sog-row,.sog-pair) > button,.sog-unsub{border-radius:22px!important;padding:0 16px;font-weight:600}
  .sog-step button{border-radius:50%}
  .sog-hero{font-family:var(--big);font-weight:700;font-size:clamp(46px,14vw,60px);letter-spacing:-.03em;line-height:1}
  .sog-layer .sog-box h3 ~ p{text-align:left}
  .sog-bars i{height:10px;border-radius:5px}.sog-bars div div{border:0}
  .sog-reg{border:0;border-radius:18px;overflow:hidden}.sog-reg a{min-height:58px;font-weight:600}.sog-reg a small{font-weight:400}

  .sog-room,.sog-layer{box-shadow:0 0 0 100vmax var(--sog-paper)}
  .sog-box :is(h1,h2,h3){overflow:visible;padding-bottom:.08em;max-height:none;display:block;-webkit-line-clamp:none}

  /* Eingang */
  .sog-ui button.sog-ticket{display:grid;padding:0;grid-template-columns:104px 1fr;width:100%;min-height:116px;border-radius:22px;overflow:hidden;background:var(--sog-card);text-align:left;margin:0 0 10px;transition:transform .15s}
  .sog-ticket:active{transform:scale(.985)}
  .sog-ticket svg{width:104px;height:100%;display:block;filter:brightness(calc(1 - .4*var(--sog-dim,0)))}
  .sog-ticket > span{align-self:center;padding:16px 20px;font-size:21px;font-weight:700;letter-spacing:-.01em;line-height:1.2}
  .sog-ticket small{font-size:16px;font-weight:400;letter-spacing:0;line-height:1.35;margin-top:5px}

  /* Karten in Suche und Listen */
  .sog-card{display:block;border:0;border-radius:20px;overflow:hidden;margin:0 14px 12px}
  .sog-card a{padding:18px 20px 6px}
  .sog-card .sog-t{font-size:20px;font-weight:700;line-height:1.25;letter-spacing:-.01em;text-wrap:pretty}
  .sog-card .sog-c{font-size:16px;margin-top:8px}.sog-card .sog-m,.sog-card .sog-m b{font-size:16px}
  .sog-card .sog-x{font-size:16px}
  .sog-card .sog-k{border:0;border-radius:11px;padding:2px 10px;background:var(--sog-paper);color:var(--sog-ink)}
  .sog-side{width:auto;border:0;flex-direction:row;align-items:center;justify-content:space-between;padding:0 20px 12px;gap:14px}
  .sog-card .sog-side button{flex:none;min-height:46px;padding:0;font-size:16px;font-weight:600}
  .sog-card .sog-side .sog-pic{order:2;width:112px;border:0;border-radius:10px;opacity:.9}
  .sog-card .sog-ai{padding:0 20px;font-size:15px}
  .sog-card.sog-wait{display:flex}
  .sog-card[data-kind="fun"]{background:none;box-shadow:inset 0 0 0 1.5px var(--sog-line)}

  /* Heute im Programm */
  .sog-mast{border:0;margin-bottom:34px}
  .sog-box .sog-mast h1{font-family:var(--big);font-weight:800;font-size:clamp(54px,17vw,84px);line-height:.86;letter-spacing:-.035em;white-space:normal;margin:0 0 18px}
  .sog-mast div{border-top:0;padding:0;font-size:17px;font-weight:600}
  .sog-part{margin:0 0 46px}
  .sog-box .sog-part h2{background:none;color:var(--sog-ink);padding:0 0 10px!important;font-size:21px;font-weight:700;letter-spacing:-.01em;border-bottom:2px solid var(--sog-ink)}
  .sog-show{padding:20px 0 6px}
  .sog-show a{display:grid;grid-template-columns:76px minmax(0,1fr);column-gap:14px}
  .sog-show a > *{grid-column:2}
  .sog-show .sog-len{grid-column:1;grid-row:1/9;font-size:15px;font-weight:400;color:var(--sog-soft);line-height:1.2}
  .sog-show .sog-len b{display:block;font-family:var(--big);font-size:50px;font-weight:700;line-height:.84;letter-spacing:-.03em;color:var(--sog-ink);margin-bottom:4px}
  .sog-show .sog-t{font-size:21px;font-weight:700;line-height:1.2;letter-spacing:-.012em;margin:0;text-wrap:pretty}
  .sog-show .sog-x{font-size:17px;line-height:1.42}
  .sog-show .sog-foot{padding-left:90px;font-weight:600}.sog-show .sog-foot button{font-weight:600}
  .sog-show[data-done="true"] .sog-len b{color:var(--sog-soft)}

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
  .sog-show .sog-foot{padding-left:0;gap:8px;white-space:nowrap}
  @media (max-width:360px){.sog-show .sog-foot{gap:2px}.sog-ui .sog-thumbs button{width:36px}.sog-ui .sog-show .sog-foot button{font-size:15px}}

  .sog-ui button.sog-save{position:relative;flex:none;width:46px;min-height:46px;padding:0;display:flex;align-items:center;justify-content:center;color:var(--sog-soft)}
  .sog-save svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.700;stroke-linejoin:round;transition:transform .3s cubic-bezier(.3,1.800,.5,1)}
  .sog-ui button.sog-save[aria-pressed="true"]{color:var(--sog-link);text-decoration:none}
  .sog-save[aria-pressed="true"] svg{fill:currentColor;transform:scale(1.080)}
  .sog-ui .sog-save .sog-vh{position:absolute;inset:0;opacity:0;overflow:hidden;font-size:9px;line-height:46px;white-space:nowrap}
  .sog-show .sog-foot > :first-child:not(.sog-save){margin-right:auto}
  .sog-show .sog-foot .sog-save{margin-right:-12px}.sog-show .sog-foot{gap:0}
  .sog-show .sog-foot .sog-share{margin-right:-6px}

  /* Der Hauptfilm als Plakat */
  .sog-show[data-place="film"]{border:0;padding:16px 0 0}
  .sog-show[data-place="film"] a.sog-poster{position:relative;display:flex;flex-direction:column;margin:0 -8px;border-radius:26px;overflow:hidden;background:var(--p1);color:var(--p3);filter:brightness(calc(1 - .4*var(--sog-dim,0)))}
  .sog-poster .sog-art{position:relative;width:100%;height:min(74vw,360px);overflow:hidden;flex:none}
  .sog-poster .sog-art > *{position:absolute;inset:0;width:100%;height:100%;display:block}
  .sog-poster .sog-art img.sog-pic{margin:0;opacity:1;aspect-ratio:auto;object-fit:cover;object-position:50% 40%;filter:grayscale(1) contrast(1.15);mix-blend-mode:luminosity}
  .sog-poster .sog-art:has(img)::after{content:'';position:absolute;inset:0;background:linear-gradient(transparent 45%,var(--p1)),linear-gradient(var(--p2),var(--p2));mix-blend-mode:normal;opacity:1;background-blend-mode:normal;-webkit-mask:none}
  .sog-poster .sog-art:has(img)::after{background:linear-gradient(transparent 50%,var(--p1) 98%)}
  .sog-poster .sog-art:has(img){background:var(--p2)}
  .sog-poster .sog-copy{padding:22px 24px 28px}
  .sog-show[data-place="film"] .sog-poster :is(.sog-len,.sog-t,.sog-c,.sog-x,.sog-m){color:var(--p3)}
  .sog-show[data-place="film"] .sog-poster .sog-t{font-family:var(--big);font-weight:800;font-size:clamp(40px,12.4vw,60px);line-height:.92;letter-spacing:-.025em;hyphens:auto;-webkit-hyphens:auto;overflow-wrap:break-word;text-wrap:balance}
  .sog-show[data-place="film"] .sog-poster[data-long="1"] .sog-t{font-size:clamp(34px,9.8vw,46px);line-height:.96}
  .sog-show[data-place="film"] .sog-poster[data-long="2"] .sog-t{font-size:clamp(28px,8vw,38px);line-height:1}
  .sog-poster .sog-copy .sog-c{font-size:18px;font-weight:700;margin-top:16px}
  .sog-poster .sog-copy .sog-len{font-size:17px;margin-top:2px}
  .sog-poster .sog-copy .sog-x{font-size:17px;margin-top:16px}
  .sog-show[data-place="film"][data-done="true"] .sog-x{display:none}
  .sog-show[data-place="film"] .sog-foot{padding:4px 4px 0}
  .sog-rate{margin:18px 0 6px}.sog-layer .sog-rate{margin-bottom:14px}
  .sog-rate p{margin:0 0 12px;font-size:19px;font-weight:700;color:var(--sog-ink)}
  .sog-rate > div{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .sog-rate button{min-height:54px;border-radius:27px;border:1.5px solid var(--sog-ink);font-size:16px;font-weight:600;padding:0 4px;color:var(--sog-ink)}
  .sog-rate button[aria-pressed="true"]{background:var(--sog-ink);color:var(--sog-paper)}
  .sog-ui button.sog-link{min-height:48px;padding:0;font-size:16px;font-weight:600;color:var(--sog-link);text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:1.5px}

  /* Schluss */
  .sog-room .sog-end{border:0;background:none;padding:0;margin:0 0 12px;text-align:left}
  .sog-room .sog-end .sog-art{display:block;width:calc(100% + 16px);height:auto;margin:0 -8px 26px;border-radius:26px;filter:brightness(calc(1 - .4*var(--sog-dim,0)))}
  .sog-room .sog-end strong{font-family:var(--big);font-weight:800;font-size:clamp(34px,11.4vw,58px);line-height:.96;letter-spacing:-.035em;margin:0 0 14px}
  .sog-room .sog-end p{font-size:18px;margin:0 0 22px}
  .sog-room .sog-end button{border-color:transparent!important;margin:0 0 10px}

  /* Filmbuch */
  .sog-reel{display:grid;grid-template-columns:52px 1fr;gap:16px;text-align:left;padding:16px 0;border-bottom:1px solid var(--sog-line)}
  .sog-reel > svg{width:52px;height:70px;border-radius:8px;display:block}
  .sog-reel b{display:block;font-size:18px;font-weight:700;line-height:1.25;overflow-wrap:anywhere}
  .sog-reel{row-gap:0}.sog-reel .sog-rate{grid-column:1/-1;margin:14px 0 0}.sog-reel .sog-rate button{min-height:46px;font-size:15px;border-color:var(--sog-line)}
  .sog-reel .sog-rate button[aria-pressed="true"]{border-color:var(--sog-ink)}
  .sog-taste{display:flex;justify-content:space-between;align-items:baseline;gap:16px;text-align:left;padding:14px 0;border-bottom:1px solid var(--sog-line);font-size:18px;font-weight:700}
  .sog-taste span{font-weight:400;font-size:16px;color:var(--sog-soft);text-align:right}

  .sog-card .sog-side button.sog-save{width:46px;margin-left:-13px;font-size:0}.sog-card .sog-save svg{width:25px;height:25px}

  /* Deine Merkliste */
  .sog-strokes{display:flex;gap:5px;color:var(--sog-ink);margin:2px 0 11px}
  .sog-strokes i{flex:1;height:6px;border-radius:3px;background:currentColor;opacity:.17}
  .sog-strokes i[data-on]{opacity:1}
  .sog-box p.sog-count{font-size:16px;color:var(--sog-soft);margin:0 0 20px}
  .sog-fits{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;margin:0 -22px 18px;padding:0 22px}
  .sog-fits::-webkit-scrollbar{display:none}
  .sog-ui .sog-fits button{flex:none;min-height:44px;padding:0 16px;border-radius:22px;font-size:16px;font-weight:600;background:var(--sog-card);color:var(--sog-ink)}
  .sog-ui .sog-fits button[aria-pressed="true"]{background:var(--sog-ink);color:var(--sog-paper)}
  .sog-keep{display:flex;align-items:stretch;background:var(--sog-card);border-radius:22px;overflow:hidden;margin:0 0 10px;transition:opacity .3s}
  .sog-keep[data-gone="true"] > a{opacity:.38}
  .sog-ui .sog-keep > a{flex:1;min-width:0;display:flex;align-items:stretch;color:var(--sog-ink);text-decoration:none}
  .sog-keep > a > svg{flex:none;width:92px;height:auto;min-height:116px;align-self:stretch;filter:brightness(calc(1 - .4*var(--sog-dim,0)))}
  .sog-keep > a > span{flex:1;min-width:0;padding:15px 0 15px 16px;align-self:center}
  .sog-keep b{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;font-size:18px;font-weight:700;line-height:1.22;letter-spacing:-.012em;overflow-wrap:anywhere}
  .sog-keep a span span{display:block;font-size:16px;margin-top:5px}
  .sog-keep small{display:block;font-size:15px;color:var(--sog-soft);margin-top:2px}
  .sog-ui .sog-keep button.sog-save{width:52px;min-height:60px;color:var(--sog-ink)}.sog-keep .sog-save svg{width:25px;height:25px}

  .sog-fresh:empty{display:none}.sog-fresh .sog-main small{display:block;color:inherit;opacity:.85}
  .sog-ui.sog-end,.sog-checkup{border:0;border-radius:22px}.sog-ui.sog-end strong{font-weight:700;font-size:22px}.sog-ui.sog-end button{border-radius:24px;font-weight:600}
  html[data-sog-page="watch"] body{padding-bottom:120px!important}
  .sog-circle{box-shadow:0 0 0 26px color-mix(in srgb,var(--sog-accent) 22%,transparent),0 0 0 56px color-mix(in srgb,var(--sog-accent) 10%,transparent);margin:74px auto 84px}
  @media (prefers-reduced-motion:no-preference){
    .sog-in .sog-box{animation:sog-in .45s cubic-bezier(.2,.8,.2,1)}
    @keyframes sog-in{from{opacity:0;transform:translateY(14px)}}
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

  // ───────────── Gezeichnete Plakate: jede Sendung bekommt ihr eigenes Motiv, keine Lockbilder ─────────────
  // Grund, Form, Schrift, zweite Form. Schrift auf Grund hat überall mindestens 7 : 1.
  const INKS = [['#17324d', '#f2785c', '#fbf1e3', '#f7c873'], ['#143d36', '#e8b04a', '#f6f1df', '#7fb8a4'], ['#46203f', '#f09a6b', '#fdeee4', '#c9649a'],
    ['#7a2418', '#f3b28a', '#fff1e4', '#f6d9a8'], ['#1f2a5c', '#9cc4f0', '#eef3ff', '#f4a7a0'], ['#263238', '#d8e26a', '#f3f5ec', '#8fb1b8']];
  const seedOf = (t) => [...String(t)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  function draw(tag, props, ...kids) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(props)) n.setAttribute(k, v);
    n.append(...kids);
    return n;
  }
  function art(id, w = 400, h = 360) {
    const seed = seedOf(id);
    const [bg, a, , b] = INKS[seed % INKS.length];
    const pick = (i, n) => (seed >>> (i * 3)) % n;
    const box = (x, y, bw, bh, fill) => draw('rect', { x, y, width: bw, height: bh, fill });
    const disc = (cx, cy, r, fill, more = {}) => draw('circle', { cx, cy, r, fill, ...more });
    const s = Math.min(w, h);
    const motifs = [
      () => { // Sonne hinter Streifen
        const y = h * 0.46;
        return [disc(w * (0.4 + pick(2, 3) * 0.1), y, s * 0.36, a), ...[...Array(7)].map((_, i) => box(0, y + i * s * 0.075, w, 3 + i * 2.4, bg)), disc(w * 0.82, h * 0.18, s * 0.045, b)];
      },
      () => [...Array(7)].map((_, i) => disc(pick(2, 2) ? 0 : w, h, s * (1.12 - i * 0.16), i % 2 ? bg : i % 4 ? b : a)), // Bögen aus der Ecke
      () => { // Hügel im Dunst
        const hill = (y, amp, ph, fill, o) => draw('path', { fill, opacity: o, d: `M0 ${h}V${y}` + [...Array(41)].map((_, i) => `L${(w / 40) * i} ${(y + Math.sin(i * 0.17 + ph) * amp).toFixed(1)}`).join('') + `V${h}Z`, 'stroke-linejoin': 'round' });
        return [disc(w * 0.68, h * 0.32, s * 0.17, b), hill(h * 0.5, s * 0.09, pick(3, 6), a, 0.45), hill(h * 0.66, s * 0.07, pick(4, 6) + 2, a, 0.75), hill(h * 0.82, s * 0.05, pick(5, 6) + 4, a, 1)];
      },
      () => { // Viertelkreise wie ein Testbild
        const n = 4;
        const q = w / n;
        return [...Array(n * Math.ceil(h / q))].map((_, i) => { const x = (i % n) * q; const y = Math.floor(i / n) * q; const t = (seedOf(id + i)) % 4; const c = (seedOf(i + id)) % 3 ? a : b;
          return draw('path', { fill: c, d: [`M${x} ${y}h${q}a${q} ${q} 0 0 1 ${-q} ${q}z`, `M${x + q} ${y}v${q}a${q} ${q} 0 0 1 ${-q} ${-q}z`, `M${x + q} ${y + q}h${-q}a${q} ${q} 0 0 1 ${q} ${-q}z`, `M${x} ${y + q}v${-q}a${q} ${q} 0 0 1 ${q} ${q}z`][t] }); });
      },
      () => { // Stufen
        const n = 6;
        return [disc(w * 0.27, h * 0.3, s * 0.15, b), ...[...Array(n)].map((_, i) => box((w / n) * i, h - (h * 0.78 * (i + 1)) / n, w / n + 1, h, i % 2 ? b : a))];
      },
      () => { // Mondphasen
        const r = s * 0.135;
        return [0, 1, 2, 3, 4, 5].flatMap((i) => { const x = w * (0.2 + (i % 3) * 0.3); const y = h * (0.3 + Math.floor(i / 3) * 0.4); return [disc(x, y, r, i === pick(2, 6) ? b : a), disc(x + r * (i * 0.42 - 0.95), y, i === 5 ? 0 : r * 0.98, bg)]; });
      }];
    return draw('svg', { viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' }, box(0, 0, w, h, bg), ...motifs[pick(1, motifs.length)]());
  }
  // Sendeschluss: Mond über ruhigem Wasser
  function nightArt() {
    const w = 400;
    const h = 250;
    const n = draw('svg', { viewBox: `0 0 ${w} ${h}`, class: 'sog-art', 'aria-hidden': 'true' }, draw('rect', { width: w, height: h, fill: '#17324d' }), draw('circle', { cx: 200, cy: 98, r: 54, fill: '#f7c873' }),
      draw('rect', { y: 150, width: w, height: 100, fill: '#10263c' }), ...[...Array(8)].map((_, i) => { const l = 118 - i * 9 + (i % 2) * 34; return draw('rect', { x: 200 - l / 2 + (i % 3 - 1) * 5, y: 158 + i * 11, width: l, height: 4, rx: 2, fill: '#f7c873', opacity: (0.95 - i * 0.1).toFixed(2) }); }),
      ...[[62, 44], [118, 82], [310, 40], [352, 96], [268, 26], [36, 112]].map(([cx, cy]) => draw('circle', { cx, cy, r: 1.8, fill: '#fbf1e3' })));
    return n;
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

  // Welche Kanäle abonniert sind und seit wann das Skript sie kennt
  let subsMemo = null;
  let subsTimer = 0;
  const subs = () => (subsMemo = subsMemo || load('subs', {}));
  function saveSubs() { clearTimeout(subsTimer); subsTimer = setTimeout(() => save('subs', subs()), 800); }
  function meet(v, path) {
    const k = norm(v.channel);
    const way = path || (v.handle ? '/' + v.handle : '');
    if (!k || !way || (subs()[k] && subs()[k].path === way)) return;
    subs()[k] = { name: v.channel, path: way, since: subs()[k]?.since || Date.now() };
    saveSubs();
  }
  function unmeet(name) { delete subs()[norm(name)]; saveSubs(); }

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

  // ───────────── Video ─────────────
  const mainVideo = () => document.querySelector('#movie_player video, video.html5-main-video, video');
  function isAd(v) {
    if (document.querySelector('.html5-video-player.ad-showing, .html5-video-player.ad-interrupting')) return true;
    try {
      const real = document.getElementById('movie_player')?.getDuration?.();
      if (real && Math.abs(real - v.duration) > 2) return true;
    } catch { /* egal */ }
    return false;
  }
  function stopVideo() {
    const v = mainVideo();
    if (!v) return false;
    const was = !v.paused;
    v.pause();
    // Das iPhone-Vollbild würde unsere Hinweise sonst verdecken
    try { if (v.webkitDisplayingFullscreen) v.webkitExitFullscreen(); } catch { /* egal */ }
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch { /* egal */ }
    return was;
  }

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
  const resume = () => mainVideo()?.play()?.catch(() => {});
  const go = (path) => { closeLayer(); location.assign(path); };
  const goHome = () => { if (pageName() === 'home') { closeLayer(); roomView = 'door'; renderRoom(true); } else go('/'); };
  const goSubs = () => { if (isSubs()) { closeLayer(); window.scrollTo(0, 0); } else go(SUBS); };
  function leave() {
    stopVideo();
    window.close();
    setTimeout(() => location.replace('about:blank'), 150); // Safari erlaubt das Schließen nicht immer
  }

  // Immer derselbe Satz wird schnell unsichtbar, deshalb wechselt er
  const NUDGES = ['Steh kurz auf und streck dich.', 'Trink einen Schluck Wasser.', 'Schau aus dem Fenster, möglichst weit weg.',
    'Lass die Schultern fallen.', 'Was wolltest du heute eigentlich noch machen?', 'Bist du noch bei dem, was du wissen wolltest?'];
  function breathe(after) {
    const wasPlaying = stopVideo();
    resetRun();
    const t = today();
    const b = visit();
    let left = Math.min(60, cfg.breathSec + 5 * b.pauses);
    save('visit', { ...b, pauses: b.pauses + 1 });
    const next = btn(`Noch ${left} Sekunden`, () => {
      closeLayer();
      if (after) after(); else if (wasPlaying) resume();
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
      next.textContent = 'Bewusst weiterschauen';
    }, 1000);
  }

  // Nach dem Video: Kanal einsortieren, eine Frage zum Nachdenken, Schluss
  function endCard() {
    stopVideo();
    const v = currentVideo();
    const b = visit();
    save('visit', { ...b, videos: b.videos + 1 });
    const finish = () => openLayer(
      el('h2', {}, 'Fertig.'),
      el('p', {}, `${b.videos ? `Das war Video ${b.videos + 1} in diesem Besuch. ` : ''}Es ist ${hhmm(Date.now())}, heute bisher ${mins(today().watch + today().browse)}`),
      ...(filmEntry(watchId()) || !v.title ? [] : [askVerdict({ id: watchId(), title: v.title, channel: v.channel || '' })]),
      btn('YouTube schließen', leave, true),
      btn('Zum Eingang', goHome),
      btn('Beim Video bleiben', closeLayer),
      ...(v.channel ? [btn('Das war KI, Kanal sperren', () => { logBlocked(v, 'you'); setAi(v, true); goHome(); })] : []));
    const pause = () => { if (load('run', { watch: 0 }).watch >= cfg.watchMin * 60) breathe(finish); else finish(); };
    const reflect = () => {
      if (kindOf(v) !== 'know') { pause(); return; }
      openLayer(
        ...(v.q ? [el('p', {}, `Du wolltest wissen: „${v.q}“`), el('h2', {}, 'Hast du deine Antwort?')] : [el('h2', {}, 'Was nimmst du mit?')]),
        btn('Weiter', pause, true));
    };
    const sort = () => {
    if (kindOf(v) || !v.channel) { reflect(); return; }
    const guess = category();
    const pick = (kind) => () => { setKind(v, kind); reflect(); };
    openLayer(
      el('h2', {}, 'Wissen oder Unterhaltung?'),
      el('p', {}, `So wird der Kanal „${v.channel}“ künftig einsortiert.` + (guess ? ` YouTube führt das Video als ${LABEL[guess]}.` : '')),
      btn('Wissen', pick('know'), guess === 'know'),
      btn('Unterhaltung', pick('fun'), guess === 'fun'),
      btn('Später entscheiden', reflect));
    };
    const film = filmEntry(watchId());
    if (film && film.rate === undefined) openLayer(el('h2', {}, 'Wie war der Hauptfilm?'), el('p', {}, film.title), rateRow(film.id, '', () => setTimeout(sort, 250)), btn('Weiß ich noch nicht', sort));
    else sort();
  }

  function askIntent() {
    stopVideo();
    openLayer(
      el('h2', {}, 'Was willst du hier?'),
      btn('Dieses Video ansehen', () => { closeLayer(); resume(); }, true),
      btn('Zum Eingang', goHome),
      btn('Eigentlich nichts, wieder raus', leave));
  }
  // Ein neuer Besuch beginnt am Eingang. Links zu einem Video und Suchen dürfen direkt aufgehen.
  function newVisit() {
    freshVisit();
    if (isWatch() && !stamm().on) askIntent();
    else if (isSubs()) go('/');
  }

  // ───────────── Kanäle und Kategorien ─────────────
  const LABEL = { know: 'Wissen', fun: 'Unterhaltung' };
  const norm = (s) => (s || '').trim().toLowerCase();
  const kindOf = (v) => load('channels', {})[norm(v.channel)]?.kind || null;
  function setKind(v, kind) {
    const all = load('channels', {});
    all[norm(v.channel)] = { ...all[norm(v.channel)], name: v.channel, kind };
    save('channels', all);
    sweepSoon();
  }
  // Kanäle, die sehr viel posten: das neueste Video bleibt oben, der Rest rutscht nach unten
  const isRare = (v) => !!load('channels', {})[norm(v.channel)]?.rare;
  function toggleRare(v) {
    const all = load('channels', {});
    const key = norm(v.channel);
    all[key] = { ...all[key], name: v.channel, rare: !all[key]?.rare };
    save('channels', all);
    sweepSoon();
  }

  const KNOW = /^(education|science & technology|howto & style|news & politics|nonprofits & activism)$/i;
  const FUN = /^(entertainment|comedy|gaming|music|film & animation|sports|pets & animals)$/i;
  // Liest ein Feld aus den Daten, die YouTube in die Videoseite schreibt. Nur, wenn sie zum aktuellen Video gehören.
  let pageData = { id: null };
  function videoData() {
    const id = watchId();
    if (!id || pageData.id === id) return pageData;
    for (const s of document.scripts) {
      let t = s.textContent;
      if (!t.includes('layerMicroformatRenderer')) continue;
      if (t.includes('\\x22')) t = t.replace(/\\(?:x([0-9a-f]{2})|([^x]))/gi, (_, h, c) => (h ? String.fromCharCode(parseInt(h, 16)) : c));
      const micro = t.slice(t.indexOf('layerMicroformatRenderer'));
      const pick = (src, key) => {
        const m = new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`).exec(src);
        if (!m) return '';
        try { return JSON.parse(`"${m[1]}"`); } catch { return ''; }
      };
      const own = new RegExp(`"videoDetails":\\{"videoId":"${id}"`).test(t);
      if (!own) continue;
      pageData = { id, category: pick(micro, 'category'), channel: pick(micro, 'ownerChannelName'), title: pick(t.slice(t.indexOf('"videoDetails"')), 'title') };
      break;
    }
    return pageData.id === id ? pageData : {};
  }
  function category() {
    const c = videoData().category || document.querySelector('meta[itemprop="genre"]')?.content || '';
    return KNOW.test(c) ? 'know' : FUN.test(c) ? 'fun' : null;
  }

  // Was gerade läuft. Zuerst die angetippte Karte, sonst die Daten der Seite.
  function currentVideo() {
    const id = watchId();
    let opened = {};
    try { opened = JSON.parse(sessionStorage.getItem(KEY + 'opened')) || {}; } catch { /* egal */ }
    if (opened.id !== id) opened = {};
    const d = videoData();
    const text = (sel) => document.querySelector(sel)?.textContent.trim() || '';
    return {
      id, q: opened.q || '', dur: opened.dur || clockTime(mainVideo()?.duration),
      title: calm(opened.title || d.title || text(TITLES) || document.title.replace(/ - YouTube$/, '')).trim(),
      channel: opened.channel || d.channel || text('.slim-owner-channel-name, ytm-slim-owner-renderer h3, ytd-video-owner-renderer ytd-channel-name a'),
    };
  }
  const seconds = (dur) => (dur ? dur.split(':').reduce((a, x) => a * 60 + Number(x), 0) : 0);
  function spoken(dur) {
    const s = seconds(dur);
    if (!s) return '';
    if (s < 60) return s + (s === 1 ? ' Sekunde' : ' Sekunden');
    const m = Math.round(s / 60);
    if (m < 60) return m + (m === 1 ? ' Minute' : ' Minuten');
    return `${Math.floor(m / 60)} Std.` + (m % 60 ? ` ${m % 60} Min.` : '');
  }
  function clockTime(s) {
    if (!isFinite(s) || !s) return '';
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    return (h ? h + ':' + pad(m) : m) + ':' + pad(Math.floor(s) % 60);
  }

  // ───────────── KI-Filter ─────────────
  // Reihenfolge: deine eigene Entscheidung, die offene Kanalliste, YouTubes KI-Etikett, Hinweise im Text.
  // Kanalliste: AiSList (aisloplist.com), Lizenz CC BY-NC 4.0, wird einmal am Tag frisch geladen.
  const AI_LIST = 'https://raw.githubusercontent.com/Override92/AiSList/main/AiSList/aislist_blocklist.txt';
  const AI_DAY = 864e5;
  const AI_PATIENCE = 7000; // so lange bleibt eine Karte höchstens verdeckt
  const decode = (x) => { try { return decodeURIComponent(x); } catch { return x; } };
  const handleOf = (href) => { const m = /\/(@[^/?#"\s]+)/.exec(href || ''); return m ? decode(m[1]).toLowerCase() : ''; };

  // Die Liste liegt als kurze 40-Bit-Prüfsummen im Browser, das spart Platz und Ladezeit
  function hash(str) {
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (b & 0xff) * 4294967296 + (a >>> 0);
  }
  let aiSet = null;
  let aiListState = 'load'; // load, ready, none
  function unpack(b64) {
    const raw = atob(b64);
    const set = new Set();
    for (let i = 0; i + 4 < raw.length; i += 5) {
      let n = 0;
      for (let j = 0; j < 5; j++) n = n * 256 + raw.charCodeAt(i + j);
      set.add(n);
    }
    return set;
  }
  function pack(set) {
    const parts = [];
    for (const n of set) parts.push(String.fromCharCode(Math.floor(n / 4294967296), (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255));
    return btoa(parts.join(''));
  }
  function download(url) {
    if (typeof GM_xmlhttpRequest === 'function') {
      return new Promise((ok, no) => GM_xmlhttpRequest({ method: 'GET', url, timeout: 30000,
        onload: (x) => (x.status === 200 ? ok(x.responseText) : no(new Error(String(x.status)))), onerror: no, ontimeout: no }));
    }
    return fetch(url, { credentials: 'omit' }).then((x) => { if (!x.ok) throw new Error(String(x.status)); return x.text(); });
  }
  async function loadAiList() {
    const old = loadLocal('ailist', null);
    try { if (old?.data) { aiSet = unpack(old.data); aiListState = 'ready'; sweepSoon(); } } catch { /* neu laden */ }
    if (aiSet && Date.now() - old.at < AI_DAY) return;
    try {
      const set = new Set();
      for (const line of (await download(AI_LIST)).split('\n')) {
        if (line[0] === '!' || line[0] === '#') continue;
        const h = handleOf(line.trim()[0] === '@' ? '/' + line.trim() : line);
        if (h) set.add(hash(h));
      }
      if (set.size < 1000) throw new Error('Liste unvollständig');
      aiSet = set;
      save('ailist', { at: Date.now(), size: set.size, data: pack(set) });
    } catch { /* die alte Liste gilt weiter */ }
    aiListState = aiSet ? 'ready' : 'none';
    sweepSoon();
  }

  // Hinweise, die Ersteller selbst in Titel, Beschreibung und Schlagwörter schreiben
  const AI_TAG = /(^|[\s,])#?(ai ?(generated|videos?|film|movie|animation|music|songs?|cover|art|shorts|story|stories)|sora ?2?|veo ?3(\.\d)?|midjourney|suno( ?ai)?|udio|kling ?ai|ki ?(generiert|musik|video|film))(?=$|[\s,#])/i;
  const AI_FULL = /(fully|entirely|completely|100 ?%) (ai|artificially)[- ]?(generated|made|created)|(made|created|generated|produced) (entirely|fully|completely) (with|by|using) (ai|artificial intelligence)\b|(komplett|vollständig|ausschließlich|zu 100 ?%) (mit|von|durch) (ki|künstlicher intelligenz)|(komplett|vollständig) ki[- ]generiert/i;
  const AI_SAYS = /(made|created|generated|produced) (with|by|using) (the help of )?(ai|artificial intelligence)\b|\bai[- ]generated (video|film|music|song|voice|narration|images?|visuals?|content|footage)|(mit|von|durch) (hilfe von )?(ki|künstlicher intelligenz) (erstellt|generiert|erzeugt|produziert)|\bki[- ]generierte?[sr]? (video|film|musik|stimme|bilder|inhalt)/i;
  const AI_TITLE = /(^|[^\p{L}])(ai|ki)[- ](generated|generiert\w*|film|movie|short film|kurzfilm|song|music|musik|cover|animation)(?![\p{L}])/iu;
  const AI_TOOL = /\b(elevenlabs|midjourney|suno|udio|invideo|heygen|runwayml|pika labs|kling ai|sora 2|veo 3|leonardo\.ai|pictory)\b/i;
  // Wer über KI spricht, ist noch kein KI-Video
  const ABOUT_AI = /tutorial|how to|explained|review|test|vergleich|versus|\bvs\b|erklär|anleitung|wie (ich|du|man|funktioniert)|warum|why|news|kritik|problem|gefahr|danger|erkennen|detect|podcast|interview|vortrag|talk|kurs|course/i;
  function aiScore({ title = '', text = '', tags = '' }) {
    let n = 0;
    if (AI_FULL.test(text) || AI_FULL.test(title)) n += 3;
    else if (AI_SAYS.test(text)) n += 2;
    if (/#/.test(title + text) && AI_TAG.test((title + ' ' + text).match(/#[\p{L}\d_]+/gu)?.join(' ') || '')) n += 2;
    else if (AI_TAG.test(tags)) n += 1;
    if (AI_TITLE.test(title)) n += 1;
    if (AI_TOOL.test(text)) n += 1;
    if (ABOUT_AI.test(title)) n -= 3;
    return n;
  }

  // Liest eine Videoseite aus. null heißt: Seite war nicht auswertbar, also kein Urteil.
  const unescapePage = (t) => (t.includes('\\x22') ? t.replace(/\\(?:x([0-9a-f]{2})|([^x]))/gi, (_, h, c) => (h ? String.fromCharCode(parseInt(h, 16)) : c)) : t).replace(/\\\//g, '/');
  // Fehlt die Beschreibung an der üblichen Stelle, steht sie oft noch im Beschreibungsfeld oder im Seitenkopf
  function otherAbout(html) {
    const at = html.search(/attributedDescriptionBodyText(?:"|\\x22)/);
    const m = at < 0 ? null : /"content":"((?:[^"\\]|\\.)*)"/.exec(unescapePage(html.slice(at, at + 12000)));
    if (m) { try { return JSON.parse(`"${m[1]}"`); } catch { return m[1]; } }
    return new DOMParser().parseFromString(html.slice(0, 400000), 'text/html').querySelector('meta[name="description"],meta[property="og:description"]')?.content || '';
  }
  function readPage(html, id) {
    if (!/ytInitialData/.test(html)) return null;
    let label = false;
    // Dasselbe Feld steht auch bei automatisch übersetztem Ton, deshalb zählt nur der Inhalt
    for (const m of html.matchAll(/howThisWasMadeSectionViewModel(?:"|\\x22):(?:\{|\\x7b)/g)) {
      const part = unescapePage(html.slice(m.index, m.index + 9000)).split('"rendererContext"')[0];
      if (/answer\/15447836/.test(part) || /"bodyHeader":\{"content":"(Made with AI|Altered or synthetic|Mit KI|Veränderte oder synthetische)/i.test(part)) label = true;
    }
    const at = html.search(/videoDetails(?:"|\\x22):(?:\{|\\x7b)(?:"|\\x22)videoId(?:"|\\x22)/);
    const d = at < 0 ? '' : unescapePage(html.slice(at, at + 30000));
    if (d && id && !d.includes(`"videoId":"${id}"`)) return null;
    const str = (key) => { const m = new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`).exec(d); if (!m) return ''; try { return JSON.parse(`"${m[1]}"`); } catch { return m[1]; } };
    const tags = (/"keywords":\[([^\]]*)\]/.exec(d)?.[1] || '').replace(/"/g, '');
    const own = /ownerProfileUrl(?:"|\\x22):(?:"|\\x22)(.{0,200}?)(?:"|\\x22)/.exec(html)?.[1] || '';
    return { label, len: Number(str('lengthSeconds')) || 0, live: /"(?:isLive|isUpcoming)":true/.test(d), about: str('shortDescription') || otherAbout(html), handle: handleOf(unescapePage(own.replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))))), score: aiScore({ title: str('title'), text: str('shortDescription'), tags }) };
  }
  const WHY = { you: 'von dir gesperrt', list: 'Kanal steht auf der KI-Liste', label: 'von YouTube als KI gekennzeichnet', text: 'mehrere KI-Hinweise im Text' };
  function judge(page) {
    if (page.handle && aiSet?.has(hash(page.handle))) return 'list';
    if (page.label) return 'label';
    if (page.score >= 3) return 'text';
    return page.score >= 2 ? 'maybe' : '';
  }

  let aiCache = null;
  const cache = () => (aiCache = aiCache || loadLocal('ai', {}));
  function remember(id, why) {
    const c = cache();
    c[id] = [why, Date.now()];
    const keys = Object.keys(c);
    if (keys.length > 1500) for (const k of keys.sort((x, y) => c[x][1] - c[y][1]).slice(0, 300)) delete c[k];
    save('ai', c);
  }
  const since = new Map(); // seit wann eine Karte wartet
  // Urteil über ein Video: ai, ok, maybe, wait (wird geprüft) oder open (ging nicht)
  function verdict(v) {
    const own = load('channels', {})[norm(v.channel)];
    if (own?.human) return { s: 'ok' };
    if (own?.ai) return { s: 'ai', why: 'you' };
    if (v.handle && aiSet?.has(hash(v.handle))) return { s: 'ai', why: 'list' };
    const c = cache()[v.id];
    if (c && Date.now() - c[1] < (c[0] && c[0] !== 'maybe' ? 60 : 7) * AI_DAY) {
      return c[0] === 'maybe' ? { s: 'maybe' } : c[0] ? { s: 'ai', why: c[0] } : { s: aiListState === 'load' ? 'wait' : 'ok' };
    }
    if (failed.has(v.id) || Date.now() < pausedUntil) return { s: 'open' };
    return { s: since.has(v.id) && Date.now() - since.get(v.id) > AI_PATIENCE ? 'open' : 'wait' };
  }

  const queue = [];
  const failed = new Set();
  let running = 0;
  let pausedUntil = 0;
  function check(v) {
    if (since.has(v.id) || cache()[v.id]?.[1] > Date.now() - 7 * AI_DAY) return;
    since.set(v.id, Date.now());
    setTimeout(sweepSoon, AI_PATIENCE + 50);
    queue.push(v.id);
    pump();
  }
  function pump() {
    while (running < 3 && queue.length && Date.now() > pausedUntil) {
      const id = queue.shift();
      running += 1;
      fetch('/watch?v=' + encodeURIComponent(id), { credentials: 'same-origin' }).then(async (x) => {
        if (x.status === 429) { pausedUntil = Date.now() + 5 * 60e3; throw new Error('zu viele Anfragen'); }
        const page = x.ok ? readPage(await x.text(), id) : null;
        if (!page) throw new Error('nicht lesbar');
        remember(id, judge(page));
      }).catch(() => failed.add(id)).finally(() => { running -= 1; sweepSoon(); pump(); });
    }
  }
  // Protokoll der ausgeblendeten Videos, damit du Fehlgriffe zurückholen kannst
  function logBlocked(v, why) {
    const all = load('blocked', []);
    if (all.some((x) => x.id === v.id)) return;
    save('blocked', [{ id: v.id, title: v.title, channel: v.channel, why }, ...all].slice(0, 40));
  }
  function setAi(v, ai) {
    const all = load('channels', {});
    all[norm(v.channel)] = { ...all[norm(v.channel)], name: v.channel, ai, human: !ai };
    save('channels', all);
    if (!ai) save('blocked', load('blocked', []).filter((x) => norm(x.channel) !== norm(v.channel)));
    sweepSoon();
  }

  // Auf der Videoseite selbst, falls ein Link direkt hierher führt
  let judged = null;
  function guardWatch() {
    const id = watchId();
    if (!id || judged === id || layer) return;
    const v = currentVideo();
    const own = load('channels', {})[norm(v.channel)];
    if (own?.human) { judged = id; return; }
    let why = own?.ai ? 'you' : null;
    if (!why) {
      const src = [...document.scripts].map((x) => x.textContent).filter((t) => /ytInitialData|ytInitialPlayerResponse/.test(t)).join('\n');
      const page = readPage(src, id);
      if (page) { why = judge(page); if (aiListState !== 'load') { judged = id; remember(id, why); } }
      else if (['you', 'list', 'label', 'text'].includes(cache()[id]?.[0])) why = cache()[id][0];
    }
    if (!why || why === 'maybe') return;
    judged = id;
    stopVideo();
    logBlocked(v, why);
    openLayer(
      el('h2', {}, 'Das ist vermutlich KI.'),
      el('p', {}, v.title),
      el('p', {}, `Grund: ${WHY[why]}.`),
      btn('Zurück', () => { closeLayer(); if (history.length > 1) history.back(); else goHome(); }, true),
      ...(v.channel ? [btn('Ist von Menschen, Kanal vertrauen', () => { setAi(v, false); closeLayer(); resume(); })] : []));
  }

  // ───────────── Merkliste ─────────────
  const list = () => load('list', []);
  const onList = (id) => list().some((x) => x.id === id);
  const drop = (id) => { save('list', list().filter((x) => x.id !== id)); refresh(); };
  function toggleList(v) {
    if (!v.id) return;
    if (onList(v.id)) { drop(v.id); return; }
    const add = () => { save('list', [...list(), { id: v.id, title: v.title, channel: v.channel, dur: v.dur, age: '', at: v.at || Date.now() }]); note('merken', v); refresh(); };
    if (list().length < LIST_MAX) { add(); return; }
    const was = stopVideo();
    const close = () => { closeLayer(); if (was) resume(); };
    openLayer(
      el('h2', {}, 'Deine Merkliste ist voll.'),
      el('p', {}, 'Welches Video soll dafür raus?'),
      ...list().map((x) => btn([x.title, el('small', {}, x.channel)], () => { drop(x.id); add(); close(); })),
      btn('Keins, dann eben nicht', close, true));
  }
  function refresh() {
    renderRoom(true);
    sweepSoon();
  }

  // ───────────── Karteikarten ─────────────
  function open(v, direct) {
    const start = () => {
      const q = pageName() === 'search' ? new URLSearchParams(location.search).get('search_query') || '' : '';
      try { sessionStorage.setItem(KEY + 'opened', JSON.stringify({ ...v, q })); } catch { /* egal */ }
      if (filmEntry(v.id)) noteFilm(v.id, { opened: true });
      go('/watch?v=' + encodeURIComponent(v.id));
    };
    if (direct || kindOf(v) !== 'fun') { start(); return; }
    let left = 3;
    const yes = btn(`Ja, ansehen (${left})`, start);
    yes.disabled = true;
    openLayer(
      el('h2', {}, 'Das ist Unterhaltung. Bewusst gewählt?'),
      el('p', {}, v.title),
      btn('Nein, zurück', closeLayer, true), yes);
    layerTimer = setInterval(() => {
      left -= 1;
      yes.textContent = left > 0 ? `Ja, ansehen (${left})` : 'Ja, ansehen';
      if (left <= 0) { clearInterval(layerTimer); yes.disabled = false; }
    }, 1000);
  }
  function waitCard() {
    return el('div', { className: 'sog-ui sog-card sog-wait' }, el('span', {}, 'Wird auf KI geprüft'));
  }
  function makeCard(v, direct, ai) {
    const kind = kindOf(v);
    const a = el('a', { href: '/watch?v=' + encodeURIComponent(v.id) },
      el('span', { className: 'sog-t' }, v.title),
      ...(v.channel ? [el('span', { className: 'sog-c' }, v.channel)] : []),
      el('span', { className: 'sog-m' }, ...(v.dur ? [el('b', {}, spoken(v.dur))] : []), [v.dur ? '' : null, v.age || null].filter((x) => x !== null).join(', ').replace(/, $/, '')),
      ...(v.text && pageName() === 'search' ? [el('span', { className: 'sog-x' }, v.text)] : []),
      ...(kind ? [el('span', { className: 'sog-k' }, LABEL[kind])] : []),
      ...(ai === 'maybe' ? [el('span', { className: 'sog-k' }, 'KI-Verdacht')] : ai === 'open' ? [el('span', { className: 'sog-k' }, 'Nicht auf KI geprüft')] : []));
    a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open(v, direct); });
    const b = saveButton(v, () => toggleList(v));
    const side = el('div', { className: 'sog-side' }, thumbs(v, false), b, shareButton(v.title, 'https://youtu.be/' + v.id));
    if (pageName() === 'search') {
      // Zufälliges Standbild aus dem Video, nicht das gestaltete Vorschaubild
      const n = [...v.id].reduce((x, c) => x + c.charCodeAt(0), 0) % 3 + 1;
      const pic = el('img', { className: 'sog-pic', alt: '', src: `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mq${n}.jpg` });
      pic.addEventListener('error', () => pic.remove());
      pic.addEventListener('click', () => open(v, direct));
      side.prepend(pic);
    }
    const left = el('div', { className: 'sog-left' }, a);
    if (pageName() === 'search' && v.channel) {
      const x = el('button', { type: 'button', className: 'sog-ai', 'aria-label': `${v.channel} als KI-Kanal sperren` }, 'Ist KI, sperren');
      x.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); logBlocked(v, 'you'); setAi(v, true); });
      left.append(x);
    }
    return el('div', { className: 'sog-ui sog-card', 'data-kind': kind || '' }, left, side);
  }
  const listId = (a) => { try { return new URL(a.href, location.origin).searchParams.get('list'); } catch { return null; } };
  const PRIVACY = /(?:^|[^\p{L}])(Privat|Öffentlich|Nicht gelistet|Private|Public|Unlisted)(?![\p{L}])/u;
  // Eine Playlist als Ganzes, kein einzelnes Video daraus (das hätte eine Position oder eine Dauer)
  function readPlaylist(item) {
    const links = [...item.querySelectorAll('a[href*="list="]')].filter((a) => !a.closest('.sog-card'));
    const link = links.find((a) => a.pathname === '/playlist') || links.find((a) => !/[?&]index=/.test(a.href));
    const list = link && listId(link);
    if (!list || /^RD/.test(list)) return null;
    if (link.pathname !== '/playlist' && /(^|\s)\d{1,2}(:\d\d){1,2}(\s|$)/.test(item.innerText || '')) return null;
    const own = [...item.querySelectorAll(TITLES + ',h3,h4')].filter((n) => !n.closest('.sog-card'));
    const title = own.map((n) => n.textContent.replace(/\s+/g, ' ').trim()).find(Boolean) || link.textContent.replace(/\s+/g, ' ').trim();
    const rest = [...item.children].filter((n) => !n.classList.contains('sog-card')).map((n) => n.textContent).join(' ').replace(title, ' ');
    return title ? { list, title: calm(title).trim(), info: PRIVACY.exec(rest)?.[1] || '' } : null;
  }
  const listUrl = (p) => '/playlist?list=' + encodeURIComponent(p.list);
  function readItem(item) {
    const link = item.querySelector('a[href*="/watch?"]');
    const id = link && new URL(link.href, location.origin).searchParams.get('v');
    if (!id) return null;
    const own = (n) => !n.closest('.sog-card');
    const first = (sel) => [...item.querySelectorAll(sel)].filter(own).map((n) => n.textContent.replace(/\s+/g, ' ').trim()).find(Boolean) || '';
    let dur = '';
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    let n;
    while (!dur && (n = walker.nextNode())) if (/^\s*\d{1,2}(:\d\d){1,2}\s*$/.test(n.nodeValue) && own(n.parentElement)) dur = n.nodeValue.trim();
    return { id, dur, title: calm(first(TITLES)).trim(), ...readMeta(item, first(TITLES), first) };
  }
  // Kanal und Alter. YouTube benennt seine Elemente oft um, deshalb zählt am Ende der Text hinter dem Titel.
  const IS_VIEWS = /\d.*(aufruf|view|zuschauer|watching|zuschau)|^(keine aufrufe|no views)/i;
  const IS_AGE = /(^|\s)vor (\d+|eine[mnr]?) |\bago$/i;
  // Alter in Stunden, null wenn YouTube keins nennt
  function ageHours(age) {
    const m = /(\d+|eine[mnr]?|an?)\s+(sekunde|second|minute|stunde|hour|tag|day|woche|week|monat|month|jahr|year)/i.exec(age || '');
    if (!m) return null;
    const unit = m[2].toLowerCase();
    const h = { sekunde: 0, second: 0, minute: 1 / 60, stunde: 1, hour: 1, tag: 24, day: 24, woche: 168, week: 168, monat: 720, month: 720, jahr: 8760, year: 8760 }[unit];
    return (parseInt(m[1], 10) || 1) * h;
  }
  const isFresh = (v) => { const h = ageHours(v.age); return h !== null && h < cfg.delayH; };
  const isShort = (v) => seconds(v.dur) > 0 && seconds(v.dur) < cfg.minLen * 60;
  const IS_NOISE = /^(neu|new|live|jetzt live|4k|hd|cc|untertitel|subtitles|premiere|gesponsert|sponsored|kapitel|chapters|jetzt läuft.*|now playing|verifiziert|verified|mehr|more|aktionsmenü|action menu|zum kanal.*|go to channel|später ansehen|watch later|in die wiedergabeliste|\W*|\d{1,2}(:\d\d){1,2})$/i;
  function readMeta(item, rawTitle, first) {
    const title = item.querySelector(TITLES);
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    const parts = [];
    let n;
    while ((n = walker.nextNode())) {
      const el0 = n.parentElement;
      if (!title || title.contains(n) || el0.closest('.sog-card,script,style')) continue;
      if (!(title.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      parts.push(...n.nodeValue.split(/[•·]/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean));
    }
    const isName = (x) => x && x !== rawTitle && x.length < 80 && !IS_VIEWS.test(x) && !IS_AGE.test(x) && !IS_NOISE.test(x);
    const link = [...item.querySelectorAll('a[href^="/@"],a[href^="/channel/"],a[href^="/c/"],a[href^="/user/"]')].filter((a) => !a.closest('.sog-card'));
    const channel = [first(BYLINES).split(/[•·]/)[0].trim(), ...link.map((a) => a.textContent.replace(/\s+/g, ' ').trim()), ...parts].find(isName)
      || (/^\/(@[^/?]+)/.exec(link[0]?.getAttribute('href') || '')?.[1] ? decodeURIComponent(/^\/(@[^/?]+)/.exec(link[0].getAttribute('href'))[1]) : '');
    const text = first('.metadata-snippet-text,.metadata-snippet-container,.yt-lockup-metadata-view-model__description,[class*="snippet" i]');
    return { channel, handle: handleOf(link[0]?.getAttribute('href')), age: parts.find((x) => IS_AGE.test(x)) || '', text: text === rawTitle ? '' : text.slice(0, 220) };
  }
  function sweepCard(item) {
    if (pageName() === 'subs') return null;
    const old = item.querySelector(':scope > .sog-card');
    const p = readPlaylist(item);
    if (p) {
      const state = JSON.stringify(p);
      if (!old || old.dataset.state !== state) {
        const card = el('div', { className: 'sog-ui sog-card' }, el('a', { href: listUrl(p) },
          el('span', { className: 'sog-t' }, p.title), el('span', { className: 'sog-m' }, ['Playlist', p.info].filter(Boolean).join(', '))));
        card.dataset.state = state;
        if (old) old.replaceWith(card); else item.append(card);
      }
      if (item.dataset.sogCard !== '1') item.dataset.sogCard = '1';
      return null;
    }
    const v = readItem(item);
    if (!v || !v.title) {
      // Playlists, Kanäle oder unbekannter Aufbau: lieber das Original zeigen als gar nichts
      old?.remove();
      if (item.dataset.sogCard !== 'raw') item.dataset.sogCard = 'raw';
      return v;
    }
    const ai = verdict(v);
    if (ai.s === 'ai') { logBlocked(v, ai.why); v.blocked = true; }
    if (ai.s === 'wait' && (item.offsetHeight || item.dataset.sogCard !== '1')) {
      const box = item.getBoundingClientRect();
      if (item.dataset.sogCard !== '1' || (box.top < innerHeight + 900 && box.bottom > -300)) check(v);
    }
    const state = JSON.stringify([v, kindOf(v), onList(v.id), ai.s]);
    if (!old || old.dataset.state !== state) {
      const card = ai.s === 'wait' ? waitCard() : makeCard(v, false, ai.s);
      card.dataset.state = state;
      if (old) old.replaceWith(card); else item.append(card);
    }
    if (item.dataset.sogCard !== '1') item.dataset.sogCard = '1';
    return v;
  }

  // Ruhezeit: statt Programm oder Regal nur ein ruhiger Hinweis
  function nightRoom(view) {
    if (room?.isConnected && room.dataset.night === '1' && room.dataset.view === view) return;
    room?.remove();
    room = el('main', { className: 'sog-ui sog-room', 'data-view': view, 'data-night': '1' }, el('div', { className: 'sog-box' }, ...nightPage()));
    document.documentElement.append(room);
  }

  // ───────────── Der Eingang ─────────────
  let room = null;
  let roomView = 'door';
  function renderRoom(force) {
    if (pageName() === 'shelf') { renderShelf(); return; }
    if (room?.dataset.view === 'shelf') { room.remove(); room = null; }
    if (pageName() === 'channel') { renderChannel(force); return; }
    if (room?.dataset.view === 'channel') { room.remove(); room = null; }
    if (pageName() === 'subs') { renderProgram(force); return; }
    if (room?.dataset.view === 'program') { room.remove(); room = null; }
    if (pageName() !== 'home') { room?.remove(); room = null; return; }
    if (room?.isConnected && !force) return;
    const box = el('div', { className: 'sog-box' }, ...(roomView === 'list' && !isNight() ? listView() : doorView()));
    const next = el('main', { className: 'sog-ui sog-room', 'data-home': roomView }, box);
    const top = room?.isConnected && room.dataset.home === roomView ? room.scrollTop : 0;
    room?.remove();
    room = enter(next, 'home ' + roomView);
    document.documentElement.append(room);
    room.scrollTop = top;
  }
  // ───────────── Flächen aus YouTubes hellem oder dunklem Modus umfärben ─────────────
  // Jedes Element wird nur einmal geprüft. Runde Bilder, Punkte und farbige Flächen bleiben, wie sie sind.
  const painted = new WeakSet();
  function repaint() {
    for (const n of document.querySelectorAll('ytm-app *, ytd-app *')) {
      if (painted.has(n) || n.closest('svg,.sog-ui,[data-sog-card],.html5-video-player') || n.matches('img,button,input,video')) continue;
      const w = n.offsetWidth;
      const h = n.offsetHeight;
      if (!w || !h) continue; // noch nicht sichtbar, später noch einmal
      painted.add(n);
      if (w < 24 || h < 24) continue;
      const c = getComputedStyle(n);
      if (parseFloat(c.borderTopLeftRadius) >= Math.min(w, h) * 0.4) continue;
      const [x, y, z, a = 1] = (c.backgroundColor.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
      const grey = Math.max(x, y, z) - Math.min(x, y, z) < 24;
      if ((a > 0.5 && grey) || c.backgroundImage.includes('gradient')) flag(n, 'data-sog-paper', true);
    }
  }

  // ───────────── Alle Abos: schnell abbestellen ─────────────
  // Nutzt dieselbe Schnittstelle wie YouTubes eigener Knopf, mit der Anmeldung, die im Browser schon da ist.
  const scripts = () => [...document.scripts].map((x) => x.textContent).join('\n').replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\\//g, '/');
  const conf = (src, key) => new RegExp(`"${key}":"?([^",}]+)`).exec(src)?.[1] || '';
  async function channelId(path) {
    const direct = /^\/channel\/(UC[\w-]{22})/.exec(path);
    if (direct) return direct[1];
    const html = await (await fetch(path, { credentials: 'include' })).text();
    const src = html.replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
    // Nur Felder, die den Kanal der Seite selbst nennen, niemals irgendeine Kennung aus dem Text
    return /"externalId":"(UC[\w-]{22})"/.exec(src)?.[1] || /<link rel="canonical" href="[^"]*\/channel\/(UC[\w-]{22})"/.exec(src)?.[1] || null;
  }
  // Eine Anfrage an YouTube mit deiner Anmeldung, so wie die Seite selbst sie stellt
  async function innertube(path, body, limit = 9000) {
    const src = scripts();
    const cookie = (n) => new RegExp(`(?:^|; )${n}=([^;]+)`).exec(document.cookie)?.[1];
    const sid = cookie('SAPISID') || cookie('__Secure-3PAPISID');
    const version = conf(src, 'INNERTUBE_CLIENT_VERSION');
    if (!sid || !version) throw new Error('nicht angemeldet');
    const now = Math.floor(Date.now() / 1000);
    const hash = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${now} ${sid} ${location.origin}`));
    const hex = [...new Uint8Array(hash)].map((x) => x.toString(16).padStart(2, '0')).join('');
    const page = conf(src, 'DELEGATED_SESSION_ID');
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), limit);
    try {
      const res = await fetch(`/youtubei/v1/${path}?prettyPrint=false`, {
        method: 'POST', credentials: 'include', signal: stop.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `SAPISIDHASH ${now}_${hex}`, 'X-Origin': location.origin,
          'X-Goog-AuthUser': conf(src, 'SESSION_INDEX') || '0', ...(page && page !== 'null' ? { 'X-Goog-PageId': page } : {}) },
        body: JSON.stringify({ context: { client: { clientName: conf(src, 'INNERTUBE_CLIENT_NAME') || 'MWEB', clientVersion: version, hl: 'de' } }, ...body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) throw new Error('abgelehnt');
      return data;
    } finally { clearTimeout(timer); }
  }
  const subscription = (action, id) => innertube(`subscription/${action}`, { channelIds: [id] });
  function unsubButton(name, path, changed) {
    const b = el('button', { type: 'button', className: 'sog-ui sog-unsub', 'data-path': path, 'data-name': name, 'aria-label': `${name} abbestellen` }, 'Abbestellen');
    let gone = false;
    let id = null;
    b.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (b.dataset.failed) { go(path); return; }
      b.disabled = true;
      b.textContent = 'Moment';
      try {
        id = id || await channelId(path);
        if (!id) throw new Error('Kanal unklar');
        await subscription(gone ? 'subscribe' : 'unsubscribe', id);
        gone = !gone;
        b.textContent = gone ? 'Rückgängig' : 'Abbestellen';
        b.setAttribute('aria-label', gone ? `${name} wieder abonnieren` : `${name} abbestellen`);
        if (gone) unmeet(name); else meet({ channel: name }, path);
        changed(gone);
      } catch {
        b.dataset.failed = '1';
        b.textContent = 'Kanal öffnen'; // dort geht es von Hand
      }
      b.disabled = false;
    });
    return b;
  }
  function sweepChannels() {
    if (!/^\/feed\/channels/.test(location.pathname)) return;
    for (const a of document.querySelectorAll('a[href^="/@"],a[href^="/channel/"],a[href^="/c/"],a[href^="/user/"]')) {
      if (a.closest('.sog-ui') || !a.textContent.trim()) continue;
      const row = a.closest('ytm-channel-list-item-renderer,ytd-channel-renderer') || a;
      const path = a.getAttribute('href').split('?')[0];
      const old = row.querySelector('.sog-unsub');
      if (old?.dataset.path === path) continue;
      old?.remove();
      flag(row, 'data-sog-channel', true);
      const name = a.textContent.replace(/\s+/g, ' ').trim();
      meet({ channel: name }, path);
      const b = unsubButton(name, path, (gone) => flag(row, 'data-sog-gone', gone));
      row.append(b);
    }
    const start = document.querySelector('[data-sog-channel]');
    if (start && !document.querySelector('.sog-checkup')) {
      let n = start;
      while (n.parentElement && !n.parentElement.matches('body,ytm-app,ytd-app,ytm-browse,ytd-browse') && n.parentElement.querySelector('[data-sog-channel]') === start) n = n.parentElement;
      n.before(el('div', { className: 'sog-ui sog-end sog-checkup' }, el('strong', {}, 'Abo-Check'),
        el('p', {}, `Findet Kanäle, von denen seit ${cfg.idleMon} Monaten nichts mehr kam.`), el('button', { type: 'button', onclick: checkup }, 'Abos prüfen')));
    }
  }

  // ───────────── Abo-Check: welche Kanäle sind eingeschlafen? ─────────────
  const CHECK_KEEP = 30 * 864e5; // so lange gilt ein Ergebnis, danach wird neu geschaut
  const HOUR = 36e5;
  const unhex = (t) => t.replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\\//g, '/');
  // YouTubes Feed eines Kanals: klein und mit genauem Datum, fällt aber öfter aus. Dann null.
  async function feedDates(id) {
    try {
      const xml = await download('https://www.youtube.com/feeds/videos.xml?channel_id=' + id);
      const all = xml.split('<entry>').slice(1).map((e) => ({ at: Date.parse(/<published>([^<]+)/.exec(e)?.[1] || ''), short: /href="[^"]*\/shorts\//.test(e) })).filter((e) => e.at);
      if (!all.length) return null;
      const top = (list) => Math.max(0, ...list.map((e) => e.at));
      return { any: top(all), long: top(all.filter((e) => !e.short)) };
    } catch { return null; }
  }
  // Sonst die Videoseite des Kanals: das jüngste Alter, das dort steht, zum Beispiel „vor 2 Jahren“
  async function pageDates(path) {
    const x = await fetch(path, { credentials: 'include' });
    if (x.status === 429) throw Object.assign(new Error('429'), { wait: true });
    if (!x.ok) return { id: null, age: null };
    const src = unhex(await x.text());
    const ages = [...src.matchAll(/"((?:[^"\\]{0,18}\s)?vor (?:\d+|eine[mnr]?) \p{L}+|(?:[^"\\]{0,18}\s)?\d+ \p{L}+ ago)"/giu)].map((m) => ageHours(m[1])).filter((h) => h !== null);
    return { id: /"externalId":"(UC[\w-]{22})"/.exec(src)?.[1] || null, age: ages.length ? Math.min(...ages) : null };
  }
  // Ergebnis: at ist der letzte Upload, 0 heißt unklar. rough: nur ungefähr bekannt. shorts: seitdem nur noch Shorts.
  async function lastUpload(c, id) {
    const old = (t) => Date.now() - t > cfg.idleMon * 30.4 * 864e5;
    id = /^\/channel\/(UC[\w-]{22})/.exec(c.path)?.[1] || id;
    let feed = id ? await feedDates(id) : null;
    if (feed && !old(feed.long)) return { at: feed.long };
    if (feed && old(feed.any)) return { at: feed.any };
    const base = c.path.replace(/\/$/, '');
    const page = await pageDates(base + '/videos');
    if (!feed && page.id && page.id !== id) feed = await feedDates(page.id);
    if (feed && !old(feed.long)) return { at: feed.long };
    if (feed && old(feed.any)) return { at: feed.any };
    if (page.age === null) return feed ? { at: feed.any } : { at: 0 };
    const at = Date.now() - page.age * HOUR;
    if (!old(at)) return { at, rough: true };
    if (feed) return { at, rough: true, shorts: true };
    const live = await pageDates(base + '/streams'); // vielleicht macht der Kanal nur noch Livestreams
    return { at: live.age === null ? at : Math.max(at, Date.now() - live.age * HOUR), rough: true };
  }
  let checking = 0;
  async function checkup() {
    const mine = ++checking;
    const alive = () => mine === checking && !!layer;
    const count = el('p', { 'aria-live': 'polite' }, 'Deine Abos werden gesammelt.');
    const stop = () => { checking += 1; document.documentElement.removeAttribute('data-sog-check'); closeLayer(); };
    openLayer(el('h2', {}, 'Abo-Check'), count, btn('Abbrechen', stop));
    // Die Liste lädt beim Scrollen nach. Der Nachlade-Punkt liegt solange unsichtbar im Bild.
    document.documentElement.setAttribute('data-sog-check', '');
    const rows = () => document.querySelectorAll('[data-sog-channel] .sog-unsub');
    let had = -1;
    for (let calm0 = 0, i = 0; calm0 < 3 && i < 80 && alive(); i++) {
      await new Promise((ok) => setTimeout(ok, 500));
      sweepChannels();
      const more = [...document.querySelectorAll(CONT)].some((c) => c.getClientRects().length);
      calm0 = rows().length === had ? calm0 + (more ? 0.4 : 1) : 0;
      had = rows().length;
    }
    document.documentElement.removeAttribute('data-sog-check');
    if (!alive()) return;
    const ids = new Map([...unhex([...document.scripts].map((x) => x.textContent).join('\n')).matchAll(/"browseId":"(UC[\w-]{22})"[^{}]{0,80}"canonicalBaseUrl":"([^"]+)"/g)].map((m) => [decode(m[2]).toLowerCase(), m[1]]));
    const list0 = [...new Map([...rows()].filter((b) => !b.closest('[data-sog-gone]')).map((b) => [b.dataset.path, { path: b.dataset.path, name: b.dataset.name }])).values()];
    const known = load('check', {});
    const todo = list0.filter((c) => !(known[c.path]?.at && Date.now() - known[c.path].seen < CHECK_KEEP));
    let done = list0.length - todo.length;
    let blocked = false;
    const tell = () => { count.textContent = `${done} von ${list0.length} Kanälen geprüft. Du kannst jederzeit abbrechen, der Stand bleibt erhalten.`; };
    tell();
    const work = async () => {
      while (todo.length && alive() && !blocked) {
        const c = todo.shift();
        let x = { at: 0 };
        try { x = await lastUpload(c, ids.get(decode(c.path).toLowerCase())); } catch (e) { if (e.wait) { blocked = true; return; } }
        known[c.path] = { ...x, seen: Date.now() };
        save('check', known);
        done += 1;
        if (alive()) tell();
      }
    };
    await Promise.all([work(), work(), work()]);
    if (alive()) checkResult(list0, known, blocked, stop);
  }
  function checkResult(all, known, blocked, stop) {
    const limit = Date.now() - cfg.idleMon * 30.4 * 864e5;
    const own = load('channels', {});
    const asleep = all.filter((c) => known[c.path]?.at && known[c.path].at < limit && !own[norm(c.name)]?.keep).sort((a, b) => known[a.path].at - known[b.path].at);
    const unclear = all.filter((c) => !known[c.path]?.at);
    const when = (x) => {
      const months = (Date.now() - x.at) / 864e5 / 30.4;
      const t = !x.rough ? new Date(x.at).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : months < 23 ? 'vor über einem Jahr' : `vor etwa ${Math.round(months / 12)} Jahren`;
      return x.shorts ? `Letztes normales Video ${t}, seitdem nur Shorts` : `Letztes Video ${x.rough ? t : 'im ' + t}`;
    };
    const rows = asleep.map((c) => {
      const row = el('div', { className: 'sog-nap' }, el('span', {}, c.name, el('small', {}, when(known[c.path]))));
      const keep = el('button', { type: 'button', 'aria-label': `${c.name} behalten` }, 'Behalten');
      keep.addEventListener('click', () => {
        const ch = load('channels', {});
        ch[norm(c.name)] = { ...ch[norm(c.name)], name: c.name, keep: true };
        save('channels', ch);
        row.remove();
      });
      row.append(el('div', { className: 'sog-pair' }, unsubButton(c.name, c.path, (gone) => {
        flag(row, 'data-sog-off', gone);
        keep.style.display = gone ? 'none' : '';
        for (const b of document.querySelectorAll('[data-sog-channel] .sog-unsub')) if (b.dataset.path === c.path) flag(b.closest('[data-sog-channel]'), 'data-sog-gone', gone);
      }), keep));
      return row;
    });
    const n = asleep.length;
    openLayer(el('h2', {}, n ? `${n} ${n === 1 ? 'Kanal ist' : 'Kanäle sind'} eingeschlafen` : 'Alle deine Abos sind wach'),
      el('p', {}, n ? `Von ${all.length} Abos. Hier kam seit mindestens ${cfg.idleMon} Monaten nichts Neues. Du entscheidest bei jedem selbst.` : `Bei keinem ${all.length === 1 ? 'Kanal' : `der ${all.length} Kanäle`} ist das letzte Video älter als ${cfg.idleMon} Monate.`),
      ...(blocked ? [el('p', {}, 'YouTube bremst gerade, deshalb fehlt noch ein Teil. In ein paar Minuten geht es da weiter, wo du aufgehört hast.')] : []),
      ...rows,
      ...(unclear.length ? [el('p', { className: 'sog-unclear' }, `Nicht geprüft oder unklar: ${unclear.slice(0, 15).map((c) => c.name).join(', ')}${unclear.length > 15 ? ` und ${unclear.length - 15} weitere` : ''}.`)] : []),
      btn('Fertig', stop, true));
  }

  // ───────────── Kompass: still mitlernen und das Profil mit den anderen Apps teilen ─────────────
  // Verbunden wird über einen Link aus dem Kompass (…#lighthouse=…). Ohne Verbindung wird nichts gesammelt und nichts verschickt.
  // Geschickt wird nur: Video-ID, Titel, Kanal, wie lange geschaut, Daumen und Merkliste.
  const kompass = () => load('kompass', null);
  (function pairFromLink() {
    const m = /[#&]lighthouse=([\w-]+)/.exec(location.hash || '');
    if (!m) return;
    try {
      const x = JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (x && /^https:\/\/script\.google\.com\//.test(x.u) && x.k) { save('kompass', { u: x.u, k: x.k }); save('kprof', null); sessionStorage.setItem(KEY + 'paired', '1'); }
    } catch { /* kaputter Link */ }
    try { history.replaceState(null, '', location.pathname + location.search); } catch { /* egal */ }
  })();
  const kq = () => load('kq', []);
  function note(a, v, extra) {
    if (!kompass() || !v || !v.id) return;
    save('kq', [...kq(), { t: Date.now(), a, id: v.id, ti: v.title || '', q: v.channel || '', ...(extra || {}) }].slice(-400));
  }
  let sending = false;
  let kmodel = null;
  function sendKompass(force) {
    const c = kompass();
    if (!c || sending || typeof GM_xmlhttpRequest !== 'function') return;
    const q = kq();
    const prof = load('kprof', null);
    if (!q.length && !force && prof && Date.now() - prof.got < 6 * 3600e3) return;
    sending = true;
    const batch = q.slice(0, 200);
    const done = (err) => { sending = false; save('kstate', { at: Date.now(), err }); };
    GM_xmlhttpRequest({
      method: 'POST', url: c.u, timeout: 25000,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      data: JSON.stringify({ k: c.k, app: 'youtube', ev: batch }),
      onload: (r) => {
        let x = null;
        try { x = JSON.parse(r.responseText); } catch { /* keine Antwort in JSON */ }
        if (!x || !x.ok) { done(x?.error || (r.status === 200 ? 'freigabe' : String(r.status))); return; }
        const sent = new Set(batch.map((e) => `${e.t}${e.a}${e.id}`));
        save('kq', kq().filter((e) => !sent.has(`${e.t}${e.a}${e.id}`)));
        if (x.profile) { save('kprof', { ...x.profile, got: Date.now() }); kmodel = null; }
        done('');
      },
      onerror: () => done('netz'),
      ontimeout: () => done('zeit'),
    });
  }
  // Was gerade läuft, wird mitgezählt und beim Wechsel als ein Ereignis verschickt
  let watching = null;
  function watchStep(sec) {
    const id = watchId();
    if (watching && watching.id !== id) flushWatch();
    if (!id || !kompass()) return;
    if (!watching) { const v = currentVideo(); watching = { id, title: v.title, channel: v.channel, sec: 0, done: false }; note('öffnen', watching); }
    watching.sec += sec;
    const d = mainVideo()?.duration;
    if (isFinite(d) && d > 0) watching.dur = d;
    if (!watching.title || !watching.channel) { const v = currentVideo(); watching.title = watching.title || v.title; watching.channel = watching.channel || v.channel; }
  }
  function flushWatch() {
    const w = watching;
    watching = null;
    if (!w || w.sec < 5) return;
    note('schauen', w, { v: w.done ? 1 : w.dur ? Math.min(1, Math.round((w.sec / w.dur) * 100) / 100) : 0, s: Math.round(w.sec) });
  }
  window.addEventListener('pagehide', () => { flushWatch(); sendKompass(false); }, true);
  // YouTubes eigener Daumen unter dem Video zählt mit: hoch, runter oder zurückgenommen
  const LIKE = 'like-button-view-model, ytm-like-button-renderer, #segmented-like-button';
  const DISLIKE = 'dislike-button-view-model, #segmented-dislike-button';
  document.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest(`:is(${LIKE}, ${DISLIKE}) button`) : null;
    if (!b || !isWatch() || !kompass()) return;
    const up = !b.closest(DISLIKE);
    const v = currentVideo();
    setTimeout(() => { const p = b.getAttribute('aria-pressed'); const on = p === null ? true : p === 'true'; note('like', v, { v: on ? (up ? 1 : -1) : 0 }); }, 450);
  }, true);
  // Wonach du suchst, einmal pro Suchbegriff
  let lastSearch = '';
  function searchStep() {
    if (location.pathname !== '/results') return;
    const q = (new URLSearchParams(location.search).get('search_query') || '').trim();
    if (!q || q === lastSearch) return;
    lastSearch = q;
    note('suche', { id: 'suche:' + q.toLowerCase().slice(0, 70), title: q, channel: '' });
  }
  // Das geteilte Profil: Wörter und Kanäle, die dir in allen Apps gefallen haben
  function shared(v) {
    if (kmodel === null) kmodel = load('kprof', null) || false;
    const p = kmodel;
    if (!p || !p.words) return 0;
    const ws = wordsOf(v.title).map((t) => p.words[t.toLowerCase()] || 0).filter(Boolean).sort((a, b) => Math.abs(b) - Math.abs(a)).slice(0, 3);
    const w = ws.length ? ws.reduce((a, b) => a + b, 0) / Math.sqrt(ws.length) : 0;
    const s = (p.sources || {})[`youtube:${(v.channel || '').toLowerCase()}`] || 0;
    return Math.max(-1, Math.min(1, 0.6 * w + 0.5 * s));
  }
  function kompassSection() {
    const c = kompass();
    if (!c) return [el('h3', {}, 'Kompass'), el('p', {}, 'Noch nicht verbunden. Öffne den Kompass und tipp dort auf „YouTube verbinden“. Dann lernt die App still mit und teilt dein Profil mit den anderen Apps.')];
    const st = load('kstate', null);
    const p = load('kprof', null);
    const line = !st ? 'Verbunden, noch nichts geschickt' : st.err === 'freigabe' ? 'Verbunden, aber der Kompass ist noch nicht freigegeben. Öffne ihn einmal und erlaube den Zugriff.' : st.err ? `Verbunden, zuletzt nicht erreichbar (${st.err})` : `Verbunden, zuletzt ${hhmm(st.at)} Uhr`;
    return [el('h3', {}, 'Kompass'),
      el('div', { className: 'sog-row' }, el('span', {}, line, el('small', {}, `${kq().length} warten aufs Senden${p ? `, Profil mit ${Object.keys(p.words || {}).length} Stichworten` : ''}`))),
      el('a', { className: 'sog-alt', href: `${c.u}?k=${encodeURIComponent(c.k)}`, target: '_blank', rel: 'noopener' }, 'Kompass öffnen', el('small', {}, 'Deine Karte der Interessen')),
      btn(['Trennen', el('small', {}, 'Nichts mehr senden, Profil hier vergessen')], () => { save('kompass', null); save('kq', []); save('kprof', null); kmodel = null; tasteView(); })];
  }

  // ───────────── Mein Geschmack: ein eigener kleiner Algorithmus ─────────────
  // Daumen zählen am meisten. Mit dem Kompass verbunden kommen still dazu: was du schaust, wie lange, was du merkst.
  // Was andere mögen, zählt nie.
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
    return Math.max(-1, Math.min(1, 0.65 * lean(m.ch.get(norm(v.channel)), 1.2) + 0.6 * (words.length ? words.reduce((a, b) => a + b, 0) / Math.sqrt(words.length) : 0) + 0.8 * shared(v)));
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
    if (v.title) note('daumen', v, { v: r });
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
      const sid = /youtu\.be\/([\w-]{11})/.exec(url)?.[1];
      if (sid) note('teilen', { id: sid, title, channel: '' });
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
      el('p', {}, kompass() ? 'Deine Daumen zählen am meisten. Dazu lernt die App still mit, was du schaust und merkst, und nutzt dein Profil aus dem Kompass. Ein Teil bleibt immer für Neues frei.' : all.length ? 'Nur deine Daumen zählen, keine Klicks und keine Zeit. Ein Teil bleibt immer für Neues frei, damit es nicht eintönig wird.' : 'Noch leer. Tipp bei einem Beitrag auf einen Daumen, dann lernt deine Auswahl mit.'),
      ...part('Davon mehr', 1), ...part('Davon weniger', -1),
      ...(log.length ? [el('h3', {}, 'Deine letzten Bewertungen'), ...log] : []), el('h3', {}, ''),
      ...(all.length ? [btn('Alles vergessen', () => { save('liking', []); model = null; tasteView(); })] : []),
      ...kompassSection(),
      btn('Fertig', () => { closeLayer(); refreshView(); }, true));
  }

  const refreshView = () => { if (pageName() === 'subs') renderProgram(true); };

  // ───────────── Heute im Programm: eine feste Auswahl am Tag ─────────────
  // Die Abo-Box lädt unsichtbar im Hintergrund. Daraus entsteht einmal am Tag das Programm, danach kommt nichts mehr dazu.
  function programDay() {
    const d = new Date();
    if (d.getHours() < PROGRAM_HOUR) d.setDate(d.getDate() - 1);
    return dayKey(d);
  }
  const program = () => load('program', null);
  const isCurrent = (e) => !!e && e.day === programDay();
  function programState() {
    const e = program();
    if (!isCurrent(e)) return 'Neu für heute';
    const seen = new Set(load('seen', []));
    const n = e.items.filter((v) => seen.has(v.id)).length;
    return n === e.items.length ? 'Sendeschluss, morgen früh geht es weiter' : `${n} von ${e.items.length} gesehen`;
  }
  let since0 = 0;       // seit wann gesammelt wird
  let making = false;
  let trouble = '';     // none: keine Abos zu sehen, empty: heute passt nichts
  let tally = '';       // woran es lag, wenn nichts übrig bleibt
  const found = new Map();
  let lastGrow = 0;
  let direct = '';      // '' noch nicht, load, done
  const textOf = (x) => (typeof x === 'string' ? x : x?.simpleText || x?.content || (x?.runs || []).map((y) => y.text).join('') || '');
  // Sucht in YouTubes Daten nach Videos. Beide Bauarten: die alte „Renderer“- und die neue „Lockup“-Form.
  function mine(data) {
    const vids = [];
    let next = '';
    const all = (o, key, out = []) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (k === key) out.push(v); all(v, key, out); } return out; };
    const walk = (o) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      const token = o.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token;
      if (token) next = token;
      if (o.lockupViewModel) {
        const l = o.lockupViewModel;
        if (!l.contentId || !/VIDEO/.test(l.contentType || '')) return;
        const m = l.metadata?.lockupMetadataViewModel;
        const parts = all(m?.metadata, 'metadataParts').flat().map((x) => textOf(x.text).trim()).filter(Boolean);
        const badges = all(l.contentImage, 'text').map((x) => textOf(x)).filter(Boolean);
        vids.push({ id: l.contentId, title: textOf(m?.title), channel: parts.find((x) => !IS_VIEWS.test(x) && !IS_AGE.test(x)) || '', path: all(m, 'canonicalBaseUrl')[0] || '', dur: badges.find((x) => /^\d{1,2}(:\d\d){1,2}$/.test(x)) || '', age: parts.find((x) => IS_AGE.test(x)) || '',
          pct: Number(all(l.contentImage, 'startPercent')[0]) || 0, live: badges.some((x) => /live|premiere|demnächst|upcoming/i.test(x)) });
        return;
      }
      if (o.videoId && (o.headline || o.title) && (o.lengthText || o.publishedTimeText || o.shortBylineText)) {
        vids.push({ id: o.videoId, title: textOf(o.headline || o.title), channel: textOf(o.shortBylineText || o.longBylineText || o.ownerText), path: all(o.shortBylineText || o.longBylineText || {}, 'canonicalBaseUrl')[0] || '', dur: textOf(o.lengthText).trim(), age: textOf(o.publishedTimeText),
          pct: Number(all(o.thumbnailOverlays, 'percentDurationWatched')[0]) || 0, live: !!o.upcomingEventData || /LIVE|UPCOMING/.test(JSON.stringify(all(o.thumbnailOverlays || o.badges || [], 'style'))) });
        return;
      }
      for (const [k, v] of Object.entries(o)) if (!/^(reelItemRenderer|shortsLockupViewModel|reelShelfRenderer|adSlotRenderer)$/.test(k)) walk(v);
    };
    walk(data);
    return { vids, next };
  }
  function pageJson() {
    for (const x of document.scripts) {
      const t = x.textContent;
      const at = t.indexOf('ytInitialData');
      if (at < 0) continue;
      const m = /ytInitialData\s*(?:"\])?\s*=\s*(?:'((?:[^'\\]|\\.)*)'|(\{[^]*\}))\s*(?:;|$)/.exec(t);
      if (!m) continue;
      try { return JSON.parse(m[2] || m[1].replace(/\\(?:x([0-9a-f]{2})|u([0-9a-f]{4})|([^]))/gi, (_, h, u, c) => (h || u ? String.fromCharCode(parseInt(h || u, 16)) : { n: '\n', r: '\r', t: '\t' }[c] || c))); } catch { /* nächstes Skript */ }
    }
    return null;
  }
  function add(v) {
    if (!v.id || !v.title) return;
    const old = found.get(v.id);
    if (!old) { found.set(v.id, v); lastGrow = Date.now(); return; }
    for (const k of ['dur', 'channel', 'age', 'handle']) if (!old[k] && v[k]) old[k] = v[k];
    old.pct = Math.max(old.pct || 0, v.pct || 0);
  }
  // Liest die Abo-Box direkt aus YouTubes Daten und holt die nächsten Seiten selbst. Klappt das nicht, reicht, was die Seite zeigt.
  async function readDirect() {
    direct = 'load';
    try {
      let data = pageJson();
      for (let i = 0; data && i < 5; i++) {
        const { vids, next } = mine(data);
        for (const { path, ...v } of vids) add({ ...v, title: calm(v.title).trim(), handle: handleOf(path) });
        sweepSoon();
        if (!next || i === 4 || candidates().names >= cfg.program * 3) break;
        data = await innertube('browse', { continuation: next }, 5000);
      }
    } catch { /* dann eben nur, was die Seite zeigt */ }
    direct = 'done';
    sweepSoon();
  }
  // Alles, was je im Programm lief: kommt nie wieder hinein
  const printedIds = () => new Set([...load('printed', []), ...(program()?.printed || [])]);
  // Grobe Themen nach dem Titel, damit nicht ein Thema den ganzen Tag füllt
  const TOPICS = [
    ['Geld', /aktie|börse|boerse|etf|dividend|invest|sparen|spar\w*|geld|finanz|vermögen|rente|zins|krypto|bitcoin|depot|stock|market|money|finance|wealth|portfolio|inflation|immobilie|steuer/i],
    ['Technik', /\b(ki|ai)\b|künstliche|gpt|claude|iphone|apple|android|software|programm|code|coding|linux|computer|\bpc\b|chip|laptop|tech|robot/i],
    ['Wissen', /wissenschaft|science|physik|physics|chemie|biolog|universum|space|weltraum|nasa|planet|forschung|research|mathe|math|evolution/i],
    ['Geschichte', /geschichte|history|histor|krieg|\bwar\b|antike|mittelalter|römer|empire|\breich\b/i],
    ['Politik', /politik|politic|\bwahl|election|regierung|kanzler|präsident|president|trump|merz|afd|cdu|spd|grüne|bundestag|nato|ukraine|russland|china|\busa\b/i],
    ['Sport', /\brad|radsport|bike|cycling|tour de|fußball|fussball|football|\blauf|marathon|training|workout|fitness|sport|triathlon/i],
    ['Gesundheit', /gesund|health|schlaf|sleep|ernährung|nutrition|abnehmen|diät|arzt|doctor|krank|psych|stress/i],
    ['Essen', /koch|rezept|recipe|cook|essen|food|backen|baking|küche|kitchen|kaffee|coffee/i],
    ['Reise', /reise|travel|urlaub|trip|wander|hiking|camping|vanlife/i],
    ['Musik', /musik|music|song|album|gitarre|guitar|piano|klavier|konzert/i],
  ];
  const subjectOf = (v) => TOPICS.find(([, re]) => re.test(v.title || ''))?.[0] || '';
  // Ordnet so um, dass jedes Thema erst einmal, dann zweimal drankommt. Der Rest bleibt hinten in der alten Reihenfolge.
  function spread(list) {
    const count = {};
    const out = [];
    let rest = list;
    for (const cap of [1, 2]) {
      const later = [];
      for (const v of rest) { const t = subjectOf(v); if (!t || (count[t] || 0) < cap) { out.push(v); if (t) count[t] = (count[t] || 0) + 1; } else later.push(v); }
      rest = later;
    }
    return [...out, ...rest];
  }
  // Wer kommt infrage? Stufe 0 passt ganz, 1 stand schon mal im Programm, 2 ist noch keine 24 Stunden alt
  function candidates() {
    const seen = new Set(load('seen', []));
    const printed = printedIds();
    const n = { seen: 0, short: 0, live: 0, fresh: 0, printed: 0 };
    const pool = [];
    for (const v of found.values()) {
      const own = load('channels', {})[norm(v.channel)];
      if (own?.ai) continue;
      if (seen.has(v.id) || v.pct >= 90) { n.seen += 1; continue; }
      if (v.live) { n.live += 1; continue; }
      if (v.dur && (isShort(v) || seconds(v.dur) > LONGEST)) { n.short += 1; continue; }
      if (printed.has(v.id)) { n.printed += 1; continue; } // stand schon im Programm: nie zweimal
      const lvl = isFresh(v) ? 2 : 0;
      if (lvl === 2) n.fresh += 1;
      pool.push({ ...v, lvl });
    }
    return { pool, n, names: new Set(pool.filter((v) => !v.lvl && v.dur).map((v) => norm(v.channel))).size };
  }
  function collect() {
    if (isCurrent(program()) && !program().told) tellMore();
    if (making || trouble || isCurrent(program())) { for (const c of document.querySelectorAll(CONT)) hide(c, true); return; }
    since0 = since0 || Date.now();
    for (const item of document.querySelectorAll(ITEMS)) {
      if (item.parentElement?.closest(ITEMS) || item.querySelector('a[href*="/shorts/"], a[href*="list=RD"]')) continue;
      const v = readItem(item);
      if (!v || !v.title) continue;
      if (v.channel) meet(v);
      const live = !v.dur && [...item.querySelectorAll('span,div,p')].some((x) => !x.children.length && /^(live|premiere|demnächst|upcoming)$/i.test(x.textContent.trim()));
      add({ ...v, pct: watchedShare(item), live });
    }
    if (!direct && document.readyState !== 'loading') readDirect();
    const { pool, n, names } = candidates();
    const line = room?.querySelector('[data-sog-count]');
    const say = found.size ? `${found.size} Videos aus deinen Abos gefunden.` : 'Das dauert ein paar Sekunden.';
    if (line && line.textContent !== say) line.textContent = say;
    const waited = Date.now() - since0;
    const quiet = found.size > 0 && Date.now() - lastGrow > 1500 && direct === 'done';
    const enough = names >= cfg.program * 3 || (quiet && names >= cfg.program) || (quiet && waited > 4000) || waited > 8000;
    if (!enough) return;
    if (!found.size) { trouble = 'none'; renderProgram(true); return; }
    tally = `${found.size} Videos angeschaut: ${n.seen} schon gesehen, ${n.short} zu kurz oder zu lang, ${n.live} live, ${n.fresh} zu frisch.`;
    making = true;
    makeProgram(pool).catch(() => { trouble = 'empty'; }).finally(() => { making = false; renderProgram(true); });
  }
  // Wissen zuerst, dann Kanäle ohne Einordnung, höchstens eine Unterhaltung. Pro Kanal nur das neueste Video.
  async function makeProgram(pool) {
    const old = program();
    for (let i = 0; aiListState === 'load' && i < 6; i++) await new Promise((ok) => setTimeout(ok, 250));
    const last = new Set((old?.items || []).map((v) => norm(v.channel)));
    const rank = (v) => (kindOf(v) === 'fun' ? 8 : kindOf(v) === 'know' ? 0 : 1) + (isRare(v) ? 4 : 0) + (last.has(norm(v.channel)) ? 2 : 0) + (v.dur ? 0 : 3) - 0.9 * taste(v.channel) - 2.4 * like(v);
    const queue = (list, used) => {
      const firsts = [...new Map(list.filter((v) => !used.has(norm(v.channel) || v.id)).sort((a, b) => like(b) - like(a)).reverse().map((v) => [norm(v.channel) || v.id, v])).values()].reverse();
      return firsts.map((v, i) => [v, rank(v), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((x) => x[0]);
    };
    const items = [];
    const take = async (from, max) => {
      const got = [];
      while (from.length && got.length < max) {
        const some = await Promise.all(from.splice(0, max - got.length).map(preview));
        got.push(...some.filter(Boolean));
      }
      items.push(...got);
    };
    const line = queue(pool.filter((v) => !v.lvl), new Set());
    await take(line.filter((v) => kindOf(v) === 'fun'), 1);
    const main = spread(line.filter((v) => kindOf(v) !== 'fun'));
    // Ein Platz bleibt für einen Kanal, den du noch nie bewertet hast
    const slot = cfg.program - items.length - 1;
    if (verdicts().length >= 3 && slot > 0 && !main.slice(0, slot + 1).some(isNew)) { const i = main.findIndex(isNew); if (i > 0) main.splice(slot, 0, ...main.splice(i, 1)); }
    await take(main, cfg.program - items.length);
    // Zu wenig übrig? Dann lieber Älteres aus früheren Programmen oder Frisches als eine leere Seite
    const want = Math.min(3, cfg.program);
    for (const lvl of [2]) {
      if (items.length >= want) break;
      await take(queue(pool.filter((v) => v.lvl === lvl && !items.some((x) => x.id === v.id)), new Set(items.map((x) => norm(x.channel)))), want - items.length);
    }
    if (!items.length) { trouble = 'empty'; return; }
    const printed = [...new Set([...load('printed', []), ...(old?.printed || []), ...items.map((v) => v.id)])].slice(-3000);
    save('printed', printed);
    save('program', { day: programDay(), no: (old?.no || 0) + 1, told: true, items, film: chooseFilm(items)?.id || '', printed: printed.slice(-400) });
    for (const v of items) note('zeigen', v);
    const film = items.find((v) => v.id === program().film);
    if (film) logFilm(film, programDay());
  }
  // Prüft ein Video auf KI und holt die ersten Zeilen seiner Beschreibung. null heißt: kommt nicht ins Programm.
  async function preview(v) {
    const own = load('channels', {})[norm(v.channel)];
    const first = verdict(v);
    if (first.s === 'ai') { logBlocked(v, first.why); return null; }
    let mark = 'open';
    let text = '';
    if (Date.now() > pausedUntil) {
      try {
        const stop = new AbortController();
        const timer = setTimeout(() => stop.abort(), 5000);
        const x = await fetch('/watch?v=' + encodeURIComponent(v.id), { credentials: 'same-origin', signal: stop.signal });
        if (x.status === 429) pausedUntil = Date.now() + 5 * 60e3;
        const page = x.ok ? readPage(await x.text(), v.id) : null;
        clearTimeout(timer);
        if (page) {
          if (!v.dur) { if (page.live || !page.len) return null; v.dur = clockTime(page.len); if (isShort(v) || page.len > LONGEST) return null; }
          const why = own?.human ? '' : judge(page);
          remember(v.id, why);
          if (why && why !== 'maybe') { logBlocked(v, why); return null; }
          mark = why;
          text = teaser(page.about, v.title);
        }
      } catch { /* dann eben ohne Beschreibung */ }
    }
    if (!v.dur) return null; // Länge unbekannt, wahrscheinlich ein Livestream
    return { id: v.id, title: v.title, channel: v.channel, handle: v.handle, dur: v.dur, text, mark: own?.human ? '' : mark };
  }
  // Ein Programm aus Version 3.0 bekommt seine fehlenden Beschreibungen nachgereicht
  let telling = false;
  async function tellMore() {
    if (telling) return;
    telling = true;
    const e = program();
    const more = await Promise.all(e.items.map((v) => (v.text ? null : preview(v))));
    e.items.forEach((v, i) => { if (more[i]?.text) v.text = more[i].text; });
    save('program', { ...e, told: true });
    telling = false;
    renderProgram(true);
  }
  // Nur Sätze zum Inhalt, keine Links, Rabatte und Aufrufe zum Abonnieren
  function teaser(about, title) {
    const bad = /https?:|www\.|@\w|abonnier|subscribe|patreon|instagram|tiktok|rabatt|discount|sponsor|werbung|anzeige|affiliate|gutschein|\bcode\b|newsletter|kostenlos|free trial|merch|kapitel|chapters|^\W*\d{1,2}:\d\d|^#/i;
// Satz für Satz, denn oft stehen Inhalt und Link in derselben Zeile
    const good = (about || '').split(/\n+|(?<=[.!?…])\s+(?=\S)/).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x.length > 25 && !bad.test(x) && norm(x) !== norm(title));
    const t = calm(good.join(' ')).replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').replace(/\s+/g, ' ').trim();
    return t.length <= 170 ? t : t.slice(0, 170).replace(/\s+\S*$/, '') + ' …';
  }
  // ───────────── Filmbuch: welcher Hauptfilm lief, und wie fandest du ihn? ─────────────
  // Bewertet wird nur, was du aufgemacht hast. Gute Kanäle stellen öfter den Hauptfilm, schwache seltener.
  const RATES = [[2, 'Stark'], [1, 'Ganz okay'], [0, 'Nicht meins']];
  const films = () => load('films', []);
  const filmEntry = (id) => films().find((f) => f.id === id);
  function noteFilm(id, patch) { save('films', films().map((f) => (f.id === id ? { ...f, ...patch } : f))); }
  function logFilm(v, day) {
    if (!filmEntry(v.id)) save('films', [...films(), { id: v.id, title: v.title, channel: v.channel, dur: v.dur, day }].slice(-400));
  }
  // Zwischen -1 und 1. Eine einzelne Bewertung zählt nur halb, erst mehrere ergeben ein klares Bild.
  function taste(channel) {
    const mine = films().filter((f) => norm(f.channel) === norm(channel) && f.rate !== undefined);
    return mine.reduce((a, f) => a + f.rate - 1, 0) / (mine.length + 1);
  }
  function chooseFilm(items) {
    const rest = items.filter((v) => kindOf(v) !== 'fun');
    if (rest.length < 2) return null;
    const top = Math.max(...rest.map((v) => seconds(v.dur)));
    const points = (v) => seconds(v.dur) / top + 1.6 * taste(v.channel) + 0.8 * like(v);
    return rest.reduce((a, v) => (points(v) > points(a) ? v : a));
  }
  function filmOf(e) {
    let film = e.items.find((v) => v.id === e.film);
    if (!film && e.film === undefined) {
      film = chooseFilm(e.items);
      save('program', { ...e, film: film?.id || '' });
      if (film) logFilm(film, e.day);
    }
    return film || null;
  }
  function rateRow(id, question, after) {
    const now = filmEntry(id)?.rate;
    const row = el('div', { className: 'sog-rate', role: 'group', 'aria-label': question || 'Bewertung' }, ...(question ? [el('p', {}, question)] : []));
    const b = RATES.map(([n, label]) => el('button', { type: 'button', 'aria-pressed': String(now === n), onclick: () => {
      noteFilm(id, { rate: n });
      rate(filmEntry(id), n - 1);
      b.forEach((x, i) => x.setAttribute('aria-pressed', String(RATES[i][0] === n)));
      after?.();
    } }, label));
    row.append(el('div', {}, ...b));
    return row;
  }
  function filmBook() {
    const all = films().slice().reverse().sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
    const by = new Map();
    for (const f of all) { const k = norm(f.channel); by.set(k, [...(by.get(k) || []), f]); }
    const word = (t) => (t >= 0.3 ? 'Öfter Hauptfilm' : t <= -0.3 ? 'Seltener Hauptfilm' : 'Noch offen');
    const channels = [...by.values()].map((l) => ({ name: l[0].channel, n: l.length, good: l.filter((f) => f.rate === 2).length, rated: l.filter((f) => f.rate !== undefined).length, t: taste(l[0].channel) }))
      .filter((c) => c.rated).sort((a, b) => b.t - a.t || b.n - a.n);
    const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' });
    let shown = 14;
    const box = el('div');
    const paint = () => {
      box.replaceChildren(...all.slice(0, shown).map((f) => el('div', { className: 'sog-reel' }, art(f.id, 150, 200), el('div', {}, el('b', {}, f.title),
        el('small', {}, `${day(f.day)}, ${f.channel}${f.opened || f.rate !== undefined ? '' : ', nicht geschaut'}`)), ...(f.opened || f.rate !== undefined ? [rateRow(f.id)] : []))),
      ...(all.length > shown ? [btn('Ältere zeigen', () => { shown += 30; paint(); })] : []));
    };
    paint();
    openLayer(el('h2', {}, 'Dein Filmbuch'),
      el('p', {}, all.length ? 'Alle Hauptfilme und wie du sie fandest. Deine Bewertung entscheidet mit, welcher Kanal abends den Hauptfilm stellt.' : 'Noch leer. Ab dem ersten Hauptfilm steht hier, was lief und wie du es fandest.'),
      ...(channels.length ? [el('h3', {}, 'Deine Kanäle'), ...channels.map((c) => el('div', { className: 'sog-taste' }, c.name, el('span', {}, `${c.good} von ${c.rated} stark. ${word(c.t)}`)))] : []),
      ...(all.length ? [el('h3', {}, 'Was lief'), box, el('h3', {}, '')] : []),
      btn('Fertig', () => { closeLayer(); if (pageName() === 'subs') renderProgram(true); }, true));
  }
  function filmPoster(v, seen) {
    const done = seen.has(v.id);
    const ink = INKS[seedOf(v.id) % INKS.length];
    const pane = el('span', { className: 'sog-art' }, art(v.id));
    // Abends legt sich ein ruhiges Standbild in der Plakatfarbe darüber
    if (!done && document.documentElement.dataset.sogNight === '1') {
      const n = [...v.id].reduce((x, c) => x + c.charCodeAt(0), 0) % 3 + 1;
      const pic = el('img', { className: 'sog-pic', alt: '', src: `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/hq${n}.jpg` });
      pic.addEventListener('error', () => pic.remove());
      pane.append(pic);
    }
    const a = el('a', { className: 'sog-poster', href: '/watch?v=' + encodeURIComponent(v.id), 'data-long': v.title.length > 70 ? '2' : v.title.length > 38 ? '1' : '0' }, pane,
      el('span', { className: 'sog-copy' }, el('span', { className: 'sog-t', lang: 'de' }, v.title), el('span', { className: 'sog-c' }, v.channel), el('span', { className: 'sog-len' }, spoken(v.dur)),
        ...(v.text ? [el('span', { className: 'sog-x' }, v.text)] : []), ...(v.mark ? [el('span', { className: 'sog-m' }, v.mark === 'maybe' ? 'KI-Verdacht' : 'Nicht auf KI geprüft')] : [])));
    ['--p1', '--p2', '--p3'].forEach((k, i) => a.style.setProperty(k, ink[i]));
    return a;
  }
  function showing(v, place, seen) {
    const done = seen.has(v.id);
    const big = /^(\d+) (Minuten?|Sekunden?)$/.exec(spoken(v.dur));
    const a = place === 'film' ? filmPoster(v, seen) : el('a', { href: '/watch?v=' + encodeURIComponent(v.id) },
      el('span', { className: 'sog-len' }, ...(big ? [el('b', {}, big[1]), ' ' + big[2]] : [spoken(v.dur)])), el('span', { className: 'sog-t' }, v.title), el('span', { className: 'sog-c' }, v.channel),
      ...(v.text ? [el('span', { className: 'sog-x' }, v.text)] : []),
      ...(v.mark ? [el('span', { className: 'sog-m' }, v.mark === 'maybe' ? 'KI-Verdacht' : 'Nicht auf KI geprüft')] : []));
    a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open(v); });
    const on = onList(v.id);
    const card = el('div', { className: 'sog-show', 'data-mood': String(rated(v.id)), 'data-place': place, 'data-done': String(done) }, a, ...(place === 'film' && (done || filmEntry(v.id)?.opened) ? [rateRow(v.id, 'Wie war der Hauptfilm?')] : []),
      el('div', { className: 'sog-foot' }, el('span', {}, done ? '✓ Gesehen' : ''), ...(place === 'film' ? [] : [thumbs(v, false, (r) => { card.dataset.mood = String(r); })]), shareButton(v.title, 'https://youtu.be/' + v.id), ...(done ? [] : [saveButton(v, () => toggleList(v))])),
      ...(place === 'film' ? [el('button', { type: 'button', className: 'sog-link', onclick: filmBook }, 'Filmbuch ansehen')] : []));
    return card;
  }
  function programView() {
    const e = program();
    const date = (t) => new Date(t + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
    const again = btn('Nochmal versuchen', () => location.reload(), true);
    const raw = btn('YouTubes eigene Seite zeigen', () => { showOriginal = true; sweep(); });
    if (!isCurrent(e)) {
      if (trouble === 'none') return [el('h1', {}, 'Keine Abos zu sehen'), el('p', {}, 'Vielleicht bist du bei YouTube gerade nicht angemeldet.'), again, raw];
      if (trouble === 'empty') return [el('h1', {}, 'Heute läuft nichts Neues'), el('p', {}, 'Alles schon gesehen, zu kurz oder live. Auch mal schön.'), el('p', {}, tally), btn('YouTube schließen', leave, true), btn('Nochmal versuchen', () => location.reload())];
      return [el('h1', {}, 'Heute im Programm'), el('p', {}, 'Das Programm wird gerade zusammengestellt.'), el('p', { 'data-sog-count': '', 'aria-live': 'polite' }, 'Das dauert ein paar Sekunden.')];
    }
    const seen = new Set(load('seen', []));
    const banned = load('channels', {});
    const items = e.items.filter((v) => !banned[norm(v.channel)]?.ai);
    const long = (a, b) => seconds(b.dur) - seconds(a.dur);
    const late = items.filter((v) => kindOf(v) === 'fun').sort(long);
    const rest = items.filter((v) => kindOf(v) !== 'fun').sort(long);
    const pickd = filmOf(e);
    const film = pickd && rest.length > 1 ? rest.find((v) => v.id === pickd.id) || rest[0] : null;
    const day = rest.filter((v) => v !== film);
    const part = (name, vs, place) => (vs.length ? [el('div', { className: 'sog-part' }, el('h2', {}, name), ...vs.map((v) => showing(v, place, seen)))] : []);
    const done = items.filter((v) => seen.has(v.id)).length;
    const all = done === items.length;
    const open0 = items.filter((v) => !seen.has(v.id)).reduce((a, v) => a + seconds(v.dur), 0);
    return [
      el('div', { className: 'sog-mast' }, el('h1', {}, 'Heute im Programm'), el('div', {}, el('span', {}, date(e.day)), el('span', {}, `Nr. ${e.no}`))),
      ...part('Am Tag', day, 'day'), ...part('Der Hauptfilm am Abend', film ? [film] : [], 'film'), ...part('Spätprogramm', late, 'late'),
      el('div', { className: 'sog-end' }, ...(all ? [nightArt()] : []), el('strong', {}, all ? 'Sendeschluss.' : 'Ende des Programms.'),
        el('p', {}, `${all ? 'Du hast alles gesehen.' : `${done} von ${items.length} gesehen. Alles zusammen wären noch ${mins(open0)}`} Das nächste Programm kommt morgen früh um ${PROGRAM_HOUR} Uhr.`),
        btn('YouTube schließen', leave, true), btn('Abos aufräumen', () => go('/feed/channels')))];
  }
  function renderProgram(force) {
    if (pageName() !== 'subs') return;
    if (isNight() && !stamm().on) { nightRoom('program'); return; }
    if (room?.isConnected && room.dataset.view === 'program' && !force) return;
    const top = room?.dataset.view === 'program' ? room.scrollTop : 0;
    const next = el('main', { className: 'sog-ui sog-room', 'data-view': 'program' }, el('div', { className: 'sog-box' }, ...programView()));
    room?.remove();
    room = isCurrent(program()) ? enter(next, 'subs') : next;
    document.documentElement.append(room);
    room.scrollTop = top;
  }

  // ───────────── Kanalseite: ein ruhiges Porträt statt YouTubes Schaufenster ─────────────
  // Banner und Profilbild ja, Vorschaubilder nein. Die Videos kommen als Karten wie überall in der App.
  const CHANNEL_RE = /^\/(@[^/]+|channel\/UC[\w-]{22}|c\/[^/]+|user\/[^/]+)(?:\/(?:featured|videos))?\/?$/;
  const chBase = () => '/' + (CHANNEL_RE.exec(location.pathname)?.[1] || '');
  const chMemo = new Map();
  function dataOfHtml(html) {
    for (const part of html.split(/<script[^>]*>/).slice(1)) {
      const t = part.split('</script>')[0];
      if (t.indexOf('ytInitialData') < 0) continue;
      const m = /ytInitialData\s*(?:"\])?\s*=\s*(?:'((?:[^'\\]|\\.)*)'|(\{[^]*\}))\s*(?:;|$)/.exec(t);
      if (!m) continue;
      try { return JSON.parse(m[2] || m[1].replace(/\\(?:x([0-9a-f]{2})|u([0-9a-f]{4})|([^]))/gi, (_, h, u, c) => (h || u ? String.fromCharCode(parseInt(h || u, 16)) : { n: '\n', r: '\r', t: '\t' }[c] || c))); } catch { /* weiter */ }
    }
    return null;
  }
  const unhtml = (t) => (t || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const metaOf = (html, prop) => unhtml(new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`).exec(html)?.[1] || '');
  // Das größte Bild aus einer Liste von Größen
  const biggest = (list) => (Array.isArray(list) ? [...list].sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || '' : '');
  function findIn(o, test, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 40) return null;
    if (test(o)) return o;
    for (const v of Object.values(o)) { const r = findIn(v, test, depth + 1); if (r) return r; }
    return null;
  }
  async function loadChannel(base) {
    const memo = { state: 'load', info: null, vids: [], next: '' };
    chMemo.set(base, memo);
    try {
      const html = await (await fetch(base + '/videos', { credentials: 'include' })).text();
      const data = dataOfHtml(html);
      const name = calm(metaOf(html, 'og:title').replace(/\s*-\s*YouTube\s*$/, '')).trim();
      const bannerBox = findIn(data, (x) => x.imageBannerViewModel || x.mobileBanner || x.banner?.thumbnails);
      const banner = biggest(bannerBox?.imageBannerViewModel?.image?.sources || bannerBox?.mobileBanner?.thumbnails || bannerBox?.banner?.thumbnails);
      const text = html.replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\u0026/g, '&');
      memo.info = {
        name, handle: /^\/@/.test(base) ? decode(base.slice(1)) : (/"canonicalBaseUrl":"\/(@[^"]+)"/.exec(text)?.[1] || ''),
        avatar: metaOf(html, 'og:image').replace(/=s\d+[^"]*$/, '=s240-c-k-c0x00ffffff-no-rj'),
        banner: banner ? banner.replace(/^\/\//, 'https://') : '',
        // Impressum, Mailadressen und Links gehören nicht ins Porträt
        about: calm(metaOf(html, 'og:description')).split(/\s(?=Impressum|Kontakt|Business|Geschäftlich|Anfragen|E-?Mail|Instagram|Mail:|https?:|www\.)/i)[0].trim(),
        subs: /(\d[\d.,]*\s*(?:Mio\.|Tsd\.)?\s*Abonnenten)/.exec(text)?.[1] || '',
        count: [...text.matchAll(/(?<![\d.,])(\d[\d.]*)\s*Videos\b/g)].map((x) => x[1]).sort((x, y) => Number(y.replace(/\./g, '')) - Number(x.replace(/\./g, '')))[0]?.replace(/^(.*)$/, '$1 Videos') || '',
      };
      const { vids, next } = mine(data);
      memo.vids = vids.map(({ path, ...v }) => ({ ...v, title: calm(v.title).trim(), channel: v.channel || name }));
      memo.next = next;
      memo.state = data ? 'ok' : 'error';
    } catch { memo.state = 'error'; }
    renderChannel(true);
  }
  async function moreChannel(memo) {
    if (!memo.next || memo.busy) return;
    memo.busy = true;
    renderChannel(true);
    try {
      const { vids, next } = mine(await innertube('browse', { continuation: memo.next }, 8000));
      const have = new Set(memo.vids.map((v) => v.id));
      memo.vids.push(...vids.filter((v) => !have.has(v.id)).map(({ path, ...v }) => ({ ...v, title: calm(v.title).trim(), channel: v.channel || memo.info?.name || '' })));
      memo.next = next;
    } catch { memo.next = ''; }
    memo.busy = false;
    renderChannel(true);
  }
  // Wie viel Zeit du hier in den letzten vier Wochen verbracht hast, aus der eigenen Statistik
  function chTime(name) {
    const c = load('stats', { ch: {} }).ch[norm(name)];
    if (!c) return 0;
    const from = weekKey(3);
    return Object.entries(c.weeks || {}).filter(([w]) => w >= from).reduce((a, [, s]) => a + s, 0);
  }
  let chShown = 12;
  let chWas = '';
  function renderChannel(force) {
    if (pageName() !== 'channel') { if (room?.dataset.view === 'channel') { room.remove(); room = null; } return; }
    if (isNight() && !stamm().on) { nightRoom('channel'); return; }
    const base = chBase();
    if (chWas !== base) { chWas = base; chShown = 12; }
    const memo = chMemo.get(base);
    if (!memo) { loadChannel(base); }
    const m = chMemo.get(base);
    const seen = new Set(load('seen', []));
    const vids = m.vids.filter((v) => !v.live && verdict(v).s !== 'ai');
    const state = JSON.stringify([base, m.state, vids.length, chShown, m.busy, !!m.next, vids.slice(0, chShown).map((v) => [onList(v.id), seen.has(v.id)])]);
    if (!force && room?.isConnected && room.dataset.state === state) return;
    const i = m.info;
    const kids = [];
    if (m.state === 'load') kids.push(el('div', { className: 'sog-chead' }, el('div', { className: 'sog-cbanner sog-cwait' }), el('h1', {}, 'Kanal'), el('p', {}, 'Wird geladen.')));
    else if (m.state === 'error' || !i) kids.push(el('h1', {}, 'Kanal'), el('p', {}, 'Der Kanal ließ sich gerade nicht laden.'), btn('Nochmal versuchen', () => { chMemo.delete(base); renderChannel(true); }, true));
    else {
      const avatar = i.avatar ? el('img', { className: 'sog-cavatar', alt: '', src: i.avatar }) : el('span', { className: 'sog-cavatar' });
      if (i.avatar) avatar.addEventListener('error', () => avatar.replaceWith(el('span', { className: 'sog-cavatar' }, (i.name || '?').slice(0, 1))));
      const banner = el('div', { className: 'sog-cbanner' });
      if (i.banner) banner.style.backgroundImage = `url("${i.banner}")`;
      else banner.append(art(i.name || base, 800, 260));
      const about = el('p', { className: 'sog-cabout', 'data-open': 'false' }, i.about);
      about.addEventListener('click', () => about.setAttribute('data-open', String(about.dataset.open !== 'true')));
      const time = chTime(i.name);
      kids.push(el('div', { className: 'sog-chead' }, banner, avatar,
        el('h1', {}, i.name || 'Kanal'),
        el('p', { className: 'sog-cmeta' }, [i.handle, i.subs, i.count].filter(Boolean).join(' · ')),
        ...(i.about ? [about] : []),
        ...(time >= 60 ? [el('p', { className: 'sog-cmine' }, `Deine Zeit hier in den letzten vier Wochen: ${mins(time)}`)] : [])));
      kids.push(el('h3', {}, 'Neueste Videos'));
      if (!vids.length) kids.push(el('p', {}, 'Hier gibt es gerade keine Videos zu sehen.'));
      for (const v of vids.slice(0, chShown)) {
        const card = makeCard(v);
        if (seen.has(v.id)) card.setAttribute('data-seen', 'true');
        kids.push(card);
      }
      if (vids.length > chShown || m.next) kids.push(btn(m.busy ? 'Lädt …' : 'Mehr Videos', () => { if (vids.length > chShown) { chShown += 12; renderChannel(true); } else moreChannel(m); }));
      const row = (href, title, info) => el('a', { href }, el('span', {}, title), ...(info ? [el('small', {}, info)] : []));
      kids.push(el('h3', {}, 'Mehr vom Kanal'), el('div', { className: 'sog-reg' }, row(base + '/playlists', 'Playlists'), row(base + '/search', 'Im Kanal suchen')),
        btn('YouTubes eigene Seite zeigen', () => { showOriginal = true; sweep(); }));
    }
    const next = el('main', { className: 'sog-ui sog-room', 'data-view': 'channel', 'data-state': state }, el('div', { className: 'sog-box' }, ...kids));
    const top = room?.isConnected && room.dataset.view === 'channel' ? room.scrollTop : 0;
    room?.remove();
    room = enter(next, 'channel ' + base);
    document.documentElement.append(room);
    room.scrollTop = top;
  }

  // ───────────── Mein Regal: Verlauf und Playlists als eigene Seite ─────────────
  let shelfSince = 0;
  function renderShelf() {
    if (pageName() !== 'shelf') { shelfSince = 0; return; }
    if (isNight() && !stamm().on) { nightRoom('shelf'); return; }
    shelfSince = shelfSince || Date.now();
    const videos = new Map();
    const lists = new Map();
    for (const item of document.querySelectorAll(ITEMS)) {
      if (item.parentElement?.closest(ITEMS) || item.querySelector('a[href*="/shorts/"], a[href*="list=RD"]')) continue;
      const p = readPlaylist(item);
      if (p) { if (!lists.has(p.list)) lists.set(p.list, p); continue; }
      const v = readItem(item);
      if (v?.title && !videos.has(v.id)) videos.set(v.id, v);
    }
    // Playlists, die in einem unbekannten Element stecken
    for (const a of document.querySelectorAll('a[href*="/playlist?list="]')) {
      const list = listId(a);
      const title = a.textContent.replace(/\s+/g, ' ').trim();
      if (list && title && !a.closest(ITEMS) && !a.closest('.sog-ui') && !lists.has(list) && !/^RD/.test(list) && !/^(alle ansehen|view all|see all)$/i.test(title)) {
        lists.set(list, { list, title: calm(title).trim(), info: '' });
      }
    }
    if (!lists.has('WL')) lists.set('WL', { list: 'WL', title: 'Später ansehen', info: '' });
    const recent = [...videos.values()].filter((v) => verdict(v).s !== 'ai').slice(0, 3);
    const found = videos.size + lists.size > 1;
    const waiting = !found && Date.now() - shelfSince < 5000;
    const state = JSON.stringify([recent, [...lists.values()], waiting, recent.map((v) => [kindOf(v), onList(v.id)])]);
    if (room?.isConnected && room.dataset.state === state) return;
    const row = (href, title, info) => el('a', { href }, el('span', {}, title), ...(info ? [el('small', {}, info)] : []));
    const next = el('main', { className: 'sog-ui sog-room', 'data-view': 'shelf', 'data-state': state }, el('div', { className: 'sog-box' },
      el('h1', {}, 'Mein Regal'),
      ...(waiting ? [el('p', {}, 'Wird geladen.')] : [
        el('h3', {}, 'Zuletzt gesehen'),
        ...recent.map((v) => makeCard(v)),
        el('div', { className: 'sog-reg' }, row('/feed/history', 'Ganzer Verlauf')),
        el('h3', {}, 'Playlists'),
        el('div', { className: 'sog-reg' }, ...[...lists.values()].map((p) => row(listUrl(p), p.title, p.info)), row('/feed/playlists', 'Alle Playlists')),
        el('h3', {}, 'Konto'),
        el('div', { className: 'sog-reg' }, row('/feed/channels', 'Abos aufräumen')),
        btn('Mein Rückblick', review),
        btn('YouTubes eigene Seite zeigen', () => { showOriginal = true; sweep(); })])));
    const top = room?.isConnected && room.dataset.view === 'shelf' ? room.scrollTop : 0;
    room?.remove();
    room = next;
    document.documentElement.append(room);
    room.scrollTop = top;
  }
  let lastShown = '';
  function enter(node, key) { if (lastShown !== key) node.classList.add('sog-in'); lastShown = key; return node; }
  const show = (view) => () => { roomView = view; renderRoom(true); };

  // ───────────── Deine Merkliste: der Anlaufpunkt, wenn du etwas Gutes sehen willst ─────────────
  const listTime = (a) => a.reduce((n, v) => n + (seconds(v.dur) || 0), 0);
  const listState = () => { const a = list(); const t = listTime(a); return !a.length ? 'Noch leer' : `${a.length === 1 ? 'Ein Video' : `${a.length} Videos`}${t ? `, ${mins(t)}` : ''}`; };
  // Was du hier abwählst, bleibt blass stehen, bis du gehst. So ist ein Fehlgriff schnell zurückgenommen.
  let shelfNow = [];
  let shelfFit = 0;
  const FITS = [['Alle', () => true], ['Bis 15 Min.', (x) => x <= 15 * 60], ['Bis 45 Min.', (x) => x <= 45 * 60], ['Länger', (x) => x > 45 * 60]];
  function openShelf() { shelfNow = [...list()].reverse(); shelfFit = 0; show('list')(); }
  function listView() {
    const n = list().length;
    const fit = shelfNow.filter((v) => !shelfFit || (seconds(v.dur) && FITS[shelfFit][1](seconds(v.dur))));
    const row = (v) => {
      const weeks = v.at ? Math.floor((Date.now() - v.at) / 6048e5) : 0;
      const a = el('a', { href: '/watch?v=' + encodeURIComponent(v.id) }, art(v.id, 208, 260), el('span', {}, el('b', { lang: 'de' }, v.title), el('span', {}, v.channel), el('small', {}, [spoken(v.dur), weeks >= 3 ? `liegt seit ${weeks} Wochen hier` : ''].filter(Boolean).join(', '))));
      a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); open(v, true); });
      return el('div', { className: 'sog-keep', 'data-gone': String(!onList(v.id)) }, a, saveButton(v, () => toggleList(v)));
    };
    return [
      el('h1', {}, 'Deine Merkliste'),
      el('div', { className: 'sog-strokes', role: 'img', 'aria-label': `${n} von ${LIST_MAX} Plätzen belegt` }, ...Array.from({ length: LIST_MAX }, (_, i) => el('i', i < n ? { 'data-on': '' } : {}))),
      el('p', { className: 'sog-count' }, n ? `${n} von ${LIST_MAX} Plätzen belegt` : 'Alle Plätze sind frei'),
      ...(shelfNow.length > 3 ? [el('div', { className: 'sog-fits', role: 'group', 'aria-label': 'Wie viel Zeit hast du?' }, ...FITS.map(([t], i) => el('button', { type: 'button', 'aria-pressed': String(i === shelfFit), onclick: () => { shelfFit = i; renderRoom(true); } }, t)))] : []),
      ...(shelfNow.length ? (fit.length ? fit.map(row) : [el('p', {}, 'In dieser Länge liegt gerade nichts hier.')])
        : [el('p', {}, 'Hier sammelst du Videos, die du wirklich sehen willst. Tipp in der Suche oder im Programm auf das Lesezeichen, dann liegen sie hier.')]),
      ...(shelfNow.length ? [el('p', { className: 'sog-count' }, 'Was du gesehen hast, verschwindet von selbst.')] : []),
      btn('Zurück zum Eingang', show('door'))];
  }

  // ───────────── Neue Fassungen ─────────────
  // Tampermonkey sieht selbst regelmäßig nach. Hier steht es früher, und ein Tipp öffnet die Installation.
  const VERSION = '6.11';
  const SOURCE = 'https://raw.githubusercontent.com/Julian1612/lighthouse/main/youtube';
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
  const PAGES = 'https://julian1612.github.io/lighthouse/youtube';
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

  // ───────────── Stammsender: ein Lieblingskanal ganz oben, große Bilder, festes Zeitkonto ─────────────
  // Gedacht für Menschen, die einfach ihren Kanal schauen wollen (zum Beispiel Opa). Einschalten unter dem Zahnrad.
  // Alles einstellbar: welche Sender (der erste ist der Hauptsender), wie lange am Tag, ob ältere Folgen erscheinen
  const STAMM0 = { on: false, channels: [], limit: 120, older: true, ids: {} };
  const stamm = () => {
    const x = { ...STAMM0, ...load('stamm', {}) };
    if (!Array.isArray(x.channels)) x.channels = [];
    if (x.handle && !x.channels.length) x.channels = [x.handle]; // frühere Fassung: ein Sender
    return x;
  };
  const setStamm = (x) => save('stamm', { ...stamm(), ...x });
  const stammLeft = () => { const s = stamm(); const t = today(); return s.limit ? Math.max(0, s.limit * 60 - t.watch - t.browse) : Infinity; };
  const chKey = (h) => h.trim().toLowerCase();
  let stammFeeds = null; // { [kanal]: { name, items } | { error } }
  let stammLoading = false;
  async function feedOf(handle) {
    const cache = load('stammFeed', {}) || {};
    const c = cache[chKey(handle)];
    if (c && Date.now() - c.at < 3600e3) return c;
    const s = stamm();
    let id = s.ids?.[chKey(handle)] || '';
    if (!id) {
      const h = handle.trim();
      id = /(UC[\w-]{22})/.exec(h)?.[1] || '';
      if (!id) {
        const path = /^https?:/.test(h) ? new URL(h).pathname : h.startsWith('/') ? h : '/' + (h.startsWith('@') ? h : '@' + h);
        const html = await viaTool('https://www.youtube.com' + path);
        id = /"externalId":"(UC[\w-]{22})"/.exec(html)?.[1] || /channel_id=(UC[\w-]{22})/.exec(html)?.[1] || '';
      }
      if (!id) throw new Error('Kanal nicht gefunden');
      setStamm({ ids: { ...stamm().ids, [chKey(handle)]: id } });
    }
    // YouTube erlaubt hier keinen DOMParser (Trusted Types), darum per Muster gelesen
    const xml = await viaTool('https://www.youtube.com/feeds/videos.xml?channel_id=' + id);
    const unxml = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    const tag = (t, name) => unxml(new RegExp(`<${name}>([^]*?)</${name}>`).exec(t)?.[1] || '');
    const name = tag(xml.split('<entry>')[0], 'title').replace(/\s*[-–]\s*offizieller Kanal\s*$/i, '').trim();
    const items = xml.split('<entry>').slice(1).map((e) => {
      const href = /<link rel="alternate" href="([^"]+)"/.exec(e)?.[1] || '';
      return { id: tag(e, 'yt:videoId'), short: href.includes('/shorts/'), title: calm(tag(e, 'title')), at: Date.parse(tag(e, 'published')) || 0 };
    }).filter((v) => v.id && !v.short);
    const feed = { at: Date.now(), name, items };
    save('stammFeed', { ...(load('stammFeed', {}) || {}), [chKey(handle)]: feed });
    return feed;
  }
  async function stammLoad() {
    const out = {};
    await Promise.all(stamm().channels.map(async (h) => { try { out[chKey(h)] = await feedOf(h); } catch (e) { out[chKey(h)] = { error: e.message || 'Fehler', items: [] }; } }));
    return out;
  }
  const playMark = () => { const ns = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(ns, 'path'); p.setAttribute('d', 'M8 5.5v13l10.5-6.5Z'); s.append(p); return s; };
  function ago(at) {
    const d = Math.floor((Date.now() - at) / 864e5);
    if (!at) return '';
    if (d < 1) return 'heute';
    if (d < 2) return 'gestern';
    if (d < 14) return `vor ${d} Tagen`;
    if (d < 60) return `vor ${Math.round(d / 7)} Wochen`;
    return `vor ${Math.round(d / 30)} Monaten`;
  }
  function stammView() {
    const s = stamm();
    const h = new Date().getHours();
    const head = [el('p', { className: 'sog-stamm-date' }, new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })),
      el('h1', {}, h < 11 ? 'Guten Morgen!' : h < 18 ? 'Guten Tag!' : 'Guten Abend!')];
    if (!s.channels.length) return [...head, el('p', {}, 'Noch ist kein Sender gewählt. Unter dem Zahnrad suchst du dir einen oder mehrere aus, zum Beispiel aus deinen Abos.'), btn('Sender wählen', settings, true)];
    if (!stammFeeds) {
      if (!stammLoading) {
        stammLoading = true;
        stammLoad().then((x) => { stammFeeds = x; }).finally(() => { stammLoading = false; if (pageName() === 'home') renderRoom(true); });
      }
      return [...head, el('p', { className: 'sog-stamm-left' }, 'Die Sendungen werden geholt …')];
    }
    const seen = new Set(load('seen', []));
    const left = stammLeft();
    const pic = (id, big) => el('img', { className: 'sog-pic', src: `https://i.ytimg.com/vi/${id}/${big ? 'hqdefault' : 'mqdefault'}.jpg`, alt: '', loading: big ? 'eager' : 'lazy' });
    const open = (v) => () => go('/watch?v=' + v.id);
    const tile = (v, label) => el('button', { type: 'button', className: 'sog-stamm-tile', onclick: open(v) },
      el('span', { className: 'sog-stamm-shot' }, pic(v.id)),
      el('span', { className: 'sog-stamm-text' }, el('strong', {}, v.title), el('small', {}, [label, ago(v.at), seen.has(v.id) ? 'gesehen' : ''].filter(Boolean).join(' · '))));
    const out = [...head, el('p', { className: 'sog-stamm-left' }, left === Infinity ? `Heute ${mins(today().watch + today().browse)} geschaut` : left > 0 ? `Noch ${mins(left)} für heute` : 'Für heute ist die Zeit um')];
    const [mainH, ...more] = s.channels;
    const main = stammFeeds[chKey(mainH)];
    if (!main || main.error || !main.items.length) {
      out.push(el('p', {}, `„${mainH}“ ließ sich gerade nicht laden${main?.error ? ` (${main.error})` : ''}. Unter dem Zahnrad kannst du den Sender prüfen.`),
        btn('Nochmal versuchen', () => { stammFeeds = null; save('stammFeed', {}); renderRoom(true); }, true));
    } else {
      const [first, ...rest] = main.items;
      const shot = el('span', { className: 'sog-stamm-shot' }, pic(first.id, true), el('span', { className: 'sog-stamm-play' }, playMark()));
      if (Date.now() - first.at < 7 * 864e5 && !seen.has(first.id)) shot.append(el('span', { className: 'sog-stamm-new' }, 'Neu'));
      out.push(el('button', { type: 'button', className: 'sog-stamm-big', onclick: open(first) }, shot,
        el('span', { className: 'sog-stamm-text' }, el('small', {}, [main.name, ago(first.at)].filter(Boolean).join(' · ')), el('strong', {}, first.title))));
      if (s.older && rest.length) out.push(el('h2', { className: 'sog-stamm-h' }, 'Ältere Folgen'), el('div', { className: 'sog-stamm-grid' }, ...rest.map((v) => tile(v))));
    }
    // Weitere Sender: je die zwei neuesten Folgen
    const others = more.map((h) => [h, stammFeeds[chKey(h)]]).filter(([, x]) => x && !x.error && x.items.length);
    if (others.length) out.push(el('h2', { className: 'sog-stamm-h' }, 'Weitere Sender'),
      el('div', { className: 'sog-stamm-grid' }, ...others.flatMap(([, x]) => x.items.slice(0, 2).map((v) => tile(v, x.name)))));
    return out;
  }
  // Im Stammsender: ruhigere, kontrastreichere Oberfläche, kein schwächer werdendes Licht
  const applyStamm = () => { const r = document.documentElement; if (r) r.toggleAttribute('data-sog-stamm', stamm().on); updateLight(); };
  // Ist das Zeitkonto leer, kommt ein freundlicher Schluss statt YouTube
  function stammStop() {
    stopVideo();
    const name = stammFeeds?.[chKey(stamm().channels[0] || '')]?.name;
    openLayer(el('h2', {}, 'Für heute ist Schluss'),
      el('p', {}, `Du hast heute ${mins(stamm().limit * 60)} geschaut. Morgen gibt es wieder Neues${name ? ` von ${name}` : ''}.`),
      btn('Einstellungen', settings));
  }
  // Im Stammsender soll das Video gleich groß sein (vor allem auf dem iPad): ein Tipp, und es füllt den ganzen Bildschirm
  function fullIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    for (const d of ['M4 9V4h5', 'M15 4h5v5', 'M20 15v5h-5', 'M9 20H4v-5']) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p); }
    return s;
  }
  function bigScreen() {
    const v = mainVideo();
    if (!v) return;
    const box = document.getElementById('movie_player');
    const native = () => { try { v.webkitEnterFullscreen?.(); } catch { /* egal */ } };
    try {
      // iPad: der ganze Player mit YouTubes Knöpfen; iPhone kann das nur mit dem Video selbst
      if (box?.requestFullscreen) box.requestFullscreen().catch(native);
      else if (box?.webkitRequestFullscreen) box.webkitRequestFullscreen();
      else native();
    } catch { native(); }
    if (v.paused) v.play().catch(() => { /* Safari will manchmal einen zweiten Tipp */ });
  }
  let fullBtn = null;
  function mountFull() {
    if (!fullBtn) fullBtn = el('button', { type: 'button', className: 'sog-ui sog-full', 'aria-label': 'Vollbild', onclick: bigScreen }, fullIcon(), el('span', {}, 'Vollbild'));
    if (!fullBtn.isConnected) document.documentElement.append(fullBtn);
  }
  // Stammsender auf der Videoseite: von selbst abspielen, Werbung überspringen, am Ende zurück zur Senderübersicht
  const STAMM_BACK_MS = 6000; // so lange steht „Fertig“, dann geht es von selbst zurück
  const SKIP_BUTTONS = '.ytp-skip-ad-button,.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-ad-skip-button-slot button,button[id^="skip-button"]';
  let autoFor = '';
  let adMuted = false;
  let playBtn = null;
  function showPlay(on) {
    if (!playBtn) playBtn = el('button', { type: 'button', className: 'sog-ui sog-playnow', onclick: () => { showPlay(false); bigScreen(); } }, playMark(), el('span', {}, 'Abspielen'));
    if (on && !playBtn.isConnected) document.documentElement.append(playBtn);
    if (!on && playBtn.isConnected) playBtn.remove();
  }
  function skipAd(v) {
    for (const b of document.querySelectorAll(SKIP_BUTTONS)) { try { b.click(); } catch { /* egal */ } }
    if (!v.muted) { v.muted = true; adMuted = true; }
    if (isFinite(v.duration) && v.duration > 1 && v.currentTime < v.duration - 0.3) { try { v.currentTime = v.duration - 0.1; } catch { /* egal */ } }
  }
  function theater() {
    if (document.querySelector('ytd-watch-flexy:not([theater])')) document.querySelector('.ytp-size-button')?.click();
  }
  function stammWatch() {
    const v = mainVideo();
    const id = watchId();
    if (!v || !id) return;
    if (isAd(v)) { skipAd(v); return; }
    if (adMuted) { v.muted = false; adMuted = false; }
    if (!v.paused) { showPlay(false); return; }
    if (autoFor === id || v.readyState < 1) return;
    autoFor = id;
    theater();
    v.play().then(() => showPlay(false)).catch(() => showPlay(true));
  }
  function stammEnd() {
    stopVideo();
    showPlay(false);
    const id = watchId();
    openLayer(el('h2', {}, 'Fertig.'), el('p', {}, 'Gleich geht es zurück zur Senderübersicht.'), btn('Zurück zur Senderübersicht', goHome, true));
    setTimeout(() => { if (watchId() === id) goHome(); }, STAMM_BACK_MS);
  }
  const STAMM_CSS = `
  .sog-stamm-date{margin:0 0 2px!important;font-size:18px!important;color:var(--sog-soft)!important}
  .sog-stamm-left{font-size:19px!important;font-weight:600}
  .sog-ui button.sog-stamm-big,.sog-ui button.sog-stamm-tile{display:flex;flex-direction:column;width:100%;padding:0;margin:0;border:0;border-radius:22px;overflow:hidden;background:var(--sog-card);color:var(--sog-ink);text-align:left}
  .sog-ui button.sog-stamm-big{margin:6px 0 14px}
  .sog-stamm-shot{position:relative;display:block;aspect-ratio:16/9;background:var(--sog-line)}
  .sog-stamm-shot img.sog-pic{display:block!important;width:100%;height:100%;object-fit:cover}
  .sog-stamm-play{position:absolute;left:50%;top:50%;width:72px;height:72px;margin:-36px 0 0 -36px;border-radius:50%;background:rgba(255,253,247,.94);display:flex;align-items:center;justify-content:center}
  .sog-stamm-play svg{width:32px;height:32px;fill:#2f2c27}
  .sog-stamm-new{position:absolute;left:12px;top:12px;padding:5px 12px;border-radius:12px;background:var(--sog-card);color:var(--sog-ink);font-size:16px;font-weight:700}
  .sog-stamm-text{display:flex;flex-direction:column;gap:4px;padding:14px 16px 16px}
  .sog-stamm-text small{font-size:16px;color:var(--sog-soft)}
  .sog-stamm-big strong{font-size:23px;line-height:1.25}
  .sog-stamm-h{margin:10px 0 10px!important;font-size:22px!important}
  .sog-stamm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
  .sog-ui button.sog-stamm-tile{border-radius:18px}
  .sog-stamm-tile .sog-stamm-text{padding:10px 12px 14px}
  .sog-stamm-tile strong{font-size:17px;line-height:1.3;font-weight:600;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  .sog-stamm-tile small{font-size:15px}
  /* Für alle, die es groß und deutlich mögen */
  html[data-sog-stamm]{--sog-soft:color-mix(in srgb,var(--sog-ink) 78%,var(--sog-paper))!important}
  html[data-sog-stamm] .sog-room h1{font-size:40px!important;line-height:1.1!important}
  html[data-sog-stamm] .sog-stamm-big strong{font-size:26px}
  html[data-sog-stamm] .sog-stamm-tile strong{font-size:19px;-webkit-line-clamp:4}
  html[data-sog-stamm] .sog-stamm-text small{font-size:17px}
  html[data-sog-stamm] .sog-ui :is(button,a):focus-visible{outline-width:3px}
  html[data-sog-stamm] .sog-bar .sog-clock{font-size:18px!important;font-weight:600}
  /* Stammsender: das Video so groß, wie der Bildschirm es hergibt, ohne Zoomen (iPad hoch und quer, auch iPhone) */
  .sog-ui.sog-full{display:none}
  html[data-sog-stamm][data-sog-page="watch"] .sog-ui.sog-full{display:flex;align-items:center;gap:10px;position:fixed;z-index:2147483000;right:max(16px,env(safe-area-inset-right));bottom:calc(86px + env(safe-area-inset-bottom));
    min-height:60px;padding:0 22px;border:0;border-radius:30px;background:var(--sog-ink);color:var(--sog-paper);font:600 18px system-ui,-apple-system,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.22)}
  .sog-full svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  html[data-sog-stamm][data-sog-page="watch"] ytm-app :is(#player-container-id,.player-container,ytm-player,#player){
    width:100%!important;max-width:none!important;height:min(calc(100dvh - 190px),56.25vw)!important;max-height:none!important;min-height:0!important;padding:0!important;margin:0 auto!important;background:#000!important}
  html[data-sog-stamm][data-sog-page="watch"] ytm-app :is(#movie_player,.html5-video-player,.html5-video-container){width:100%!important;height:100%!important}
  html[data-sog-stamm][data-sog-page="watch"] ytm-app video.html5-main-video{width:100%!important;height:100%!important;left:0!important;top:0!important;object-fit:contain!important}
  html[data-sog-stamm] :is(#movie_player,.html5-video-player):fullscreen{width:100vw!important;height:100vh!important}
  /* Stammsender: oben nichts außer dem Video (kein Mikrofon, keine Glocke, kein Profilbild), rechts keine Werbung, keine Vorschläge */
  html[data-sog-stamm] :is(#masthead-container,ytd-masthead,ytm-mobile-topbar-renderer,.mobile-topbar-header){display:none!important}
  html[data-sog-stamm] ytd-page-manager{margin-top:0!important}
  html[data-sog-stamm] ytm-app{padding-top:0!important}
  html[data-sog-stamm][data-sog-page="watch"] :is(#secondary,#player-ads,#panels,ytd-ad-slot-renderer,ytd-companion-slot-renderer,ytd-action-companion-ad-renderer,ytd-promoted-sparkles-web-renderer,ytd-engagement-panel-section-list-renderer[target-id*="ads"],ytm-companion-ad-renderer,ytm-promoted-sparkles-web-renderer,ad-slot-renderer,.ytp-ad-overlay-container){display:none!important}
  html[data-sog-stamm][data-sog-page="watch"] ytd-watch-flexy #primary{max-width:none!important}
  html[data-sog-stamm][data-sog-page="watch"] ytd-watch-flexy[theater] :is(#full-bleed-container,#player-full-bleed-container){height:min(calc(100dvh - 150px),56.25vw)!important;max-height:none!important;min-height:0!important}
  html[data-sog-stamm][data-sog-page="watch"] .sog-ui.sog-playnow{display:flex;flex-direction:column;align-items:center;gap:10px;position:fixed;z-index:2147483000;left:50%;top:40%;transform:translate(-50%,-50%);
    padding:26px 40px;border:0;border-radius:32px;background:var(--sog-ink);color:var(--sog-paper);font:700 24px system-ui,-apple-system,sans-serif;box-shadow:0 14px 40px rgba(0,0,0,.3)}
  .sog-playnow svg{width:56px;height:56px;fill:currentColor}
  .sog-ui.sog-playnow{display:none}
  .sog-layer .sog-main small{color:inherit!important;opacity:.85}
  .sog-layer select{width:100%;min-height:48px;margin:6px 0;padding:0 12px;border-radius:12px;border:1px solid var(--sog-line);background:var(--sog-card);color:var(--sog-ink);font-size:17px}
  .sog-layer form.sog-row input{flex:1;min-width:0;min-height:48px;padding:0 12px;border-radius:12px;border:1px solid var(--sog-line);background:var(--sog-card);color:var(--sog-ink);font-size:17px}
  `;

  function doorView() {
    if (stamm().on) return stammView();
    const input = el('input', { type: 'search', autocapitalize: 'none', autocomplete: 'off', autocorrect: 'off', spellcheck: false, placeholder: 'Thema oder Frage', 'aria-label': 'Suche', enterkeyhint: 'search' });
    const form = el('form', {}, input, el('button', { type: 'submit' }, 'Suchen'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = input.value.replace(/\s+/g, ' ').trim();
      if (q) nightAsk(() => go('/results?search_query=' + encodeURIComponent(q)));
    });
    if (isNight()) return nightDoor(form);
    return [
      el('h1', {}, 'Was möchtest du wissen?'), freshCard(), form,
      el('button', { type: 'button', className: 'sog-ticket', onclick: goSubs }, art(programDay(), 208, 240), el('span', {}, 'Heute im Programm', el('small', {}, programState()))),
      el('button', { type: 'button', className: 'sog-ticket', onclick: openShelf }, art('Merkliste', 208, 240), el('span', {}, 'Deine Merkliste', el('small', {}, listState()))),
      ...(reviewDue() ? [btn('Deine Woche im Rückblick', review)] : [])];
  }


  // ───────────── Mein Rückblick ─────────────
  function review() {
    flushStats();
    const was = layer ? false : stopVideo();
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
    const idle = Object.entries(subs()).map(([k, c]) => ({ ...c, last: stats.ch[k]?.last || 0 }))
      .filter((c) => Date.now() - Math.max(c.last, c.since) > MONTH).sort((a, b) => Math.max(a.last, a.since) - Math.max(b.last, b.since));
    const first = Math.min(...Object.values(subs()).map((c) => c.since));
    const day = (t) => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
    const idleRows = idle.slice(0, 12).map((c) => {
      const row = el('div', { className: 'sog-row' }, el('span', {}, c.name,
        el('small', {}, c.last ? `Zuletzt geschaut am ${day(c.last)}` : `Seit ${day(c.since)} nie geschaut`)));
      row.append(unsubButton(c.name, c.path, (gone) => flag(row, 'data-sog-gone', gone)));
      return row;
    });
    const note = (t) => el('p', {}, t);
    openLayer(
      el('h2', {}, 'Mein Rückblick'),
      el('strong', { className: 'sog-hero' }, mins(now.n)), note(`Diese Woche. ${compare}`),
      bars(now.out),
      el('h3', {}, 'Womit, diese Woche'), channels.some((c) => c.week) ? bars(kinds) : note('Noch keine Videos geschaut.'),
      el('h3', {}, 'Was dich wirklich interessiert, letzte 4 Wochen'), top.length ? bars(top.map((c) => [c.name, c.month])) : note('Noch zu wenig geschaut.'),
      el('h3', {}, 'Kaum noch beachtet'),
      ...(idleRows.length ? idleRows : [note(isFinite(first) && Date.now() - first > MONTH ? 'Du nutzt alle deine Abos.'
        : `Das Skript zählt erst seit ${day(isFinite(first) ? first : Date.now())} mit. Ab ${day((isFinite(first) ? first : Date.now()) + MONTH)} stehen hier Kanäle, die du einen Monat lang nicht geschaut hast.`)]),
      ...(idle.length > 12 ? [note(`Und ${idle.length - 12} weitere.`)] : []),
      el('h3', {}, ''),
      btn('Fertig', () => { closeLayer(); refresh(); if (was) resume(); }, true));
  }
  // Sonntags liegt die Wochenbilanz am Eingang, bis du sie angesehen hast
  const reviewDue = () => new Date().getDay() === 0 && loadLocal('reviewed', '') !== weekKey();

  // ───────────── Einstellungen ─────────────
  function settings() {
    const was = layer ? false : stopVideo();
    const rows = FIELDS.map(([k, label, unit, , min, max, step]) => {
      const out = el('output', {}, `${cfg[k]} ${unit}`);
      const change = (dir) => () => {
        cfg[k] = Math.min(max, Math.max(min, cfg[k] + dir * step));
        out.textContent = `${cfg[k]} ${unit}`;
        save('cfg', cfg);
        updateLight();
        sweepSoon();
      };
      return el('div', { className: 'sog-row' }, el('span', {}, label), el('div', { className: 'sog-step' },
        el('button', { type: 'button', 'aria-label': label + ' weniger', onclick: change(-1) }, '−'), out,
        el('button', { type: 'button', 'aria-label': label + ' mehr', onclick: change(1) }, '+')));
    });

    const channels = Object.entries(load('channels', {})).filter(([, c]) => c.kind || c.rare !== undefined).sort((a, b) => a[1].name.localeCompare(b[1].name, 'de')).map(([, c]) => {
      const b = el('button', { type: 'button' }, LABEL[c.kind] || 'Neutral');
      b.addEventListener('click', () => {
        c.kind = c.kind === 'know' ? 'fun' : 'know';
        setKind({ channel: c.name }, c.kind);
        b.textContent = LABEL[c.kind];
      });
      const often = () => (c.rare ? 'Seltener' : 'Normal');
      const f = el('button', { type: 'button', 'aria-label': `${c.name}, Häufigkeit` }, often());
      f.addEventListener('click', () => { toggleRare({ channel: c.name }); c.rare = !c.rare; f.textContent = often(); });
      return el('div', { className: 'sog-row' }, el('span', {}, c.name), el('div', { className: 'sog-pair' }, b, f));
    });
    const marked = list().map((v) => {
      const row = el('div', { className: 'sog-row' }, el('span', {}, v.title));
      row.append(el('button', { type: 'button', onclick: () => { drop(v.id); row.remove(); } }, 'Entfernen'));
      return row;
    });

    const none = (t) => [el('p', {}, t)];
    // Stammsender: an/aus, Sender, Zeitkonto, ältere Folgen
    const st = stamm();
    const reopen = () => { stammFeeds = null; settings(); };
    const known = load('stammFeed', {}) || {};
    const chRows = st.channels.map((h, i) => el('div', { className: 'sog-row' }, el('span', {}, known[chKey(h)]?.name || h, el('small', {}, i ? 'Weiterer Sender' : 'Hauptsender, steht ganz oben')),
      el('div', { className: 'sog-pair' },
        ...(i ? [el('button', { type: 'button', 'aria-label': `${h} nach oben`, onclick: () => { const c = [...stamm().channels]; c.splice(i, 1); c.unshift(h); setStamm({ channels: c }); reopen(); } }, 'Nach oben')] : []),
        el('button', { type: 'button', 'aria-label': `${h} entfernen`, onclick: () => { setStamm({ channels: stamm().channels.filter((x) => x !== h) }); reopen(); } }, 'Entfernen'))));
    const addIn = el('input', { type: 'text', autocapitalize: 'none', autocomplete: 'off', autocorrect: 'off', spellcheck: false, 'aria-label': 'Sender hinzufügen', placeholder: '@kanal oder Link' });
    const add = (h) => { h = h.trim(); if (!h || stamm().channels.some((x) => chKey(x) === chKey(h))) return; setStamm({ channels: [...stamm().channels, h] }); reopen(); };
    const addForm = el('form', { className: 'sog-row' }, addIn, el('button', { type: 'submit' }, 'Hinzufügen'));
    addForm.addEventListener('submit', (e) => { e.preventDefault(); add(addIn.value); });
    const mine = Object.values(subs()).filter((c) => c.path && !st.channels.some((x) => chKey(x) === chKey(c.path))).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const pick = el('select', { 'aria-label': 'Aus deinen Abos wählen' }, el('option', { value: '' }, mine.length ? 'Aus deinen Abos wählen …' : 'Noch keine Abos bekannt'), ...mine.map((c) => el('option', { value: c.path }, c.name)));
    pick.addEventListener('change', () => add(pick.value));
    const limitOut = el('output', {}, st.limit ? `${st.limit} Min.` : 'frei');
    const limitStep = (dir) => () => { const x = Math.min(300, Math.max(0, stamm().limit + dir * 15)); setStamm({ limit: x }); limitOut.textContent = x ? `${x} Min.` : 'frei'; };
    const olderBtn = el('button', { type: 'button', 'aria-pressed': String(st.older), onclick: () => { setStamm({ older: !stamm().older }); olderBtn.textContent = stamm().older ? 'Ja' : 'Nein'; olderBtn.setAttribute('aria-pressed', String(stamm().older)); } }, st.older ? 'Ja' : 'Nein');
    const stamBox = [
      el('h3', {}, 'Stammsender'),
      el('p', {}, 'Statt Tagesprogramm: deine Lieblingssender ganz oben, große Bilder, ein festes Zeitkonto. Keine Atempausen, keine Fragen vor dem Video.'),
      el('div', { className: 'sog-row' }, el('span', {}, 'Stammsender', el('small', {}, st.on ? 'An. Dein Tagesprogramm wartet, bis du ausschaltest.' : 'Aus. Du siehst dein Tagesprogramm.')),
        el('button', { type: 'button', 'aria-label': 'Stammsender', 'aria-pressed': String(st.on), onclick: () => {
          const on = !stamm().on;
          setStamm({ on });
          if (on && !look().size) save('look', { ...look(), size: 1 }); // größer lesbar, lässt sich unter Darstellung zurückstellen
          applyStamm(); reopen(); } }, st.on ? 'An' : 'Aus')),
      ...(chRows.length ? chRows : [el('p', {}, 'Noch kein Sender gewählt.')]),
      pick, addForm,
      el('div', { className: 'sog-row' }, el('span', {}, 'Am Tag höchstens'), el('div', { className: 'sog-step' },
        el('button', { type: 'button', 'aria-label': 'Weniger Zeit', onclick: limitStep(-1) }, '−'), limitOut,
        el('button', { type: 'button', 'aria-label': 'Mehr Zeit', onclick: limitStep(1) }, '+'))),
      el('div', { className: 'sog-row' }, el('span', {}, 'Ältere Folgen zeigen'), olderBtn)];
    openLayer(
      el('h2', {}, 'Einstellungen'), freshButton(), ...stamBox, el('h3', {}, 'Allgemein'), btn('Mein Rückblick', review), ...rows,
      el('h3', {}, `Merkliste, ${list().length} von ${LIST_MAX}`), ...(marked.length ? marked : none('Noch leer.')),
      el('h3', {}, 'Kanäle, zum Umsortieren antippen'), ...(channels.length ? channels : none('Noch keine einsortiert.')),
      el('h3', {}, 'KI-Filter'),
      el('p', {}, aiSet ? `${aiSet.size.toLocaleString('de-DE')} bekannte KI-Kanäle von aisloplist.com. Zuletzt ausgeblendet:` : 'Die KI-Liste ist gerade nicht geladen. Die anderen Prüfungen laufen.'),
      ...(load('blocked', []).length ? load('blocked', []).slice(0, 20).map((x) => {
        const row = el('div', { className: 'sog-row' }, el('span', {}, x.title, el('small', {}, `${x.channel || 'Unbekannter Kanal'}, ${WHY[x.why] || ''}`)));
        if (x.channel) row.append(el('button', { type: 'button', 'aria-label': `${x.channel} vertrauen`, onclick: (e) => { setAi(x, false); e.target.textContent = 'Vertraut'; } }, 'Vertrauen'));
        return row;
      }) : none('Bisher nichts.')),
      ...nightSection(),
      ...lookSection(updateLight, { dim: true }),
      el('h3', {}, ''),
      btn('Fertig', () => { closeLayer(); refresh(); if (was) resume(); }, true),
      btn('Dein Filmbuch', filmBook), btn('Mein Geschmack', tasteView), btn('Mein Regal: Verlauf und Playlists', () => go('/feed/library')));
    tidySettings(layer);
  }

  // ───────────── Texte beruhigen ─────────────
  const EMOJI = /(?![©®™])[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F\u20E3]/gu;
  const VIEWS = /(^|[•·])\s*[\d.,\s]+(?:Mio\.?|Mrd\.?|Tsd\.?|K|M|B)?\s*(?:Aufrufe?|views?|Zuschauer|watching)(?![\p{L}])[^•·]*/giu;
  function calm(text) {
    let t = text.replace(EMOJI, '').replace(/([!?])[!?]+/g, '$1');
    const words = t.match(/\p{L}{2,}/gu) || [];
    const loud = words.filter((w) => w === w.toUpperCase() && w !== w.toLowerCase());
    const shouting = loud.length >= 2 && loud.length > words.length / 2;
    t = t.replace(/\p{L}+/gu, (w) => {
      if (w.length < (shouting ? 2 : 4) || w !== w.toUpperCase() || w === w.toLowerCase() || KEEP_CAPS.has(w)) return w;
      return w[0] + w.slice(1).toLowerCase();
    });
    return t === text ? text : t.replace(/ {2,}/g, ' ').replace(/ +([!?])/g, '$1');
  }
  function eachText(root, fn) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const next = fn(n.nodeValue);
      if (next !== n.nodeValue) n.nodeValue = next;
    }
  }

  // ───────────── Aufräumen, läuft bei jeder Änderung der Seite ─────────────
  const hide = (n, on) => { if (n && n.hasAttribute('data-sog-hide') !== on) n.toggleAttribute('data-sog-hide', on); };
  const flag = (n, name, on) => { if (n && n.hasAttribute(name) !== on) n.toggleAttribute(name, on); };

  function watchedShare(item) {
    let max = 0;
    for (const b of item.querySelectorAll('.thumbnail-overlay-resume-playback-progress, ytd-thumbnail-overlay-resume-playback-renderer #progress, [class*="WatchedProgressBarSegment"], [class*="watched-progress-bar-segment"]')) {
      max = Math.max(max, parseFloat(b.style.width) || 0);
    }
    return max;
  }

  function sweepItems() {
    if (pageName() === 'subs') { collect(); return; }
    for (const item of document.querySelectorAll(ITEMS)) {
      if (item.parentElement?.closest(ITEMS)) continue;
      let off = !!item.querySelector('a[href*="/shorts/"], a[href*="list=RD"]');
      if (!off && sweepCard(item)?.blocked) off = true;
      hide(item, off);
      if (!off && item.dataset.sogCard === '1') stack(item);
    }
  }
  function stack(item) {
    for (let n = item.parentElement, i = 0; n && i < 8; n = n.parentElement, i++) {
      if (n.matches('body,ytm-app,ytd-app,ytm-browse,ytd-browse,ytm-search,ytd-search,ytm-section-list-renderer,ytd-section-list-renderer,ytm-item-section-renderer,ytd-item-section-renderer')) break;
      flag(n, 'data-sog-stack', true);
    }
  }
  function sweepComments() {
    const threads = document.querySelectorAll(THREADS);
    threads.forEach((t, i) => hide(t, i >= cfg.commentMax));
    const full = threads.length >= cfg.commentMax;
    const box = threads[0]?.parentElement;
    if (box) for (const c of box.querySelectorAll(CONT)) if (!c.closest(THREADS)) hide(c, full);
    let note = document.querySelector('.sog-end[data-kind=comments]');
    if (!full) note?.remove();
    else {
      if (!note) note = el('div', { className: 'sog-ui sog-end', 'data-kind': 'comments' });
      const text = `Das waren die ersten ${cfg.commentMax} Kommentare.`;
      if (note.textContent !== text) note.textContent = text;
      if (note.previousElementSibling !== box) box.after(note);
    }
    const desk = document.querySelector('ytd-comments#comments');
    if (desk && !desk.querySelector('.sog-toggle')) {
      const b = el('button', { type: 'button', className: 'sog-ui sog-toggle' }, 'Kommentare anzeigen');
      b.addEventListener('click', () => {
        b.textContent = desk.toggleAttribute('data-sog-open') ? 'Kommentare ausblenden' : 'Kommentare anzeigen';
      });
      desk.prepend(b);
    }
  }

  function sweep() {
    if (!document.body) return;
    const page = pageName();
    if (document.documentElement.dataset.sogPage !== page) document.documentElement.dataset.sogPage = page;
    mountUi();
    renderRoom();
    if (page === 'home' || page === 'shelf' || page === 'channel') return;
    if (isWatch()) { sweepComments(); guardWatch(); } else sweepItems();
    sweepChannels();
    if (!isWatch()) repaint();

    for (const a of document.querySelectorAll('a[href*="/shorts/"], a[href$="/shorts"]')) {
      hide(a.closest('grid-shelf-view-model, ytm-rich-section-renderer, ytd-rich-section-renderer') || a, true);
    }
    for (const n of document.querySelectorAll('yt-tab-shape, [role=tab], yt-chip-cloud-chip-renderer, ytm-chip-cloud-chip-renderer, chip-view-model')) {
      if (/^shorts$/i.test(n.textContent.trim())) hide(n, true);
    }
    for (const n of document.querySelectorAll('ytm-button-renderer, a, button')) {
      if (n.textContent.length < 25 && /^(in )?(app öffnen|open app|open in app)$/i.test(n.textContent.trim())) hide(n, true);
    }
    if (isWatch()) {
      for (const n of document.querySelectorAll(TITLES)) eachText(n, calm);
      for (const n of document.querySelectorAll('ytm-slim-video-metadata-section-renderer,ytd-watch-info-text')) {
        eachText(n, (t) => t.replace(VIEWS, '$1').replace(/([•·])\s*[•·]/g, '$1'));
      }
    }
  }
  let sweepTimer = 0;
  function sweepSoon() {
    if (sweepTimer) return;
    sweepTimer = setTimeout(() => { sweepTimer = 0; sweep(); }, 120);
  }

  // ───────────── Eigene Leiste unten ─────────────
  // Haus-Symbol: zurück zum Eingang
  function homeIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    for (const d of ['M3.500 11 12 3.800 20.500 11', 'M5.800 9.300V20.200h4.400v-5.600h3.600v5.600h4.400V9.300']) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p); }
    return s;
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
  function mountUi() {
    if (!bar) {
      clock = el('span', { className: 'sog-clock' });
      mark = el('span', { className: 'sog-mark' });
      goal = el('div', { className: 'sog-goal' });
      bar = el('nav', { className: 'sog-ui sog-bar', 'aria-label': 'Bibliothek' }, goal,
        el('div', { className: 'sog-strip' }, el('button', { type: 'button', className: 'sog-home', 'aria-label': 'Eingang', onclick: goHome }, homeIcon()), clock, mark,
          el('button', { type: 'button', 'aria-label': 'Einstellungen', onclick: settings }, gear())));
    }
    if (!bar.isConnected) document.documentElement.append(bar);
    mountFull();
    updateBar();
  }
  function updateBar() {
    if (!bar) return;
    const set = (n, text) => { if (n.textContent !== text) n.textContent = text; };
    const t = today();
    const kind = isWatch() ? kindOf(currentVideo()) || category() : null;
    if (bar.dataset.open !== (isWatch() ? '1' : '')) bar.dataset.open = isWatch() ? '1' : '';
    if (stamm().on && stamm().limit) set(clock, `Noch ${shortMins(stammLeft())}`);
    else set(clock, isWatch() ? (soon(true) ? 'Atempause' : shortMins(t.watch + t.browse)) : soon(false) ? 'Gleich Atempause' : (kind ? LABEL[kind] + ', heute ' : 'Heute ') + mins(t.watch + t.browse));
    const q = pageName() === 'search' ? new URLSearchParams(location.search).get('search_query') : isWatch() ? currentVideo().q : '';
    set(goal, q ? `Deine Frage: ${q}` : '');
    goal.style.display = q ? '' : 'none';
    if (mark.hidden === isWatch()) mark.hidden = !isWatch();
    mark.style.display = isWatch() ? '' : 'none';
    const shown = isWatch() ? watchId() + onList(watchId()) : '';
    if (mark.dataset.for !== shown) { mark.dataset.for = shown; mark.replaceChildren(...(shown ? [shareButton(currentVideo().title || document.title, 'https://youtu.be/' + watchId()), saveButton({ id: watchId() }, () => toggleList(currentVideo()))] : [])); }
  }

  // ───────────── Seitenwechsel ─────────────
  let lastUrl = location.href;
  const breathDue = () => load('run', { watch: 0 }).watch >= cfg.watchMin * 60;
  function onNav() {
    if (location.href === lastUrl) return;
    const before = lastUrl;
    lastUrl = location.href;
    if (guard()) return;
    if (new URL(before).pathname !== location.pathname) { roomView = 'door'; showOriginal = false; since0 = 0; trouble = ''; found.clear(); direct = ''; }
    if (!layer && breathDue()) breathe();
    sweepSoon();
  }
  for (const t of ['popstate', 'yt-navigate-finish', 'state-navigateend', 'pageshow']) window.addEventListener(t, () => setTimeout(onNav, 0), true);

  window.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href]');
    if (!a || a.closest('.sog-ui')) return;
    const u = new URL(a.href, location.href);
    if (u.host !== location.host) return;
    if (u.pathname === '/' || u.pathname.startsWith('/shorts')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (u.pathname === '/') goHome();
    }
  }, true);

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

  // Solange ein Hinweis offen ist, spielt nichts. Vorschau-Videos beim Scrollen auch nicht.
  window.addEventListener('play', (e) => {
    if (!(e.target instanceof HTMLVideoElement)) return;
    if (layer || (!isWatch() && !e.target.closest('ytd-miniplayer'))) e.target.pause();
  }, true);

  // Kurz vor Schluss anhalten, dann kann YouTube kein nächstes Video starten
  function finished() {
    flushStats();
    if (watching && watching.id === watchId()) watching.done = true;
    const id = watchId();
    if (id) {
      save('seen', [...load('seen', []).filter((x) => x !== id), id].slice(-1500));
      if (onList(id)) drop(id); // gesehen, also runter von der Merkliste
    }
    if (stamm().on) stammEnd(); else endCard();
  }
  window.addEventListener('timeupdate', (e) => {
    const v = e.target;
    if (!(v instanceof HTMLVideoElement) || !isWatch() || layer || !isFinite(v.duration) || v.duration < 5) return;
    if (v.duration - v.currentTime > 0.45 || isAd(v)) return;
    finished();
  }, true);
  window.addEventListener('ended', (e) => {
    if (!(e.target instanceof HTMLVideoElement) || !isWatch() || isAd(e.target)) return;
    e.stopImmediatePropagation();
    if (!layer) finished();
  }, true);

  let lastTick = Date.now();
  // Merkt, ob YouTube gerade ein Menü, Blatt oder einen Dialog zeigt. Dann verschwindet unsere Leiste, damit nichts verdeckt ist.
  function watchSheets() {
    let open = false;
    for (const n of document.querySelectorAll(SHEETS)) {
      if (n.closest('.sog-ui') || n.matches('ytm-mobile-topbar-renderer *, ytm-menu-service-item-renderer, ytd-popup-container, ytm-engagement-panel, ytd-engagement-panel-section-list-renderer, you-chat-item-view-model, yt-chat-input-view-model, yt-list-view-model')) continue;
      const r = n.getBoundingClientRect();
      if (r.width < 40 || r.height < 40 || r.bottom < innerHeight - 140 || r.right <= 0 || r.left >= innerWidth || r.top >= innerHeight || r.bottom <= 0) continue;
      const st = getComputedStyle(n);
      if (st.display === 'none' || st.visibility === 'hidden' || +st.opacity === 0) continue;
      open = true;
      break;
    }
    // Aufgeklappte Felder unter dem Video (Beschreibung, Kommentare, Gemini) liegen fest über der Seite
    if (!open) for (const n of document.querySelectorAll('ytm-engagement-panel, ytd-engagement-panel-section-list-renderer')) {
      const r = n.getBoundingClientRect();
      if (r.height > 120 && r.top < innerHeight - 120 && r.bottom > innerHeight - 80 && getComputedStyle(n).visibility !== 'hidden') { open = true; break; }
    }
    const root = document.documentElement;
    if (open !== root.hasAttribute('data-sog-sheet')) root.toggleAttribute('data-sog-sheet', open);
  }
  function tick() {
    const now = Date.now();
    const sec = Math.min(5, (now - lastTick) / 1000);
    lastTick = now;
    onNav();
    updateLight();
    if (layer) return;
    if (stamm().on && stammLeft() <= 0) { stammStop(); return; }
    if (stamm().on && isWatch()) stammWatch();
    const v = mainVideo();
    const playing = isWatch() && v && !v.paused;
    if (playing) {
      addTime('watch', sec);
      if (!isAd(v)) { logWatch(currentVideo(), sec); watchStep(sec); }
      save('last', now);
    } else if (now - lastTouch < 30e3 && !document.hidden) {
      addTime('browse', sec);
      save('last', now);
    }
    if (!isWatch() && watching) flushWatch();
    searchStep();
    if (sessionStorage.getItem(KEY + 'paired') && document.body) { sessionStorage.removeItem(KEY + 'paired'); openLayer(el('h2', {}, 'Mit dem Kompass verbunden'), el('p', {}, 'Ab jetzt lernt YouTube still mit und bekommt dein Profil zurück. Unter dem Zahnrad bei „Mein Geschmack“ kannst du die Verbindung jederzeit trennen.'), btn('Fertig', closeLayer, true)); sendKompass(true); }
    updateBar();
    if (pageName() === 'shelf') renderShelf();
    if (pageName() === 'channel') renderChannel();
    if (pageName() === 'subs' && !isCurrent(program())) sweepSoon();
    if (stamm().on) return; // im Stammsender keine Atempausen, dafür das Zeitkonto
    const run = load('run', { watch: 0, browse: 0 });
    // Beim Schauen erst am Videoende, nur bei sehr langen Videos mittendrin
    if (run.browse >= cfg.browseMin * 60 && !playing) breathe();
    else if (run.watch >= cfg.watchMin * 120) breathe();
  }

  // ───────────── Start ─────────────
  if (guard()) return;
  function start() {
    document.documentElement.dataset.sogPage = pageName();
    applyStamm();
    (document.head || document.documentElement).append(el('style', { id: 'sog-style' }, CSS + STAMM_CSS + LOOK_CSS));
    if (stamm().on) { try { document.cookie = 'wide=1; domain=.youtube.com; path=/; max-age=31536000; secure'; } catch { /* egal */ } }
    new MutationObserver(sweepSoon).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    setInterval(tick, 1000);
    setInterval(() => sendKompass(false), 60e3);
    setTimeout(() => sendKompass(false), 8000);
    setInterval(watchSheets, 300);
    loadAiList();
    window.addEventListener('scroll', () => { if (!isWatch()) sweepSoon(); }, { capture: true, passive: true });
    const gap = Date.now() - load('last', 0);
    save('last', Date.now());
    lastTouch = Date.now();
    if (gap > INTENT_GAP) newVisit();
    else if (gap > RESET_GAP) freshVisit();
    else if (breathDue()) breathe();
    sweepSoon();
  }
  if (document.documentElement) start();
  else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); start(); } }).observe(document, { childList: true });
})();
