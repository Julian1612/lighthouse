// ==UserScript==
// @name         Hacker News ohne Sog
// @namespace    julian.hackernews.ohne-sog
// @version      2.7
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
