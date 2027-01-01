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
