// ==UserScript==
// @name         Wikipedia ohne Sog
// @namespace    julian.wikipedia.ohne-sog
// @version      2.15
// @updateURL    https://raw.githubusercontent.com/Julian1612/lighthouse/main/wikipedia.meta.js
// @downloadURL  https://raw.githubusercontent.com/Julian1612/lighthouse/main/wikipedia.user.js
// @homepageURL  https://github.com/Julian1612/lighthouse
// @description  Wikipedia als Lexikon: viermal am Tag ein Blatt mit neuem Wissen, ruhige Artikel, kurze Erklärungen statt Link-Hopping.
// @match        https://de.wikipedia.org/*
// @match        https://de.m.wikipedia.org/*
// @match        https://en.wikipedia.org/*
// @match        https://en.m.wikipedia.org/*
// @match        https://wikipedia.org/*
// @match        https://www.wikipedia.org/*
// @match        https://www.google.com/search*
// @match        https://www.google.de/search*
// @match        https://duckduckgo.com/*
// @match        https://www.bing.com/search*
// @match        https://www.ecosia.org/search*
// @match        https://raw.githubusercontent.com/Julian1612/lighthouse/*
// @match        https://julian1612.github.io/lighthouse/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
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
    if (!location.pathname.endsWith('/wikipedia.user.js') || typeof GM_getValue !== 'function') return;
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
  if (window.top !== window.self || window.__wikiSog) return;
  window.__wikiSog = true;

  // Wer nur „Wikipedia“ eingibt, landet im Lexikon. Jede andere Suche bleibt völlig unberührt.
  const LEXICON = 'https://de.wikipedia.org/wiki/Wikipedia:Hauptseite';
  if (/^(www\.)?wikipedia\.org$/.test(location.hostname)) {
    if (/^\/(index\.html)?$/.test(location.pathname)) location.replace(LEXICON);
    return;
  }
  if (!/\.wikipedia\.org$/.test(location.hostname)) {
    const typed = (new URLSearchParams(location.search).get('q') || '').trim().toLowerCase();
    if (/^(www\.)?wikipedia(\.(de|org|com))?$/.test(typed)) location.replace(LEXICON);
    return;
  }

  // ───────────── Einstellungen (über das Zahnrad änderbar) ─────────────
  const FIELDS = [
    // Schlüssel, Beschriftung, Einheit, Standard, Min, Max, Schritt
    ['picks', 'Artikel aus deinen Themen pro Blatt', '', 3, 1, 6, 1],
    ['jumps', 'Nachfrage nach', 'Sprüngen', 5, 3, 10, 1],
    ['browseMin', 'Atempause beim Stöbern alle', 'Min.', 5, 1, 15, 1],
    ['watchMin', 'Atempause beim Lesen alle', 'Min.', 20, 5, 45, 5],
    ['breathSec', 'Dauer der Atempause', 'Sek.', 10, 5, 60, 5],
    ['dimFrom', 'Licht wird schwächer ab (tagsüber halb so spät)', 'Min.', 60, 10, 90, 10],
    ['nightFrom', 'Abendbibliothek ab', 'Uhr', 19, 16, 23, 1],
  ];
  // Themen für das Tagesblatt: Name, Suchthema bei Wikipedia, Ersatz-Suchwörter
  const TOPICS = [
    ['Technik', 'technology|engineering|computing', 'Technik OR Computer'],
    ['Weltraum und Physik', 'space|physics', 'Astronomie OR Physik'],
    ['Natur', 'biology|earth-and-environment', 'Tiere OR Pflanzen OR Geologie'],
    ['Körper und Geist', 'medicine-and-health', 'Medizin OR Psychologie'],
    ['Geschichte', 'history', 'Geschichte'],
    ['Musik', 'music', 'Musik'],
    ['Radsport', '', 'Radsport OR Radrennen OR Fahrrad'],
    ['Philosophie und Religion', 'philosophy-and-religion', 'Philosophie'],
    ['Länder und Orte', 'geographical', 'Geographie'],
    ['Bücher und Kunst', 'literature|books|visual-arts', 'Literatur OR Kunst'],
  ];
  // Jede Tafel hat ihre eigene Farbe, darauf steht immer dieselbe cremefarbene Schrift
  const TONES = { Technik: '#1d3b52', 'Weltraum und Physik': '#171f42', Natur: '#1c4434', 'Körper und Geist': '#5e2238', Geschichte: '#5c3015', Musik: '#46264f',
    Radsport: '#7b2a14', 'Philosophie und Religion': '#37384a', 'Länder und Orte': '#0f4a4d', 'Bücher und Kunst': '#33305f' };
  const DAY_FROM = 7;
  const DIM_SPAN = 40;
  const LIST_MAX = 15;
  const SLOTS = [[6, 'Morgenblatt'], [11, 'Mittagsblatt'], [16, 'Nachmittagsblatt'], [20, 'Abendblatt']]; // dann erscheint ein neues Blatt
  const OPEN_MAX = 20;          // so viele Zufallsvorschläge gibt es am Tag
  const RECALL = [2, 7, 30, 90]; // nach so vielen Tagen fragt das Blatt nach
  const RESET_GAP = 15 * 60e3;
  const LANG = location.hostname.split('.')[0];
  const HOME = LANG === 'de' ? '/wiki/Wikipedia:Hauptseite' : '/wiki/Main_Page';

  const KEY = 'wikiSog.';
  // Was du behalten willst, liegt fest in Tampermonkey (alte Browser-Daten werden beim ersten Speichern übernommen). Nur kurzlebige Zähler und Zwischenspeicher bleiben im Browser.
  const DURABLE = new Set(['cfg', 'days', 'list', 'offline', 'sheet', 'learned', 'topics', 'opened', 'look', 'night', 'kompass', 'kq', 'kprof', 'kstate']);
  const hasGM = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  const loadLocal = (k, d) => { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? d; } catch { return d; } };
  // ───────────── Ruhezeit: die App fährt herunter, nur die Suche bleibt ─────────────
  // Blatt, Zufall und Merkliste schlafen dann. Eine konkrete Frage darf man noch suchen, nach einer Rückfrage.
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
  const nightNote = () => el('p', { className: 'sog-hint' }, `Ruhezeit bis ${nightCfg().to} Uhr. Blatt, Zufall und Merkliste machen Pause. Eine konkrete Frage kannst du noch suchen.`);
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
    return [el('h3', {}, 'Ruhezeit'), el('div', { className: 'sog-row' }, el('span', {}, 'Ruhezeit einschalten', el('small', {}, 'Blatt, Zufall und Merkliste machen Pause, nur die Suche bleibt')), b), time('Ab', 'from'), time('Bis', 'to')];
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

  // ───────────── Wege: Lexikon oder Originalseite ─────────────
  const SPACES = /^(spezial|special|datei|file|bild|image|media|medium|benutzer(in)?|user|bd|wikipedia|wp|project|vorlage|template|hilfe|help|h|kategorie|category|portal|p|mediawiki|modul|module|draft|timedtext|diskussion|talk|[a-zäöü]+[ _](diskussion|talk)):/i;
  const plain = (t) => t.replace(/_/g, ' ').trim();
  const decode = (t) => { try { return decodeURIComponent(t); } catch { return t; } };
  const wikiPath = (t) => '/wiki/' + encodeURIComponent(t.replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/%2C/g, ',');
  function parse(href = location.href) {
    const u = new URL(href, location.origin);
    const q = u.searchParams;
    const find = q.get('search');
    let title = u.pathname.startsWith('/wiki/') ? decode(u.pathname.slice(6)) : u.pathname === '/w/index.php' ? q.get('title') || '' : '';
    title = plain(title);
    if (find !== null && (!title || /^(spezial:suche|special:search)$/i.test(title))) return find.trim() ? { page: 'search', q: find.trim() } : { page: 'home' };
    if (u.pathname === '/' || (/^(wikipedia:)?hauptseite$|^main page$/i.test(title) && !q.get('action'))) return q.get('ansicht') === 'zufall' ? { page: 'sheet', luck: true } : { page: q.get('ansicht') === 'blatt' ? 'sheet' : 'home' };
    if (!title || SPACES.test(title) || ['action', 'oldid', 'diff', 'veaction', 'curid'].some((k) => q.has(k))) return { page: 'original' };
    return { page: 'article', title };
  }
  const ORIG = KEY + 'original';
  function wantsOriginal() {
    try { const x = sessionStorage.getItem(ORIG); sessionStorage.removeItem(ORIG); return x === location.pathname; } catch { return false; }
  }
  let view = parse();
  if (wantsOriginal()) view = { page: 'original' };

  // ───────────── Licht: Tageszeit und Abendlicht ─────────────
  // Es ändern sich nur Farben, kein Filter liegt über der Seite. 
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
    const paper = mix(rgb(night ? '#1b2b24' : view.page === 'sheet' ? '#ece7d8' : '#e6e5e0'), rgb(night ? '#0f1412' : '#35352f'), dim);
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
      accent: css(accent), 'on-accent': css(inkOn(accent, 7)),
    };
    const root = document.documentElement;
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
  /* Auf den Originalseiten nur Spendenaufrufe und App-Hinweise weg */
  html[data-sog-page="original"] :is(#siteNotice,#centralNotice,.cn-fundraising,.frb,.read-more-container,.ext-related-articles-card-list){display:none!important}

  /* Eigene Oberfläche */
  .sog-ui,.sog-ui *{box-sizing:border-box;font-family:Georgia,'Iowan Old Style','Times New Roman',serif;letter-spacing:0;text-transform:none}
  .sog-ui button,.sog-ui a{font-size:18px;border:0;cursor:pointer;color:inherit;background:none;text-decoration:none;-webkit-tap-highlight-color:transparent}
  .sog-ui :is(button,a,input,select):focus-visible{outline:3px solid var(--sog-accent);outline-offset:2px}


  .sog-room h1{margin-top:8px}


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
  .sog-end{margin:24px 16px 90px;padding:24px;border:1px solid var(--sog-line);border-radius:3px;background:var(--sog-card);color:var(--sog-ink);text-align:center;grid-column:1/-1}
  .sog-end strong{display:block;font-size:20px;font-weight:400;margin-bottom:6px}
  .sog-end p{font-size:16px;line-height:1.5;margin:0 0 16px;color:var(--sog-soft)}
  .sog-end .sog-enough{margin:16px 0 0}
  .sog-end button + button{margin-left:8px;margin-top:8px}
  .sog-end button,.sog-toggle{min-height:48px;padding:10px 20px;border-radius:3px;border:1px solid var(--sog-line)!important}

  .sog-ui :is(button,a,input,h1,h2,h3){font-weight:400}
  .sog-room .sog-box{margin:0 auto}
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
  .sog-hint{font-size:16px!important;margin:16px 0 0!important}
  .sog-press{display:block;width:100%;max-height:62vh;object-fit:cover;margin:14px 0 0;filter:grayscale(1) contrast(1.12) brightness(1.02)}
  .sog-news[data-read="true"] :is(.sog-t,.sog-x){color:var(--sog-soft)!important}
  .sog-news[data-read="true"] .sog-press{opacity:.6}
  .sog-by{margin:-8px 0 24px!important}
  .sog-room,.sog-layer,.sog-sheet{--word:ui-serif,'New York','Iowan Old Style',Georgia,serif;--body:'Iowan Old Style',Charter,ui-serif,Georgia,serif;--cream:#f7efdf}
  .sog-ui,.sog-ui *{font-family:'Iowan Old Style',Charter,ui-serif,Georgia,serif}
  .sog-room :is(h1,h2,b,.sog-year,.sog-big-letter){font-family:var(--word)}

  /* Eingang: die Tafel des Tages lädt ein */
  .sog-room[data-page="home"] h1{font-size:34px;font-weight:600;line-height:1.1;letter-spacing:-.02em;margin:0 0 18px}
  .sog-room[data-page="home"] form{margin:0 0 22px}
  .sog-cover{position:relative;display:flex!important;flex-direction:column;justify-content:flex-end;width:100%;height:min(54vh,460px);padding:22px!important;margin:0 0 14px;border-radius:14px;overflow:hidden;text-align:left;background:var(--tone);color:var(--cream)!important}
  .sog-cover b{position:relative;display:block;font-size:clamp(30px,9vw,42px);line-height:1.04;font-weight:700;letter-spacing:-.02em;color:var(--cream);overflow-wrap:anywhere;text-shadow:0 1px 18px rgba(0,0,0,.35)}
  .sog-cover small{position:relative;color:var(--cream)!important;font-size:17px!important;margin:8px 0 0!important}
  .sog-cover:active{transform:scale(.985)}
  .sog-cover{transition:transform .18s ease-out}
  .sog-room[data-page="home"] :is(.sog-main,.sog-alt){border-radius:10px}

  /* Das Blatt: Tafeln zum Durchblättern */
  .sog-room[data-page="sheet"][data-ready]{display:block;padding:0;overflow:hidden;bottom:calc(58px + env(safe-area-inset-bottom));background:#171f42}
  .sog-track{display:flex;height:100%;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:none;-webkit-overflow-scrolling:touch}
  .sog-track::-webkit-scrollbar{display:none}
  .sog-plate{position:relative;flex:0 0 100%;width:100%;height:100%;scroll-snap-align:start;scroll-snap-stop:always;overflow-y:auto;overflow-x:hidden;background:var(--tone);color:var(--cream);display:flex;flex-direction:column}
  .sog-plate .sog-in{position:relative;width:100%;max-width:640px;margin:0 auto;padding:22px 24px 34px}
  .sog-plate[data-kind="cover"]{justify-content:flex-end}
  .sog-plate[data-kind="cover"] .sog-pic,.sog-cover .sog-pic{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 22%}
  .sog-plate[data-kind="cover"]::after,.sog-cover::after{content:'';position:absolute;inset:0;background:linear-gradient(to top,rgba(8,10,16,.92) 0,rgba(8,10,16,.78) 34%,rgba(8,10,16,.12) 68%,rgba(8,10,16,.42) 100%)}
  .sog-plate[data-kind="cover"] .sog-in,.sog-cover > :not(.sog-pic){z-index:1}
  .sog-plate[data-kind="topic"] .sog-frame{flex:none;position:relative;height:46%;min-height:220px;overflow:hidden;background:var(--tone)}
  .sog-plate[data-kind="topic"] .sog-frame .sog-pic{width:100%;height:100%;object-fit:cover;object-position:50% 22%;display:block}
  .sog-pic[data-drawn]{object-fit:contain!important;object-position:50% 50%!important;background:#fbf8f1;padding:26px}
  /* Das Foto läuft unten in seine eigene Farbe aus */
  .sog-plate[data-kind="topic"] .sog-frame::after{content:'';position:absolute;inset:auto 0 0;height:46%;background:linear-gradient(to top,var(--tone) 2%,transparent)}
  .sog-plate[data-kind="topic"] .sog-frame:has([data-drawn],.sog-big-letter)::after{content:none}
  .sog-plate[data-kind="topic"] .sog-frame:not(:has([data-drawn],.sog-big-letter)) + .sog-in{margin-top:-58px;z-index:1}
  .sog-plate[data-kind="cover"]::after,.sog-cover::after{background:linear-gradient(to top,var(--tone) 0,color-mix(in srgb,var(--tone) 90%,transparent) 48%,transparent 82%),linear-gradient(to bottom,rgba(0,0,0,.42),transparent 22%)!important}
  .sog-opener[data-photo]::after{background:linear-gradient(to top,var(--tone) 0,color-mix(in srgb,var(--tone) 88%,transparent) 38%,transparent 78%)!important}
  .sog-plate,.sog-cover,.sog-opener{transition:background-color .5s,transform .18s}
  ::view-transition-group(sog-hero){animation-duration:.46s;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
  ::view-transition-old(sog-hero),::view-transition-new(sog-hero){height:100%;width:100%;object-fit:cover;object-position:50% 100%}
  ::view-transition-old(root),::view-transition-new(root){animation-duration:.3s}
  .sog-big-letter{display:flex;align-items:center;justify-content:center;height:100%;font-size:min(58vw,300px);font-weight:700;line-height:1;color:var(--cream);opacity:.17}
  .sog-plate h1{font-size:19px;font-weight:600;line-height:1.3;margin:0;color:var(--cream)}
  .sog-plate h2{font-size:clamp(34px,10.4vw,56px);font-weight:700;line-height:1.02;letter-spacing:-.025em;margin:0 0 14px;color:var(--cream);overflow-wrap:anywhere;hyphens:auto;-webkit-hyphens:auto;text-wrap:balance}
  .sog-plate p{font-size:19px;line-height:1.5;margin:0 0 22px;color:var(--cream)}
  .sog-plate .sog-label{font-size:17px;margin:0 0 8px;opacity:.86}
  .sog-head{position:absolute;z-index:3;left:0;right:0;top:0;padding:calc(12px + env(safe-area-inset-top)) 16px 0;color:var(--cream);pointer-events:none}
  .sog-ticks{display:flex;gap:5px}
  .sog-ticks i{flex:1;height:3px;border-radius:2px;background:var(--cream);opacity:.36;transition:opacity .25s}
  .sog-ticks i[data-on]{opacity:1}
  .sog-head[data-light]{color:#221a08}
  .sog-head[data-light] .sog-ticks i{background:#221a08}
  .sog-ui .sog-go{display:inline-flex;align-items:center;justify-content:center;min-height:52px;padding:0 26px;border-radius:26px;background:var(--cream);color:#17130b;font-size:18px;font-weight:600;font-family:var(--word)}
  .sog-ui .sog-go[data-read="true"]{background:none;color:inherit;border:1.5px solid currentColor}
  .sog-go:active{transform:scale(.97)}
  .sog-plate[data-kind="cover"] .sog-top{position:absolute;z-index:2;left:0;right:0;top:calc(30px + env(safe-area-inset-top));padding:0 24px;display:flex;justify-content:space-between;gap:12px;font-size:17px}
  /* Deine Merkliste */
  .sog-box p.sog-count{font-size:16px;color:var(--sog-soft);margin:0 0 20px;text-align:left}
  [data-gone="true"] > a{opacity:.38}
  .sog-box > div > .sog-strokes{color:var(--sog-ink);max-width:none;margin:2px 0 11px}
  .sog-ui button.sog-pile{display:flex;align-items:center;justify-content:space-between;gap:14px;width:100%;min-height:76px;padding:13px 16px;margin:0 0 10px;border-radius:10px;border:1px solid var(--sog-line);background:var(--sog-card);color:var(--sog-ink);text-align:left;font-size:18px;line-height:1.3}
  .sog-pile > span:first-child{min-width:0;overflow-wrap:anywhere}.sog-pile small{display:block;font-size:16px;color:var(--sog-soft);margin-top:2px}
  .sog-minis{display:flex;flex:none;gap:6px}
  .sog-mini{position:relative;flex:none;display:flex;align-items:center;justify-content:center;width:44px;height:54px;border-radius:7px;overflow:hidden;background:var(--tone);color:var(--cream);font-family:var(--word);font-size:25px;font-weight:700}
  .sog-mini .sog-pic{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 25%;filter:brightness(calc(1 - .4*var(--sog-dim,0)))}
  .sog-mini .sog-pic[data-drawn]{padding:4px}
  .sog-keep{display:flex;align-items:stretch;background:var(--sog-card);border:1px solid var(--sog-line);border-radius:12px;overflow:hidden;margin:0 0 10px}
  .sog-ui .sog-keep > a{flex:1;min-width:0;display:flex;align-items:stretch;color:var(--sog-ink);text-decoration:none;transition:opacity .3s}
  .sog-keep .sog-mini{width:92px;height:auto;min-height:112px;border-radius:0;font-size:46px}
  .sog-keep .sog-mini .sog-pic[data-drawn]{padding:9px}
  .sog-keep a > span:last-child{flex:1;min-width:0;align-self:center;padding:14px 0 14px 16px}
  .sog-keep b{display:block;font-family:var(--word);font-size:21px;font-weight:700;line-height:1.15;letter-spacing:-.012em;overflow-wrap:anywhere;hyphens:auto;-webkit-hyphens:auto}
  .sog-keep a > span > span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:16px;line-height:1.35;margin-top:4px;color:var(--sog-soft)}
  .sog-keep small{display:block;font-size:15px;margin-top:4px;color:var(--sog-soft)}

  .sog-fresh:empty{display:none}.sog-fresh .sog-main small{display:block;color:inherit;opacity:.85}
  /* Zufallsvorschläge: Tafel oben, Zähler und Knopf bleiben unten stehen */
  .sog-luck{display:flex;flex-direction:column;height:100%;background:var(--tone);transition:background-color .5s}
  .sog-luck .sog-plate{flex:1 1 0;min-height:0;height:auto}
  .sog-next{flex:none;position:relative;z-index:2;background:var(--tone);color:var(--cream);padding:13px 24px 14px;box-shadow:0 -18px 22px -6px var(--tone)}
  .sog-next > div{display:flex;align-items:center;justify-content:space-between;gap:12px;max-width:592px;margin:11px auto 0}
  .sog-next p{margin:0;font-size:17px;color:var(--cream)}
  .sog-strokes{display:flex;gap:4px;max-width:592px;margin:0 auto}
  .sog-strokes i{flex:1;height:5px;border-radius:3px;background:currentColor;opacity:.26;transition:opacity .4s}
  .sog-strokes i[data-on]{opacity:1}
  .sog-alt .sog-strokes{margin:11px 0 3px;max-width:none}
  .sog-ui .sog-next .sog-go{min-height:48px;padding:0 21px;font-size:17px;animation:none}
  .sog-ui .sog-next .sog-go:disabled{opacity:.6}
  /* Der Überblick unter der Tafel */
  .sog-plate[data-kind="cover"]{justify-content:flex-start}
  .sog-plate[data-kind="cover"] > .sog-in{flex:none;min-height:100%;display:flex;flex-direction:column;justify-content:flex-end}
  .sog-plate[data-kind="topic"] > .sog-in{flex:1 0 auto}
  .sog-acts{display:flex;align-items:center;gap:10px}.sog-acts .sog-share{margin-left:auto}.sog-ui .sog-acts button.sog-save{width:42px;min-width:42px}
  .sog-hit .sog-share,.sog-keep .sog-share{margin:6px -6px 0 2px}.sog-keep .sog-share{margin:0 -8px 0 0;align-self:center}
  @media (max-width:389px){.sog-ui .sog-acts .sog-down{font-size:0;gap:0;padding:0 15px}}
  .sog-ui .sog-acts .sog-go{padding:0 21px}.sog-ui .sog-down{gap:7px}
  .sog-down svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .sog-ui .sog-plate button.sog-save{color:inherit;margin:0 -11px 0 auto}
  @media (max-width:389px){.sog-acts{gap:7px}.sog-ui .sog-acts .sog-go{padding:0 13px;font-size:16px}.sog-ui .sog-acts button.sog-save{width:38px;min-width:38px}}
  .sog-more{position:relative;z-index:1;flex:none;background:var(--tone);padding:calc(30px + env(safe-area-inset-top)) 24px 44px}
  .sog-wide{max-width:592px;margin:0 auto}
  .sog-plate .sog-more h3{font-family:var(--word);font-size:25px;font-weight:700;line-height:1.15;letter-spacing:-.018em;color:var(--cream);margin:34px 0 10px;text-wrap:balance;overflow-wrap:anywhere;hyphens:auto;-webkit-hyphens:auto}
  .sog-plate .sog-more h3:first-child{margin-top:4px}
  .sog-plate .sog-more p{margin:0;font-size:19px;line-height:1.55}
  .sog-more dl{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);margin:0;border-top:1px solid rgba(247,239,223,.32)}
  .sog-more :is(dt,dd){margin:0;padding:12px 0;font-size:17px;line-height:1.35;border-bottom:1px solid rgba(247,239,223,.32);color:var(--cream);overflow-wrap:anywhere;hyphens:auto;-webkit-hyphens:auto}
  .sog-more dt{opacity:.8;padding-right:14px}.sog-more dd{font-weight:600}
  .sog-more figure{margin:34px -24px 0}.sog-more figure img{display:block;width:100%;max-height:62vh;object-fit:cover}
  .sog-more figcaption{padding:10px 24px 0;font-size:16px;line-height:1.4;color:var(--cream);opacity:.84}
  .sog-more .sog-go{margin-top:36px}
  .sog-head[data-down]{background:linear-gradient(to bottom,var(--tone) 55%,transparent);padding-bottom:16px}
  .sog-plate[data-kind="page"]{padding-top:calc(34px + env(safe-area-inset-top))}
  .sog-plate[data-kind="page"] .sog-in{margin:auto}
  .sog-plate[data-light]{color:#221a08}
  .sog-plate[data-light] :is(h2,p,b){color:#221a08}
  .sog-entry{display:block;width:100%;text-align:left;padding:16px 0;line-height:1.45;border-top:1px solid var(--sog-line)}
  .sog-ui .sog-entry{font-size:19px;color:var(--sog-ink)}
  .sog-ui .sog-plate .sog-entry{color:inherit;border-color:rgba(34,26,8,.28)}
  .sog-ui .sog-plate:not([data-light]) .sog-entry{border-color:rgba(247,239,223,.3)}
  .sog-entry b{font-weight:700}
  .sog-room[data-page="search"] .sog-entry b{display:block;font-size:22px;line-height:1.2;margin-bottom:4px;color:var(--sog-ink)}
  .sog-room[data-page="search"] .sog-entry{color:var(--sog-soft)}
  .sog-room[data-page="search"] h1{font-size:36px;font-weight:700;letter-spacing:-.02em}
  .sog-ui .sog-plate .sog-entry{font-size:21px;line-height:1.4}
  .sog-sign{position:absolute;right:-.04em;bottom:-.2em;font-family:var(--word);font-size:min(104vw,560px);font-weight:700;line-height:1;letter-spacing:-.06em;opacity:.1;pointer-events:none}
  .sog-ui .sog-year{display:block;font-size:60px;font-weight:700;line-height:1;letter-spacing:-.04em;margin:0 0 8px}
  .sog-quiz .sog-pair{gap:10px;flex-wrap:wrap}
  @media (min-width:800px){.sog-plate[data-kind="topic"] .sog-frame{height:56%}}
  @media (prefers-reduced-motion:no-preference){
    .sog-plate .sog-go,.sog-cover b{animation:sog-in .5s cubic-bezier(.2,.8,.2,1) both}
    @keyframes sog-in{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}
  }

  /* Der Artikel */
  .sog-room[data-page="article"][data-ready]{display:block;padding:0 0 calc(90px + env(safe-area-inset-bottom))}
  .sog-room[data-page="article"] .sog-box{max-width:640px;padding:0 22px}
  .sog-opener{position:relative;display:flex;flex-direction:column;justify-content:flex-end;min-height:min(58vh,540px);background:var(--tone);color:var(--cream);overflow:hidden}
  .sog-opener[data-plain]{min-height:0;padding-top:calc(70px + env(safe-area-inset-top))}
  .sog-opener .sog-pic{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 22%}
  .sog-opener[data-photo]::after{content:'';position:absolute;inset:0;background:linear-gradient(to top,rgba(8,10,16,.9) 0,rgba(8,10,16,.66) 34%,rgba(8,10,16,0) 72%)}
  .sog-opener .sog-in{position:relative;z-index:1;width:100%;max-width:640px;margin:0 auto;padding:26px 22px}
  .sog-opener .sog-mat{flex:1;min-height:260px;position:relative}
  .sog-ui .sog-word{font-size:clamp(36px,11vw,60px);font-weight:700;line-height:1.01;letter-spacing:-.028em;margin:0;color:var(--cream);overflow-wrap:anywhere;hyphens:auto;-webkit-hyphens:auto;text-wrap:balance}
  .sog-ui .sog-sub{font-size:19px;line-height:1.4;margin:12px 0 0;color:var(--cream)}
  .sog-line{position:sticky;top:0;z-index:5;height:4px;margin-bottom:-4px;background:var(--sog-tone);transform-origin:0 50%;transform:scaleX(0)}
  :is(.sog-room[data-page="article"],.sog-sheet) .sog-main{background:var(--tone);color:var(--cream);font-weight:600}
  html[data-sog-dark] :is(.sog-room[data-page="article"],.sog-sheet) .sog-main{background:var(--cream);color:#17130b}
  .sog-room[data-page="article"] :is(.sog-main,.sog-alt){border-radius:10px;text-align:center}
  .sog-room[data-page="article"] .sog-by{margin:22px 0 18px!important;font-size:17px!important}
  .sog-ui .sog-text,.sog-box .sog-text p,.sog-text li{font-size:20px;line-height:1.62}
  .sog-first > p:first-of-type::first-letter{float:left;font-family:var(--word);font-weight:700;font-size:98px;line-height:.78;padding:9px 11px 0 0;color:var(--sog-tone)}
  .sog-box .sog-text a{color:var(--sog-ink);text-decoration:underline;text-decoration-color:var(--sog-tone);text-decoration-thickness:1.5px;text-underline-offset:4px;font-family:inherit}
  .sog-part{border-top:1px solid var(--sog-line)}
  .sog-part:last-of-type{border-bottom:1px solid var(--sog-line);margin-bottom:28px}
  .sog-part summary{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:68px;padding:14px 0;font-size:23px;font-weight:600;letter-spacing:-.01em;line-height:1.2;color:var(--sog-ink);cursor:pointer;list-style:none;-webkit-tap-highlight-color:transparent}
  .sog-part summary::-webkit-details-marker{display:none}
  .sog-part summary > span{font-family:var(--word);flex:1;min-width:0;overflow-wrap:anywhere}
  .sog-part summary small{flex:none;margin:0;font-size:16px}
  .sog-part summary::after{content:'+';flex:none;width:20px;font-size:28px;font-weight:400;line-height:1;text-align:center;color:var(--sog-tone)}
  .sog-part[open] summary::after{content:'–'}
  .sog-part[open] summary{color:var(--sog-tone)}
  .sog-part .sog-text{padding:4px 0 18px}
  .sog-text :is(dl,dd){margin:0 0 12px;font-size:19px;line-height:1.6}
  .sog-text dd{padding-left:18px}
  .sog-text :is(dt,strong){font-weight:700}
  .sog-text h4{font-size:19px;font-weight:700;margin:24px 0 8px;color:var(--sog-ink)}
  .sog-box .sog-text h3{font-weight:700}
  .sog-text figure{margin:4px 0 20px}
  .sog-text img.sog-fig{display:block;max-width:100%;height:auto;max-height:70vh;background:#fff}
  .sog-text figure img.sog-fig{width:100%;object-fit:contain}
  .sog-text figcaption,.sog-text caption{font-size:16px;line-height:1.45;color:var(--sog-soft);padding-top:8px;text-align:left}
  .sog-text td img.sog-fig,.sog-text li img.sog-fig,.sog-text p img.sog-fig{display:inline-block;max-height:120px;width:auto;vertical-align:middle}
  .sog-text img.sog-math{max-width:100%;vertical-align:middle}
  html[data-sog-dark] .sog-text img.sog-math{filter:invert(1)}
  .sog-text :is(td,th) p{margin:0!important}
  .sog-sheet{position:fixed;inset:0;z-index:2147483500;display:flex;flex-direction:column;justify-content:flex-end;background:rgba(0,0,0,.35)}
  .sog-sheet > div{background:var(--sog-card);background-color:var(--sog-paper);color:var(--sog-ink);border-radius:18px 18px 0 0;max-height:78vh;overflow:auto;padding:22px 22px calc(18px + env(safe-area-inset-bottom))}
  .sog-sheet .sog-box{max-width:600px;margin:0 auto}
  .sog-ui button.sog-save{flex:none;width:48px;min-width:48px;min-height:48px;padding:0;display:flex;align-items:center;justify-content:center;color:var(--sog-ink);background:none;border:0}
  .sog-save svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.700;stroke-linejoin:round;transition:transform .3s cubic-bezier(.3,1.800,.5,1)}
  .sog-save[aria-pressed="true"] svg{fill:currentColor;transform:scale(1.080)}
  .sog-title{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}.sog-title h2{min-width:0;overflow-wrap:anywhere}.sog-title .sog-save{margin:-6px -11px 0 0}
  .sog-hit{display:flex;align-items:flex-start;border-top:1px solid var(--sog-line)}.sog-hit .sog-entry{flex:1;min-width:0;border:0}.sog-hit .sog-save{margin:6px -11px 0 2px}
  .sog-sheet h2{font-family:var(--word);letter-spacing:-.015em;font-size:28px;font-weight:700;margin:0 0 10px}
  .sog-sheet :is(.sog-main,.sog-alt){border-radius:10px}
  @media (prefers-reduced-motion:no-preference){.sog-sheet > div{animation:sog-rise .26s cubic-bezier(.2,.8,.2,1)}@keyframes sog-rise{from{transform:translateY(60px);opacity:0}to{transform:none;opacity:1}}}
  .sog-sheet p{font-size:19px;color:var(--sog-ink);margin:0 0 18px}
  .sog-sheet .sog-alt{margin:0 0 10px;text-align:center}
  .sog-big{display:block;max-width:100%;max-height:72vh;margin:0 auto 14px;background:#fff}
  .sog-credit{font-size:15px!important;margin:26px 0 0!important}
  .sog-credit a{font-size:15px!important;text-decoration:underline!important;text-underline-offset:3px}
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
    
    @supports (animation-timeline:view()){
      .sog-room :is(.sog-news,.sog-show,.sog-card,.sog-keep,.sog-hit){animation:sog-reveal linear both;animation-timeline:view();animation-range:entry 0% entry 35%}
      @keyframes sog-reveal{from{opacity:0;transform:translateY(24px) scale(.97)}}
    }
  }
  `;
  // Wikipedia könnte eingefügte Stile verbieten, dann greift der zweite Weg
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
  const KOMPASS_APP = 'wikipedia';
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
      if (k === 'onclick') n.addEventListener('click', v);
      else if (k in n && k !== 'style') n[k] = v;
      else n.setAttribute(k, v);
    }
    n.append(...kids);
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
  let room = null;
  let doorView = 'door';
  const scrolls = new Map();
  // Der Weg von Artikel zu Artikel steckt im Verlauf, beim Zurückgehen stimmt er von selbst
  const trail = () => history.state?.sogTrail || [];
  function go(path, next = []) {
    closeSheet();
    closeLayer();
    if (view.page === 'original') { location.assign(path); return; }
    if (room) scrolls.set(location.href, room.scrollTop);
    history.pushState({ sogTrail: next }, '', path);
    route();
  }
  const goHome = () => { doorView = 'door'; if (view.page === 'home') { closeLayer(); render(); } else go(HOME); };
  const goSheet = () => { if (LANG === 'de') go(HOME + '?ansicht=blatt'); else location.assign('https://de.wikipedia.org/wiki/Wikipedia:Hauptseite?ansicht=blatt'); };
  const search = (q) => go('/w/index.php?title=' + (LANG === 'de' ? 'Spezial:Suche' : 'Special:Search') + '&search=' + encodeURIComponent(q), []);
  const openArticle = (t, next = []) => go(wikiPath(t), next);
  function goOriginal() {
    try { sessionStorage.setItem(ORIG, location.pathname); } catch { /* egal */ }
    location.reload();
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

  // ───────────── Daten von Wikipedia ─────────────
  async function api(params) {
    const x = await fetch('/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params }), { headers: { Accept: 'application/json' } });
    if (x.status === 429) throw Object.assign(new Error('429'), { wait: true });
    if (!x.ok) throw new Error(String(x.status));
    const j = await x.json();
    if (j.error) throw Object.assign(new Error(j.error.code), { gone: /missingtitle|invalidtitle|nosuchpage/.test(j.error.code), wait: /ratelimit|maxlag/.test(j.error.code) });
    return j;
  }
  // Einleitungen kommen mit leeren Klammern, wo Lautschrift stand
  const tidy = (t) => (t || '').replace(/\s+/g, ' ').replace(/\(\s*[,;]\s*/g, '(').replace(/\s*\(\s*\)/g, '').replace(/ ([,.;])/g, '$1').trim();
  // Ganze Sätze bis zur gewünschten Länge. Abkürzungen und „26. Dezember“ beenden keinen Satz.
  function sentences(text, max) {
    const t = tidy(text);
    if (t.length <= max) return t;
    let end = 0;
    for (const m of t.matchAll(/[.!?]["“)]?\s+(?=[A-ZÄÖÜ„"])/g)) {
      const word = /(\S+)$/.exec(t.slice(0, m.index))?.[1] || '';
      if (/^\(?(\d{1,2}|[A-Za-z]|bzw|ca|geb|gest|Dr|Prof|St|Nr|Jh|Jhd|sog|lat|engl|griech|franz|vgl|etc|usw|Mio|Mrd|Chr)$/.test(word) || /\.[A-Za-z]$/.test(word)) continue;
      if (m.index + 1 > max) break;
      end = m.index + m[0].trimEnd().length;
    }
    return end > 40 ? t.slice(0, end) : t.slice(0, max).replace(/\s+\S*$/, '') + ' …';
  }
  const ABOUT = { prop: 'extracts|pageimages|description', exintro: '1', explaintext: '1', exlimit: 'max', piprop: 'thumbnail', pithumbsize: '960', pilimit: 'max' };
  const card = (p) => ({ t: p.title, x: tidy(p.extract), d: p.description || '', img: p.thumbnail?.source || '' });
  async function about(title) {
    const j = await api({ action: 'query', redirects: '1', titles: title, ...ABOUT });
    const p = j.query?.pages?.[0];
    return p && !p.missing ? card(p) : null;
  }

  // ───────────── Links verstehen ─────────────
  function articleOf(href) {
    if (!href || href[0] === '#') return null;
    let u;
    try { u = new URL(href.replace(/^\.\//, '/wiki/'), location.origin); } catch { return null; }
    if (!new RegExp(`^${LANG}\\.(m\\.)?wikipedia\\.org$`).test(u.hostname) || u.searchParams.has('redlink')) return null;
    const v = parse(u.pathname + u.search);
    return v.page === 'article' ? v.title : null;
  }

  // ───────────── Ein Artikel: fremdes HTML wird nie eingesetzt, nur erlaubte Elemente nachgebaut ─────────────
  const TAGS = { P: 'p', UL: 'ul', OL: 'ol', LI: 'li', DL: 'dl', DT: 'dt', DD: 'dd', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', CODE: 'code', PRE: 'pre', BLOCKQUOTE: 'blockquote', BR: 'br', SUP: 'sup', SUB: 'sub',
    H3: 'h3', H4: 'h4', H5: 'h4', H6: 'h4', TABLE: 'table', CAPTION: 'caption', THEAD: 'thead', TBODY: 'tbody', TR: 'tr', TD: 'td', TH: 'th', FIGURE: 'figure', FIGCAPTION: 'figcaption' };
  const DROP = ['script', 'style', 'link', 'meta', 'iframe', 'object', 'audio', 'video', 'form', 'input', 'button', '.mw-editsection', 'sup.reference', '.reference', '.references', '.mw-references-wrap', '.reflist',
    '#toc', '.toc', '.navbox', '.NavFrame', '.navbar', '.noprint', '.metadata', '.ambox', '.hatnote', '.hauptartikel', '.sistersitebox', '.catlinks', '#normdaten', '.normdaten', '.mw-empty-elt', '.ext-phonos', '.mw-kartographer-maplink',
    '#Vorlage_Exzellent', '#Vorlage_Lesenswert', '#artikelstadium', '.magnify', '.error', '.geo-microformat', '#coordinates', '.coordinates'].join(',');
  const FACTS = '.infobox,table[class*="infobox"],[id^="Vorlage_Infobox"],table.toptextcells.float-right,.taxobox';
  const SKIP = /^(einzelnachweise|weblinks?|literatur|siehe auch|anmerkungen|quellen|fußnoten|belege|references|external links|see also|further reading|notes|citations|bibliography|sources|notes and references|footnotes)\b/i;
  const picture = (src) => { try { const u = new URL(src, location.origin); return u.protocol === 'https:' && /(^|\.)(wikimedia|wikipedia)\.org$/.test(u.hostname) ? u.href : ''; } catch { return ''; } };
  function rebuild(nodes) {
    const out = el('div', { className: 'sog-text' });
    const walk = (n, to) => {
      if (n.nodeType === 3) { to.append(n.nodeValue); return; }
      if (n.nodeType !== 1 || n.matches(DROP) || /display:\s*none/i.test(n.getAttribute('style') || '')) {
        if (!(n.nodeType === 1 && n.matches('math'))) return;
      }
      if (n.matches('math,annotation')) return;
      if (n.tagName === 'IMG') {
        const math = /mwe-math/.test(n.className);
        const big = (n.getAttribute('srcset') || '').split(',').map((x) => x.trim().split(/\s+/)[0]).filter(Boolean).pop();
        const src = picture((!math && big) || n.getAttribute('src') || '');
        if (!src || (!math && Number(n.getAttribute('width')) > 0 && Number(n.getAttribute('width')) < 40)) return; // winzige Symbole
        const i = el('img', { className: math ? 'sog-math' : 'sog-fig', src, alt: n.getAttribute('alt') || '', loading: 'lazy' });
        if (math) for (const k of ['width', 'height', 'verticalAlign']) i.style[k] = n.style[k];
        else for (const k of ['width', 'height']) if (n.getAttribute(k)) i.setAttribute(k, n.getAttribute(k));
        to.append(i);
        return;
      }
      if (n.tagName === 'A') {
        const t = n.classList.contains('new') || n.querySelector('img') ? null : articleOf(n.getAttribute('href'));
        const a = t ? el('a', { href: wikiPath(t), 'data-title': t }) : to;
        for (const c of n.childNodes) walk(c, a);
        if (t && a.textContent.trim()) to.append(a);
        return;
      }
      const thumb = n.tagName === 'DIV' && n.classList.contains('thumb');
      const tag = thumb ? 'figure' : n.classList.contains('thumbcaption') ? 'figcaption' : TAGS[n.tagName];
      const next = tag ? document.createElement(tag) : to;
      if (tag === 'td' || tag === 'th') for (const k of ['colspan', 'rowspan']) if (Number(n.getAttribute(k)) > 1) next.setAttribute(k, n.getAttribute(k));
      for (const c of n.childNodes) walk(c, next);
      if (tag && (tag === 'br' || tag === 'td' || tag === 'th' || next.textContent.trim() || next.querySelector('img'))) to.append(next);
    };
    for (const n of nodes) walk(n, out);
    return out;
  }
  const words = (n) => n.textContent.split(/\s+/).filter(Boolean).length;
  function dissect(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const top = doc.querySelector('.mw-parser-output') || doc.body;
    const facts = [...top.querySelectorAll(FACTS)].filter((n) => !n.parentElement.closest(FACTS));
    for (const f of facts) f.remove();
    const blocks = [];
    const flat = (n) => { for (const c of [...n.childNodes]) if (c.nodeType === 1 && c.tagName === 'SECTION') flat(c); else blocks.push(c); };
    flat(top);
    const parts = [{ title: '', nodes: [] }];
    for (const n of blocks) {
      const h = n.nodeType === 1 && (n.tagName === 'H2' ? n : n.matches('.mw-heading2,.mw-heading') && n.querySelector(':scope > h2'));
      if (h && !h.closest('#toc,.toc')) { const c = h.cloneNode(true); c.querySelectorAll('.mw-editsection').forEach((x) => x.remove()); parts.push({ title: c.textContent.trim(), nodes: [] }); } else parts[parts.length - 1].nodes.push(n);
    }
    const built = parts.filter((p) => !SKIP.test(p.title)).map((p) => ({ title: p.title, node: rebuild(p.nodes) })).filter((p, i) => !i || p.node.textContent.trim() || p.node.querySelector('img'));
    const intro = built.shift().node;
    const box = facts.length ? rebuild(facts.slice(0, 1)) : null;
    return { intro, parts: built, facts: box && box.textContent.trim() ? box : null, words: words(intro) + built.reduce((a, p) => a + words(p.node), 0) };
  }

  // Fotos füllen die Fläche, Zeichnungen und Karten liegen frei auf hellem Grund
  function plate(src) {
    const u = picture(src);
    if (!u) return null;
    const pic = el('img', { className: 'sog-pic', crossOrigin: 'anonymous', src: u, alt: '', decoding: 'async' });
    if (/\.(svg|png|gif)(\.png)?($|\?)/i.test(u)) pic.setAttribute('data-drawn', '');
    return pic;
  }
  // Holt die kräftigste Farbe aus dem Foto und dunkelt sie ab, bis cremefarbene Schrift darauf gut lesbar ist
  const CREAM = [247, 239, 223];
  const tones = new Map();
  function toneFrom(pic) {
    if (tones.has(pic.src)) return tones.get(pic.src);
    let out = null;
    try {
      const c = el('canvas', { width: 32, height: 32 });
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(pic, 0, 0, 32, 32);
      const d = g.getImageData(0, 0, 32, 32).data;
      const bins = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
      for (let i = 0; i < d.length; i += 4) {
        const [R, G, B] = [d[i], d[i + 1], d[i + 2]];
        const hi = Math.max(R, G, B);
        const lo = Math.min(R, G, B);
        const sat = hi ? (hi - lo) / hi : 0;
        const h = hi === lo ? 0 : hi === R ? ((G - B) / (hi - lo) + 6) % 6 : hi === G ? (B - R) / (hi - lo) + 2 : (R - G) / (hi - lo) + 4;
        const w = sat * sat * Math.min(1, hi / 90) + 0.002;
        const b = bins[Math.floor(h * 2) % 12];
        b[0] += R * w; b[1] += G * w; b[2] += B * w; b[3] += w;
      }
      const best = bins.sort((a, b) => b[3] - a[3])[0];
      let col = best.slice(0, 3).map((x) => x / best[3]);
      const mean = (col[0] + col[1] + col[2]) / 3;
      if ((Math.max(...col) - Math.min(...col)) / Math.max(1, ...col) < 0.2) throw new Error('grau'); // dann lieber die Themenfarbe
      col = col.map((x) => Math.min(255, Math.max(0, mean + (x - mean) * 1.25)));
      for (let i = 0; i < 60 && contrast(CREAM, col) < 8.5; i++) col = col.map((x) => x * 0.94);
      out = css(col);
    } catch { /* Graues Foto oder kein Zugriff: die feste Farbe bleibt */ }
    tones.set(pic.src, out);
    return out;
  }
  function colour(pic, box, then) {
    if (!pic || pic.hasAttribute('data-drawn')) return;
    const go1 = () => { const t = toneFrom(pic); if (t) { box.style.setProperty('--tone', t); then?.(t); } };
    if (pic.complete && pic.naturalWidth) go1(); else pic.addEventListener('load', go1, { once: true });
  }
  const toneOf = (t, label) => TONES[label] || Object.values(TONES)[[...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7) % Object.keys(TONES).length];
  function tint(hex) {
    const paper = (document.documentElement.style.getPropertyValue('--sog-paper').match(/[\d.]+/g) || [230, 229, 224]).map(Number);
    document.documentElement.style.setProperty('--tone', hex);
    let c = hex[0] === '#' ? rgb(hex) : hex.match(/[\d.]+/g).map(Number);
    document.documentElement.style.setProperty('--sog-tone', contrast(c, paper) >= 4.5 ? css(c) : contrast(rgb('#e2bd74'), paper) >= 4.5 ? '#e2bd74' : 'var(--sog-ink)');
  }

  let article = null;
  async function loadArticle(title) {
    const extra = about(title).catch(() => null);
    const j = await api({ action: 'parse', page: title, prop: 'text', redirects: '1', disableeditsection: '1', disablelimitreport: '1', disabletoc: '1' });
    const a = dissect(j.parse.text);
    const p = [...a.intro.querySelectorAll('p')].map((x) => x.textContent).find((x) => x.trim().length > 60) || '';
    const x = await extra;
    article = { t: j.parse.title, say: sentences(p, 320), img: x?.img || '', d: x?.d || '', ...a };
  }
  const minutes = (n) => { const m = Math.max(1, Math.round(n / 200)); return m === 1 ? '1 Minute' : `${m} Minuten`; };
  function articleView() {
    const a = article;
    const short = a.words < 500;
    const part = (title, node, open, info) => {
      const d = el('details', { className: 'sog-part' }, el('summary', {}, el('span', {}, title), el('small', {}, info)), node);
      d.open = open;
      return d;
    };
    const parts = a.parts.map((p) => part(p.title, p.node, short, minutes(words(p.node))));
    const all = btn('Alles aufklappen', () => { for (const d of room.querySelectorAll('.sog-part')) d.open = true; all.remove(); });
    a.intro.classList.add('sog-first');
    // Erst der Text, dann das erste Bild. Ist es dasselbe wie oben, fällt es weg.
    const p1 = [...a.intro.children].find((x) => x.tagName === 'P' && x.textContent.trim().length > 60);
    const file = (u) => decode((u || '').split('/').pop()).replace(/^\d+px-/, '');
    for (const f of [...a.intro.children].filter((x) => x.tagName === 'FIGURE')) {
      if (a.img && file(f.querySelector('img')?.src) === file(a.img)) f.remove();
      else if (p1 && f.compareDocumentPosition(p1) & Node.DOCUMENT_POSITION_FOLLOWING) p1.after(f);
    }
    return [
      el('p', { className: 'sog-by' }, a.words < 200 ? 'Kurzer Eintrag' : `Das Wichtigste in ${minutes(words(a.intro))}${a.parts.length && !short ? `, alles in ${minutes(a.words)}` : ''}`),
      a.intro,
      ...(a.facts ? [part('Steckbrief', a.facts, false, '')] : []),
      ...parts,
      ...(parts.length > 1 && !short ? [all] : []),
      kAsk({ id: a.t, title: a.t }),
      btn('Fertig gelesen', endCard, true),
      btn('Originalseite mit allen Belegen', goOriginal),
      el('p', { className: 'sog-credit' }, 'Text: Wikipedia, ', el('a', { href: `/w/index.php?title=${encodeURIComponent(a.t)}&action=history`, 'data-out': '' }, 'Autoren'), ', Lizenz ', el('a', { href: 'https://creativecommons.org/licenses/by-sa/4.0/deed.de', 'data-out': '', target: '_blank', rel: 'noopener noreferrer' }, 'CC BY-SA 4.0'), '. Gekürzte Darstellung.')];
  }

  function opener() {
    const a = article;
    const tone = toneOf(a.t);
    const pic = plate(a.img);
    const drawn = pic?.hasAttribute('data-drawn');
    const text = el('div', { className: 'sog-in' }, el('h1', { className: 'sog-word', lang: LANG }, a.t), ...(a.d ? [el('p', { className: 'sog-sub' }, a.d)] : []));
    const box = el('div', { className: 'sog-opener', style: `--tone:${tone}`, ...(!pic ? { 'data-plain': '' } : drawn ? {} : { 'data-photo': '' }) }, ...(drawn ? [el('div', { className: 'sog-mat' }, pic)] : pic ? [pic] : []), text);
    pic?.addEventListener('error', () => { (drawn ? pic.parentElement : pic).remove(); box.removeAttribute('data-photo'); box.setAttribute('data-plain', ''); });
    tint(tone);
    colour(pic, box, tint);
    return box;
  }

  // ───────────── Kurz erklärt: ein Tipp auf einen Begriff, ohne den Artikel zu verlassen ─────────────
  let sheet = null;
  function closeSheet() { sheet?.remove(); sheet = null; }
  function explain(title) {
    closeSheet();
    const text = el('p', { 'aria-live': 'polite' }, 'Wird nachgeschlagen.');
    const head = el('h2', { lang: LANG }, title);
    const from = trail();
    const mine = sheet = el('div', { className: 'sog-ui sog-sheet', role: 'dialog', 'aria-label': 'Kurz erklärt' }, el('div', {}, el('div', { className: 'sog-box' }, el('div', { className: 'sog-title' }, head, saveButton(title)), text,
      btn('Weiter im Text', closeSheet, true),
      btn('Ganzen Artikel lesen', () => jump(title, from)))));
    sheet.addEventListener('click', (e) => { if (e.target === mine) closeSheet(); });
    document.documentElement.append(sheet);
    about(title).then((x) => {
      if (sheet !== mine) return;
      if (x) head.textContent = x.t;
      text.textContent = x?.x ? sentences(x.x, 380) : x?.d || 'Dazu gibt es keine kurze Erklärung.';
    }).catch(() => { if (sheet === mine) text.textContent = 'Das hat gerade nicht geklappt.'; });
  }
  function jump(title, from) {
    const next = [...from, article.t];
    closeSheet();
    if (next.length % cfg.jumps) { openArticle(title, next); return; }
    const back = () => history.go(-(next.length - 1));
    openLayer(el('h2', {}, `Das wäre Sprung ${next.length}.`),
      el('p', {}, `Angefangen hast du bei „${next[0]}“. Suchst du noch etwas Bestimmtes?`),
      ...(next.length > 1 ? [btn(`Zurück zu „${next[0]}“`, () => { closeLayer(); back(); }, true)] : []),
      btn(`Ja, weiter zu „${title}“`, () => openArticle(title, next)),
      btn('Später, auf die Merkliste', () => { closeLayer(); if (!onList(title)) toggleList({ t: title }, updateBar); }));
  }

  // ───────────── Merkliste und Gelesenes ─────────────
  const list = () => load('list', []);
  // Dasselbe Lesezeichen wie in Zeitung und Programm: leer heißt nicht vorgemerkt, gefüllt heißt vorgemerkt
  const burst = (b) => { b.classList.remove('sog-burst'); void b.offsetWidth; b.classList.add('sog-burst'); setTimeout(() => b.classList.remove('sog-burst'), 700); };
  function saveButton(t, after, keep = {}) {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    const p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', 'M18.500 21 12 16.300 5.500 21V5A2.300 2.300 0 0 1 7.800 2.700h8.400A2.300 2.300 0 0 1 18.500 5z');
    s.append(p);
    const b = el('button', { type: 'button', className: 'sog-save' }, s);
    const paint = () => { const on = onList(t); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? `${t} ist vorgemerkt, antippen zum Entfernen` : `${t} vormerken`); };
    paint();
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); burst(b); toggleList({ ...keep, t }, () => { paint(); after?.(); updateBar(); }); });
    return b;
  }
  // Teilen: das gewohnte iPhone-Symbol, ruft navigator.share direkt im Tipp auf, sonst Link kopieren
  function shareButton(title, url) {
    const kId = (/\/wiki\/([^?#]+)/.exec(url) || [])[1];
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
      if (kId) kNote('teilen', { id: plain(decode(kId)), title, channel: '' });
      if (typeof navigator.share !== 'function') { copy(); return; }
      navigator.share({ title, url }).catch((err) => { if (err?.name !== 'AbortError') copy(); });
    });
    return b;
  }
  const onList = (t) => list().some((x) => x.t === t);
  const drop = (t) => save('list', list().filter((x) => x.t !== t));
  function toggleList(v, then) {
    if (onList(v.t)) { drop(v.t); then(); return; }
    const add = () => { save('list', [...list(), { ...v, lang: LANG, at: v.at || Date.now() }]); kNote('merken', { id: v.t, title: v.t }); then(); };
    if (list().length < LIST_MAX) { add(); return; }
    closeSheet();
    openLayer(el('h2', {}, 'Deine Merkliste ist voll.'), el('p', {}, 'Welcher Artikel soll dafür raus?'),
      ...list().map((x) => btn(x.t, () => { drop(x.t); add(); closeLayer(); })), btn('Keiner, dann eben nicht', closeLayer, true));
  }
  const learned = () => load('learned', []);
  const isRead = (t) => learned().some((x) => x.t === t);
  function endCard() {
    const a = article;
    const all = learned();
    const old = all.find((x) => x.t === a.t);
    if (old) { old.at = Date.now(); old.step = Math.min(old.step, RECALL.length); } else all.push({ t: a.t, say: a.say, at: Date.now(), step: 0, lang: LANG });
    save('learned', all.slice(-300));
    if (onList(a.t)) drop(a.t);
    const b = visit();
    save('visit', { ...b, videos: b.videos + 1 });
    const finish = () => {
      const s = sheetNow();
      openLayer(el('h2', {}, 'Fertig.'),
        el('p', {}, `Es ist ${hhmm(Date.now())}, heute bisher ${mins(today().watch + today().browse)} In ein paar Tagen fragt dich dein Blatt, was du noch weißt.`),
        btn('Wikipedia schließen', leave, true), ...(openedNow().cur?.t === a.t ? [btn('Zurück zu den Vorschlägen', () => go(HOME + '?ansicht=zufall'))] : s ? [btn('Zurück zum Blatt', goSheet)] : []), btn('Zum Eingang', goHome), btn('Beim Artikel bleiben', () => { closeLayer(); updateBar(); }));
    };
    const pause = () => { if (breathDue()) breathe(finish); else finish(); };
    const q = view.q0;
    openLayer(...(q ? [el('p', {}, `Du wolltest wissen: „${q}“`), el('h2', {}, 'Hast du deine Antwort?')] : [el('h2', {}, 'Was würdest du heute jemandem davon erzählen?'), el('p', {}, 'Ein Satz im Kopf reicht.')]), btn('Weiter', pause, true));
  }

  // ───────────── Das Blatt des Tages ─────────────
  function sheetSlot() {
    const d = new Date();
    const h = d.getHours();
    if (h < SLOTS[0][0]) { d.setDate(d.getDate() - 1); return { day: dayKey(d), slot: SLOTS.length - 1 }; }
    return { day: dayKey(d), slot: SLOTS.filter((x) => x[0] <= h).length - 1 };
  }
  const nextSheet = () => { const n = SLOTS[sheetSlot().slot + 1]; return n ? `um ${n[0]} Uhr` : `morgen früh um ${SLOTS[0][0]} Uhr`; };
  // Wer gerade blättert, behält sein Blatt, auch wenn inzwischen ein neues erschienen ist
  let turning = 0;
  const sheetNow = () => { const s = load('sheet', null); const x = sheetSlot(); return s && ((s.day === x.day && s.slot === x.slot) || (s.slot !== undefined && Date.now() - turning < 15 * 60e3)) ? s : null; };
  // Die Hauptseite: feste Kennungen zuerst, sonst die Überschrift
  function mainPart(doc, ids, re) {
    for (const id of ids) { const n = doc.getElementById(id); if (n) return n; }
    const h = [...doc.querySelectorAll('h1,h2,h3,.mw-heading')].find((n) => re.test(n.textContent.trim()));
    if (!h) return null;
    let n = h;
    while (n.parentElement && n.parentElement !== doc.body && n.textContent.trim().length < h.textContent.trim().length + 80) n = n.parentElement;
    return n;
  }
  const firstLink = (n) => {
    const as = [...n.querySelectorAll('b a[href],strong a[href]'), ...n.querySelectorAll('a[href]')].map((a) => articleOf(a.getAttribute('href'))).filter(Boolean);
    return as.find((t) => !/^\d{1,4}( v\. Chr\.)?$|^\d{1,2}\. \p{L}+$/u.test(t)) || null;
  };
  function lineOf(li) {
    const c = li.cloneNode(true);
    c.querySelectorAll('style,script,.noprint,sup.reference').forEach((x) => x.remove());
    return { t: firstLink(c), x: tidy(c.textContent).replace(/^(\d{1,4})\s*[:–-]\s*/, '$1: ') };
  }
  const lines = (n, max) => (n ? [...n.querySelectorAll('li')].filter((li) => !li.querySelector('li')).map(lineOf).filter((x) => x.t && x.x.length > 30 && x.x.length < 420).slice(0, max) : []);
  const mixed = (a) => a.map((x) => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  // Bekanntes zuerst: Wikipedia sagt, wie oft ein Artikel zuletzt gelesen wurde
  async function famous(all) {
    const some = mixed(all).slice(0, 50);
    if (some.length < 5) return some;
    try {
      const j = await api({ action: 'query', prop: 'pageviews', pvipdays: '5', titles: [...new Set(some.map((x) => x.t))].join('|') });
      const n = new Map((j.query?.pages || []).map((p) => [p.title, Object.values(p.pageviews || {}).reduce((a, b) => a + (b || 0), 0)]));
      return mixed(some.sort((a, b) => (n.get(b.t) || 0) - (n.get(a.t) || 0)).slice(0, 14));
    } catch { return some; }
  }
  // Die Seite zum heutigen Datum: was geschah, wer wurde geboren
  async function dayPage(day) {
    const d = new Date(day + 'T12:00:00');
    const j = await api({ action: 'parse', page: `${d.getDate()}. ${d.toLocaleDateString('de-DE', { month: 'long' })}`, prop: 'text', disablelimitreport: '1' });
    const doc = new DOMParser().parseFromString(j.parse.text, 'text/html');
    const out = { past: [], born: [] };
    let to = null;
    for (const n of doc.querySelectorAll('h2,li')) {
      if (n.closest('#toc,.toc')) continue;
      if (n.tagName === 'H2') { to = /^Ereignisse/i.test(n.textContent.trim()) ? out.past : /^Geboren/i.test(n.textContent.trim()) ? out.born : null; continue; }
      if (!to || n.querySelector('li')) continue;
      const x = lineOf(n);
      if (x.t && /^\d{3,4}: /.test(x.x) && x.x.length > 30 && x.x.length < 300) to.push(x);
    }
    return { past: await famous(out.past), born: await famous(out.born) };
  }
  // Der Überblick zum Runterscrollen: Eckdaten, die ganze Einleitung, ein zweites Bild und jedes große Kapitel in zwei Sätzen
  async function digest(c, shown) {
    const j = await api({ action: 'parse', page: c.t, prop: 'text', redirects: '1', disableeditsection: '1', disablelimitreport: '1', disabletoc: '1' });
    const a = dissect(j.parse.text);
    for (const x of a.facts ? a.facts.querySelectorAll('br') : []) x.replaceWith(', ');
    const facts = [...(a.facts?.querySelectorAll('tr') || [])].map((tr) => {
      const [k, v, more] = [...tr.children].map((x) => tidy(x.textContent));
      return more || !k || !v ? null : [k.replace(/:$/, ''), v];
    }).filter((x) => x && x[0].length < 36 && x[1].length < 90 && !/koordinat|website|commons|^bild|^karte|gemeindeschl|vorwahl|kfz|nummer$/i.test(x[0])).slice(0, 6);
    const rest = tidy(c.x).slice(shown.length).trim();
    const text = rest.length > 60 ? sentences(rest, 760) : '';
    const parts = [];
    for (const p of a.parts) {
      const t = [...p.node.querySelectorAll('p')].map((x) => tidy(x.textContent)).find((x) => x.length > 90 && !/[:]$/.test(x));
      if (t && parts.length < 5) parts.push([p.title, sentences(t, 250)]);
    }
    const file = (u) => decode((u || '').split('/').pop()).replace(/^\d+px-/, '');
    const fig = [a.intro, ...a.parts.map((p) => p.node)].flatMap((n) => [...n.querySelectorAll('figure')]).map((x) => ({ img: x.querySelector('img')?.getAttribute('src') || '', cap: tidy(x.querySelector('figcaption')?.textContent), w: Number(x.querySelector('img')?.getAttribute('width')) || 0 }))
      .find((x) => x.img && x.cap && x.w >= 150 && !/\.svg|\.gif/i.test(x.img) && file(x.img) !== file(c.img));
    return { facts, text, parts, fig: fig ? { img: fig.img, cap: sentences(fig.cap, 150) } : null, words: a.words };
  }
  async function frontPage() {
    const j = await api({ action: 'parse', page: 'Wikipedia:Hauptseite', prop: 'text', disablelimitreport: '1' });
    const doc = new DOMParser().parseFromString(j.parse.text, 'text/html');
    const lead = mainPart(doc, ['hauptseite-artikel'], /^artikel des tages/i);
    return { lead: lead && firstLink(lead), know: lines(mainPart(doc, ['hauptseite-schongewusst'], /^schon gewusst/i), 4), past: lines(mainPart(doc, ['hauptseite-ereignisse'], /^was geschah/i), 5) };
  }
  // Zweite Quelle, falls die Hauptseite anders aussieht als erwartet
  async function feed() {
    const [y, m, d] = sheetSlot().day.split('-');
    const x = await fetch(`/api/rest_v1/feed/featured/${y}/${m}/${d}`);
    if (!x.ok) throw new Error(String(x.status));
    const j = await x.json();
    const name = (p) => plain(p?.titles?.normalized || p?.normalizedtitle || p?.title || '');
    return { lead: name(j.tfa), past: (j.onthisday || []).map((o) => ({ t: name(o.pages?.[0]), x: `${o.year}: ${tidy(o.text)}` })).filter((o) => o.t).slice(0, 3) };
  }
  // Nur ausgezeichnete Artikel, zufällig gezogen
  const GOOD = 'incategory:"Wikipedia:Exzellent|Wikipedia:Lesenswert"';
  async function draw(query, taken, sort = 'random') {
    const j = await api({ action: 'query', generator: 'search', gsrsearch: `${GOOD} ${query}`.trim(), gsrsort: sort, gsrlimit: '12', gsrnamespace: '0', ...ABOUT });
    const all = (j.query?.pages || []).sort((a, b) => a.index - b.index).map(card).filter((c) => c.x.length > 80 && !taken.has(c.t));
    if (sort !== 'random') all.sort(() => Math.random() - 0.5);
    return all.sort((a, b) => !!b.img - !!a.img); // eine Tafel lebt vom Bild
  }
  async function fromTopic([label, topic, wordsFor], taken) {
    for (const [q, sort] of [...(topic ? [[`articletopic:${topic}`, 'random']] : []), [wordsFor, 'random'], [wordsFor, 'relevance']]) {
      try { const c = (await draw(q, taken, sort))[0]; if (c) return { ...c, label }; } catch (e) { if (e.wait) throw e; }
    }
    return null;
  }
  const topicsOn = () => { const off = new Set(load('topics', [])); const on = TOPICS.filter((x) => !off.has(x[0])); return on.length ? on : TOPICS; };
  let press = null;
  const printing = () => (press = press || printSheet().finally(() => { press = null; }));
  async function printSheet() {
    if (sheetNow()) return;
    sheetAt = 0;
    const old = load('sheet', null);
    const at = sheetSlot();
    const taken = new Set([...(old?.printed || []), ...learned().map((x) => x.t)]);
    // Fakten zum Tag wiederholen sich nicht, solange es derselbe Tag ist
    const seen = new Set(old?.day === at.day ? old.seen || [] : []);
    const key = (x) => x.x.slice(0, 40);
    const fresh = (list, n) => (list || []).filter((x) => !seen.has(key(x))).slice(0, n);
    const [front, dated] = await Promise.all([frontPage().catch((e) => { if (e.wait) throw e; return {}; }), dayPage(at.day).catch(() => ({ past: [], born: [] }))]);
    if (!front.lead || !(front.past?.length || dated.past.length)) {
      const f = await feed().catch(() => ({}));
      front.lead = front.lead || f.lead;
      if (!front.past?.length) front.past = f.past;
    }
    // Der Artikel des Tages führt das erste Blatt an, danach ein anderer ausgezeichneter
    let lead = front.lead && !(old?.printed || []).includes(front.lead) ? await about(front.lead).catch(() => null) : null;
    if (lead) taken.add(lead.t);
    // Jedes Blatt hat andere Themen, reihum, damit alle drankommen
    const on = topicsOn();
    const no = (old?.no || 0) + 1;
    const turn = Array.from({ length: on.length }, (_, i) => on[((no - 1) * cfg.picks + i) % on.length]);
    const picks = [];
    let last = null;
    for (const x of turn) {
      if (picks.length >= cfg.picks) break;
      const c = await fromTopic(x, taken).catch((e) => { last = e; return null; });
      if (c) { taken.add(c.t); picks.push(c); }
      if (last?.wait) break;
    }
    const pool = last?.wait ? [] : await draw('', taken).catch(() => []);
    if (!lead) lead = pool.shift() || (picks.length > 1 ? picks.shift() : null);
    if (lead) taken.add(lead.t);
    const know = fresh(front.know, 4);
    if (!lead && !picks.length && !know.length) throw last || new Error('leer');
    // In einem Satz: vier gute Artikel, jeder in seinem ersten Satz
    const short = mixed(pool.filter((x) => !taken.has(x.t))).map((x) => ({ t: x.t, x: [80, 130, 200].map((n) => sentences(x.x, n)).find((y) => !y.endsWith('…')) })).filter((x) => x.x).slice(0, 4);
    const byYear = (a) => a.sort((x, y) => parseInt(x.x, 10) - parseInt(y.x, 10));
    const past = byYear(fresh([...new Map([...mixed(front.past || []), ...dated.past].map((x) => [x.t, x])).values()], 4));
    const born = byYear(fresh(dated.born, 4));
    const small = async (c, max) => { const x = sentences(c.x, max); return { t: c.t, label: c.label, d: c.d, img: c.img, x, more: last?.wait ? null : await digest(c, x).catch(() => null) }; };
    const [top, ...rest] = await Promise.all([lead ? small(lead, 230) : null, ...picks.map((c) => small(c, 300))]);
    save('sheet', { ...at, no, lead: top, picks: rest, know, past, born, short,
      seen: [...seen, ...[...know, ...past, ...born].map(key)],
      printed: [...(old?.printed || []), ...[lead, ...picks, ...short].filter(Boolean).map((x) => x.t)].slice(-1500) });
  }
  // Der Begriff steht fett im Satz, wie im Lexikon
  function entry(v, year) {
    const text = year ? v.x.replace(/^\d{1,4}: /, '') : v.x;
    const at = text.toLowerCase().indexOf(v.t.replace(/ \(.*\)$/, '').toLowerCase());
    const n = v.t.replace(/ \(.*\)$/, '').length;
    const y = year && /^(\d{1,4}): /.exec(v.x)?.[1];
    return el('a', { className: 'sog-entry', href: wikiPath(v.t), 'data-title': v.t, 'data-read': String(isRead(v.t)) }, ...(y ? [el('span', { className: 'sog-year' }, y)] : []),
      ...(at < 0 ? [text] : [text.slice(0, at), el('b', {}, text.slice(at, at + n)), text.slice(at + n)]));
  }
  const DAY = 864e5;
  const dueNow = () => learned().filter((x) => x.step < RECALL.length && x.say && Date.now() - x.at > RECALL[x.step] * DAY && (x.lang || 'de') === LANG).sort((a, b) => a.at - b.at)[0];
  function quiz() {
    const x = dueNow();
    if (!x) return [];
    const days = Math.round((Date.now() - x.at) / DAY);
    const box = el('div', { className: 'sog-quiz' });
    const step = (up) => { const all = learned(); const y = all.find((z) => z.t === x.t); if (y) { y.step = up ? y.step + 1 : 0; y.at = Date.now(); } save('learned', all); };
    box.append(el('p', {}, `Vor ${days} Tagen hast du „${x.t}“ gelesen. Was fällt dir dazu noch ein?`), el('button', { type: 'button', className: 'sog-go', onclick: () => {
      box.replaceChildren(el('p', {}, x.say), el('div', { className: 'sog-pair' },
        el('button', { type: 'button', className: 'sog-go', onclick: () => { step(true); box.replaceChildren(el('p', {}, 'Sitzt. Ich frage später noch einmal.')); } }, 'Wusste ich'),
        el('button', { type: 'button', className: 'sog-go', 'data-read': 'true', onclick: () => { step(false); openArticle(x.t); } }, 'Nochmal lesen')));
    } }, 'Auflösen'));
    return [page('Weißt du es noch?', '#33305f', [box])];
  }
  const page = (title, tone, kids, light, sign) => el('section', { className: 'sog-plate', 'data-kind': 'page', style: `--tone:${tone}`, ...(light ? { 'data-light': '' } : {}) }, ...(sign ? [el('div', { className: 'sog-sign', 'aria-hidden': 'true' }, sign)] : []), el('div', { className: 'sog-in' }, el('h2', {}, title), ...kids));
  const readButton = (v) => el('a', { className: 'sog-go', href: wikiPath(v.t), 'data-title': v.t, 'data-read': String(isRead(v.t)) }, isRead(v.t) ? '✓ Gelesen' : 'Lesen');
  function letter(t) { return el('div', { className: 'sog-big-letter', 'aria-hidden': 'true' }, [...t][0].toUpperCase()); }
  // Unter jeder Tafel geht es weiter, wenn man mag
  function overview(v) {
    const m = v.more;
    const down = () => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); e.setAttribute('viewBox', '0 0 24 24'); e.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', 'M12 5v14M5.500 12.500 12 19l6.500-6.500'); e.append(p); return e; };
    const has = m && (m.facts.length || m.text || m.parts.length);
    const box = has ? el('div', { className: 'sog-more' }) : null;
    const row = el('div', { className: 'sog-acts' }, readButton(v), kThumbs({ id: v.t, title: v.t }, false), ...(box ? [el('button', { type: 'button', className: 'sog-go sog-down', 'data-read': 'true', 'aria-label': `Überblick zu ${v.t}`, onclick: () => box.scrollIntoView({ behavior: calmMotion.matches ? 'auto' : 'smooth', block: 'start' }) }, 'Überblick', down())] : []), shareButton(v.t, `https://${LANG}.wikipedia.org` + wikiPath(v.t)), saveButton(v.t));
    if (!box) return [row];
    const fig = m.fig && picture(m.fig.img) ? el('figure', {}, el('img', { src: picture(m.fig.img), alt: '', loading: 'lazy' }), el('figcaption', {}, m.fig.cap)) : null;
    fig?.querySelector('img').addEventListener('error', () => fig.remove());
    box.append(el('div', { className: 'sog-wide' },
      ...(m.facts.length ? [el('h3', {}, 'Auf einen Blick'), el('dl', {}, ...m.facts.flatMap(([k, x]) => [el('dt', {}, k), el('dd', {}, x)]))] : []),
      ...(m.text ? [el('h3', {}, 'Worum es geht'), el('p', {}, m.text)] : []),
      ...(fig ? [fig] : []),
      ...m.parts.flatMap(([h, x]) => [el('h3', {}, h), el('p', {}, x)]),
      el('a', { className: 'sog-go', href: wikiPath(v.t), 'data-title': v.t }, `Ganzer Artikel, ${minutes(m.words)}`)));
    return [row, box];
  }
  const inPlate = (v, label) => { const [row, box] = overview(v); return [el('div', { className: 'sog-in' }, el('p', { className: 'sog-label' }, label), el('h2', { lang: 'de' }, v.t), el('p', {}, v.x), row), ...(box ? [box] : [])]; };
  function sheetView() {
    if (view.luck) return luckView();
    const s = sheetNow() || load('sheet', null);
    const date = new Date(s.day + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
    const plates = [];
    const topics = [];
    turning = Date.now();
    if (s.lead) {
      const pic = plate(s.lead.img);
      const p = el('section', { className: 'sog-plate', 'data-kind': 'cover', style: `--tone:${toneOf(s.lead.t)}` }, ...(pic ? [pic] : []),
        el('div', { className: 'sog-top' }, el('h1', {}, load('offline', {}).name || 'Mein Lexikon'), el('span', {}, `Blatt ${s.no}`)),
        ...inPlate(s.lead, `${date}, ${SLOTS[s.slot || 0][1]}`));
      pic?.addEventListener('error', () => pic.remove());
      colour(pic, p);
      plates.push(p);
    }
    plates.push(...quiz());
    for (const v of s.picks) {
      const pic = plate(v.img);
      const frame = el('div', { className: 'sog-frame' }, pic || letter(v.t));
      pic?.addEventListener('error', () => pic.replaceWith(letter(v.t)));
      const box = el('section', { className: 'sog-plate', 'data-kind': 'topic', style: `--tone:${toneOf(v.t, v.label)}` }, frame,
        ...inPlate(v, v.label));
      colour(pic, box);
      topics.push(box);
    }
    // Faktenseiten liegen zwischen den Artikeln, nie alle am Stück
    const facts = [
      ...(s.know.length ? [page('Schon gewusst?', '#e8bf5c', s.know.map((v) => entry(v)), true, '?')] : []),
      ...(s.past.length ? [page('An diesem Tag', '#efe5cf', s.past.map((v) => entry(v, true)), true, String(Number(s.day.slice(8))))] : []),
      ...(s.short?.length ? [page('In einem Satz', '#0f4a4d', s.short.map((v) => entry(v)), false, '„')] : []),
      ...(s.born?.length ? [page('Heute geboren', '#e6c9b4', s.born.map((v) => entry(v, true)), true, '*')] : []),
    ];
    while (topics.length || facts.length) plates.push(...facts.splice(0, 1), ...topics.splice(0, 1));
    const main = [...(s.lead ? [s.lead] : []), ...s.picks];
    const done = main.filter((v) => isRead(v.t)).length;
    plates.push(page(done === main.length ? 'Blatt gelesen.' : 'Das war dein Blatt.', '#1c4434', [
      el('p', {}, `${done && done < main.length ? `${done} von ${main.length} Artikeln hast du gelesen. ` : ''}Ein Artikel, der hängen bleibt, reicht völlig. ${nextSheet().replace(/^./, (x) => x.toUpperCase())} liegt ein neues hier.`),
      el('div', { className: 'sog-pair' }, el('button', { type: 'button', className: 'sog-go', onclick: leave }, 'Schließen'), el('button', { type: 'button', className: 'sog-go', 'data-read': 'true', onclick: () => track.scrollTo({ left: 0, behavior: 'smooth' }) }, 'Von vorn'))]));
    const ticks = el('div', { className: 'sog-ticks' }, ...plates.map(() => el('i')));
    const head = el('div', { className: 'sog-head', 'aria-hidden': 'true' }, ticks);
    const track = el('div', { className: 'sog-track', tabIndex: 0, role: 'region', 'aria-label': `Blatt mit ${plates.length} Tafeln, seitlich blättern` }, ...plates);
    const deep = plates.map((x) => [x.querySelector('.sog-pic,.sog-big-letter,.sog-sign'), x.querySelector('.sog-in')]);
    const depth = () => {
      if (calmMotion.matches) return;
      const w = track.clientWidth || 1;
      deep.forEach(([pic, text], i) => {
        const off = Math.max(-1, Math.min(1, i - track.scrollLeft / w));
        if (pic) pic.style.translate = off ? `${(-off * w * 0.32).toFixed(1)}px 0` : '';
        if (text) { text.style.translate = off ? `${(off * w * 0.16).toFixed(1)}px 0` : ''; text.style.opacity = off ? String(1 - Math.abs(off) * 0.75) : ''; }
      });
    };
    const paint = () => {
      depth();
      const at = Math.min(plates.length - 1, Math.max(0, Math.round(track.scrollLeft / (track.clientWidth || 1))));
      [...ticks.children].forEach((x, i) => x.toggleAttribute('data-on', i <= at));
      const down = plates[at].scrollTop > 60;
      turning = Date.now();
      head.toggleAttribute('data-down', down);
      head.style.setProperty('--tone', getComputedStyle(plates[at]).getPropertyValue('--tone'));
      head.toggleAttribute('data-light', plates[at].hasAttribute('data-light') || (!down && !!plates[at].querySelector('.sog-pic[data-drawn]')));
      sheetAt = at;
    };
    track.addEventListener('scroll', paint, { passive: true });
    for (const x of plates) x.addEventListener('scroll', paint, { passive: true });
    paintSheet = () => { const at = sheetAt; track.scrollTo({ left: at * track.clientWidth, behavior: 'instant' }); paint(); };
    turn = (by) => track.scrollBy({ left: by * track.clientWidth, behavior: 'smooth' });
    return [head, track];
  }
  let sheetAt = 0;             // welche Tafel zuletzt offen war
  let paintSheet = () => {};
  let turn = () => {};

  // ───────────── Schlag irgendwo auf: ein ausgezeichneter Artikel nach dem anderen, zwanzig am Tag ─────────────
  const openedNow = () => { const o = load('opened', null); return o?.day === dayKey() ? o : { day: dayKey(), n: 0, cur: null, had: o?.had || [] }; };
  let pool = [];     // schon gezogene Kandidaten
  let ahead = null;  // der nächste liegt bereit, zählt aber erst, wenn du ihn aufschlägst
  let luckTop = 0;
  async function drawLuck() {
    const taken = new Set([...(openedNow().had || []), ...learned().map((x) => x.t), ...(load('sheet', null)?.printed || []).slice(-40)]);
    if (openedNow().cur) taken.add(openedNow().cur.t);
    pool = pool.filter((x) => !taken.has(x.t));
    if (!pool.length) pool = await draw('', taken);
    const c = pool.shift();
    if (!c) throw new Error('leer');
    const x = sentences(c.x, 300);
    return { t: c.t, d: c.d, img: c.img, x, more: await digest(c, x).catch(() => null) };
  }
  const prepare = () => { if (!ahead && openedNow().n < OPEN_MAX) ahead = drawLuck().catch(() => null); };
  async function nextLuck() {
    if (openedNow().n >= OPEN_MAX) return;
    const wait = ahead;
    ahead = null;
    const v = (await wait) || await drawLuck();
    const o = openedNow();
    save('opened', { day: o.day, n: o.n + 1, cur: v, had: [...(o.had || []), v.t].slice(-400) });
    luckTop = 0;
  }
  const strokes = (n) => el('span', { className: 'sog-strokes', role: 'img', 'aria-label': `${n} von ${OPEN_MAX} Vorschlägen gesehen` }, ...Array.from({ length: OPEN_MAX }, (_, i) => el('i', i < n ? { 'data-on': '' } : {})));
  function luckView() {
    const { n, cur: v } = openedNow();
    const pic = plate(v.img);
    const frame = el('div', { className: 'sog-frame' }, pic || letter(v.t));
    pic?.addEventListener('error', () => pic.replaceWith(letter(v.t)));
    const box = el('section', { className: 'sog-plate', 'data-kind': 'topic' }, frame, ...inPlate(v, v.d || 'Ausgezeichneter Artikel'));
    const last = n >= OPEN_MAX;
    const more = el('button', { type: 'button', className: 'sog-go', onclick: async () => {
      more.disabled = true;
      more.textContent = 'Wird aufgeschlagen';
      const mine = ticket;
      try { await nextLuck(); if (mine === ticket) smoothly(render); } catch { more.disabled = false; more.textContent = 'Nochmal versuchen'; }
    } }, last ? 'Morgen wieder' : 'Nächster Vorschlag');
    more.disabled = last;
    const foot = el('div', { className: 'sog-next' }, strokes(n), el('div', {}, el('p', { 'aria-live': 'polite' }, last ? `Alle ${OPEN_MAX} für heute` : `${n} von ${OPEN_MAX} heute`), more));
    const whole = el('div', { className: 'sog-luck', style: `--tone:${toneOf(v.t)}` }, box, foot);
    colour(pic, whole);
    box.addEventListener('scroll', () => { luckTop = box.scrollTop; }, { passive: true });
    paintSheet = () => { box.scrollTop = luckTop; };
    turn = () => {};
    prepare();
    return [whole];
  }

  // ───────────── Suche ─────────────
  let hits = null;
  async function moreHits() {
    const mine = hits;
    const j = await api({ action: 'query', generator: 'search', gsrsearch: view.q, gsrlimit: '15', gsrnamespace: '0', ...(mine.next ? { gsroffset: String(mine.next) } : {}), list: 'search', srsearch: view.q, srlimit: '1', srinfo: 'suggestion', srprop: '', ...ABOUT });
    if (mine !== hits) return;
    mine.next = j.continue?.gsroffset || 0;
    mine.hint = j.query?.searchinfo?.suggestion || '';
    const known = new Set(mine.items.map((x) => x.t));
    mine.items.push(...(j.query?.pages || []).sort((a, b) => a.index - b.index).map(card).filter((c) => !known.has(c.t)));
    mine.key = location.href;
    if (!loading) render();
  }
  const other = LANG === 'de' ? ['en', 'Auf Englisch suchen'] : ['de', 'Auf Deutsch suchen'];
  function searchView() {
    const swap = btn(other[1], () => location.assign(`https://${other[0]}.wikipedia.org/w/index.php?search=${encodeURIComponent(view.q)}`));
    return [el('h1', {}, view.q),
      ...(hits.hint && hits.items.length < 3 ? [btn(`Meintest du „${hits.hint}“?`, () => search(hits.hint), true)] : []),
      ...(hits.items.length ? hits.items.map((v) => el('div', { className: 'sog-hit' }, el('a', { className: 'sog-entry', href: wikiPath(v.t), 'data-title': v.t, 'data-read': String(isRead(v.t)) }, el('b', {}, v.t), v.x ? sentences(v.x, 180) : v.d), shareButton(v.t, `https://${LANG}.wikipedia.org` + wikiPath(v.t)), saveButton(v.t))) : [el('p', {}, 'Dazu gibt es keinen Artikel.')]),
      el('p', {}, ''), ...(hits.next ? [btn('Weitere Treffer', moreHits)] : []), swap];
  }

  // ───────────── Eingang ─────────────
  const show = (v) => () => { doorView = v; render(); };
  // ───────────── Deine Merkliste: der Anlaufpunkt, wenn du etwas Gutes lesen willst ─────────────
  const places = (n) => [el('div', { className: 'sog-strokes', role: 'img', 'aria-label': `${n} von ${LIST_MAX} Plätzen belegt` }, ...Array.from({ length: LIST_MAX }, (_, i) => el('i', i < n ? { 'data-on': '' } : {}))),
    el('p', { className: 'sog-count' }, n ? `${n} von ${LIST_MAX} Plätzen belegt` : 'Alle Plätze sind frei')];
  // Was du hier abwählst, bleibt blass stehen, bis du gehst. So ist ein Fehlgriff schnell zurückgenommen.
  let shelfNow = [];
  function openShelf() { shelfNow = mineNow().reverse(); show('list')(); }
  const mineNow = () => list().filter((x) => (x.lang || 'de') === LANG);
  const mini = (v) => { const m = el('span', { className: 'sog-mini', style: `--tone:${toneOf(v.t)}` }, [...v.t][0].toUpperCase()); const pic = plate(v.img); if (pic) { pic.addEventListener('error', () => pic.remove()); m.append(pic); } return m; };
  // Bild und Kurztext zu jedem Eintrag werden einmal nachgeschlagen und dann behalten
  let looking = null;
  const lookUp = () => (looking = looking || (async () => {
    const open = mineNow().filter((v) => v.x === undefined).map((v) => v.t);
    if (!open.length) return false;
    const j = await api({ action: 'query', redirects: '1', titles: open.join('|'), ...ABOUT, exlimit: '20' });
    const to = new Map([...(j.query?.normalized || []), ...(j.query?.redirects || [])].map((r) => [r.from, r.to]));
    const got = new Map((j.query?.pages || []).filter((p) => !p.missing).map((p) => [p.title, card(p)]));
    const at = (t) => { let k = t; for (let i = 0; i < 3 && !got.has(k) && to.has(k); i++) k = to.get(k); return got.get(k); };
    const fill = (v) => { const c = v.x === undefined && open.includes(v.t) ? at(v.t) : null; return c ? { ...v, x: sentences(c.x, 150), d: c.d, img: c.img } : v; };
    save('list', list().map(fill));
    shelfNow = shelfNow.map(fill);
    return got.size > 0;
  })().catch(() => false).finally(() => { looking = null; }));
  function shelf() {
    const count = el('div', {}, ...places(mineNow().length));
    const row = (v) => {
      const weeks = v.at ? Math.floor((Date.now() - v.at) / 6048e5) : 0;
      const a = el('a', { href: wikiPath(v.t), 'data-title': v.t }, mini(v), el('span', {}, el('b', { lang: LANG }, v.t), ...(v.d || v.x ? [el('span', {}, v.d || v.x)] : []), ...(isRead(v.t) || weeks >= 3 ? [el('small', {}, isRead(v.t) ? '✓ Schon gelesen' : `Liegt seit ${weeks} Wochen hier`)] : [])));
      const box = el('div', { className: 'sog-keep' }, a);
      const paint = () => { box.dataset.gone = String(!onList(v.t)); count.replaceChildren(...places(mineNow().length)); };
      box.append(shareButton(v.t, `https://${LANG}.wikipedia.org` + wikiPath(v.t)), saveButton(v.t, paint, v));
      box.dataset.gone = String(!onList(v.t));
      return box;
    };
    const rows = el('div', {}, ...shelfNow.map(row));
    if (shelfNow.some((v) => v.x === undefined)) lookUp().then((ok) => { if (ok && rows.isConnected) rows.replaceChildren(...shelfNow.map(row)); });
    return [el('h1', {}, 'Deine Merkliste'), count, ...(shelfNow.length ? [rows, el('p', { className: 'sog-count' }, 'Was du fertig gelesen hast, verschwindet von selbst.')]
      : [el('p', {}, 'Hier sammelst du Artikel, die du in Ruhe lesen willst. Tipp im Blatt, bei den Vorschlägen oder in der Suche auf das Lesezeichen, dann liegen sie hier.')]), btn('Zurück zum Eingang', show('door'))];
  }
  // ───────────── Neue Fassungen ─────────────
  // Tampermonkey sieht selbst regelmäßig nach. Hier steht es früher, und ein Tipp öffnet die Installation.
  const VERSION = '2.15';
  const SOURCE = 'https://raw.githubusercontent.com/Julian1612/lighthouse/main/wikipedia';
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
  const PAGES = 'https://julian1612.github.io/lighthouse/wikipedia';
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

  function door() {
    const input = el('input', { type: 'search', autocapitalize: 'none', autocomplete: 'off', autocorrect: 'off', spellcheck: false, placeholder: 'Begriff oder Thema', 'aria-label': 'Suche', enterkeyhint: 'search' });
    const form = el('form', {}, input, el('button', { type: 'submit' }, 'Suchen'));
    form.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.replace(/\s+/g, ' ').trim(); if (q) nightAsk(() => search(q)); });
    const s = LANG === 'de' ? sheetNow() : null;
    const main = s ? [...(s.lead ? [s.lead] : []), ...s.picks] : [];
    const done = main.filter((v) => isRead(v.t)).length;
    const lucky = openedNow();
    const any = btn(['Schlag irgendwo auf', el('small', {}, lucky.n >= OPEN_MAX ? `Alle ${OPEN_MAX} für heute gesehen` : lucky.n ? `Heute ${lucky.n} von ${OPEN_MAX} Vorschlägen gesehen` : `Bis zu ${OPEN_MAX} Vorschläge am Tag`), strokes(lucky.n)], () => go(HOME + '?ansicht=zufall'));
    const state = !s ? 'Ein neues Blatt wird gedruckt' : done === main.length ? `Gelesen, das nächste kommt ${nextSheet()}` : done ? `${done} von ${main.length} Artikeln gelesen` : `Dein ${SLOTS[s.slot || 0][1]}`;
    const pic = s?.lead && plate(s.lead.img);
    pic?.addEventListener('error', () => pic.remove());
    const cover = el('button', { type: 'button', className: 'sog-cover', style: `--tone:${toneOf(s?.lead?.t || 'Blatt')}`, onclick: () => { morph(cover); goSheet(); }, 'aria-label': `Blatt des Tages, ${state}` }, ...(pic ? [pic] : []), el('b', {}, s?.lead?.t || 'Blatt des Tages'), el('small', {}, state));
    colour(pic, cover);
    const kept = mineNow();
    const pile = el('button', { type: 'button', className: 'sog-ticket', onclick: openShelf }, shelfArt(), el('span', {}, 'Deine Merkliste', el('small', {}, !kept.length ? 'Noch leer' : kept.length === 1 ? kept[0].t : `${kept.length} Artikel`)));
    if (isNight()) return nightDoor(form);
    return [el('h1', {}, load('offline', {}).name || 'Mein Lexikon'), freshCard(), form, cover,
      ...(LANG === 'de' ? [any] : []), pile];
  }

  // ───────────── Einstellungen ─────────────
  function settings() {
    closeSheet();
    const rows = FIELDS.map(([k, label, unit, , min, max, step]) => {
      const out = el('output', {}, `${cfg[k]} ${unit}`);
      const change = (dir) => () => { cfg[k] = Math.min(max, Math.max(min, cfg[k] + dir * step)); out.textContent = `${cfg[k]} ${unit}`; save('cfg', cfg); updateLight(); };
      return el('div', { className: 'sog-row' }, el('span', {}, label), el('div', { className: 'sog-step' },
        el('button', { type: 'button', 'aria-label': label + ' weniger', onclick: change(-1) }, '−'), out, el('button', { type: 'button', 'aria-label': label + ' mehr', onclick: change(1) }, '+')));
    });
    const topics = TOPICS.map(([name]) => {
      const on = () => !load('topics', []).includes(name);
      const b = el('button', { type: 'button', 'aria-label': `Thema ${name}` });
      const paint = () => { b.textContent = on() ? '✓ Dabei' : 'Aus'; b.setAttribute('aria-pressed', String(on())); };
      b.addEventListener('click', () => { save('topics', on() ? [...load('topics', []), name] : load('topics', []).filter((x) => x !== name)); paint(); });
      paint();
      return el('div', { className: 'sog-row' }, el('span', {}, name), b);
    });
    const o = load('offline', {});
    const field = (label, k, placeholder) => { const i = el('input', { type: 'text', value: o[k] || '', placeholder, autocapitalize: 'sentences' }); i.addEventListener('input', () => { o[k] = i.value.trim(); save('offline', o); }); return el('label', {}, label, i); };
    const marked = list().map((v) => { const row = el('div', { className: 'sog-row' }, el('span', {}, v.t)); row.append(el('button', { type: 'button', 'aria-label': `${v.t} entfernen`, onclick: () => { drop(v.t); row.remove(); } }, 'Entfernen')); return row; });
    const read = learned().slice().reverse();
    openLayer(el('h2', {}, 'Einstellungen'), freshButton(), ...rows,
      el('h3', {}, 'Deine Themen, gelten ab dem nächsten Blatt'), ...topics,
      el('h3', {}, `Merkliste, ${list().length} von ${LIST_MAX}`), ...(marked.length ? marked : [el('p', {}, 'Noch leer.')]),
      el('h3', {}, read.length ? `Gelesen, ${read.length} ${read.length === 1 ? 'Artikel' : 'Artikel'}` : 'Gelesen'),
      ...(read.length ? read.slice(0, 15).map((x) => el('div', { className: 'sog-row' }, el('span', {}, x.t, el('small', {}, new Date(x.at).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' }))))) : [el('p', {}, 'Noch nichts.')]),
      el('h3', {}, 'Name'), field('Name deines Lexikons', 'name', 'Mein Lexikon'),
      ...kompassSection(settings),
      ...nightSection(),
      ...lookSection(updateLight, { dim: true }),
      btn('Fertig', () => { closeLayer(); if (view.page !== 'original' && view.page !== 'article') route(); else updateBar(); }, true));
    tidySettings(layer);
  }

  // ───────────── Anzeige ─────────────
  let loading = false;
  let problem = null;
  function content() {
    if (view.page === 'home') return doorView === 'list' && !isNight() ? shelf() : door();
    if (isNight() && view.page === 'sheet') return nightPage();
    if (problem) {
      return [el('h1', {}, problem.gone ? 'Diesen Artikel gibt es nicht' : 'Das hat nicht geklappt'),
        el('p', {}, problem.gone ? `Zu „${view.title}“ steht hier noch nichts.` : problem.wait ? 'Wikipedia bremst gerade. Warte ein paar Minuten.' : navigator.onLine === false ? 'Du bist gerade offline.' : `Wikipedia hat nicht richtig geantwortet (${problem.message}).`),
        ...(problem.gone ? [btn('Danach suchen', () => search(view.title), true)] : [btn('Nochmal versuchen', route, true)]),
        ...(view.page === 'article' ? [btn('Originalseite zeigen', goOriginal)] : []), btn('Zum Eingang', goHome)];
    }
    if (loading) return [el('h1', {}, view.luck ? 'Schlag irgendwo auf' : view.page === 'sheet' ? load('offline', {}).name || 'Mein Lexikon' : view.title || view.q), el('p', {}, view.luck ? 'Ich suche dir etwas Gutes.' : view.page === 'sheet' ? 'Dein Blatt wird gerade zusammengestellt. Das dauert ein paar Sekunden.' : 'Wird nachgeschlagen.')];
    return view.page === 'article' ? articleView() : view.page === 'search' ? searchView() : sheetView();
  }
  function render() {
    if (view.page === 'original') { updateBar(); return; }
    const top = room?.dataset.href === location.href ? room.scrollTop : scrolls.get(location.href) || 0;
    const kids = content();
    const full = !loading && !problem && (view.page === 'sheet' || view.page === 'article');
    const next = el('main', { className: 'sog-ui sog-room', 'data-page': view.page, 'data-href': location.href, ...(full ? { 'data-ready': '' } : {}) });
    if (full && view.page === 'sheet') next.append(...kids);
    else if (full) {
      const line = el('div', { className: 'sog-line', 'aria-hidden': 'true' });
      next.append(line, opener(), el('div', { className: 'sog-box' }, ...kids));
      const hero = next.querySelector('.sog-opener .sog-pic:not([data-drawn])');
      next.addEventListener('scroll', () => {
        if (hero && !calmMotion.matches && next.scrollTop < innerHeight) hero.style.translate = `0 ${(next.scrollTop * 0.35).toFixed(1)}px`;
        line.style.transform = `scaleX(${Math.min(1, next.scrollTop / Math.max(1, next.scrollHeight - next.clientHeight))})`;
      }, { passive: true });
    } else next.append(el('div', { className: 'sog-box' }, ...kids));
    room?.remove();
    room = next;
    document.documentElement.append(room);
    if (full && view.page === 'sheet') paintSheet(); else room.scrollTop = top;
    updateBar();
  }
  // Beim Öffnen gleitet das Bild an seinen neuen Platz, wo Safari das kann. Sonst wechselt die Ansicht einfach.
  const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let from = null;
  function morph(e) { from = e; }
  function smoothly(change) {
    if (!document.startViewTransition || calmMotion.matches || document.hidden) { change(); return; }
    const name = (x) => { if (x) x.style.viewTransitionName = 'sog-hero'; };
    const old = from?.isConnected ? from : null;
    from = null;
    name(old);
    try {
      const t = document.startViewTransition(() => { change(); if (old || view.page === 'home') name(room?.querySelector('.sog-opener,.sog-plate[data-kind="cover"],.sog-cover')); });
      t.ready.catch(() => {});
      t.finished.finally(() => { for (const x of document.querySelectorAll('.sog-opener,.sog-plate,.sog-cover,.sog-frame')) x.style.viewTransitionName = ''; }).catch(() => {});
    } catch { change(); }
  }
  let ticket = 0;
  async function route() {
    view = parse();
    if (view.page === 'original') { location.reload(); return; }
    if (view.page === 'article') { try { const x = JSON.parse(sessionStorage.getItem(KEY + 'asked')); if (x?.t === view.title) view.q0 = x.q; } catch { /* egal */ } }
    document.documentElement.dataset.sogPage = view.page;
    problem = null;
    const mine = ++ticket;
    const ready = view.page === 'home' || (view.page === 'sheet' && !!(view.luck ? openedNow().cur : sheetNow())) || (view.page === 'search' && hits?.key === location.href);
    loading = !ready;
    document.title = view.title || view.q || 'Mein Lexikon';
    updateLight();
    // Solange der Artikel lädt, bleibt die Tafel stehen, statt kurz weiß zu blitzen
    const wait = from?.isConnected && !ready ? setTimeout(() => { if (mine === ticket && loading) render(); }, 900) : 0;
    if (ready) smoothly(render); else if (!wait) render();
    if (view.page === 'home' && LANG === 'de' && !sheetNow()) {
      // Das neue Blatt entsteht im Hintergrund, während du am Eingang bist
      printing().then(() => { if (mine === ticket && doorView === 'door' && !document.querySelector('.sog-room input')?.value && !document.documentElement.hasAttribute('data-sog-typing')) render(); }).catch(() => {});
    }
    if (ready) return;
    try {
      if (view.page === 'article') { article = null; await loadArticle(view.title); if (mine === ticket) document.title = article.t; }
      else if (view.page === 'search') { hits = { items: [], next: 0, hint: '' }; await moreHits(); }
      else if (view.luck) await nextLuck();
      else await printing();
    } catch (e) { if (mine === ticket) problem = e; }
    clearTimeout(wait);
    if (mine !== ticket) return;
    loading = false;
    if (view.page === 'article' && article?.img) await Promise.race([new Promise((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = i.onerror = ok; i.src = picture(article.img); }), new Promise((ok) => { setTimeout(ok, 700); })]);
    if (mine !== ticket) return;
    smoothly(render);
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
      bar = el('nav', { className: 'sog-ui sog-bar', 'aria-label': 'Lexikon' }, goal,
        el('div', { className: 'sog-strip' }, el('button', { type: 'button', className: 'sog-home', 'aria-label': 'Eingang', onclick: goHome }, homeIcon()), clock, mark, el('button', { type: 'button', 'aria-label': 'Einstellungen', onclick: settings }, gear())));
    }
    if (!bar.isConnected) document.documentElement.append(bar);
    const t = today();
    const reading = view.page === 'article' && article && !loading;
    bar.dataset.open = reading ? '1' : '';
    clock.textContent = reading ? (soon(true) ? 'Atempause' : shortMins(t.watch + t.browse)) : soon(false) ? 'Gleich Atempause' : 'Heute ' + mins(t.watch + t.browse);
    const way = trail();
    const text = view.page === 'article' && way.length ? `Start: ${way[0]}, ${way.length === 1 ? 'ein Sprung' : `${way.length} Sprünge`}` : view.q0 || view.page === 'search' ? `Deine Frage: ${view.q0 || view.q}` : '';
    goal.textContent = text;
    goal.style.display = text ? '' : 'none';
    mark.style.display = reading ? '' : 'none';
    const shown = reading ? article.t + onList(article.t) : '';
    if (mark.dataset.for !== shown) { mark.dataset.for = shown; mark.replaceChildren(...(reading ? [shareButton(article.t, `https://${LANG}.wikipedia.org` + wikiPath(article.t)), saveButton(article.t)] : [])); }
  }

  window.addEventListener('click', (e) => {
    if (e.target.matches?.('.sog-text img.sog-fig')) {
      const f = e.target.closest('figure')?.querySelector('figcaption')?.textContent.trim();
      openLayer(el('img', { className: 'sog-big', src: e.target.src, alt: e.target.alt }), ...(f ? [el('p', {}, f)] : []), btn('Zurück zum Text', closeLayer, true));
      return;
    }
    const a = e.target.closest?.('.sog-ui a[data-title]');
    if (!a) return;
    e.preventDefault();
    const t = a.dataset.title;
    if (view.page === 'article') { explain(t); return; }
    morph(a.closest('.sog-plate')?.querySelector('.sog-frame') || a.closest('.sog-plate[data-kind="cover"]'));
    try { sessionStorage.setItem(KEY + 'asked', JSON.stringify({ t, q: view.page === 'search' ? view.q : '' })); } catch { /* egal */ }
    openArticle(t);
  });
  window.addEventListener('popstate', () => { if (view.page !== 'original') { closeSheet(); closeLayer(); if (room) scrolls.set(room.dataset.href, room.scrollTop); route(); } });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); if (view.page === 'sheet' && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); turn(e.key === 'ArrowLeft' ? -1 : 1); } });
  window.addEventListener('resize', () => { if (view.page === 'sheet') paintSheet(); });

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
  for (const t of ['touchstart', 'pointerdown', 'keydown', 'wheel']) {
    window.addEventListener(t, () => {
      const now = Date.now();
      if (now - lastTouch < 1000) return;
      if (now - load('last', 0) > RESET_GAP) freshVisit();
      lastTouch = now;
      save('last', now);
    }, { capture: true, passive: true });
  }
  // Die Originalseite bleibt verdeckt, falls sie doch noch lädt
  function holdPage() {
    if (view.page === 'original') return;
    document.body?.style.setProperty('display', 'none', 'important');
    for (const n of document.querySelectorAll('link[rel~="stylesheet"],style:not(#sog-style),meta[name="viewport"]:not([data-sog])')) if (!n.textContent.includes('--sog-ok')) n.remove();
    if (document.documentElement.dataset.sogPage !== view.page) document.documentElement.dataset.sogPage = view.page;
    if (room && !room.isConnected) document.documentElement.append(room);
    if (!styled() && styleTries++ < 5) addStyle();
  }
  let styleTries = 0;
  let lastTick = Date.now();
  function tick() {
    const now = Date.now();
    const sec = Math.min(5, (now - lastTick) / 1000);
    lastTick = now;
    updateLight();
    const h = new Date().getHours();
    document.documentElement.toggleAttribute('data-sog-dark', lum((/[\d.]+,[\d.]+,[\d.]+/.exec(document.documentElement.style.getPropertyValue('--sog-paper'))?.[0] || '255,255,255').split(',').map(Number)) < 0.2 || (h >= cfg.nightFrom || h < DAY_FROM));
    holdPage();
    if (view.page === 'article') kRead({ id: view.title, title: view.title }, Math.min(900, Math.max(60, ((document.querySelector('.sog-read, #mw-content-text')?.textContent.length || 6000) / 6 / 230) * 60))); else kReadDone();
    if (view.page === 'search') kSearch(view.q);
    if (layer) return;
    const reading = view.page === 'article' || view.page === 'original';
    if (!document.hidden && now - lastTouch < (reading ? 90e3 : 30e3)) {
      addTime(reading ? 'watch' : 'browse', sec);
      save('last', now);
    }
    updateBar();
    const run = load('run', { watch: 0, browse: 0 });
    if (run.browse >= cfg.browseMin * 60 && !reading) breathe();
    else if (run.watch >= cfg.watchMin * 120 || (run.watch >= cfg.watchMin * 60 && !reading)) breathe();
  }

  // ───────────── Start ─────────────
  // Zeigt die Originalseite ein Menü, Blatt oder einen Dialog, macht unsere Leiste Platz, damit nichts verdeckt ist
  const SHEETS = 'dialog[open],[role="dialog"],[role="menu"],[role="listbox"],[aria-modal="true"],.oo-ui-popupWidget,.oo-ui-windowManager-modal,.cdx-dialog,.cdx-menu,.vector-dropdown-content,.drawer,.mw-mmv-wrapper,.overlay,.mw-notification-area,.minerva-overflow-menu';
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
      window.stop();
      if (!document.head) document.documentElement.prepend(document.createElement('head'));
      document.documentElement.removeAttribute('class');
      document.documentElement.lang = 'de';
      for (const m of document.querySelectorAll('meta[name="viewport"],meta[name="theme-color"],meta[name="apple-itunes-app"]')) m.remove();
      document.head.append(el('meta', { name: 'theme-color', content: '#e6e5e0' }), el('meta', { name: 'viewport', 'data-sog': '', content: 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover' }));
    }
    document.documentElement.dataset.sogPage = view.page;
    addStyle();
    updateLight();
    setInterval(tick, 1000);
    const gap = Date.now() - load('last', 0);
    save('last', Date.now());
    lastTouch = Date.now();
    if (gap > RESET_GAP) freshVisit();
    new MutationObserver(holdPage).observe(document.documentElement, { childList: true });
    if (view.page === 'original') updateBar(); else route();
    holdPage();
    tick();
  }
  if (document.documentElement) start();
  else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); start(); } }).observe(document, { childList: true });
})();
