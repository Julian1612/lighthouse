// ==UserScript==
// @name         YouTube ohne Sog, Desktop
// @namespace    julian.youtube.desktop.ohne-sog
// @version      1.0
// @updateURL    https://raw.githubusercontent.com/Julian1612/lighthouse/main/youtube-desktop.meta.js
// @downloadURL  https://raw.githubusercontent.com/Julian1612/lighthouse/main/youtube-desktop.user.js
// @homepageURL  https://github.com/Julian1612/lighthouse
// @description  Das normale YouTube am Computer, nur ruhiger: Abos als Startseite, keine Shorts, keine Vorschläge neben dem Video, kein Autoplay, Kommentare auf Klick, dazu Zeitanzeige und Atempause.
// @match        *://www.youtube.com/*
// @exclude      *://www.youtube.com/embed/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-start
// @noframes
// ==/UserScript==

(() => {
  'use strict';
  const VERSION = '1.0';
  const KEY = 'yd:';
  // Auf dem Handy übernimmt „YouTube ohne Sog“, hier nur der Computer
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
  const CFG0 = { start: 'abos', shorts: true, related: true, endscreen: true, autoplay: true, comments: true, previews: true, explore: true, badge: true, calm: false, cols: 4, pause: 30, limit: 0 };
  let cfg = { ...CFG0, ...load('cfg', {}) };
  const setCfg = (patch) => { cfg = { ...cfg, ...patch }; save('cfg', cfg); apply(); };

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
  const root = () => document.documentElement;
  const mins = (s) => Math.floor(s / 60);
  const clock = (s) => { const m = mins(s); return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)} Std. ${m % 60} Min.`; };

  // ---------- Aussehen ----------
  const CSS = `
  /* Shorts */
  html[data-yd-shorts] :is(ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],ytm-shorts-lockup-view-model,ytm-shorts-lockup-view-model-v2,ytd-mini-guide-entry-renderer[aria-label="Shorts"]),
  html[data-yd-shorts] :is(ytd-rich-section-renderer,grid-shelf-view-model,ytd-shelf-renderer):has(:is(ytd-rich-shelf-renderer[is-shorts],ytm-shorts-lockup-view-model,ytm-shorts-lockup-view-model-v2,a[href^="/shorts/"])),
  html[data-yd-shorts] :is(ytd-rich-item-renderer,ytd-video-renderer,ytd-grid-video-renderer,ytd-compact-video-renderer):has(a[href^="/shorts/"]),
  html[data-yd-shorts] ytd-guide-entry-renderer:has(a[title="Shorts"]),
  html[data-yd-shorts] :is(yt-tab-shape[tab-title="Shorts"],yt-chip-cloud-chip-renderer:has([title="Shorts"])){display:none!important}
  /* Vorschläge neben dem Video */
  html[data-yd-related] ytd-watch-flexy #related{display:none!important}
  /* Endbildschirm und Karten im Video */
  html[data-yd-endscreen] :is(.ytp-ce-element,.html5-endscreen,.ytp-endscreen-content,.ytp-autonav-endscreen-countdown-overlay,.ytp-fullscreen-grid,.ytp-fullscreen-grid-peeking,.ytp-suggestion-set,.ytp-cards-teaser,.ytp-pause-overlay){display:none!important}
  /* Kommentare erst auf Klick */
  html[data-yd-comments]:not([data-yd-open-comments]) ytd-watch-flexy #comments{display:none!important}
  /* Keine Vorschau beim Drüberfahren */
  html[data-yd-previews] :is(ytd-video-preview,#video-preview,ytd-moving-thumbnail-renderer,#mouseover-overlay,ytd-thumbnail-overlay-loading-preview-renderer){display:none!important}
  /* Erkunden, Trends, Benachrichtigungszahl */
  html[data-yd-explore] ytd-guide-section-renderer[data-yd-gone]{display:none!important}
  html[data-yd-badge] ytd-notification-topbar-button-renderer :is(.yt-spec-icon-badge-shape__badge,#notification-count){display:none!important}
  /* Startseite */
  html[data-yd-start="ruhig"][data-yd-page="home"] ytd-browse[page-subtype="home"]{display:none!important}
  html:not([data-yd-start="ruhig"]) .yd-home,html:not([data-yd-page="home"]) .yd-home{display:none!important}
  /* Videos pro Reihe */
  ${[3, 4, 5, 6].map((n) => `html[data-yd-cols="${n}"] ytd-rich-grid-renderer{--ytd-rich-grid-items-per-row:${n}!important;--ytd-rich-grid-posts-per-row:${n}!important;--ytd-rich-grid-slim-items-per-row:${n + 1}!important}`).join('\n  ')}
  /* Ruhigere Vorschaubilder */
  html[data-yd-calm] :is(ytd-thumbnail,yt-thumbnail-view-model,a#thumbnail) img{filter:saturate(.35) contrast(.95);transition:filter .3s}
  html[data-yd-calm] :is(ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,yt-lockup-view-model):hover :is(ytd-thumbnail,yt-thumbnail-view-model,a#thumbnail) img{filter:none}

  /* Eigene Oberfläche */
  .yd-ui{--yd-bg:#fff;--yd-ink:#0f0f0f;--yd-soft:#5f5f5f;--yd-line:rgba(0,0,0,.1);--yd-card:#f2f2f2;--yd-accent:#3f6b52;--yd-on:#fff;font-family:Roboto,system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:var(--yd-ink);font-size:14px;line-height:1.4;box-sizing:border-box}
  html[dark] .yd-ui{--yd-bg:#1f1f1f;--yd-ink:#f1f1f1;--yd-soft:#aaa;--yd-line:rgba(255,255,255,.12);--yd-card:#2b2b2b;--yd-accent:#8bbf9c;--yd-on:#0f1a13}
  .yd-ui *{box-sizing:border-box;font-family:inherit}
  .yd-ui button,.yd-ui a{font:inherit;color:inherit;cursor:pointer}
  .yd-pill{position:fixed;right:18px;bottom:18px;z-index:2300;display:flex;align-items:center;gap:4px;padding:4px 4px 4px 14px;border-radius:999px;background:var(--yd-bg);box-shadow:0 0 0 1px var(--yd-line),0 6px 24px rgba(0,0,0,.14);white-space:nowrap}
  html[data-yd-full] .yd-pill{display:none}
  .yd-pill span{font-size:13px;color:var(--yd-soft);font-variant-numeric:tabular-nums}
  .yd-pill button{display:grid;place-items:center;width:34px;height:34px;border:0;border-radius:50%;background:transparent}
  .yd-pill button:hover{background:var(--yd-card)}
  .yd-pill svg{width:20px;height:20px;fill:var(--yd-ink)}
  .yd-veil{position:fixed;inset:0;z-index:2400;display:grid;place-items:center;padding:24px;background:rgba(0,0,0,.45);backdrop-filter:blur(6px)}
  .yd-sheet{width:min(560px,100%);max-height:calc(100vh - 48px);overflow:auto;border-radius:22px;background:var(--yd-bg);padding:26px 26px 0;box-shadow:0 24px 80px rgba(0,0,0,.35)}
  .yd-sheet h2{margin:0 0 4px;font-size:24px;font-weight:700}
  .yd-sheet > p{margin:0 0 6px;color:var(--yd-soft);font-size:15px}
  .yd-set{margin:20px 0 0}
  .yd-set h3{margin:0 0 8px 12px;font-size:12px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--yd-soft)}
  .yd-card{border-radius:16px;background:var(--yd-card);overflow:hidden}
  .yd-row{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:54px;padding:10px 16px}
  .yd-row + .yd-row{border-top:1px solid var(--yd-line)}
  .yd-row > span{display:flex;flex-direction:column;gap:2px;font-size:15px}
  .yd-row small{font-size:13px;color:var(--yd-soft)}
  .yd-switch{position:relative;flex:none;width:46px;height:28px;border:0;border-radius:999px;background:color-mix(in srgb,var(--yd-ink) 22%,transparent);transition:background .2s}
  .yd-switch::after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s}
  .yd-switch[aria-pressed="true"]{background:var(--yd-accent)}
  .yd-switch[aria-pressed="true"]::after{transform:translateX(18px)}
  .yd-seg{display:flex;gap:4px;padding:4px;border-radius:12px;background:color-mix(in srgb,var(--yd-ink) 7%,transparent)}
  .yd-seg button{flex:1;min-width:0;min-height:36px;padding:0 10px;border:0;border-radius:9px;background:transparent;font-size:14px;white-space:nowrap}
  .yd-seg button[aria-pressed="true"]{background:var(--yd-bg);font-weight:700;box-shadow:0 1px 4px rgba(0,0,0,.16)}
  .yd-row.yd-col{flex-direction:column;align-items:stretch;gap:10px;padding:14px 16px}
  .yd-step{display:flex;align-items:center;gap:6px;flex:none}
  .yd-step button{width:36px;height:36px;border:0;border-radius:50%;background:color-mix(in srgb,var(--yd-ink) 9%,transparent);font-size:18px}
  .yd-step output{min-width:72px;text-align:center;font-weight:600;font-variant-numeric:tabular-nums}
  .yd-link{display:flex;align-items:center;justify-content:space-between;text-decoration:none}
  .yd-done{position:sticky;bottom:0;margin:22px -26px 0;padding:16px 26px 22px;background:linear-gradient(transparent,var(--yd-bg) 30%)}
  .yd-main{width:100%;min-height:48px;border:0;border-radius:14px;background:var(--yd-accent);color:var(--yd-on)!important;font-size:16px!important;font-weight:600}
  .yd-alt{width:100%;min-height:48px;border:1px solid var(--yd-line);border-radius:14px;background:transparent;font-size:16px!important;font-weight:600}
  .yd-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:22px;padding-bottom:26px}
  .yd-big{font-size:44px;font-weight:700;letter-spacing:-.02em;margin:6px 0 8px}
  /* Neben dem Video, wenn die Vorschläge weg sind */
  .yd-side{margin:0 0 16px;padding:18px;border-radius:16px;background:var(--yd-card)}
  .yd-side b{display:block;font-size:16px;margin-bottom:4px}
  .yd-side p{margin:0 0 12px;color:var(--yd-soft);font-size:14px}
  .yd-side nav{display:flex;flex-wrap:wrap;gap:8px}
  .yd-side a,.yd-home nav a{display:inline-flex;align-items:center;min-height:36px;padding:0 14px;border-radius:999px;background:var(--yd-bg);box-shadow:0 0 0 1px var(--yd-line);text-decoration:none;font-size:14px;font-weight:500}
  .yd-side a:hover,.yd-home nav a:hover{background:color-mix(in srgb,var(--yd-ink) 6%,var(--yd-bg))}
  html:not([data-yd-related]) .yd-side{display:none}
  /* Kommentare */
  .yd-comments{display:block;width:100%;margin:20px 0;min-height:48px;border:1px solid var(--yd-line)!important;border-radius:14px;background:transparent;font-size:15px!important;font-weight:600}
  .yd-comments:hover{background:var(--yd-card)}
  html:not([data-yd-comments]) .yd-comments,html[data-yd-open-comments] .yd-comments{display:none}
  /* Ruhige Startseite */
  .yd-home{position:fixed;inset:56px 0 0 var(--yd-guide,0px);z-index:1;display:grid;place-items:center;padding:24px;background:var(--yt-spec-base-background,#fff)}
  .yd-home > div{width:min(640px,100%);text-align:center}
  .yd-home h1{margin:0 0 6px;font-size:40px;font-weight:700;letter-spacing:-.02em}
  .yd-home p{margin:0 0 26px;color:var(--yd-soft);font-size:16px}
  .yd-home form{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;margin:0 0 22px}
  .yd-home input{height:52px;padding:0 20px;border:1px solid var(--yd-line);border-radius:999px;background:var(--yd-bg);color:var(--yd-ink);font-size:17px;outline:none}
  .yd-home input:focus{border-color:var(--yd-accent)}
  .yd-home form button{height:52px;padding:0 24px;border:0;border-radius:999px;background:var(--yd-accent);color:var(--yd-on);font-size:16px;font-weight:600}
  .yd-home nav{display:flex;flex-wrap:wrap;justify-content:center;gap:10px}
  `;
  function addStyle() {
    if (document.getElementById('yd-style')) return;
    const s = document.createElement('style');
    s.id = 'yd-style';
    s.textContent = CSS;
    (document.head || root()).appendChild(s);
  }

  // ---------- Einstellungen anwenden ----------
  const FLAGS = ['shorts', 'related', 'endscreen', 'comments', 'previews', 'explore', 'badge', 'calm'];
  function apply() {
    const h = root();
    if (!h) return;
    for (const f of FLAGS) h.toggleAttribute('data-yd-' + f, !!cfg[f]);
    h.setAttribute('data-yd-start', cfg.start);
    if (cfg.cols) h.setAttribute('data-yd-cols', String(cfg.cols)); else h.removeAttribute('data-yd-cols');
  }

  // ---------- Seiten ----------
  const pageOf = () => {
    const p = location.pathname;
    if (p === '/' || p === '') return 'home';
    if (p === '/watch') return 'watch';
    if (p.startsWith('/feed/subscriptions')) return 'subs';
    if (p === '/results') return 'search';
    return 'other';
  };
  // Shorts als normales Video, Startseite als Abos
  function reroute() {
    const m = /^\/shorts\/([\w-]{6,})/.exec(location.pathname);
    if (m && cfg.shorts) { location.replace('/watch?v=' + m[1]); return true; }
    if (pageOf() === 'home' && cfg.start === 'abos' && !new URLSearchParams(location.search).has('yd')) { location.replace('/feed/subscriptions'); return true; }
    return false;
  }
  function onPage() {
    if (reroute()) return;
    root().setAttribute('data-yd-page', pageOf());
    root().removeAttribute('data-yd-open-comments');
    mount();
    tidy();
  }

  // Erkunden, Trends und „Mehr von YouTube“ in der Seitenleiste
  const GONE = /^(Erkunden|Explore|Trends|Trending|Mehr von YouTube|More from YouTube)$/i;
  function tidy() {
    for (const s of document.querySelectorAll('ytd-guide-section-renderer')) {
      const t = (s.querySelector('#guide-section-title')?.textContent || '').trim();
      const first = (s.querySelector('ytd-guide-entry-renderer #endpoint')?.getAttribute('title') || '').trim();
      if (GONE.test(t) || /^(Trends|Trending|Erkunden|Explore)$/i.test(first)) s.setAttribute('data-yd-gone', '');
    }
    const page = pageOf();
    if (page === 'watch') {
      // Autoplay aus
      if (cfg.autoplay) {
        const t = document.querySelector('.ytp-autonav-toggle-button[aria-checked="true"]');
        if (t && t.offsetParent) t.click();
      }
      // Knopf für die Kommentare
      const c = document.querySelector('ytd-watch-flexy #comments');
      if (c && !(c.previousElementSibling && c.previousElementSibling.classList.contains('yd-comments'))) {
        c.parentNode.insertBefore(el('button', { type: 'button', className: 'yd-comments yd-ui', onclick: () => root().setAttribute('data-yd-open-comments', '') }, 'Kommentare zeigen'), c);
      }
      // Ruhiger Hinweis, wo sonst die Vorschläge stehen
      const side = document.querySelector('ytd-watch-flexy #secondary-inner') || document.querySelector('ytd-watch-flexy #secondary');
      if (side && !side.querySelector(':scope > .yd-side')) {
        side.insertBefore(el('div', { className: 'yd-side yd-ui' },
          el('b', {}, 'Keine Vorschläge'),
          el('p', {}, 'Was als Nächstes kommt, entscheidest du.'),
          el('nav', {}, el('a', { href: '/feed/subscriptions' }, 'Deine Abos'), el('a', { href: '/playlist?list=WL' }, 'Später ansehen'))), side.firstChild);
      }
    }
  }

  // ---------- Eigene Teile ----------
  let pill = null;
  let homeBox = null;
  function mount() {
    if (!document.body) return;
    addStyle();
    if (!pill || !pill.isConnected) {
      pill = el('div', { className: 'yd-pill yd-ui', role: 'status' }, el('span', {}, ''),
        el('button', { type: 'button', 'aria-label': 'Einstellungen', title: 'Einstellungen', onclick: settings }, icon(GEAR)));
      document.body.appendChild(pill);
    }
    showTime();
    if (!homeBox || !homeBox.isConnected) {
      const q = el('input', { type: 'search', name: 'search_query', placeholder: 'Wonach suchst du?', 'aria-label': 'Suchen', autocomplete: 'off' });
      homeBox = el('div', { className: 'yd-home yd-ui' }, el('div', {},
        el('h1', {}, 'Was möchtest du sehen?'),
        el('p', {}, 'Keine Empfehlungen. Du suchst aus.'),
        el('form', { action: '/results', method: 'get', role: 'search' }, q, el('button', { type: 'submit' }, 'Suchen')),
        el('nav', {}, el('a', { href: '/feed/subscriptions' }, 'Deine Abos'), el('a', { href: '/playlist?list=WL' }, 'Später ansehen'), el('a', { href: '/feed/playlists' }, 'Playlists'), el('a', { href: '/feed/history' }, 'Verlauf'), el('a', { href: '/feed/channels' }, 'Kanäle'))));
      document.body.appendChild(homeBox);
    }
    const guide = document.querySelector('tp-yt-app-drawer#guide[opened]') ? 240 : document.querySelector('ytd-mini-guide-renderer:not([hidden])') ? 72 : 0;
    homeBox.style.setProperty('--yd-guide', guide + 'px');
  }

  // ---------- Zeit ----------
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  let lastInput = Date.now();
  let lastTick = Date.now();
  let since = load('since', 0);
  const spent = () => load('days', {})[today()] || 0;
  function showTime() {
    if (!pill) return;
    const s = spent();
    const left = cfg.limit ? Math.max(0, cfg.limit * 60 - s) : 0;
    pill.firstChild.textContent = cfg.limit ? `Noch ${clock(left)}` : `Heute ${clock(s)}`;
  }
  const playing = () => [...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended && v.readyState > 2);
  function tick() {
    const now = Date.now();
    if (now - lastTick > 10 * 60e3) since = 0; // länger weg gewesen, die Atempause zählt neu
    lastTick = now;
    if (document.visibilityState !== 'visible' || !(playing() || now - lastInput < 60e3)) return;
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
    for (const v of document.querySelectorAll('video')) v.pause();
    const sheet = el('div', { className: 'yd-sheet', role: 'dialog', 'aria-modal': 'true' }, ...kids);
    layer = el('div', { className: 'yd-veil yd-ui', onclick: (e) => { if (e.target === layer && !layer.dataset.firm) closeLayer(); } }, sheet);
    document.body.appendChild(layer);
    return layer;
  }
  function closeLayer() { if (layer) layer.remove(); layer = null; }
  function breathe() {
    const m = mins(since);
    openLayer(el('p', {}, 'Atempause'), el('div', { className: 'yd-big' }, `${m} Minuten`),
      el('p', {}, 'So lange schaust du schon am Stück. Kurz aufstehen, Wasser trinken, aus dem Fenster schauen?'),
      el('div', { className: 'yd-pair' },
        el('button', { type: 'button', className: 'yd-alt', onclick: () => { since = 0; save('since', 0); closeLayer(); } }, 'Weiter schauen'),
        el('button', { type: 'button', className: 'yd-main', onclick: () => { since = 0; save('since', 0); done(); } }, 'Für jetzt Schluss')));
  }
  function done() {
    const l = openLayer(el('div', { className: 'yd-big' }, 'Schön.'), el('p', {}, `Heute warst du ${clock(spent())} hier. Du kannst den Tab jetzt zumachen.`),
      el('div', { className: 'yd-pair' }, el('span'), el('button', { type: 'button', className: 'yd-alt', onclick: closeLayer }, 'Doch noch kurz')));
    l.dataset.firm = '1';
  }
  function stop() {
    const l = openLayer(el('p', {}, 'Dein Tageslimit'), el('div', { className: 'yd-big' }, 'Für heute reicht es.'),
      el('p', {}, `Du hast dir ${clock(cfg.limit * 60)} am Tag vorgenommen. Morgen geht es weiter.`),
      el('div', { className: 'yd-pair' },
        el('button', { type: 'button', className: 'yd-alt', onclick: () => { save('more', today()); closeLayer(); } }, 'Heute noch weiter'),
        el('button', { type: 'button', className: 'yd-main', onclick: done }, 'Okay, Schluss')));
    l.dataset.firm = '1';
  }

  // ---------- Einstellungen ----------
  function settings() {
    const sw = (key, label, hint) => {
      const b = el('button', { type: 'button', className: 'yd-switch', 'aria-label': label, 'aria-pressed': String(!!cfg[key]) });
      b.addEventListener('click', () => { setCfg({ [key]: !cfg[key] }); b.setAttribute('aria-pressed', String(!!cfg[key])); tidy(); });
      return el('div', { className: 'yd-row' }, el('span', {}, label, hint ? el('small', {}, hint) : null), b);
    };
    const seg = (key, label, opts, hint) => {
      const box = el('div', { className: 'yd-seg', role: 'group', 'aria-label': label });
      const mark = () => [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', String(opts[i][0] === cfg[key])));
      for (const [v, t] of opts) box.appendChild(el('button', { type: 'button', onclick: () => { setCfg({ [key]: v }); mark(); } }, t));
      mark();
      return el('div', { className: 'yd-row yd-col' }, el('span', {}, label, hint ? el('small', {}, hint) : null), box);
    };
    const step = (key, label, stepBy, max, unit, hint) => {
      const out = el('output', {});
      const show = () => { out.textContent = cfg[key] ? `${cfg[key]} ${unit}` : 'Aus'; };
      const move = (d) => () => { setCfg({ [key]: Math.max(0, Math.min(max, cfg[key] + d * stepBy)) }); show(); showTime(); };
      show();
      return el('div', { className: 'yd-row' }, el('span', {}, label, hint ? el('small', {}, hint) : null),
        el('div', { className: 'yd-step' }, el('button', { type: 'button', 'aria-label': label + ' weniger', onclick: move(-1) }, '−'), out, el('button', { type: 'button', 'aria-label': label + ' mehr', onclick: move(1) }, '+')));
    };
    const group = (title, ...rows) => el('section', { className: 'yd-set' }, el('h3', {}, title), el('div', { className: 'yd-card' }, ...rows));
    const reload = () => { closeLayer(); location.reload(); };
    openLayer(
      el('h2', {}, 'YouTube ohne Sog'),
      el('p', {}, `Heute ${clock(spent())} hier. Alles hier gilt sofort.`),
      group('Startseite',
        seg('start', 'Wenn du YouTube öffnest', [['abos', 'Deine Abos'], ['ruhig', 'Nur Suche'], ['youtube', 'Wie YouTube']], 'Die normale Startseite ist der Empfehlungs-Feed.')),
      group('Weniger Sog',
        sw('shorts', 'Keine Shorts', 'Shorts-Links öffnen als normales Video'),
        sw('related', 'Keine Vorschläge neben dem Video'),
        sw('autoplay', 'Autoplay aus', 'Nach dem Video kommt nichts von selbst'),
        sw('endscreen', 'Kein Endbildschirm', 'Keine Kacheln und Karten im Video'),
        sw('comments', 'Kommentare erst auf Klick'),
        sw('previews', 'Keine Vorschau beim Drüberfahren'),
        sw('explore', 'Erkunden und Trends ausblenden', 'In der Seitenleiste links'),
        sw('badge', 'Keine Zahl an der Glocke')),
      group('Zeit',
        step('pause', 'Atempause alle', 5, 120, 'Min.', 'Erinnert dich nach so viel Zeit am Stück'),
        step('limit', 'Am Tag höchstens', 15, 480, 'Min.', 'Danach eine freundliche Bremse')),
      group('Darstellung',
        seg('cols', 'Videos pro Reihe', [[3, '3'], [4, '4'], [5, '5'], [0, 'Wie YouTube']]),
        sw('calm', 'Ruhigere Vorschaubilder', 'Blasse Farben, beim Drüberfahren wieder bunt')),
      group('Über diese App',
        el('a', { className: 'yd-row yd-link', href: 'https://raw.githubusercontent.com/Julian1612/lighthouse/main/youtube-desktop.user.js', target: '_blank', rel: 'noopener' }, el('span', {}, 'Neueste Fassung holen', el('small', {}, `Du hast Fassung ${VERSION}`)), '›')),
      el('div', { className: 'yd-done' }, el('button', { type: 'button', className: 'yd-main', onclick: () => { closeLayer(); if (pageOf() === 'home' && cfg.start === 'abos') reload(); } }, 'Fertig')));
  }

  // ---------- Start ----------
  if (reroute()) return;
  function start() {
    apply();
    addStyle();
    const go = () => { if (document.body) onPage(); };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
    document.addEventListener('yt-navigate-finish', onPage);
    window.addEventListener('popstate', () => setTimeout(onPage, 50));
    for (const t of ['mousemove', 'keydown', 'wheel', 'click']) window.addEventListener(t, () => { lastInput = Date.now(); }, { passive: true, capture: true });
    document.addEventListener('fullscreenchange', () => root().toggleAttribute('data-yd-full', !!document.fullscreenElement));
    // Klick auf das YouTube-Logo führt sonst in den Empfehlungs-Feed
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a#logo, ytd-topbar-logo-renderer a, ytd-guide-entry-renderer a[href="/"], ytd-mini-guide-entry-renderer a[href="/"]');
      if (!a || cfg.start !== 'abos' || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      location.assign('/feed/subscriptions');
    }, true);
    setInterval(tick, 15e3);
    setInterval(() => { if (document.body) { mount(); tidy(); } }, 1500);
  }
  if (root()) start();
  else new MutationObserver((_, o) => { if (root()) { o.disconnect(); start(); } }).observe(document, { childList: true });
})();
