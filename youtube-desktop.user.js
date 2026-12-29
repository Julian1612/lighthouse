// ==UserScript==
// @name         YouTube ohne Sog, Desktop
// @namespace    julian.youtube.desktop.ohne-sog
// @version      1.8
// @updateURL    https://raw.githubusercontent.com/Julian1612/lighthouse/main/youtube-desktop.meta.js
// @downloadURL  https://raw.githubusercontent.com/Julian1612/lighthouse/main/youtube-desktop.user.js
// @homepageURL  https://github.com/Julian1612/lighthouse
// @description  Das normale YouTube am Computer, im Look der iPhone-App und ohne Sog: Abos als Startseite, keine Shorts, keine Vorschläge neben dem Video, kein Autoplay, Kommentare auf Klick, dazu Zeitanzeige und Atempause.
// @match        *://www.youtube.com/*
// @exclude      *://www.youtube.com/embed/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-start
// @noframes
// ==/UserScript==

(() => {
  'use strict';
  const VERSION = '1.8';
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
  const CFG0 = {
    start: 'abos', ads: true, shorts: true, related: true, endscreen: true, autoplay: true, comments: true, previews: true, explore: true, badge: true, guide: true, shelves: true, endless: true, about: true,
    calm: false, cols: 3, portion: 12, pause: 30, limit: 0, theme: 'auto', accent: '', font: 'app', nightFrom: 19,
  };
  let cfg = { ...CFG0, ...load('cfg', {}) };
  // Fassung 1.4: ruhiger als vorher, also einmal auf 3 pro Reihe
  if (!cfg.v14) { cfg = { ...cfg, cols: cfg.cols === 4 ? 3 : cfg.cols, v14: true }; save('cfg', cfg); }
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
    const l = openLayer(el('p', { className: 'yd-kicker' }, 'Ruhezeit'), el('div', { className: 'yd-hero' }, late() ? 'Es ist schon spät.' : 'Gerade ist Ruhezeit.'),
      el('p', { className: 'yd-say' }, late() ? 'Schlaf dich lieber aus. Die Frage ist morgen auch noch da. Willst du wirklich jetzt danach suchen?' : 'Die Frage ist später auch noch da. Willst du wirklich jetzt danach suchen?'),
      el('div', { className: 'yd-pair' },
        el('button', { type: 'button', className: 'yd-alt', onclick: () => { nightGrant(); closeLayer(); then(); } }, 'Ja, kurz suchen'),
        el('button', { type: 'button', className: 'yd-main', onclick: () => { closeLayer(); if (no) no(); } }, late() ? 'Lieber schlafen' : 'Lieber nicht')));
    l.dataset.firm = '1';
  }
  function nightGroup(group, onChange) {
    const c = nightCfg();
    const put = (x) => { save('night', { ...nightCfg(), ...x }); nightTick(); if (onChange) onChange(); };
    const b = el('button', { type: 'button', className: 'yd-switch', 'aria-label': 'Ruhezeit einschalten', 'aria-pressed': String(c.on) });
    b.addEventListener('click', () => { put({ on: !nightCfg().on }); b.setAttribute('aria-pressed', String(nightCfg().on)); });
    const time = (label, k) => {
      const i = el('input', { type: 'time', className: 'yd-time', value: c[k], 'aria-label': 'Ruhezeit ' + label.toLowerCase() });
      i.addEventListener('change', () => { if (i.value) put({ [k]: i.value }); });
      return el('label', { className: 'yd-row' }, el('span', {}, label), i);
    };
    return group('Ruhezeit',
      el('div', { className: 'yd-row' }, el('span', {}, 'Ruhezeit einschalten', el('small', {}, 'Startseite, Abos und Später ansehen machen Pause, nur die Suche bleibt')), b),
      time('Ab', 'from'), time('Bis', 'to'));
  }
  let nightWas = null;
  function nightTick() {
    const n = isNight();
    const h = root();
    if (!h) return;
    h.toggleAttribute('data-yd-sleep', n);
    if (sleepBox) sleepBox.querySelector('p.yd-say').textContent = sleepText();
    if (nightWas !== null && n !== nightWas) onPage();
    nightWas = n;
  }
  const sleepText = () => `Ruhezeit bis ${nightCfg().to} Uhr. Startseite, Abos und Später ansehen machen Pause. Eine konkrete Frage kannst du noch suchen.`;
  let sleepBox = null;
  // Suche nachts erst nach der Rückfrage, auch aus YouTubes eigenem Suchfeld
  function askOnSearch() {
    if (pageOf() !== 'search' || !isNight() || nightOk()) { root().removeAttribute('data-yd-asking'); return; }
    root().setAttribute('data-yd-asking', '');
    nightAsk(() => root().removeAttribute('data-yd-asking'), () => location.assign(homePath()));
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
  // Strichsymbole wie in den iPhone-Apps
  function icon(paths, cls) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    if (cls) s.setAttribute('class', cls);
    for (const d of paths) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.appendChild(p); }
    return s;
  }
  const HOUSE = ['M3.500 11 12 3.800 20.500 11', 'M5.800 9.300V20.200h4.400v-5.600h3.600v5.600h4.400V9.300'];
  const GEAR = ['M10.15 4.89L10.40 2.38L13.60 2.38L13.85 4.89L15.72 5.66L17.67 4.07L19.93 6.33L18.34 8.28L19.11 10.15L21.62 10.40L21.62 13.60L19.11 13.85L18.34 15.72L19.93 17.67L17.67 19.93L15.72 18.34L13.85 19.11L13.60 21.62L10.40 21.62L10.15 19.11L8.28 18.34L6.33 19.93L4.07 17.67L5.66 15.72L4.89 13.85L2.38 13.60L2.38 10.40L4.89 10.15L5.66 8.28L4.07 6.33L6.33 4.07L8.28 5.66Z', 'M12 8.700a3.300 3.300 0 1 0 0 6.600a3.300 3.300 0 1 0 0-6.600Z'];
  const TV = ['M3.500 6.500h17v11h-17z', 'M8.500 21h7', 'M12 17.500V21'];
  const CLOCKI = ['M12 3.500a8.500 8.500 0 1 0 0 17a8.500 8.500 0 1 0 0-17Z', 'M12 7.500V12l3 2'];
  const LISTI = ['M4 6.500h16', 'M4 12h16', 'M4 17.500h10'];
  const HISTORY = ['M4.500 12a7.500 7.500 0 1 0 2.200-5.300', 'M4.500 4.500v3.800h3.800', 'M12 8v4l2.800 1.800'];
  const PEOPLE = ['M9 11a3.500 3.500 0 1 0 0-7a3.500 3.500 0 1 0 0 7Z', 'M2.500 20c.6-3.500 3.200-5.500 6.500-5.500s5.900 2 6.500 5.500', 'M16 4.500a3 3 0 0 1 0 6', 'M18 14.700c2 .7 3.200 2.400 3.500 5.300'];
  const root = () => document.documentElement;
  const mins = (s) => Math.floor(s / 60);
  const clock = (s) => { const m = mins(s); return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)} Std. ${m % 60} Min.`; };

  // ---------- Farben wie in der iPhone-App ----------
  const ACCENTS = [['', 'Wie die App', null], ['moos', 'Moos', '#3f6b52'], ['ozean', 'Ozean', '#2a6496'], ['pflaume', 'Pflaume', '#7d4a7b'], ['ziegel', 'Ziegel', '#b0532c'], ['graphit', 'Graphit', '#45494e']];
  const DAY_FROM = 7;
  const night = () => {
    if (cfg.theme === 'hell') return false;
    if (cfg.theme === 'dunkel') return true;
    const h = new Date().getHours();
    return h >= cfg.nightFrom || h < DAY_FROM;
  };
  function paint() {
    const h = root();
    if (!h) return;
    const n = night();
    const own = ACCENTS.find((a) => a[0] === cfg.accent)?.[2];
    const v = n
      ? { paper: '#1b2b24', card: '#26362e', ink: '#f2ecdc', soft: '#bdb6a2', line: 'rgba(242,236,220,.15)', accent: own ? mix(own) : '#e2bd74', on: own ? '#ffffff' : '#1b2b24', bar: '#2e3f36', barInk: '#f2ecdc' }
      : { paper: '#e6e5e0', card: '#f3f2ef', ink: '#1d1d1a', soft: '#5d5c56', line: 'rgba(29,29,26,.13)', accent: own || '#4b5650', on: '#ffffff', bar: '#1d1d1a', barInk: '#e6e5e0' };
    for (const [k, c] of Object.entries(v)) h.style.setProperty('--sog-' + k, c);
    h.toggleAttribute('data-yd-night', n);
    // YouTubes eigenes Dunkel-Thema macht seine Schrift hell, unsere Farben liegen darüber
    // Neuere YouTube-Farben hängen an [dark]/[light], auch an der Kopfzeile: beides gleichziehen
    if (cfg.theme !== 'youtube') { keepDark = n; fixTheme(); } else { if (keepDark !== null) h.removeAttribute('light'); keepDark = null; }
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = v.paper;
  }
  let keepDark = null;
  function fixTheme() {
    if (keepDark === null) return;
    const h = root();
    if (h.hasAttribute('dark') !== keepDark) h.toggleAttribute('dark', keepDark);
    if (h.hasAttribute('light') === keepDark) h.toggleAttribute('light', !keepDark);
    if (!keepDark) for (const m of document.querySelectorAll('ytd-masthead[dark]')) m.removeAttribute('dark');
  }
  // Eigene Akzentfarbe nachts etwas heller, damit sie auf Grün trägt
  const mix = (hex) => {
    const c = hex.match(/\w\w/g).map((x) => parseInt(x, 16));
    return '#' + c.map((x) => Math.round(x + (255 - x) * 0.35).toString(16).padStart(2, '0')).join('');
  };

  // ---------- Aussehen ----------
  const FONTS = {
    app: "'Avenir Next','Avenir','Segoe UI','Helvetica Neue',Arial,sans-serif",
    schlicht: "system-ui,-apple-system,'Segoe UI','Helvetica Neue',Arial,sans-serif",
    buch: "Charter,'Iowan Old Style',Georgia,serif",
  };
  const BIG = "'Avenir Next Condensed','Avenir Next','Arial Narrow','Segoe UI',Arial,sans-serif";
  const CSS = `
  /* Papier, Tinte und Schrift der iPhone-App auf YouTube selbst */
  html:not([data-yd-own-colors]){--yt-spec-base-background:var(--sog-paper)!important;--yt-spec-general-background-a:var(--sog-paper)!important;
    --yt-spec-general-background-b:var(--sog-paper)!important;--yt-spec-general-background-c:var(--sog-paper)!important;--yt-spec-raised-background:var(--sog-card)!important;
    --yt-spec-menu-background:var(--sog-card)!important;--yt-spec-text-primary:var(--sog-ink)!important;--yt-spec-text-primary-inverse:var(--sog-paper)!important;--yt-sys-color-baseline--text-primary-inverse:var(--sog-paper)!important;--yt-spec-static-overlay-text-primary:var(--sog-ink)!important;
    --yt-spec-text-secondary:var(--sog-soft)!important;--yt-spec-10-percent-layer:var(--sog-line)!important;--yt-spec-badge-chip-background:color-mix(in srgb,var(--sog-ink) 8%,transparent)!important;
    --yt-spec-button-chip-background-hover:color-mix(in srgb,var(--sog-ink) 14%,transparent)!important;--yt-spec-touch-response:color-mix(in srgb,var(--sog-ink) 12%,transparent)!important;
    --yt-sys-color-baseline--text-primary:var(--sog-ink)!important;--yt-sys-color-baseline--text-secondary:var(--sog-soft)!important;
    --yt-sys-color-baseline--base-background:var(--sog-paper)!important;--yt-sys-color-baseline--raised-background:var(--sog-card)!important;
    --yt-sys-color-baseline--menu-background:var(--sog-card)!important;--yt-sys-color-baseline--additive-background:color-mix(in srgb,var(--sog-ink) 7%,transparent)!important;
    --yt-spec-icon-active-other:var(--sog-ink)!important;--yt-spec-icon-inactive:var(--sog-soft)!important;--yt-spec-brand-background-solid:var(--sog-paper)!important;
    --yt-spec-brand-background-primary:var(--sog-paper)!important;--yt-spec-static-overlay-background-brand:var(--sog-accent)!important;--yt-spec-call-to-action:var(--sog-accent)!important;
    --yt-spec-suggested-action:color-mix(in srgb,var(--sog-accent) 14%,transparent)!important}
  html:not([data-yd-own-colors]),html:not([data-yd-own-colors]) body,html:not([data-yd-own-colors]) ytd-app{background:var(--sog-paper)!important}
  html:not([data-yd-own-colors]) #masthead-container #background{background:var(--sog-paper)!important;opacity:1!important}
  html:not([data-yd-font="youtube"]) :is(ytd-app,ytd-popup-container,tp-yt-paper-dialog) :not(yt-icon):not(svg):not(svg *){font-family:var(--yd-font)!important}
  html:not([data-yd-font="youtube"]) :is(#video-title,h3.yt-lockup-metadata-view-model__heading-reset,.yt-lockup-metadata-view-model__title){font-weight:600!important;letter-spacing:-.005em}
  html:not([data-yd-font="youtube"]) ytd-watch-metadata h1 yt-formatted-string{font-family:${BIG}!important;font-weight:700!important;font-size:26px!important;line-height:1.15!important;letter-spacing:-.015em}
  :is(ytd-thumbnail,yt-thumbnail-view-model,a#thumbnail,.yt-lockup-view-model__content-image) :is(img,yt-image){border-radius:16px!important}
  #movie_player,ytd-player{border-radius:18px!important;overflow:hidden}
  html:not([data-yd-own-colors]) ytd-watch-flexy :is(#player-container-outer,#player-container-inner,#player-container,#full-bleed-container){background:transparent!important}
  html:not([data-yd-own-colors]) ytd-watch-flexy :is(#cinematics,#cinematics-container){display:none!important}
  html:not([data-yd-own-colors]) :is(yt-chip-cloud-chip-renderer[selected],chip-shape .ytChipShapeActive,.yt-spec-button-shape-next--filled.yt-spec-button-shape-next--mono,.ytSpecButtonShapeNextFilled.ytSpecButtonShapeNextMono){color:var(--sog-paper)!important;background:var(--sog-ink)!important}
  html:not([data-yd-own-colors]) :is(yt-chip-cloud-chip-renderer[selected],.yt-spec-button-shape-next--filled.yt-spec-button-shape-next--mono,.ytSpecButtonShapeNextFilled.ytSpecButtonShapeNextMono) :is(span,div,yt-formatted-string){color:inherit!important}

  /* Werbung */
  html[data-yd-ads] :is(ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,ytd-promoted-sparkles-web-renderer,ytd-promoted-video-renderer,ytd-search-pyv-renderer,ytd-banner-promo-renderer,ytd-statement-banner-renderer,ytd-display-ad-renderer,ytd-companion-slot-renderer,ytd-action-companion-ad-renderer,#player-ads,#masthead-ad,.ytd-merch-shelf-renderer,ytd-merch-shelf-renderer),
  html[data-yd-ads] :is(ytd-rich-item-renderer,ytd-rich-section-renderer):has(:is(ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer)){display:none!important}
  /* Werbe-Pop-ups für Premium, Musik und Co. */
  html[data-yd-ads] :is(ytd-mealbar-promo-renderer,yt-mealbar-promo-renderer,ytd-background-promo-renderer,ytd-primetime-promo-renderer,yt-upsell-dialog-renderer,ytd-upsell-dialog-renderer,ytd-premium-promo-renderer,ytd-popup-container tp-yt-paper-dialog:has(:is(ytd-mealbar-promo-renderer,yt-upsell-dialog-renderer,ytd-upsell-dialog-renderer)),tp-yt-iron-overlay-backdrop:has(+ tp-yt-paper-dialog ytd-mealbar-promo-renderer)){display:none!important}
  /* Shorts */
  html[data-yd-shorts] :is(ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],ytm-shorts-lockup-view-model,ytm-shorts-lockup-view-model-v2,ytd-mini-guide-entry-renderer[aria-label="Shorts"]),
  html[data-yd-shorts] :is(ytd-rich-section-renderer,grid-shelf-view-model,ytd-shelf-renderer):has(:is(ytd-rich-shelf-renderer[is-shorts],ytm-shorts-lockup-view-model,ytm-shorts-lockup-view-model-v2,a[href^="/shorts/"])),
  html[data-yd-shorts] :is(ytd-rich-item-renderer,ytd-video-renderer,ytd-grid-video-renderer,ytd-compact-video-renderer):has(a[href^="/shorts/"]),
  html[data-yd-shorts] ytd-guide-entry-renderer:has(a[title="Shorts"]),
  html[data-yd-shorts] :is(ytd-guide-entry-renderer,ytd-mini-guide-entry-renderer):has(a[href^="/shorts"]),
  html[data-yd-shorts] :is(yt-tab-shape[tab-title="Shorts"],yt-chip-cloud-chip-renderer:has([title="Shorts"])){display:none!important}
  html[data-yd-shorts] [data-yd-short],[data-yd-nix]{display:none!important}
  html[data-yd-related] ytd-watch-flexy #related{display:none!important}
  html[data-yd-endscreen] :is(.ytp-ce-element,.html5-endscreen,.ytp-endscreen-content,.ytp-autonav-endscreen-countdown-overlay,.ytp-fullscreen-grid,.ytp-fullscreen-grid-stills-container,.ytp-fullscreen-grid-expand-button,.ytp-suggestion-set,.ytp-cards-teaser,.ytp-pause-overlay){display:none!important}
  html[data-yd-comments]:not([data-yd-open-comments]) ytd-watch-flexy #comments{display:none!important}
  html[data-yd-previews] :is(ytd-video-preview,#video-preview,ytd-moving-thumbnail-renderer,#mouseover-overlay,ytd-thumbnail-overlay-loading-preview-renderer){display:none!important}
  html[data-yd-explore] ytd-guide-section-renderer[data-yd-gone]{display:none!important}
  /* Statt YouTubes Seitenleiste: volle Breite, das Menü zeigt nur deine Wege */
  html[data-yd-guide] :is(tp-yt-app-drawer#guide,ytd-mini-guide-renderer,#guide-wrapper){display:none!important}
  html[data-yd-guide] ytd-app{--ytd-persistent-guide-width:0px!important;--ytd-mini-guide-width:0px!important;--app-drawer-width:0px!important}
  html[data-yd-guide] ytd-page-manager{margin-left:0!important}
  /* Suche ohne Einschübe wie „Relevanteste“, „Für dich“, „Neueste von …“ */
  html[data-yd-shelves] ytd-search :is(ytd-shelf-renderer,grid-shelf-view-model,ytd-horizontal-card-list-renderer,ytd-reel-shelf-renderer,ytd-rich-shelf-renderer),
  html[data-yd-shelves] ytd-search ytd-rich-section-renderer:has(:is(ytd-rich-shelf-renderer,grid-shelf-view-model,ytd-shelf-renderer)),
  html[data-yd-shelves] ytd-search ytd-item-section-renderer:has(> #contents > :is(ytd-shelf-renderer,grid-shelf-view-model):only-child){display:none!important}
  /* Abos: nur der zeitliche Feed, ohne „Neueste“- und „Relevanteste“-Regale */
  html[data-yd-shelves][data-yd-feedok] ytd-browse[page-subtype="subscriptions"] ytd-rich-section-renderer:has(:is(ytd-rich-shelf-renderer,grid-shelf-view-model,ytd-shelf-renderer)){display:none!important}
  /* Suchfeld in unseren Farben, auch im Dunkeln */
  html:not([data-yd-own-colors]) :is(.ytSearchboxComponentInputBox,.ytSearchboxComponentInputBoxDark,ytd-searchbox #container){background:var(--sog-card)!important;border-color:var(--sog-line)!important}
  html:not([data-yd-own-colors]) :is(.ytSearchboxComponentInput,ytd-searchbox input){color:var(--sog-ink)!important;background:transparent!important}
  html:not([data-yd-own-colors]) :is(.ytSearchboxComponentInput,ytd-searchbox input)::placeholder{color:var(--sog-soft)!important}
  html:not([data-yd-own-colors]) :is(.ytSearchboxComponentSearchButton,.ytSearchboxComponentSearchButtonDark,ytd-searchbox #search-icon-legacy){background:color-mix(in srgb,var(--sog-ink) 9%,var(--sog-card))!important;border-color:var(--sog-line)!important;color:var(--sog-ink)!important}
  html:not([data-yd-own-colors]) :is(.ytSearchboxComponentSearchButton,ytd-searchbox #search-icon-legacy) :is(yt-icon,svg,path,div){color:var(--sog-ink)!important;fill:currentColor!important}
  html:not([data-yd-own-colors]) :is(#voice-search-button button,ytd-masthead #voice-search-button .yt-spec-button-shape-next){background:color-mix(in srgb,var(--sog-ink) 9%,var(--sog-card))!important;color:var(--sog-ink)!important}
  html:not([data-yd-own-colors]) :is(ytd-tabbed-page-header,ytd-tabbed-page-header #page-header-container,ytd-tabbed-page-header #tabs-container,tp-yt-app-header #tabs-inner-container,ytd-tabbed-page-header tp-yt-app-header){background:var(--sog-paper)!important}
  /* Mehr Luft: weniger auf einmal, größer */
  html:not([data-yd-cols="0"]) ytd-rich-grid-renderer{--ytd-rich-grid-item-margin:32px!important;--ytd-rich-grid-row-margin:40px!important;--ytd-rich-grid-gutter-margin:32px!important;max-width:1640px;margin:0 auto!important}
  html:not([data-yd-own-colors]) ytd-rich-item-renderer #video-title,html:not([data-yd-own-colors]) yt-lockup-view-model h3{font-size:18px!important;line-height:1.3!important}
  ytd-search ytd-section-list-renderer{max-width:1180px;margin:0 auto}
  html[data-yd-endless] [data-yd-later]{display:none!important}
  .yd-about{flex:none!important;width:100%;max-width:100%;max-height:5.8em;margin:8px 0 0;color:var(--sog-soft);font-family:var(--yd-font);font-size:14.5px;line-height:1.45;display:-webkit-box!important;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;cursor:text;white-space:normal}
  .yd-about.yd-wait{min-height:2.9em;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--sog-ink) 6%,transparent),transparent);background-size:200% 100%;animation:yd-shimmer 1.4s infinite;border-radius:8px}
  @keyframes yd-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}
  /* Kein endloses Scrollen: Nachschub erst auf Klick */
  html[data-yd-endless] :is(ytd-browse,ytd-search) ytd-continuation-item-renderer:not([data-yd-go]){display:none!important}
  .yd-more{display:block;text-align:center;flex:0 0 100%;grid-column:1/-1;width:min(560px,calc(100% - 32px));min-height:60px;margin:28px auto 40px;border:0;border-radius:18px;background:var(--sog-card);color:var(--sog-ink);font-size:17px!important;font-weight:600;cursor:pointer;transition:transform .15s}
  .yd-more small{display:block;font-size:14px;font-weight:400;color:var(--sog-soft)}
  .yd-more:hover{background:color-mix(in srgb,var(--sog-ink) 6%,var(--sog-card))}
  .yd-more:active{transform:scale(.985)}
  html:not([data-yd-endless]) .yd-more{display:none}
  .yd-veil.yd-left{place-items:stretch start;padding:0}
  .yd-veil.yd-left .yd-sheet{width:min(360px,100vw);height:100vh;max-height:none;border-radius:0 28px 28px 0;padding:30px 22px;animation:yd-slide .35s cubic-bezier(.2,.8,.2,1) both}
  .yd-left h2{font-family:${BIG}!important;font-size:40px;font-weight:700;letter-spacing:-.02em;margin:6px 0 18px}
  .yd-left .yd-tickets{grid-template-columns:1fr}
  .yd-left .yd-tickets a{min-height:68px;font-size:18px}
  @keyframes yd-slide{from{transform:translateX(-100%)}}
  html[data-yd-badge] ytd-notification-topbar-button-renderer :is(.yt-spec-icon-badge-shape__badge,#notification-count){display:none!important}
  html[data-yd-start="ruhig"][data-yd-page="home"] ytd-browse[page-subtype="home"]{display:none!important}
  html:not([data-yd-start="ruhig"]) .yd-home,html:not([data-yd-page="home"]) .yd-home{display:none!important}
  ${[3, 4, 5].map((n) => `html[data-yd-cols="${n}"] ytd-rich-grid-renderer{--ytd-rich-grid-items-per-row:${n}!important;--ytd-rich-grid-posts-per-row:${n}!important;--ytd-rich-grid-slim-items-per-row:${n + 1}!important}`).join('\n  ')}
  html[data-yd-calm] :is(ytd-thumbnail,yt-thumbnail-view-model,a#thumbnail) img{filter:saturate(.35) contrast(.95);transition:filter .3s}
  html[data-yd-calm] :is(ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,yt-lockup-view-model):hover :is(ytd-thumbnail,yt-thumbnail-view-model,a#thumbnail) img{filter:none}

  /* ── Eigene Oberfläche, wie in den iPhone-Apps ── */
  .yd-ui{color:var(--sog-ink);font-family:var(--yd-font);font-size:16px;line-height:1.4;box-sizing:border-box;-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
  .yd-ui *{box-sizing:border-box;font-family:inherit;letter-spacing:0}
  .yd-ui button,.yd-ui a{font:inherit;color:inherit;cursor:pointer;text-decoration:none}
  /* Die Leiste unten */
  .yd-bar{position:fixed;left:50%;bottom:16px;z-index:2300;transform:translateX(-50%);display:flex;align-items:center;gap:6px;width:min(400px,calc(100vw - 32px));padding:0 8px;border-radius:30px;background:var(--sog-bar);color:var(--sog-barInk);box-shadow:0 10px 30px rgba(0,0,0,.22);white-space:nowrap;font-family:system-ui,-apple-system,'SF Pro Text','Segoe UI','Helvetica Neue',sans-serif;animation:yd-bar-in .65s cubic-bezier(.2,1.25,.3,1) both}
  @keyframes yd-bar-in{from{opacity:0;transform:translate(-50%,24px)}}
  /* Vollbild: das Video deckt immer alles ab, nichts zum Wegscrollen */
  html[data-yd-full] :is(#movie_player,#ytd-player,ytd-player,#container.ytd-player,.html5-video-container,video){border-radius:0!important}
  html[data-yd-full] .yd-bar,html[data-yd-page="watch"][data-yd-theater] .yd-bar{display:none}
  .yd-bar{transition:opacity .25s,translate .25s}
  html:has(#movie_player:hover) .yd-bar{opacity:0;translate:0 24px;pointer-events:none}
  /* Platz unter dem Inhalt, damit die Leiste nichts verdeckt */
  html:not([data-yd-full]) ytd-page-manager{padding-bottom:110px!important}
  /* Sicherheitsnetz: YouTubes verschlüsselte Farbnamen kennen unsere Farben nicht */
  html:not([data-yd-own-colors]) :is(ytd-watch-metadata h1 yt-formatted-string,ytd-watch-metadata #channel-name a,ytd-watch-metadata #description,ytd-comment-view-model #content-text,ytd-comment-view-model #author-text,ytd-comment-view-model #author-text span,ytd-comments-header-renderer,ytd-guide-entry-renderer #endpoint,ytd-guide-entry-renderer .title,#guide-section-title){color:var(--sog-ink)!important}
  html:not([data-yd-own-colors]) :is(ytd-comment-view-model #published-time-text a,ytd-comment-view-model #vote-count-middle,ytd-comment-replies-renderer #more-replies button,ytd-watch-metadata #info){color:var(--sog-soft)!important}
  html:not([data-yd-own-colors]) :is(tp-yt-app-drawer #contentContainer,ytd-guide-renderer,#guide-content){background:var(--sog-paper)!important}
  .yd-bar button{display:grid;place-items:center;flex:none;width:44px;height:44px;margin:6px 4px;padding:0;border:0;border-radius:50%;background:none;color:inherit;transition:transform .18s cubic-bezier(.3,1.6,.5,1),background-color .2s}
  .yd-bar button:hover{background:color-mix(in srgb,currentColor 12%,transparent)}
  .yd-bar button:active{transform:scale(.9)}
  .yd-bar span{flex:1;min-width:0;text-align:center;font-size:15px;font-weight:500;overflow:hidden;text-overflow:ellipsis}
  .yd-bar svg{width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round;stroke-linecap:round}
  .yd-bar svg.yd-gear{width:29px;height:29px;stroke-linecap:butt}
  /* Schichten: Einstellungen, Atempause */
  .yd-veil{position:fixed;inset:0;z-index:2400;display:grid;place-items:center;padding:28px;background:color-mix(in srgb,var(--sog-paper) 55%,rgba(0,0,0,.55));backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);animation:yd-fade .25s ease both}
  @keyframes yd-fade{from{opacity:0}}
  .yd-sheet{width:min(620px,100%);max-height:calc(100vh - 56px);overflow:auto;border-radius:28px;background:var(--sog-paper);padding:34px 34px 0;box-shadow:0 30px 90px rgba(0,0,0,.35);animation:yd-in .45s cubic-bezier(.2,.8,.2,1) both;scrollbar-width:thin}
  @keyframes yd-in{from{opacity:0;transform:translateY(14px)}}
  .yd-sheet h2{margin:0 0 6px;font-family:${BIG}!important;font-size:42px;font-weight:700;line-height:1.02;letter-spacing:-.025em}
  .yd-sheet > p{margin:0 0 4px;color:var(--sog-soft);font-size:17px}
  .yd-set{margin:28px 0 0}
  .yd-set h3{margin:0 0 8px 14px;font-size:13px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--sog-soft)}
  .yd-card{border-radius:18px;background:var(--sog-card);overflow:hidden;box-shadow:0 0 0 1px var(--sog-line)}
  .yd-row{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:58px;padding:10px 18px}
  .yd-row + .yd-row{border-top:1px solid var(--sog-line)}
  .yd-row > span{display:flex;flex-direction:column;gap:2px;font-size:17px}
  .yd-row small{font-size:14px;color:var(--sog-soft);line-height:1.35}
  .yd-switch{position:relative;flex:none;width:52px;height:32px;border:0;border-radius:999px;background:color-mix(in srgb,var(--sog-ink) 20%,transparent);transition:background .2s}
  .yd-switch::after{content:"";position:absolute;left:3px;top:3px;width:26px;height:26px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.3);transition:transform .22s cubic-bezier(.3,1.4,.5,1)}
  .yd-switch[aria-pressed="true"]{background:var(--sog-accent)}
  .yd-switch[aria-pressed="true"]::after{transform:translateX(20px)}
  .yd-row.yd-col{flex-direction:column;align-items:stretch;gap:10px;padding:14px 18px}
  .yd-seg{display:flex;gap:4px;padding:4px;border-radius:14px;background:color-mix(in srgb,var(--sog-ink) 7%,transparent)}
  .yd-seg button{flex:1;min-width:0;min-height:40px;padding:0 8px;border:0;border-radius:10px;background:transparent;font-size:15px;font-weight:500;white-space:nowrap}
  .yd-seg button[aria-pressed="true"]{background:color-mix(in srgb,var(--sog-ink) 13%,var(--sog-card));font-weight:700;box-shadow:0 1px 4px rgba(0,0,0,.18)}
  .yd-swatches{display:flex;flex-wrap:wrap;gap:12px}
  .yd-swatches button{width:38px;height:38px;border-radius:50%;border:0;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12)}
  .yd-swatches button[aria-pressed="true"]{box-shadow:0 0 0 3px var(--sog-card),0 0 0 5px var(--sog-ink)}
  .yd-step{display:flex;align-items:center;gap:6px;flex:none}
  .yd-step button{width:40px;height:40px;border:0;border-radius:50%;background:color-mix(in srgb,var(--sog-ink) 9%,transparent);font-size:20px}
  .yd-step output{min-width:78px;text-align:center;font-weight:700}
  .yd-done{position:sticky;bottom:0;margin:26px -34px 0;padding:12px 34px 24px;background:var(--sog-paper);box-shadow:0 -18px 14px -6px var(--sog-paper)}
  .yd-main{display:block;width:100%;min-height:60px;border:0;border-radius:18px;background:var(--sog-accent);color:var(--sog-on)!important;font-size:18px!important;font-weight:600;text-align:center;transition:transform .15s}
  .yd-alt{display:block;width:100%;min-height:60px;border:0;border-radius:18px;background:var(--sog-card);font-size:18px!important;font-weight:600;text-align:center;transition:transform .15s}
  :is(.yd-main,.yd-alt):active{transform:scale(.985)}
  .yd-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:26px;padding-bottom:34px}
  .yd-kicker{margin:0;color:var(--sog-soft);font-size:17px;font-weight:600}
  .yd-hero{font-family:${BIG}!important;font-size:64px;font-weight:700;letter-spacing:-.03em;line-height:1;margin:8px 0 14px}
  .yd-sheet .yd-say{font-size:19px;line-height:1.5;color:var(--sog-ink);margin:0}
  /* Neben dem Video */
  .yd-side{margin:0 0 16px;padding:22px;border-radius:22px;background:var(--sog-card)}
  .yd-side b{display:block;font-family:${BIG};font-size:26px;font-weight:700;letter-spacing:-.015em;line-height:1.1;margin-bottom:6px}
  .yd-side p{margin:0 0 16px;color:var(--sog-soft);font-size:16px}
  .yd-side nav{display:grid;gap:8px}
  .yd-side a,.yd-tickets a{display:grid;grid-template-columns:52px 1fr;align-items:center;gap:6px;min-height:58px;padding:0 16px 0 6px;border-radius:16px;background:var(--sog-paper);font-size:17px;font-weight:600;transition:transform .15s}
  .yd-side a:hover,.yd-tickets a:hover{background:color-mix(in srgb,var(--sog-ink) 6%,var(--sog-paper))}
  .yd-side a:active,.yd-tickets a:active{transform:scale(.985)}
  .yd-side svg,.yd-tickets svg{justify-self:center;width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round;stroke-linecap:round}
  .yd-side small,.yd-tickets small{display:block;font-size:14px;font-weight:400;color:var(--sog-soft)}
  html:not([data-yd-related]) .yd-side{display:none}
  .yd-comments{display:block;width:100%;margin:22px 0;min-height:58px;border:0!important;border-radius:18px;background:var(--sog-card)!important;color:var(--sog-ink)!important;font-size:17px!important;font-weight:600;cursor:pointer}
  .yd-comments:hover{background:color-mix(in srgb,var(--sog-ink) 6%,var(--sog-card))!important}
  html[data-yd-nocomments] :is(.yd-comments,ytd-watch-flexy #comments),html:not([data-yd-comments]) .yd-comments,html[data-yd-open-comments] .yd-comments{display:none}
  /* Ruhige Startseite */
  .yd-home{position:fixed;inset:56px 0 0 var(--yd-guide,0px);z-index:1;overflow:auto;padding:8vh 24px 120px;background:var(--sog-paper)}
  .yd-home > div{width:min(720px,100%);margin:0 auto}
  .yd-home .yd-kicker{margin-bottom:8px}
  .yd-home h1{margin:0 0 30px;font-family:${BIG}!important;font-size:clamp(56px,7vw,88px);font-weight:800;line-height:.9;letter-spacing:-.035em}
  .yd-home form{position:relative;margin:0 0 34px}
  .yd-home input{width:100%;height:66px;padding:0 140px 0 26px;border:0;border-radius:33px;background:var(--sog-card);color:var(--sog-ink);font-size:19px;outline:none;box-shadow:0 0 0 1px var(--sog-line)}
  .yd-home input:focus{box-shadow:0 0 0 2px var(--sog-accent)}
  .yd-home form button{position:absolute;right:8px;top:8px;height:50px;padding:0 24px;border:0;border-radius:25px;background:var(--sog-accent);color:var(--sog-on);font-size:17px;font-weight:600}
  .yd-tickets{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .yd-tickets a{min-height:84px;border-radius:22px;background:var(--sog-card);font-size:20px;font-weight:700;letter-spacing:-.01em;grid-template-columns:64px 1fr}
  html[data-yd-calm-motion] .yd-ui,html[data-yd-calm-motion] .yd-ui *{animation:none!important;transition:none!important}
  /* Ruhezeit: nur noch die Suche */
  .yd-sleep{display:none}
  html[data-yd-sleep]:not([data-yd-page="watch"]):not([data-yd-page="search"]) .yd-home.yd-sleep{display:block!important}
  html[data-yd-sleep] .yd-home:not(.yd-sleep){display:none!important}
  html[data-yd-sleep]:not([data-yd-page="watch"]):not([data-yd-page="search"]) :is(ytd-page-manager,tp-yt-app-drawer#guide,ytd-mini-guide-renderer),html[data-yd-asking] ytd-page-manager{visibility:hidden!important}
  .yd-sleep h1{margin-bottom:18px!important}
  .yd-sleep .yd-say{margin:0 0 30px;max-width:560px}
  .yd-time{flex:none;min-height:36px;padding:4px 12px;border:0;border-radius:10px;background:color-mix(in srgb,var(--sog-ink) 9%,transparent);color:var(--sog-ink);font:inherit;font-size:16px;font-variant-numeric:tabular-nums}
  `;
  function addStyle() {
    const s = document.getElementById('yd-style');
    if (s) return;
    const n = document.createElement('style');
    n.id = 'yd-style';
    n.textContent = CSS;
    (document.head || root()).appendChild(n);
  }

  // ---------- Einstellungen anwenden ----------
  const FLAGS = ['ads', 'shorts', 'related', 'endscreen', 'comments', 'previews', 'explore', 'badge', 'calm', 'guide', 'shelves', 'endless'];
  function apply() {
    const h = root();
    if (!h) return;
    for (const f of FLAGS) h.toggleAttribute('data-yd-' + f, !!cfg[f]);
    h.setAttribute('data-yd-start', cfg.start);
    if (cfg.cols) h.setAttribute('data-yd-cols', String(cfg.cols)); else h.removeAttribute('data-yd-cols');
    h.setAttribute('data-yd-font', cfg.font);
    h.toggleAttribute('data-yd-own-colors', cfg.theme === 'youtube');
    h.style.setProperty('--yd-font', FONTS[cfg.font] || FONTS.app);
    paint();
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
  const homePath = () => (cfg.start === 'abos' ? '/feed/subscriptions' : '/');
  function reroute() {
    const m = /^\/shorts\/([\w-]{6,})/.exec(location.pathname);
    if (m && cfg.shorts) { location.replace('/watch?v=' + m[1]); return true; }
    if (pageOf() === 'home' && cfg.start === 'abos') { location.replace('/feed/subscriptions'); return true; }
    return false;
  }
  function onPage() {
    if (reroute()) return;
    root().setAttribute('data-yd-page', pageOf());
    root().removeAttribute('data-yd-open-comments');
    shown = 0;
    mount();
    tidy();
    nightTick();
    askOnSearch();
  }

  const GONE = /^(Erkunden|Explore|Trends|Trending|Mehr von YouTube|More from YouTube)$/i;
  function tidy() {
    for (const s of document.querySelectorAll('ytd-guide-section-renderer:not([data-yd-gone])')) {
      const t = (s.querySelector('#guide-section-title')?.textContent || '').trim();
      const first = (s.querySelector('ytd-guide-entry-renderer #endpoint')?.getAttribute('title') || '').trim();
      if (GONE.test(t) || /^(Trends|Trending|Erkunden|Explore)$/i.test(first)) s.setAttribute('data-yd-gone', '');
    }
    root().toggleAttribute('data-yd-theater', !!document.querySelector('ytd-watch-flexy[theater]'));
    moreButtons();
    addAbouts();
    // „Erstellen“ oben rechts braucht hier niemand
    for (const b of document.querySelectorAll('ytd-masthead #end :is(button,a)[aria-label="Erstellen"], ytd-masthead #end :is(button,a)[aria-label="Create"]')) {
      (b.closest('ytd-topbar-menu-button-renderer,ytd-button-renderer,yt-button-view-model,button-view-model') || b).setAttribute('data-yd-nix', '');
    }
    // „Nein danke“ für YouTube, damit das Pop-up nicht wiederkommt
    if (cfg.ads) for (const m of document.querySelectorAll('ytd-mealbar-promo-renderer:not([data-yd-no])')) {
      const no = m.querySelector('#dismiss-button button, #dismiss-button a, #dismiss-button');
      m.setAttribute('data-yd-no', '');
      if (no && !no.closest('a[href]')) no.click();
    }
    if (cfg.shorts) for (const c of document.querySelectorAll('yt-chip-cloud-chip-renderer,chip-view-model,yt-chip-view-model,chip-shape')) {
      if (c.textContent.trim() === 'Shorts') (c.closest('yt-chip-cloud-chip-renderer,chip-view-model,yt-chip-view-model') || c).setAttribute('data-yd-short', '');
    }
    // Nur wenn darunter wirklich der normale Feed steht, sonst bleibt die Seite leer
    root().toggleAttribute('data-yd-feedok', !!document.querySelector('ytd-browse[page-subtype="subscriptions"]:not([hidden]) ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer'));
    if (pageOf() !== 'watch') return;
    if (cfg.autoplay) {
      const t = document.querySelector('.ytp-autonav-toggle-button[aria-checked="true"]');
      if (t && t.offsetParent) t.click();
    }
    const c = document.querySelector('ytd-watch-flexy #comments');
    // Keine Kommentare möglich: dann auch keinen Knopf dafür
    root().toggleAttribute('data-yd-nocomments', !!(c && c.querySelector('ytd-message-renderer') && !c.querySelector('ytd-comment-thread-renderer')));
    if (c && !(c.previousElementSibling && c.previousElementSibling.classList.contains('yd-comments'))) {
      c.parentNode.insertBefore(el('button', { type: 'button', className: 'yd-comments yd-ui', onclick: () => root().setAttribute('data-yd-open-comments', '') }, 'Kommentare zeigen'), c);
    }
    const side = document.querySelector('ytd-watch-flexy #secondary-inner') || document.querySelector('ytd-watch-flexy #secondary');
    if (side && !side.querySelector(':scope > .yd-side')) {
      side.insertBefore(el('div', { className: 'yd-side yd-ui' },
        el('b', {}, 'Keine Vorschläge'),
        el('p', {}, 'Was als Nächstes kommt, entscheidest du.'),
        el('nav', {}, ticket('/feed/subscriptions', TV, 'Deine Abos'), ticket('/playlist?list=WL', CLOCKI, 'Später ansehen'))), side.firstChild);
    }
  }
  // Immer nur eine Portion zeigen, mehr erst auf Klick
  let shown = 0;
  const ITEMS = 'ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer, ytd-search ytd-item-section-renderer > #contents > :is(ytd-video-renderer,yt-lockup-view-model)';
  let moreBtn = null;
  let moreGo = null;
  function moreButtons() {
    const off = () => { if (moreBtn && moreBtn.isConnected) moreBtn.remove(); };
    if (!cfg.endless) { off(); for (const n of document.querySelectorAll('[data-yd-later]')) n.removeAttribute('data-yd-later'); return; }
    const pg = document.querySelector('ytd-page-manager > :is(ytd-browse,ytd-search):not([hidden])');
    if (!pg || pageOf() === 'home') return off();
    if (!shown) shown = cfg.portion || 12;
    let n = 0, last = null, hidden = 0;
    for (const it of pg.querySelectorAll(ITEMS)) {
      if (!it.hasAttribute('data-yd-later') && !it.offsetParent) continue; // von uns sonst ausgeblendet, zählt nicht
      if (n < shown) { if (it.hasAttribute('data-yd-later')) it.removeAttribute('data-yd-later'); last = it; }
      else { if (!it.hasAttribute('data-yd-later')) it.setAttribute('data-yd-later', ''); hidden++; }
      n++;
    }
    const cont = pg.querySelector('ytd-continuation-item-renderer:not([data-yd-go])');
    const after = hidden ? last : cont ? cont.previousElementSibling : null;
    if (!after) return off();
    moreGo = hidden ? null : cont;
    if (!moreBtn) {
      moreBtn = el('button', { type: 'button', className: 'yd-more yd-ui', onclick: () => { shown += cfg.portion || 12; if (moreGo) moreGo.setAttribute('data-yd-go', ''); moreBtn.remove(); moreButtons(); } },
        el('span', {}, 'Weitere Videos zeigen'), el('small', {}, ''));
    }
    const say = `Du hast ${n - hidden} gesehen. Mehr nur, wenn du willst.`;
    if (moreBtn.lastChild.textContent !== say) moreBtn.lastChild.textContent = say;
    if (after.nextSibling !== moreBtn) after.parentNode.insertBefore(moreBtn, after.nextSibling);
  }
  // Kurzbeschreibung unter jedem Video, damit man vorher weiß, worum es geht
  const abouts = new Map(Object.entries(JSON.parse(sessionStorage.getItem('yd:about') || '{}')));
  let clientVersion = '';
  let aboutRunning = 0;
  const aboutQueue = [];
  function cleanAbout(t) {
    const keep = [];
    for (let line of String(t || '').split('\n')) {
      line = line.trim();
      if (!line || /https?:\/\/|www\.|^[#@*►▶👉➡]|^\d{1,2}:\d{2}|abonnier|instagram|tiktok|facebook|patreon|newsletter|affiliate|werbung|sponsor|merch|discount|rabatt|code\b|links?:|folge uns|follow/i.test(line)) continue;
      keep.push(line.replace(/\s+#\S+/g, ''));
      if (keep.join(' ').length > 420) break;
    }
    let s = keep.join(' ').replace(/\s+/g, ' ').trim();
    if (s.length > 300) {
      const cut = s.slice(0, 300);
      const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
      s = end > 120 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + ' …';
    }
    return s;
  }
  function findVersion() {
    if (clientVersion) return clientVersion;
    for (const sc of document.scripts) {
      const m = /"INNERTUBE_CLIENT_VERSION":"([\d.]+)"/.exec(sc.textContent || '');
      if (m) return (clientVersion = m[1]);
    }
    return '2.20251215.01.00';
  }
  async function fetchAbout(id) {
    const r = await fetch('/youtubei/v1/player?prettyPrint=false', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoId: id, context: { client: { clientName: 'WEB', clientVersion: findVersion(), hl: 'de', gl: 'DE' } } }),
    });
    const j = await r.json();
    return cleanAbout(j?.videoDetails?.shortDescription);
  }
  function pumpAbout() {
    while (aboutRunning < 3 && aboutQueue.length) {
      const [id, p] = aboutQueue.shift();
      aboutRunning++;
      fetchAbout(id).then((t) => {
        abouts.set(id, t);
        try { sessionStorage.setItem('yd:about', JSON.stringify(Object.fromEntries([...abouts].slice(-400)))); } catch { /* egal */ }
        fillAbout(p, t);
      }).catch(() => { abouts.set(id, ''); fillAbout(p, ''); }).finally(() => { aboutRunning--; pumpAbout(); });
    }
  }
  function fillAbout(p, t) {
    p.classList.remove('yd-wait');
    if (t) p.textContent = t; else p.hidden = true;
  }
  function addAbouts() {
    if (!cfg.about) { for (const p of document.querySelectorAll('.yd-about')) p.remove(); return; }
    const pg = document.querySelector('ytd-page-manager > ytd-browse:not([hidden])');
    if (!pg || pageOf() === 'home') return;
    for (const it of pg.querySelectorAll('ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer:not([data-yd-later])')) {
      if (!it.offsetParent) continue;
      const a = it.querySelector('a[href*="/watch?v="]');
      const id = a && new URL(a.href, location.origin).searchParams.get('v');
      if (!id) continue;
      const host = it.querySelector('.yt-lockup-metadata-view-model__text-container, .ytLockupMetadataViewModelTextContainer, yt-lockup-metadata-view-model > div:last-of-type, #meta');
      if (!host) continue;
      const old = host.querySelector(':scope > .yd-about');
      if (old && old.dataset.id === id) continue;
      if (old) old.remove();
      const p = el('p', { className: 'yd-about yd-wait', 'data-id': id });
      p.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); }, true);
      host.appendChild(p);
      if (abouts.has(id)) fillAbout(p, abouts.get(id)); else { aboutQueue.push([id, p]); }
    }
    pumpAbout();
  }
  // Das Menü links: nur deine Wege, kein Erkunden
  function ways() {
    closeLayer();
    const sheet = el('div', { className: 'yd-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Wege' },
      el('p', { className: 'yd-kicker' }, dateLine()),
      el('h2', {}, isNight() ? 'Ruhezeit' : 'Wohin?'),
      isNight() ? el('p', { className: 'yd-say' }, sleepText()) : el('nav', { className: 'yd-tickets' },
        ticket('/feed/subscriptions', TV, 'Deine Abos', 'Neues von deinen Kanälen'),
        ticket('/playlist?list=WL', CLOCKI, 'Später ansehen'),
        ticket('/feed/playlists', LISTI, 'Playlists'),
        ticket('/feed/history', HISTORY, 'Verlauf', 'Was du schon gesehen hast'),
        ticket('/feed/channels', PEOPLE, 'Kanäle', 'Alle deine Abos')));
    layer = el('div', { className: 'yd-veil yd-ui yd-left', onclick: (e) => { if (e.target === layer) closeLayer(); } }, sheet);
    document.body.appendChild(layer);
  }
  function searchForm(q) {
    const f = el('form', { action: '/results', method: 'get', role: 'search' }, q, el('button', { type: 'submit' }, 'Suchen'));
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = q.value.trim();
      if (!v) { q.focus(); return; }
      nightAsk(() => { nightGrant(); location.assign('/results?search_query=' + encodeURIComponent(v)); });
    });
    return f;
  }
  const ticket = (href, ic, title, sub) => el('a', { href }, icon(ic), el('span', {}, title, sub ? el('small', {}, sub) : null));

  // ---------- Eigene Teile ----------
  let bar = null;
  let homeBox = null;
  const DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const dateLine = () => { const d = new Date(); return `${DAYS[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`; };
  function mount() {
    if (!document.body) return;
    addStyle();
    if (!bar || !bar.isConnected) {
      bar = el('nav', { className: 'yd-bar yd-ui', 'aria-label': 'YouTube ohne Sog' },
        el('button', { type: 'button', 'aria-label': 'Startseite', onclick: () => location.assign(homePath()) }, icon(HOUSE)),
        el('span', { role: 'status' }, ''),
        el('button', { type: 'button', 'aria-label': 'Einstellungen', onclick: settings }, icon(GEAR, 'yd-gear')));
      document.body.appendChild(bar);
    }
    showTime();
    if (!homeBox || !homeBox.isConnected) {
      const q = el('input', { type: 'search', name: 'search_query', placeholder: 'Thema, Kanal oder Frage', 'aria-label': 'Suchen', autocomplete: 'off' });
      homeBox = el('div', { className: 'yd-home yd-ui' }, el('div', {},
        el('p', { className: 'yd-kicker' }, dateLine()),
        el('h1', {}, 'Was möchtest du sehen?'),
        searchForm(q),
        el('nav', { className: 'yd-tickets' },
          ticket('/feed/subscriptions', TV, 'Deine Abos', 'Neues von deinen Kanälen'),
          ticket('/playlist?list=WL', CLOCKI, 'Später ansehen', 'Was du dir gemerkt hast'),
          ticket('/feed/playlists', LISTI, 'Playlists', 'Deine Sammlungen'),
          ticket('/feed/channels', PEOPLE, 'Kanäle', 'Alle deine Abos'))));
      document.body.appendChild(homeBox);
    }
    if (!sleepBox || !sleepBox.isConnected) {
      const q = el('input', { type: 'search', name: 'search_query', placeholder: 'Eine konkrete Frage', 'aria-label': 'Suchen', autocomplete: 'off' });
      sleepBox = el('div', { className: 'yd-home yd-sleep yd-ui' }, el('div', {},
        el('p', { className: 'yd-kicker' }, dateLine()),
        el('h1', {}, 'Ruhezeit'),
        el('p', { className: 'yd-say' }, sleepText()),
        searchForm(q)));
      document.body.appendChild(sleepBox);
    }
    const guide = cfg.guide ? 0 : document.querySelector('tp-yt-app-drawer#guide[opened]') ? 240 : document.querySelector('ytd-mini-guide-renderer[visible], ytd-mini-guide-renderer:not([hidden])') ? 72 : 0;
    homeBox.style.setProperty('--yd-guide', guide + 'px');
    sleepBox.style.setProperty('--yd-guide', '0px');
  }

  // ---------- Zeit ----------
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  let lastInput = Date.now();
  let lastTick = Date.now();
  let since = load('since', 0);
  const spent = () => load('days', {})[today()] || 0;
  function showTime() {
    if (!bar) return;
    const s = spent();
    bar.querySelector('span').textContent = cfg.limit ? `Noch ${clock(Math.max(0, cfg.limit * 60 - s))}` : `Heute ${clock(s)}`;
  }
  const playing = () => [...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended && v.readyState > 2);
  function tick() {
    const now = Date.now();
    if (now - lastTick > 10 * 60e3) since = 0;
    lastTick = now;
    paint(); // abends wird es von selbst dunkel
    nightTick();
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
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && layer && !layer.dataset.firm) closeLayer(); }, true);
  function breathe() {
    openLayer(el('p', { className: 'yd-kicker' }, 'Atempause'), el('div', { className: 'yd-hero' }, `${mins(since)} Minuten`),
      el('p', { className: 'yd-say' }, 'So lange schaust du schon am Stück. Kurz aufstehen, Wasser trinken, aus dem Fenster schauen?'),
      el('div', { className: 'yd-pair' },
        el('button', { type: 'button', className: 'yd-alt', onclick: () => { since = 0; save('since', 0); closeLayer(); } }, 'Weiter schauen'),
        el('button', { type: 'button', className: 'yd-main', onclick: () => { since = 0; save('since', 0); done(); } }, 'Für jetzt Schluss')));
  }
  function done() {
    const l = openLayer(el('p', { className: 'yd-kicker' }, dateLine()), el('div', { className: 'yd-hero' }, 'Schön.'),
      el('p', { className: 'yd-say' }, `Heute warst du ${clock(spent())} hier. Du kannst den Tab jetzt zumachen.`),
      el('div', { className: 'yd-pair' }, el('span'), el('button', { type: 'button', className: 'yd-alt', onclick: closeLayer }, 'Doch noch kurz')));
    l.dataset.firm = '1';
  }
  function stop() {
    const l = openLayer(el('p', { className: 'yd-kicker' }, 'Dein Tageslimit'), el('div', { className: 'yd-hero' }, 'Für heute reicht es.'),
      el('p', { className: 'yd-say' }, `Du hast dir ${clock(cfg.limit * 60)} am Tag vorgenommen. Morgen geht es weiter.`),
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
    const step = (key, label, by, min, max, unit, hint, zero = 'Aus') => {
      const out = el('output', {});
      const show = () => { out.textContent = cfg[key] ? `${cfg[key]} ${unit}` : zero; };
      const move = (d) => () => { setCfg({ [key]: Math.max(min, Math.min(max, cfg[key] + d * by)) }); show(); showTime(); };
      show();
      return el('div', { className: 'yd-row' }, el('span', {}, label, hint ? el('small', {}, hint) : null),
        el('div', { className: 'yd-step' }, el('button', { type: 'button', 'aria-label': label + ' weniger', onclick: move(-1) }, '−'), out, el('button', { type: 'button', 'aria-label': label + ' mehr', onclick: move(1) }, '+')));
    };
    const swatches = () => {
      const box = el('div', { className: 'yd-swatches', role: 'group', 'aria-label': 'Akzentfarbe' });
      const mark = () => [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', String(ACCENTS[i][0] === cfg.accent)));
      for (const [v, name, c] of ACCENTS) {
        box.appendChild(el('button', { type: 'button', 'aria-label': name, title: name, style: `background:${c || 'conic-gradient(#b0532c,#3f6b52,#2a6496,#7d4a7b,#b0532c)'}`, onclick: () => { setCfg({ accent: v }); mark(); } }));
      }
      mark();
      return el('div', { className: 'yd-row yd-col' }, el('span', {}, 'Akzentfarbe'), box);
    };
    const group = (title, ...rows) => el('section', { className: 'yd-set' }, el('h3', {}, title), el('div', { className: 'yd-card' }, ...rows));
    openLayer(
      el('h2', {}, 'Einstellungen'),
      el('p', {}, `Heute ${clock(spent())} hier. Alles gilt sofort.`),
      group('Startseite',
        seg('start', 'Wenn du YouTube öffnest', [['abos', 'Deine Abos'], ['ruhig', 'Nur Suche'], ['youtube', 'Wie YouTube']], 'Die normale Startseite ist der Empfehlungs-Feed.')),
      group('Weniger Sog',
        sw('ads', 'Keine Werbekacheln', 'In Suche, Feed, neben dem Video und als Pop-up'),
        sw('shorts', 'Keine Shorts', 'Shorts-Links öffnen als normales Video'),
        sw('related', 'Keine Vorschläge neben dem Video'),
        sw('autoplay', 'Autoplay aus', 'Nach dem Video kommt nichts von selbst'),
        sw('endscreen', 'Kein Endbildschirm', 'Keine Kacheln und Karten im Video'),
        sw('comments', 'Kommentare erst auf Klick'),
        sw('previews', 'Keine Vorschau beim Drüberfahren'),
        sw('guide', 'Ruhiges Menü statt Seitenleiste', 'Volle Breite, das Menü zeigt nur deine Wege'),
        sw('shelves', 'Keine Einschübe in der Suche', 'Kein „Relevanteste“, „Für dich“, „Mehr anzeigen“'),
        sw('endless', 'Kein endloses Scrollen', 'Weitere Videos erst auf Klick'),
        sw('about', 'Kurzbeschreibung unter Videos', 'In Abos und auf Kanälen, damit du vorher weißt, worum es geht'),
        sw('explore', 'Erkunden und Trends ausblenden', 'Falls du YouTubes Seitenleiste nutzt'),
        sw('badge', 'Keine Zahl an der Glocke')),
      nightGroup(group),
      group('Zeit',
        step('pause', 'Atempause alle', 5, 0, 120, 'Min.', 'Erinnert dich nach so viel Zeit am Stück'),
        step('limit', 'Am Tag höchstens', 15, 0, 480, 'Min.', 'Danach eine freundliche Bremse')),
      group('Darstellung',
        seg('theme', 'Farben', [['auto', 'Abends dunkel'], ['hell', 'Hell'], ['dunkel', 'Dunkel'], ['youtube', 'Wie YouTube']]),
        step('nightFrom', 'Dunkel ab', 1, 16, 23, 'Uhr', 'Bei „Abends dunkel“, bis morgens um 7'),
        swatches(),
        seg('font', 'Schrift', [['app', 'Wie die App'], ['schlicht', 'Schlicht'], ['buch', 'Buch'], ['youtube', 'Wie YouTube']]),
        step('portion', 'Videos auf einmal', 6, 6, 48, '', 'Danach kommt „Weitere Videos zeigen“'),
        seg('cols', 'Videos pro Reihe', [[3, '3'], [4, '4'], [5, '5'], [0, 'Wie YouTube']]),
        sw('calm', 'Ruhigere Vorschaubilder', 'Blasse Farben, beim Drüberfahren wieder bunt')),
      group('Über diese App',
        el('a', { className: 'yd-row', href: 'https://raw.githubusercontent.com/Julian1612/lighthouse/main/youtube-desktop.user.js', target: '_blank', rel: 'noopener' }, el('span', {}, 'Neueste Fassung holen', el('small', {}, `Du hast Fassung ${VERSION}`)), '›')),
      el('div', { className: 'yd-done' }, el('button', { type: 'button', className: 'yd-main', onclick: () => { closeLayer(); if (pageOf() === 'home' && cfg.start === 'abos') location.replace('/feed/subscriptions'); } }, 'Fertig')));
  }

  // ---------- Start ----------
  if (reroute()) return;
  function start() {
    nightTick();
    new MutationObserver(fixTheme).observe(root(), { attributes: true, subtree: true, attributeFilter: ['dark', 'light'] });
    apply();
    addStyle();
    const go = () => { if (document.body) onPage(); };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
    document.addEventListener('yt-navigate-finish', onPage);
    window.addEventListener('popstate', () => setTimeout(onPage, 50));
    for (const t of ['mousemove', 'keydown', 'wheel', 'click']) window.addEventListener(t, () => { lastInput = Date.now(); }, { passive: true, capture: true });
    document.addEventListener('fullscreenchange', () => root().toggleAttribute('data-yd-full', !!document.fullscreenElement));
    // YouTube lässt im Vollbild nach unten scrollen, dort lägen Vorschläge: Mausrad dort aus
    window.addEventListener('wheel', (e) => { if (document.fullscreenElement && pageOf() === 'watch' && !e.target.closest?.('.ytp-settings-menu,.ytp-panel,.yd-ui')) { e.preventDefault(); e.stopPropagation(); } }, { passive: false, capture: true });
    // Das YouTube-Logo führt sonst in den Empfehlungs-Feed
    document.addEventListener('click', (e) => {
      if (cfg.guide && e.target.closest && e.target.closest('#guide-button, ytd-masthead #guide-icon')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (layer) closeLayer(); else ways();
        return;
      }
      const a = e.target.closest && e.target.closest('a#logo, ytd-topbar-logo-renderer a, ytd-guide-entry-renderer a[href="/"], ytd-mini-guide-entry-renderer a[href="/"]');
      if (!a || cfg.start !== 'abos' || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      location.assign('/feed/subscriptions');
    }, true);
    setInterval(tick, 15e3);
    setInterval(() => { if (document.body) { mount(); tidy(); } }, 1500);
    let queued = false;
    new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; moreButtons(); addAbouts(); }); })
      .observe(document.documentElement, { childList: true, subtree: true });
  }
  if (root()) start();
  else new MutationObserver((_, o) => { if (root()) { o.disconnect(); start(); } }).observe(document, { childList: true });
})();
