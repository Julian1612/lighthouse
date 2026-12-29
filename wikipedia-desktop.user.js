// ==UserScript==
// @name         Wikipedia ohne Sog, Desktop
// @namespace    julian.wikipedia.desktop.ohne-sog
// @version      1.2
// @updateURL    https://raw.githubusercontent.com/Julian1612/lighthouse/main/wikipedia-desktop.meta.js
// @downloadURL  https://raw.githubusercontent.com/Julian1612/lighthouse/main/wikipedia-desktop.user.js
// @homepageURL  https://github.com/Julian1612/lighthouse
// @description  Das normale Wikipedia am Computer, nur ruhiger: eine Nachfrage, wenn du dich von Link zu Link verlierst, dein Weg zurück zum Anfang, Merkliste, keine Spendenbanner, Zeitanzeige und Atempause.
// @match        https://de.wikipedia.org/*
// @match        https://en.wikipedia.org/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-start
// @noframes
// ==/UserScript==

(() => {
  'use strict';
  const VERSION = '1.2';
  const KEY = 'ld:';
  // Auf dem Handy übernimmt „Wikipedia ohne Sog“, hier nur der Computer
  if (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700) return;

  // ---------- Speicher ----------
  const load = (k, d) => {
    try { if (typeof GM_getValue === 'function') { const v = GM_getValue(k); if (v !== undefined) return v; } } catch { /* egal */ }
    try { const v = localStorage.getItem(KEY + k); return v === null ? d : JSON.parse(v); } catch { return d; }
  };
  const save = (k, v) => {
    try { if (typeof GM_setValue === 'function') { GM_setValue(k, v); return; } } catch { /* egal */ }
    try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch { /* egal */ }
  };
  const CFG0 = { jumps: 5, banners: true, quiet: false, size: 0, pause: 30, limit: 0 };
  let cfg = { ...CFG0, ...load('cfg', {}) };
  const setCfg = (patch) => { cfg = { ...cfg, ...patch }; save('cfg', cfg); apply(); };

  // ---------- Ruhezeit: die App fährt herunter, nur die Suche bleibt ----------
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
  // Nach einem „Ja, kurz suchen“ zehn Minuten Ruhe vor der Frage
  const nightOk = () => { try { return Date.now() - Number(sessionStorage.getItem(KEY + 'nightok') || 0) < 10 * 60e3; } catch { return false; } };
  const nightGrant = () => { try { sessionStorage.setItem(KEY + 'nightok', String(Date.now())); } catch { /* egal */ } };
  function nightAsk(then, no) {
    if (!isNight() || nightOk()) { then(); return; }
    const l = openLayer(el('p', { className: 'ld-kicker' }, 'Ruhezeit'), el('div', { className: 'ld-hero' }, late() ? 'Es ist schon spät.' : 'Gerade ist Ruhezeit.'),
      el('p', { className: 'ld-say' }, late() ? 'Schlaf dich lieber aus. Die Frage ist morgen auch noch da. Willst du wirklich jetzt danach suchen?' : 'Die Frage ist später auch noch da. Willst du wirklich jetzt danach suchen?'),
      el('div', { className: 'ld-pair' },
        el('button', { type: 'button', className: 'ld-alt', onclick: () => { nightGrant(); closeLayer(); then(); } }, 'Ja, kurz suchen'),
        el('button', { type: 'button', className: 'ld-main', onclick: () => { closeLayer(); if (no) no(); } }, late() ? 'Lieber schlafen' : 'Lieber nicht')));
    l.dataset.firm = '1';
  }
  function nightGroup(group, onChange) {
    const c = nightCfg();
    const put = (x) => { save('night', { ...nightCfg(), ...x }); nightTick(); if (onChange) onChange(); };
    const b = el('button', { type: 'button', className: 'ld-switch', 'aria-label': 'Ruhezeit einschalten', 'aria-pressed': String(c.on) });
    b.addEventListener('click', () => { put({ on: !nightCfg().on }); b.setAttribute('aria-pressed', String(nightCfg().on)); });
    const time = (label, k) => {
      const i = el('input', { type: 'time', className: 'ld-time', value: c[k], 'aria-label': 'Ruhezeit ' + label.toLowerCase() });
      i.addEventListener('change', () => { if (i.value) put({ [k]: i.value }); });
      return el('label', { className: 'ld-row' }, el('span', {}, label), i);
    };
    return group('Ruhezeit',
      el('div', { className: 'ld-row' }, el('span', {}, 'Ruhezeit einschalten', el('small', {}, 'Hauptseite, Zufall und Merkliste machen Pause, nur die Suche bleibt')), b),
      time('Ab', 'from'), time('Bis', 'to'));
  }
  let nightWas = null;
  function nightTick() {
    const n = isNight();
    const h = root();
    if (!h) return;
    h.toggleAttribute('data-ld-sleep', n);
    if (document.body) sleepCard();
    if (nightWas !== null && n !== nightWas && pill) { pill.remove(); pill = null; mount(); }
    nightWas = n;
  }
  const isMain = () => /^\/wiki\/(Wikipedia:Hauptseite|Main_Page)$/.test(location.pathname) || (location.pathname === '/' );
  // Auf der Hauptseite nachts nur ein ruhiger Gruß, die Suche steht oben
  function sleepCard() {
    const old = document.querySelector('.ld-night');
    if (!isNight() || !isMain()) { if (old) old.remove(); return; }
    const text = `Ruhezeit bis ${nightCfg().to} Uhr. Artikel des Tages, Nachrichten und Zufall machen Pause. Eine konkrete Frage kannst du oben noch suchen.`;
    if (old) { old.querySelector('p').textContent = text; return; }
    const spot = document.querySelector('#bodyContent') || document.querySelector('#content');
    if (spot) spot.insertBefore(el('div', { className: 'ld-night ld-ui' }, el('b', {}, 'Ruhezeit'), el('p', {}, text)), spot.firstChild);
  }
  // Suche nachts erst nach der Rückfrage
  function guardSearch() {
    document.addEventListener('submit', (e) => {
      const f = e.target;
      if (!f.querySelector || !f.querySelector('input[name="search"]') || !isNight() || nightOk()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      // Wikipedias Suchfeld baut sich während der Frage neu auf, darum die Anfrage gleich mitnehmen
      const url = (f.action || '/w/index.php') + '?' + new URLSearchParams([...new FormData(f)].filter(([k]) => k));
      nightAsk(() => location.assign(url));
    }, true);
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('.cdx-typeahead-search .cdx-menu a, .cdx-search-input .cdx-menu a, .suggestions a');
      if (!a || !isNight() || nightOk()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      nightAsk(() => location.assign(a.href));
    }, true);
  }

  // ---------- Bausteine ----------
  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null) continue;
      if (k === 'onclick') n.addEventListener('click', v);
      else if (k === 'className') n.className = v;
      else if (k in n && k !== 'style' && typeof v !== 'string') n[k] = v;
      else n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) n.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
    return n;
  }
  function icon(d) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    s.appendChild(p);
    return s;
  }
  const GEAR = 'M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.2 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z';
  const MARK = 'M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z';
  const root = () => document.documentElement;
  const mins = (s) => Math.floor(s / 60);
  const clock = (s) => { const m = mins(s); return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)} Std. ${m % 60} Min.`; };

  // ---------- Aussehen ----------
  const CSS = `
  html[data-ld-banners] :is(#centralNotice,#siteNotice,.cn-fundraising,.frb,.wmde-banner,#WMDE-Banner-Container,.wmde-banner-wrapper,[class*="wmde-banner"]){display:none!important}
  html[data-ld-quiet] .mw-parser-output a:not(.image):not(.mw-file-description):not(.external){color:inherit!important;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 28%,transparent);text-underline-offset:3px}
  html[data-ld-quiet] .mw-parser-output a:not(.image):not(.mw-file-description):not(.external):hover{text-decoration-color:currentColor}
  html[data-ld-size="1"] #bodyContent .mw-parser-output{font-size:1.12em}
  html[data-ld-size="2"] #bodyContent .mw-parser-output{font-size:1.25em}

  .ld-ui{--ld-bg:#fff;--ld-ink:#202122;--ld-soft:#54595d;--ld-line:rgba(0,0,0,.12);--ld-card:#f4f4f2;--ld-accent:#3f6b52;--ld-on:#fff;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:var(--ld-ink);font-size:14px;line-height:1.45;box-sizing:border-box}
  html.skin-theme-clientpref-night .ld-ui{--ld-bg:#1f2023;--ld-ink:#eaecf0;--ld-soft:#a2a9b1;--ld-line:rgba(255,255,255,.14);--ld-card:#2a2c30;--ld-accent:#8bbf9c;--ld-on:#0f1a13}
  @media (prefers-color-scheme:dark){html.skin-theme-clientpref-os .ld-ui{--ld-bg:#1f2023;--ld-ink:#eaecf0;--ld-soft:#a2a9b1;--ld-line:rgba(255,255,255,.14);--ld-card:#2a2c30;--ld-accent:#8bbf9c;--ld-on:#0f1a13}}
  .ld-ui *{box-sizing:border-box;font-family:inherit}
  .ld-ui button,.ld-ui a{font:inherit;color:inherit;cursor:pointer}
  .ld-pill{position:fixed;right:18px;bottom:18px;z-index:200;display:flex;align-items:center;gap:2px;padding:4px 4px 4px 14px;border-radius:999px;background:var(--ld-bg);box-shadow:0 0 0 1px var(--ld-line),0 6px 24px rgba(0,0,0,.14);white-space:nowrap}
  .ld-pill span{font-size:13px;color:var(--ld-soft);font-variant-numeric:tabular-nums;margin-right:4px}
  .ld-pill button{display:grid;place-items:center;width:34px;height:34px;border:0;border-radius:50%;background:transparent}
  .ld-pill button:hover{background:var(--ld-card)}
  .ld-pill button[aria-pressed="true"] svg{fill:var(--ld-accent)}
  .ld-pill svg{width:20px;height:20px;fill:var(--ld-ink)}
  .ld-veil{position:fixed;inset:0;z-index:300;display:grid;place-items:center;padding:24px;background:rgba(0,0,0,.45);backdrop-filter:blur(6px)}
  .ld-sheet{width:min(560px,100%);max-height:calc(100vh - 48px);overflow:auto;border-radius:22px;background:var(--ld-bg);padding:26px 26px 0;box-shadow:0 24px 80px rgba(0,0,0,.35)}
  .ld-sheet h2{margin:0 0 4px;font-size:24px;font-weight:700;border:0;font-family:inherit}
  .ld-sheet > p{margin:0 0 6px;color:var(--ld-soft);font-size:15px}
  .ld-set{margin:20px 0 0}
  .ld-set h3{margin:0 0 8px 12px;padding:0;font-size:12px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--ld-soft)}
  .ld-card{border-radius:16px;background:var(--ld-card);overflow:hidden}
  .ld-row{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:54px;padding:10px 16px}
  .ld-row + .ld-row{border-top:1px solid var(--ld-line)}
  .ld-row > span{display:flex;flex-direction:column;gap:2px;font-size:15px}
  .ld-row small{font-size:13px;color:var(--ld-soft)}
  .ld-row > a{text-decoration:none}
  .ld-switch{position:relative;flex:none;width:46px;height:28px;border:0;border-radius:999px;background:color-mix(in srgb,var(--ld-ink) 22%,transparent);transition:background .2s}
  .ld-switch::after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s}
  .ld-switch[aria-pressed="true"]{background:var(--ld-accent)}
  .ld-switch[aria-pressed="true"]::after{transform:translateX(18px)}
  .ld-seg{display:flex;gap:4px;padding:4px;border-radius:12px;background:color-mix(in srgb,var(--ld-ink) 7%,transparent)}
  .ld-seg button{flex:1;min-width:0;min-height:36px;padding:0 10px;border:0;border-radius:9px;background:transparent;font-size:14px;white-space:nowrap}
  .ld-seg button[aria-pressed="true"]{background:var(--ld-bg);font-weight:700;box-shadow:0 1px 4px rgba(0,0,0,.16)}
  .ld-row.ld-col{flex-direction:column;align-items:stretch;gap:10px;padding:14px 16px}
  .ld-step{display:flex;align-items:center;gap:6px;flex:none}
  .ld-step button{width:36px;height:36px;border:0;border-radius:50%;background:color-mix(in srgb,var(--ld-ink) 9%,transparent);font-size:18px}
  .ld-step output{min-width:72px;text-align:center;font-weight:600;font-variant-numeric:tabular-nums}
  .ld-small{flex:none;min-height:34px;padding:0 12px;border:1px solid var(--ld-line);border-radius:999px;background:transparent;font-size:13px!important}
  .ld-done{position:sticky;bottom:0;margin:22px -26px 0;padding:12px 26px 20px;background:var(--ld-bg);box-shadow:0 -18px 14px -6px var(--ld-bg)}
  .ld-main{width:100%;min-height:48px;border:0;border-radius:14px;background:var(--ld-accent);color:var(--ld-on)!important;font-size:16px!important;font-weight:600}
  .ld-alt{width:100%;min-height:48px;border:1px solid var(--ld-line);border-radius:14px;background:transparent;font-size:16px!important;font-weight:600}
  .ld-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:22px;padding-bottom:26px}
  .ld-big{font-size:40px;font-weight:700;letter-spacing:-.02em;margin:6px 0 8px;line-height:1.15}
  /* Nachfrage nach vielen Sprüngen */
  .ld-ask{margin:0 0 18px;padding:16px 18px;border-radius:16px;background:var(--ld-card);border:2px solid var(--ld-accent)}
  .ld-ask b{display:block;font-size:16px;margin-bottom:6px}
  .ld-ask ol{display:flex;flex-wrap:wrap;gap:4px 0;margin:0 0 12px;padding:0;list-style:none;color:var(--ld-soft);font-size:13px}
  .ld-ask li + li::before{content:"›";margin:0 6px}
  .ld-ask li a{color:inherit}
  .ld-ask nav{display:flex;flex-wrap:wrap;gap:8px}
  .ld-ask nav > *{display:inline-flex;align-items:center;min-height:38px;padding:0 16px;border-radius:999px;border:1px solid var(--ld-line);background:var(--ld-bg);text-decoration:none!important;font-size:14px;font-weight:600}
  .ld-ask nav > a:first-child{background:var(--ld-accent);border-color:var(--ld-accent);color:var(--ld-on)!important}
  /* Ruhezeit */
  html[data-ld-sleep] :is(#n-randompage,#p-navigation li#n-randompage,.vector-main-menu #n-randompage){display:none!important}
  html[data-ld-sleep] .ld-night ~ .mw-body-content,html[data-ld-sleep] .ld-night ~ #mw-content-text{display:none!important}
  .ld-night{margin:28px 0 40px;padding:28px 30px;border-radius:22px;background:var(--ld-card)}
  .ld-night b{display:block;font-size:34px;font-weight:700;letter-spacing:-.02em;line-height:1.1;margin-bottom:10px}
  .ld-night p{margin:0;max-width:560px;color:var(--ld-soft);font-size:16px}
  .ld-time{flex:none;min-height:34px;padding:4px 12px;border:0;border-radius:9px;background:color-mix(in srgb,var(--ld-ink) 9%,transparent);color:var(--ld-ink);font:inherit;font-size:15px;font-variant-numeric:tabular-nums}
  .ld-kicker{margin:0 0 2px;color:var(--ld-soft);font-size:15px}
  .ld-say{margin:0 0 6px;color:var(--ld-soft);font-size:15px}
  .ld-hero{font-size:40px;font-weight:700;letter-spacing:-.02em;margin:6px 0 8px;line-height:1.15}
  `;
  function addStyle() {
    if (document.getElementById('ld-style')) return;
    const s = document.createElement('style');
    s.id = 'ld-style';
    s.textContent = CSS;
    (document.head || root()).appendChild(s);
  }
  function apply() {
    const h = root();
    if (!h) return;
    h.toggleAttribute('data-ld-banners', !!cfg.banners);
    h.toggleAttribute('data-ld-quiet', !!cfg.quiet);
    if (cfg.size) h.setAttribute('data-ld-size', String(cfg.size)); else h.removeAttribute('data-ld-size');
  }

  // ---------- Artikel und Weg ----------
  const isArticle = () => /^\/wiki\/[^:]+$/.test(location.pathname) && !/^\/wiki\/(Wikipedia|Hauptseite|Main_Page|Spezial|Special|Datei|File|Hilfe|Help|Portal|Kategorie|Category)(:|$)/.test(location.pathname);
  const titleOf = () => (document.querySelector('#firstHeading')?.textContent || decodeURIComponent(location.pathname.slice(6)).replace(/_/g, ' ')).trim();
  // Der Weg lebt nur in diesem Tab: Link für Link, bis du ihn neu beginnst
  function trail() {
    let t = [];
    try { t = JSON.parse(sessionStorage.getItem(KEY + 'trail')) || []; } catch { /* egal */ }
    return t;
  }
  function step() {
    if (!isArticle()) return trail();
    let t = trail();
    const here = { path: location.pathname, title: titleOf() };
    let ref = '';
    try { ref = document.referrer ? new URL(document.referrer).pathname : ''; } catch { /* egal */ }
    const cameFromLink = t.length && ref === t[t.length - 1].path;
    const known = t.findIndex((x) => x.path === here.path);
    if (known >= 0) t = t.slice(0, known + 1); // zurückgegangen
    else if (cameFromLink) t.push(here);
    else t = [here]; // neu angefangen, etwa über die Suche
    try { sessionStorage.setItem(KEY + 'trail', JSON.stringify(t.slice(-30))); } catch { /* egal */ }
    return t;
  }
  function ask(t) {
    const jumps = isNight() && cfg.jumps ? Math.min(cfg.jumps, 3) : cfg.jumps;
    if (!jumps || t.length - 1 < jumps || document.querySelector('.ld-ask')) return;
    let quiet = 0;
    try { quiet = Number(sessionStorage.getItem(KEY + 'quiet')) || 0; } catch { /* egal */ }
    if (t.length - 1 < quiet) return;
    const first = t[0];
    const box = el('div', { className: 'ld-ask ld-ui', role: 'note' },
      el('b', {}, isNight() && late() ? `${t.length - 1} Sprünge seit „${first.title}“, und es ist schon spät` : `${t.length - 1} Sprünge seit „${first.title}“`),
      el('ol', { 'aria-label': 'Dein Weg' }, ...t.map((x) => el('li', {}, el('a', { href: x.path }, x.title)))),
      el('nav', {},
        el('a', { href: first.path }, `Zurück zu „${first.title}“`),
        el('button', { type: 'button', onclick: () => { try { sessionStorage.setItem(KEY + 'quiet', String(t.length - 1 + jumps)); } catch { /* egal */ } box.remove(); } }, 'Hier weiterlesen'),
        el('button', { type: 'button', onclick: () => { try { sessionStorage.setItem(KEY + 'trail', JSON.stringify([t[t.length - 1]])); sessionStorage.removeItem(KEY + 'quiet'); } catch { /* egal */ } box.remove(); } }, 'Hier neu anfangen')));
    const spot = document.querySelector('#bodyContent') || document.querySelector('#content');
    if (spot) spot.insertBefore(box, spot.firstChild);
  }

  // ---------- Merkliste ----------
  const LIST_MAX = 30;
  const list = () => load('list', []);
  const marked = () => list().some((x) => x.path === location.pathname);
  function toggleMark(b) {
    const l = list();
    const next = marked() ? l.filter((x) => x.path !== location.pathname) : [{ path: location.pathname, title: titleOf(), host: location.host }, ...l].slice(0, LIST_MAX);
    save('list', next);
    if (b) { b.setAttribute('aria-pressed', String(marked())); b.title = marked() ? 'Von der Merkliste nehmen' : 'Merken'; }
  }

  // ---------- Zeit ----------
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  let lastInput = Date.now();
  let lastTick = Date.now();
  let since = load('since', 0);
  const spent = () => load('days', {})[today()] || 0;
  let pill = null;
  function showTime() {
    if (!pill) return;
    const s = spent();
    pill.firstChild.textContent = cfg.limit ? `Noch ${clock(Math.max(0, cfg.limit * 60 - s))}` : `Heute ${clock(s)}`;
  }
  function tick() {
    const now = Date.now();
    if (now - lastTick > 10 * 60e3) since = 0;
    lastTick = now;
    if (document.visibilityState !== 'visible' || now - lastInput > 90e3) return;
    const days = load('days', {});
    days[today()] = (days[today()] || 0) + 15;
    for (const k of Object.keys(days).sort().slice(0, -60)) delete days[k];
    save('days', days);
    since += 15;
    save('since', since);
    showTime();
    if (layer) return;
    if (cfg.limit && days[today()] >= cfg.limit * 60 && load('more', '') !== today()) stop();
    else if (cfg.pause && since >= cfg.pause * 60) breathe();
  }

  // ---------- Schichten ----------
  let layer = null;
  function openLayer(...kids) {
    closeLayer();
    const sheet = el('div', { className: 'ld-sheet', role: 'dialog', 'aria-modal': 'true' }, ...kids);
    layer = el('div', { className: 'ld-veil ld-ui', onclick: (e) => { if (e.target === layer && !layer.dataset.firm) closeLayer(); } }, sheet);
    document.body.appendChild(layer);
    return layer;
  }
  function closeLayer() { if (layer) layer.remove(); layer = null; }
  function breathe() {
    openLayer(el('p', {}, 'Atempause'), el('div', { className: 'ld-big' }, `${mins(since)} Minuten`),
      el('p', {}, 'So lange liest du schon am Stück. Kurz aufstehen und das Gelesene sacken lassen?'),
      el('div', { className: 'ld-pair' },
        el('button', { type: 'button', className: 'ld-alt', onclick: () => { since = 0; save('since', 0); closeLayer(); } }, 'Weiterlesen'),
        el('button', { type: 'button', className: 'ld-main', onclick: () => { since = 0; save('since', 0); done(); } }, 'Für jetzt Schluss')));
  }
  function done() {
    const l = openLayer(el('div', { className: 'ld-big' }, 'Schön.'), el('p', {}, `Heute warst du ${clock(spent())} hier. Du kannst den Tab jetzt zumachen.`),
      el('div', { className: 'ld-pair' }, el('span'), el('button', { type: 'button', className: 'ld-alt', onclick: closeLayer }, 'Doch noch kurz')));
    l.dataset.firm = '1';
  }
  function stop() {
    const l = openLayer(el('p', {}, 'Dein Tageslimit'), el('div', { className: 'ld-big' }, 'Für heute reicht es.'),
      el('p', {}, `Du hast dir ${clock(cfg.limit * 60)} am Tag vorgenommen. Morgen geht es weiter.`),
      el('div', { className: 'ld-pair' },
        el('button', { type: 'button', className: 'ld-alt', onclick: () => { save('more', today()); closeLayer(); } }, 'Heute noch weiter'),
        el('button', { type: 'button', className: 'ld-main', onclick: done }, 'Okay, Schluss')));
    l.dataset.firm = '1';
  }

  // ---------- Einstellungen ----------
  function settings() {
    const sw = (key, label, hint) => {
      const b = el('button', { type: 'button', className: 'ld-switch', 'aria-label': label, 'aria-pressed': String(!!cfg[key]) });
      b.addEventListener('click', () => { setCfg({ [key]: !cfg[key] }); b.setAttribute('aria-pressed', String(!!cfg[key])); });
      return el('div', { className: 'ld-row' }, el('span', {}, label, hint ? el('small', {}, hint) : null), b);
    };
    const seg = (key, label, opts) => {
      const box = el('div', { className: 'ld-seg', role: 'group', 'aria-label': label });
      const mark = () => [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', String(opts[i][0] === cfg[key])));
      for (const [v, t] of opts) box.appendChild(el('button', { type: 'button', onclick: () => { setCfg({ [key]: v }); mark(); } }, t));
      mark();
      return el('div', { className: 'ld-row ld-col' }, el('span', {}, label), box);
    };
    const stepper = (key, label, by, max, unit, hint) => {
      const out = el('output', {});
      const show = () => { out.textContent = cfg[key] ? `${cfg[key]} ${unit}` : 'Aus'; };
      const move = (d) => () => { setCfg({ [key]: Math.max(0, Math.min(max, cfg[key] + d * by)) }); show(); showTime(); };
      show();
      return el('div', { className: 'ld-row' }, el('span', {}, label, hint ? el('small', {}, hint) : null),
        el('div', { className: 'ld-step' }, el('button', { type: 'button', 'aria-label': label + ' weniger', onclick: move(-1) }, '−'), out, el('button', { type: 'button', 'aria-label': label + ' mehr', onclick: move(1) }, '+')));
    };
    const group = (title, ...rows) => el('section', { className: 'ld-set' }, el('h3', {}, title), el('div', { className: 'ld-card' }, ...rows));
    const marks = list().map((x) => {
      const row = el('div', { className: 'ld-row' }, el('a', { href: `https://${x.host || location.host}${x.path}` }, x.title));
      row.appendChild(el('button', { type: 'button', className: 'ld-small', onclick: () => { save('list', list().filter((y) => y.path !== x.path)); row.remove(); } }, 'Entfernen'));
      return row;
    });
    openLayer(
      el('h2', {}, 'Wikipedia ohne Sog'),
      el('p', {}, `Heute ${clock(spent())} hier. Alles hier gilt sofort.`),
      isNight() ? null : group(`Merkliste, ${marks.length} von ${LIST_MAX}`, ...(marks.length ? marks : [el('div', { className: 'ld-row' }, el('span', {}, el('small', {}, 'Noch leer. Unten rechts merkst du dir einen Artikel.')))])),
      group('Weniger Sog',
        stepper('jumps', 'Nachfragen nach', 1, 20, 'Sprüngen', 'Wenn du von Link zu Link gehst'),
        sw('banners', 'Keine Spendenbanner'),
        sw('quiet', 'Ruhigere Links', 'Links im Text sehen aus wie Text, nur unterstrichen')),
      nightGroup(group),
      group('Zeit',
        stepper('pause', 'Atempause alle', 5, 120, 'Min.', 'Nach so viel Zeit am Stück'),
        stepper('limit', 'Am Tag höchstens', 15, 480, 'Min.', 'Danach eine freundliche Bremse')),
      group('Darstellung',
        seg('size', 'Textgröße im Artikel', [[0, 'Normal'], [1, 'Groß'], [2, 'Sehr groß']])),
      group('Über diese App',
        el('a', { className: 'ld-row', href: 'https://raw.githubusercontent.com/Julian1612/lighthouse/main/wikipedia-desktop.user.js', target: '_blank', rel: 'noopener', style: 'text-decoration:none' }, el('span', {}, 'Neueste Fassung holen', el('small', {}, `Du hast Fassung ${VERSION}`)), '›')),
      el('div', { className: 'ld-done' }, el('button', { type: 'button', className: 'ld-main', onclick: closeLayer }, 'Fertig')));
  }

  // ---------- Start ----------
  function mount() {
    addStyle();
    if (!pill || !pill.isConnected) {
      const mark = isArticle() && !isNight() ? el('button', { type: 'button', 'aria-label': 'Merken', title: marked() ? 'Von der Merkliste nehmen' : 'Merken', 'aria-pressed': String(marked()) }, icon(MARK)) : null;
      if (mark) mark.addEventListener('click', () => toggleMark(mark));
      pill = el('div', { className: 'ld-pill ld-ui', role: 'status' }, el('span', {}, ''), mark,
        el('button', { type: 'button', 'aria-label': 'Einstellungen', title: 'Einstellungen', onclick: settings }, icon(GEAR)));
      document.body.appendChild(pill);
    }
    showTime();
  }
  function start() {
    root().toggleAttribute('data-ld-sleep', isNight());
    apply();
    addStyle();
    const go = () => { nightTick(); mount(); ask(step()); };
    guardSearch();
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
    for (const t of ['mousemove', 'keydown', 'wheel', 'click']) window.addEventListener(t, () => { lastInput = Date.now(); }, { passive: true, capture: true });
    setInterval(tick, 15e3);
    setInterval(nightTick, 30e3);
  }
  if (root()) start();
  else new MutationObserver((_, o) => { if (root()) { o.disconnect(); start(); } }).observe(document, { childList: true });
})();
