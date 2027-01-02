// ==UserScript==
// @name         ProCyclingStats, neu gedacht
// @namespace    julian.procyclingstats
// @version      2.11
// @updateURL    https://raw.githubusercontent.com/Julian1612/lighthouse/main/pcs.meta.js
// @downloadURL  https://raw.githubusercontent.com/Julian1612/lighthouse/main/pcs.user.js
// @homepageURL  https://github.com/Julian1612/lighthouse
// @description  ProCyclingStats als moderne, verständliche Radsport-Seite fürs iPhone.
// @match        *://*.procyclingstats.com/*
// @match        *://procyclingstats.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// @connect      www.youtube.com
// @connect      m.youtube.com
// @run-at       document-start
// @noframes
// ==/UserScript==
(() => {
  // parse.ts
  var HOST = "www.procyclingstats.com";
  var clean = (t) => (t || "").replace(/[\u00a0\s]+/g, " ").trim();
  function local(href) {
    try {
      const u = new URL(href || "", `https://${HOST}/`);
      return /(^|\.)procyclingstats\.com$/.test(u.hostname) ? u.pathname + u.search : "";
    } catch {
      return "";
    }
  }
  var kindOf = (href) => {
    const m = /^\/(rider|race|team)\//.exec(href);
    return m ? m[1] : "other";
  };
  var picture = (n) => {
    try {
      const u = new URL(n.getAttribute("src") || n.getAttribute("data-src") || "", `https://${HOST}/`);
      return u.protocol === "https:" && /(^|\.)procyclingstats\.com$/.test(u.hostname) ? u.href : "";
    } catch {
      return "";
    }
  };
  var SMALL = /^(van|von|der|den|de|del|della|di|da|dos|du|la|le|ten|ter|vande|zu)$/i;
  function person(text, upper = "") {
    const t = clean(text);
    let last = clean(upper);
    if (!last) last = (/^((?:[^a-zß-öø-ÿ\s]*[A-ZÀ-ÖØ-ÞĀ-Ž][^a-zß-öø-ÿ\s]*\s+)+)/.exec(t + " ")?.[1] || "").trim();
    let first = last && t.toLowerCase().startsWith(last.toLowerCase()) ? t.slice(last.length).trim() : t.replace(last, "").trim();
    if (!last) {
      const w2 = t.split(" ");
      last = w2.pop() || "";
      first = w2.join(" ");
    }
    const nice = last.split(" ").map((w2) => SMALL.test(w2) ? w2.toLowerCase() : w2 === w2.toUpperCase() ? w2.toLowerCase().replace(new RegExp("(^|[-'’])(\\p{L})", "gu"), (_, a, b) => a + b.toUpperCase()).replace(new RegExp("^Mc(\\p{L})", "u"), (_, b) => "Mc" + b.toUpperCase()) : w2).join(" ");
    return { first, last: nice };
  }
  var rider = (t, flag = "") => ({ ...person(t.t, t.last), href: t.href, flag, team: "", time: "", value: 0 });
  function raceName(t) {
    const m = /^(.*?)\s*\(((?:[12]\.|C|CDM|NC|CC|WC|JO|HC|UWT|WWT|Pro)[^)]*)\)\s*$/.exec(t);
    return m ? { race: m[1], cls: m[2] } : { race: t, cls: "" };
  }
  function hidden(n) {
    return getComputedStyle(n).display === "none";
  }
  var OURS = "#vl,.vl-bar,.vl-sheet,.vl-note";
  var flagIn = (n) => (Array.from(n?.querySelectorAll('[class*="flag"]') || []).map((x) => /(?:^|\s)flag\s+(?:\w+\s+)*?([a-z]{2})(?:\s|$)/i.exec(x.getAttribute("class") || "")?.[1] || "").find(Boolean) || "").toLowerCase();
  function words(n) {
    if (!n) return "";
    let out = "";
    const go = (x) => {
      for (const c of Array.from(x.childNodes)) {
        if (c.nodeType === 3) out += c.nodeValue;
        else if (c instanceof Element && !/(^|\s)(imob|showIfMobile|hide|hideIfMobile)(\s|$)/.test(c.getAttribute("class") || "") && !/^(SCRIPT|STYLE)$/i.test(c.tagName)) {
          go(c);
          if (/^(DIV|LI|BR|P)$/.test(c.tagName)) out += " ";
        }
      }
    };
    go(n);
    return clean(out);
  }
  var titleOf = (t) => clean(t.replace(/^(\d{4}\s*)?(»\s*)?(\d+(st|nd|rd|th)\s+)?/, ""));
  var plainRace = (t) => t.replace(/\s+(-\s*)?(ME|Men)$/, "").replace(/\s+(-\s*)?(WE|Women)$/, "");
  var strict = false;
  function body(doc) {
    strict = true;
    try {
      return tokens(doc.body);
    } finally {
      strict = false;
    }
  }
  function tokens(root2, out = []) {
    for (const n of Array.from(root2.childNodes)) {
      if (n.nodeType === 3) {
        const t = clean(n.nodeValue);
        if (t) out.push({ k: "t", t, href: "", kind: "other", last: "" });
        continue;
      }
      if (!(n instanceof Element) || /^(SCRIPT|STYLE|NOSCRIPT|IFRAME|SVG|FORM|SELECT)$/i.test(n.tagName) || n.matches(OURS) || strict && n.matches("header,footer,nav,.topnav,.pagenav-cont,.selectNav,.thumbnav") || hidden(n)) continue;
      if (/^H[1-5]$/.test(n.tagName) || /(^|\s)(black-info-title|info-title)(\s|$)/.test(n.getAttribute("class") || "")) {
        const entity = Array.from(n.querySelectorAll("a")).some((a) => kindOf(local(a.getAttribute("href"))) !== "other") || !!n.closest("a");
        const t = clean(n.textContent);
        if (!entity && t) {
          out.push({ k: "h", t, href: "", kind: "other", last: "" });
          continue;
        }
      }
      const flag = /(?:^|\s)flag\s+(?:\w+\s+)*?([a-z]{2})(?:\s|$)/i.exec(n.getAttribute("class") || "")?.[1];
      if (flag) {
        out.push({ k: "f", t: flag.toLowerCase(), href: "", kind: "other", last: "" });
        continue;
      }
      if (n.tagName === "IMG") {
        const s = picture(n);
        if (s) out.push({ k: "i", t: s, href: "", kind: "other", last: "" });
        continue;
      }
      if (n.tagName === "A") {
        const href = local(n.getAttribute("href"));
        for (const c of Array.from(n.querySelectorAll('[class*="flag"],img'))) tokens({ childNodes: [c] }, out);
        const t = clean(n.textContent);
        if (t && href) out.push({ k: "a", t, href, kind: kindOf(href), last: clean(n.querySelector(".uppercase")?.textContent) });
        else if (t) out.push({ k: "t", t, href: "", kind: "other", last: "" });
        continue;
      }
      tokens(n, out);
    }
    return out;
  }
  var HEADS = [
    ["today", /^(results today|today['’]?s results)$/i],
    ["yesterday", /^(results yesterday|yesterday['’]?s results)$/i],
    ["latest", /^(latest|last|recent) results$/i],
    ["transfers", /^latest transfers$/i],
    ["cross", /^last cyclo-?cross results$/i],
    ["updates", /^recent top riders program updates$/i],
    ["tomorrow", /^races (today|tomorrow)$/i],
    ["next", /^(next|upcoming) races$/i],
    ["wt", /^next (uci )?(men['’]?s )?worldtour races$/i],
    ["wwt", /^next women['’]?s worldtour races$/i],
    ["men", /^pcs (individual )?ranking( \(?me\)?)?$/i],
    ["women", /^pcs (individual )?ranking \(?we\)?$|^pcs women['’]?s ranking$/i],
    ["links", /^links$/i],
    ["ads", /^advertisement$/i],
    ["popular", /^popular today$/i],
    ["national", /^latest national results$/i],
    ["teams", /^popular teams today$/i],
    ["socials", /^socials$/i],
    ["mission", /^mission$/i],
    ["birthdays", /^birthdays$/i],
    ["previews", /^previews$/i],
    ["games", /^soon closing games$/i],
    ["quiz", /^quiz$/i]
  ];
  function sections(all) {
    const out = /* @__PURE__ */ new Map();
    let cur = null;
    for (const t of all) {
      const h = t.k === "t" || t.k === "h" ? HEADS.find((x) => x[1].test(t.t.replace(/\s*[»:›]\s*$/, ""))) : void 0;
      const had = h ? (out.get(h[0]) || []).filter((x) => x.kind !== "other").length : 0;
      if (h && (t.k === "h" ? had < 3 : !out.get(h[0])?.length)) {
        cur = [];
        out.set(h[0], cur);
        continue;
      }
      if (t.k === "h") {
        cur = null;
        continue;
      }
      cur?.push(t);
    }
    return out;
  }
  var TIME = /^\+?\s*(\d{1,2}:)?\d{1,2}:\d{2}$/;
  var seconds = (t) => t.replace(/^\+\s*/, "").split(":").reduce((a, x) => a * 60 + Number(x), 0);
  function daily(ts) {
    const out = [];
    let img = "";
    let flag = "";
    let cur = null;
    for (const t of ts) {
      if (t.k === "i") {
        if (!/flag|icon|logo/i.test(t.t)) img = t.t;
      } else if (t.k === "f") flag = t.t;
      else if (t.k === "a" && t.kind === "race" && !/^view/i.test(t.t) && !/live/i.test(t.t)) {
        if (cur && !cur.podium.length) {
          cur.sub = t.t;
          continue;
        }
        const n = raceName(t.t);
        cur = { race: n.race, cls: n.cls, sub: "", href: t.href, live: "", img, ago: "", podium: [] };
        img = "";
        out.push(cur);
      } else if (cur && t.k === "a" && t.kind === "rider") {
        if (cur.podium.length < 3) cur.podium.push(rider(t, flag));
        flag = "";
      } else if (cur && /^live/i.test(t.t) && t.href) cur.live = t.href;
      else if (cur) {
        const r = cur.podium[cur.podium.length - 1];
        if (/^finished/i.test(t.t)) cur.ago = t.t;
        else if (r && !r.time && TIME.test(t.t)) r.time = t.t.replace(/^\+\s*/, "");
        else if (r && !r.team && (t.kind === "team" || /^[A-Z0-9]{2,4}$/.test(t.t))) r.team = t.t;
        else if (!cur.podium.length && /\(\d[\d.,]*\s?km\)/.test(t.t)) cur.sub = t.t;
      }
    }
    return out.filter((r) => r.podium.length);
  }
  function dayOf(t, future, now = /* @__PURE__ */ new Date()) {
    const m = /^(\d{1,2})[/.](\d{1,2})$/.exec(t);
    if (!m) return null;
    const d = new Date(now.getFullYear(), Number(m[2]) - 1, Number(m[1]));
    const start2 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (future && d < start2) d.setFullYear(d.getFullYear() + 1);
    if (!future && d > start2) d.setFullYear(d.getFullYear() - 1);
    return d;
  }
  function dated(ts, future) {
    const out = [];
    let cur = null;
    for (const t of ts) {
      const d = t.k === "t" ? dayOf(t.t, future) : null;
      if (d) {
        cur = { date: d, flag: "", race: "", cls: "", href: "", rider: null, team: "", teamHref: "" };
        out.push(cur);
        continue;
      }
      if (!cur) continue;
      if (t.k === "f") cur.flag = cur.flag || t.t;
      else if (t.kind === "race" && !cur.race) {
        const n = raceName(t.t);
        cur.race = n.race;
        cur.cls = n.cls;
        cur.href = t.href;
      } else if (t.kind === "rider" && !cur.rider) cur.rider = rider(t, cur.flag);
      else if (t.kind === "team" && !cur.team) {
        cur.team = t.t;
        cur.teamHref = t.href;
      } else if (t.k === "t" && cur.race && !cur.cls && /^\(?([12]\.\w+|C\d|CDM|NC|CC)\)?$/.test(t.t)) cur.cls = t.t.replace(/[()]/g, "");
    }
    const seen = /* @__PURE__ */ new Set();
    return out.filter((x) => {
      const k = x.href + (x.rider?.href || "");
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  function ranked(ts) {
    const names = ts.filter((t) => t.kind === "rider");
    const nums = ts.filter((t) => t.k === "t" && /^\d{3,6}$/.test(t.t)).map((t) => Number(t.t));
    const flags = ts.filter((t) => t.k === "f").map((t) => t.t);
    return names.map((t, i) => ({ ...rider(t, flags.length === names.length ? flags[i] : ""), value: nums[i] || 0 })).filter((r) => r.value).slice(0, 10);
  }
  function readHome(root2) {
    const all = tokens(root2);
    const s = sections(all);
    const get = (k) => s.get(k) || [];
    const teams = get("teams").filter((t) => t.kind === "team" && t.t);
    const nums = get("teams").filter((t) => t.k === "t" && /^\d{3,6}$/.test(t.t)).map((t) => Number(t.t));
    const more2 = {};
    for (const [k, ts] of s) {
      const l = ts.filter((t) => t.k === "a" && t.kind === "other").pop();
      if (l) more2[k] = l.href;
    }
    const b = get("birthdays");
    const birthdays = b.flatMap((t, i) => t.kind === "rider" ? [{ rider: rider(t, b[i - 1]?.k === "f" ? b[i - 1].t : ""), age: /\d+/.exec(b.slice(i + 1, i + 3).map((x) => x.t).join(" "))?.[0] || "" }] : []);
    return {
      today: daily(get("today")),
      yesterday: daily(get("yesterday")),
      seen: all.filter((t) => t.k === "h").map((t) => t.t).slice(0, 30),
      next: dated(get("next"), true),
      wt: dated(get("wt"), true),
      wwt: dated(get("wwt"), true),
      men: ranked(get("men")),
      women: ranked(get("women")),
      popular: ranked(get("popular")),
      teams: teams.map((t, i) => ({ name: t.t, href: t.href, value: nums[i] || 0 })).filter((t) => t.value),
      transfers: dated(get("transfers"), false).filter((x) => x.rider && x.team),
      latest: dated(get("latest"), false).filter((x) => x.race),
      cross: dated(get("cross"), false).filter((x) => x.race),
      national: dated(get("national"), false).filter((x) => x.race),
      birthdays: birthdays.slice(0, 5),
      more: more2
    };
  }
  var SKILLS = [["one", /one-?day/i], ["gc", /\bgc\b|gc$/i], ["tt", /time-?trial|\btt\b/i], ["sprint", /sprint/i], ["climb", /climb/i], ["hill", /hill/i]];
  var after = (text, re) => clean(re.exec(text)?.[1]);
  var heading = (doc) => Array.from(doc.querySelectorAll("h1")).find((x) => !x.closest(OURS)) || null;
  function readRider(doc) {
    const h1 = heading(doc);
    const name = words(h1) || clean(h1?.textContent);
    if (!h1 || !name) return null;
    const skills = [];
    for (const a of Array.from(doc.querySelectorAll('a[href*="career-points-"],a[href$="/results/hills"]'))) {
      const key = SKILLS.find((s) => s[1].test((a.getAttribute("href") || "").split(/career-points-|\/results\//).pop() || ""))?.[0];
      if (!key || skills.some((s) => s.key === key)) continue;
      let n = a;
      let value = 0;
      for (let i = 0; n && i < 4 && !value; i++, n = n.parentElement) value = Number(/(?:^|\D)(\d{1,6})(?:\D|$)/.exec(clean(n.textContent))?.[1] || 0);
      skills.push({ key, value });
    }
    const every = body(doc);
    const from = every.findIndex((t) => t.k === "h" && t.t === clean(h1.textContent));
    const all = every.slice(Math.max(0, from));
    const text = all.map((t) => t.t).join(" ");
    const facts = [];
    const add = (l, v) => {
      if (v) facts.push([l, v]);
    };
    add("Alter", after(text, /Date of birth:?[^(]{4,40}\(\s*(\d{2})\s*\)/i));
    add("Größe", after(text, /Height:?\s*([\d.,]+\s*m)\b/i).replace(".", ","));
    add("Gewicht", after(text, /Weight:?\s*([\d.,]+\s*kg)/i));
    add("Weltrang", after(text, /PCS Ranking:?\s*(\d{1,4})\b/i));
    const w2 = name.split(" ");
    const flag = flagIn(h1.parentElement) || all.find((t) => t.k === "f")?.t || "";
    const team = all.find((t) => t.kind === "team");
    const parts = /[A-ZÀ-Þ]{3}/.test(name) ? person(name) : { first: w2[0], last: w2.slice(1).join(" ") };
    const img = all.find((t) => t.k === "i" && /rider/i.test(t.t))?.t || "";
    const results = [];
    let tour = "";
    for (const tr of Array.from(doc.querySelectorAll("table tr"))) {
      if (tr.closest(OURS)) continue;
      const a = Array.from(tr.querySelectorAll("a")).find((x) => kindOf(local(x.getAttribute("href"))) === "race" && words(x));
      if (!a) continue;
      const n = raceName(words(a));
      const cells = Array.from(tr.querySelectorAll("td")).map((x) => words(x));
      if (/(^|\s)main(\s|$)/.test(tr.className)) tour = plainRace(n.race);
      const at = cells.findIndex((c) => /^\d{1,2}[./]\d{1,2}$/.test(c));
      if (at < 0) continue;
      const pos = /^(\d{1,3}|DNF|DNS|OTL|DSQ)$/.exec(cells[at + 1] || "")?.[0] || "";
      const stage = /^(?:Stage (\d+\w?)|(Prologue))/i.exec(n.race);
      results.push({ date: cells[at].replace("/", "."), pos, race: stage && tour ? tour : plainRace(n.race), cls: stage ? (stage[1] ? `Etappe ${stage[1]}` : "Prolog") + (/ - (.+)/.exec(n.race) ? ", " + / - (.+)/.exec(n.race)[1].replace(/\s*›\s*/, " nach ") : "") : n.cls, href: local(a.getAttribute("href")) });
    }
    return { name: { ...parts, href: location.pathname, flag, team: "", time: "", value: 0 }, img, team: team?.t || "", teamHref: team?.href || "", facts, skills, results };
  }
  var TABS = { STAGE: "Etappe", GC: "Gesamt", POINTS: "Punkte", KOM: "Berge", YOUTH: "Jugend", ME: "Männer", WE: "Frauen", MU: "U23", WU: "U23 Frauen", MJ: "Junioren", WJ: "Juniorinnen" };
  function resultRows(table2) {
    const ths = Array.from(table2.querySelectorAll("th"));
    const head = ths.map((x) => clean(x.textContent).toLowerCase());
    let timeAt = head.lastIndexOf("time");
    if (timeAt < 0) timeAt = head.lastIndexOf("timelag");
    const pntAt = timeAt < 0 ? ths.findIndex((x) => /^(pnt2|points)$/.test(x.getAttribute("data-code") || "")) : -1;
    const rows2 = [];
    for (const tr of Array.from(table2.querySelectorAll("tr"))) {
      const a = tr.querySelector('a[href*="rider/"]');
      const pos = clean(tr.querySelector("td")?.textContent);
      if (!a || !/^(\d{1,3}|[A-Z]{2,3})$/.test(pos)) continue;
      const cells = Array.from(tr.querySelectorAll("td"));
      const time = clean(cells[timeAt]?.textContent).match(/(\d{1,3}:)?\d{1,2}:\d{2}/)?.[0] || "";
      const team = Array.from(tr.querySelectorAll("a")).find((x) => kindOf(local(x.getAttribute("href"))) === "team");
      const small = tr.querySelector(".showIfMobile");
      rows2.push({ pos, points: pntAt < 0 ? "" : clean(cells[pntAt]?.textContent), rider: { ...person(clean(a.textContent).replace(clean(team?.textContent), "").trim(), clean(a.querySelector(".uppercase")?.textContent)), href: local(a.getAttribute("href")), flag: flagIn(tr), team: clean(team?.textContent) || clean(small?.textContent), time, value: 0 } });
    }
    return rows2;
  }
  var hasResult = (doc) => Array.from(doc.querySelectorAll("table")).some((t) => !t.closest(OURS) && /^(rnk|rank)/i.test(clean(t.querySelector("th")?.textContent)) && resultRows(t).length >= 3);
  function readRace(doc) {
    const top = heading(doc);
    const raw = clean(top?.textContent);
    const h1 = titleOf(raw);
    const usable = (t) => !t.closest(OURS) && !t.closest(".ttt-results,.hide") && t.querySelectorAll('a[href*="rider/"]').length >= 3;
    const table2 = Array.from(doc.querySelectorAll("table")).find((t) => usable(t) && resultRows(t).length >= 3);
    if (!h1) return null;
    const info = body(doc).map((t) => t.t).join(" ");
    const n = raceName(h1);
    const facts = [];
    const add = (l, v) => {
      if (v) facts.push([l, v]);
    };
    add("Länge", after(info, /(?:Total )?distance:?\s*([\d.,]+)\s*(?:km)?/i).replace(".", ",").replace(/^0$/, "").replace(/$/, (m, o) => o ? " km" : m));
    add("Höhenmeter", after(info, /Vertical meters:?\s*(\d{2,5})/i).replace(/(\d)(\d{3})$/, "$1.$2"));
    add("Tempo", after(info, /Avg\. speed winner:?\s*([\d.,]+)\s*km/i).replace(",", ".").replace(/^.+$/, (m) => Number(m).toFixed(1)).replace(".", ",").replace(/$/, (m, o) => o ? " km/h" : m));
    add("Schwere", after(info, /ProfileScore:?\s*(\d{1,3})/i).replace(/^0$/, ""));
    const day = new Date(after(info, new RegExp("Date:?\\s*(\\d{1,2} \\p{L}+ \\d{4})", "iu")) || NaN);
    if (!Number.isNaN(day.getTime())) add("Datum", day.toLocaleDateString("de-DE", { day: "numeric", month: "short", year: "numeric" }));
    const iso = (re) => {
      const m = re.exec(info);
      return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    };
    const start2 = iso(/Startdate:?\s*(\d{4})-(\d\d)-(\d\d)/i) || (Number.isNaN(day.getTime()) ? null : day);
    const profile = Array.from(doc.querySelectorAll("img")).filter((x) => !x.closest(OURS)).map(picture).find((s) => /profile/i.test(s)) || "";
    const options = Array.from(doc.querySelectorAll("option")).filter((o) => !o.closest(OURS)).map((o) => ({ t: clean(o.textContent), href: local("/" + (o.getAttribute("value") || "").replace(/^\//, "")) }));
    const stages = options.filter((o) => /stage-\d|prologue|\/gc/.test(o.href)).slice(0, 25);
    const plan2 = [];
    for (const tr of Array.from(doc.querySelectorAll("table tr"))) {
      const a = tr.querySelector('a[href*="/stage-"],a[href*="/prologue"]');
      const cells = Array.from(tr.querySelectorAll("td")).map((x) => clean(x.textContent));
      if (!a || tr.closest(OURS) || !/^\d{1,2}[./]\d{1,2}$/.test(cells[0] || "") || tr.querySelector('a[href*="rider/"]')) continue;
      plan2.push({ date: cells[0].replace("/", "."), name: clean(a.textContent), href: local(a.getAttribute("href")), km: cells.find((c, i) => i > 1 && /^\d{1,3}(\.\d+)?$/.test(c)) || "", type: Number(/(?:^|\s)p([1-5])(?:\s|$)/.exec(tr.querySelector('[class*="profile"]')?.getAttribute("class") || "")?.[1] || 0) });
    }
    const groups = [];
    for (const a of Array.from(doc.querySelectorAll('[class*="resultTabs"] a,[class*="restabs"] a,.tabs a'))) {
      if (a.closest(OURS)) continue;
      const name = TABS[clean(a.textContent).toUpperCase()];
      if (!name || groups.some((g) => g.name === name)) continue;
      const id = a.getAttribute("data-id") || a.closest("[data-id]")?.getAttribute("data-id") || "";
      const box = id ? Array.from(doc.querySelectorAll(".resTab")).find((x) => x.getAttribute("data-id") === id) : null;
      const t = box ? Array.from(box.querySelectorAll("table")).find((x) => resultRows(x).length > 0) : null;
      const rows3 = t ? resultRows(t) : [];
      const cur = !!a.closest(".cur") || !!a.closest('[class*="active"]');
      if (rows3.length || cur) groups.push({ name, rows: rows3.length ? rows3 : table2 ? resultRows(table2) : [], href: "" });
      else if (local(a.getAttribute("href")).startsWith("/race/")) groups.push({ name, rows: [], href: local(a.getAttribute("href")) });
    }
    const waiting = groups.some((g) => !g.rows.length && !g.href);
    const rows2 = waiting ? [] : groups.find((g) => g.rows.length)?.rows || (table2 ? resultRows(table2) : []);
    const line = clean(top?.closest(".page-title,.titleCont")?.textContent || "");
    const st = /Stage (\d+\w?)|(Prologue)/i.exec(line);
    const route = clean(doc.querySelector(".title-line2 .red")?.textContent) || /(?:»|\|)\s*([^»|]{2,40}›[^»|(]{2,40})/.exec(line)?.[1] || "";
    return {
      name: plainRace(n.race),
      women: /\bWE\b|women|femmes/i.test(raw),
      cls: n.cls || after(info, /Classification:?\s*([12]\.\w+)/i),
      sub: [st ? st[1] ? `Etappe ${st[1]}` : "Prolog" : "", /^\s*›|›\s*$/.test(route) ? "" : clean(route).replace(/\s*›\s*/, " nach ")].filter(Boolean).join(", "),
      facts,
      profile,
      rows: rows2,
      groups: groups.filter((g) => g.rows.length || g.href),
      stages,
      plan: plan2,
      years: options.filter((o) => /^\d{4}$/.test(o.t) && o.href.startsWith("/race/")).slice(0, 40),
      start: start2,
      end: iso(/Enddate:?\s*(\d{4})-(\d\d)-(\d\d)/i) || start2,
      off: /race is cancelled/i.test(info),
      date: Number.isNaN(day.getTime()) ? null : day
    };
  }
  function readForm(doc, near) {
    const form = Array.from(doc.querySelectorAll("form")).find((f) => !f.closest(OURS) && !f.closest("header") && f.querySelector("select[name]") && (!near || !!(f.compareDocumentPosition(near) & 4)));
    if (!form) return null;
    const all = Array.from(form.querySelectorAll("select[name]"));
    const label = (s) => clean(s.closest("li")?.querySelector(".label,label,b")?.textContent) || clean(s.getAttribute("name"));
    return {
      picks: all.map((s) => ({ label: label(s), name: s.name, now: s.value, options: Array.from(s.options).map((o) => ({ t: clean(o.textContent), v: o.value })) })),
      go: (name, v) => {
        const u = new URL(form.getAttribute("action") || location.pathname, `https://${HOST}/`);
        for (const x of Array.from(form.querySelectorAll("input[name],select[name]"))) if (!/^(checkbox|radio)$/.test(x.type) || x.checked) u.searchParams.set(x.name, x.name === name ? v : x.value);
        return u.pathname + u.search;
      }
    };
  }
  function readCalendar(doc) {
    const table2 = Array.from(doc.querySelectorAll("table")).find((t) => {
      if (t.closest(OURS)) return false;
      const h = Array.from(t.querySelectorAll("th")).map((x) => clean(x.textContent).toLowerCase());
      return h.includes("date") && h.includes("race") && (h.includes("class") || h.includes("winner"));
    });
    if (!table2) return null;
    const f = readForm(doc, table2);
    const hrefYear = Number(/\/race\/[^/]+\/(\d{4})/.exec(local(table2.querySelector('a[href*="race/"]')?.getAttribute("href") || ""))?.[1] || 0);
    const year = Number(f?.picks.find((p) => /^(year|season)$/i.test(p.name) || /^(year|season)$/i.test(p.label))?.now) || hrefYear || (/* @__PURE__ */ new Date()).getFullYear();
    const raw = [];
    for (const tr of Array.from(table2.querySelectorAll("tr"))) {
      const a = Array.from(tr.querySelectorAll("a")).find((x) => kindOf(local(x.getAttribute("href"))) === "race" && clean(x.textContent));
      const cells = Array.from(tr.querySelectorAll("td")).map((x) => clean(x.textContent));
      const ds = Array.from((cells.find((c) => /^\d{1,2}[./]\d{1,2}/.test(c)) || "").matchAll(/(\d{1,2})[./](\d{1,2})/g)).map((m) => [Number(m[1]), Number(m[2])]);
      if (!a || !ds[0]) continue;
      const w2 = tr.querySelector('a[href*="rider/"]');
      const text = clean(a.textContent);
      const n = raceName(text);
      raw.push({ a: ds[0], b: ds[ds.length - 1], r: { name: plainRace(n.race), href: local(a.getAttribute("href")), flag: flagIn(tr), cls: n.cls || cells.find((c) => /^([12]\.\w+|C\d|CDM|NC|CC|WC|CN|JO)$/.test(c)) || "", winner: w2 ? { ...person(clean(w2.textContent)), href: local(w2.getAttribute("href")), flag: "", team: "", time: "", value: 0 } : null, off: /strike|cancel/i.test(tr.className + a.className), women: /\bWE\b|women|femmes|ladies|donne/i.test(text) || /WWT/.test(n.cls) } });
    }
    if (!raw.length) return null;
    const turn = raw.findIndex((x, i) => i > 0 && raw[i - 1].a[1] - x.a[1] > 6);
    const races = raw.map((x, i) => {
      const y = turn > 0 && i < turn ? year - 1 : year;
      return { ...x.r, start: new Date(y, x.a[1] - 1, x.a[0]), end: new Date(x.b[1] < x.a[1] ? y + 1 : y, x.b[1] - 1, x.b[0]) };
    });
    return { year, races, picks: f?.picks || [], go: f?.go || (() => location.pathname) };
  }
  function readStart(doc) {
    const squads = [];
    for (const li of Array.from(doc.querySelectorAll("li"))) {
      if (li.closest(OURS) || li.closest("header") || li.querySelectorAll('a[href*="rider/"]').length < 2 || li.parentElement?.closest("li")) continue;
      const t = Array.from(li.querySelectorAll('a[href*="team/"]')).find((x) => clean(x.textContent));
      if (!t) continue;
      const img = li.querySelector("img");
      squads.push({ team: clean(t.textContent).replace(/\s*\((WT|PRT|CT|PT|WTW|PRO)\)$/, ""), href: local(t.getAttribute("href")), shirt: img ? picture(img) : "", riders: Array.from(li.querySelectorAll('a[href*="rider/"]')).map((a) => {
        const box = a.closest("li");
        return { r: { ...person(clean(a.textContent)), href: local(a.getAttribute("href")), flag: box === li ? "" : flagIn(box), team: "", time: "", value: 0 }, bib: clean(box === li ? "" : box.querySelector(".bib")?.textContent), out: box === li ? "" : /\((DNF|DNS|OTL|DSQ)[^)]*\)/.exec(clean(box.textContent))?.[1] || "" };
      }) });
    }
    const h = titleOf(words(heading(doc)) || clean(heading(doc)?.textContent));
    return squads.length > 1 ? { name: plainRace(raceName(h).race), squads } : null;
  }
  function readRanking(doc) {
    const table2 = Array.from(doc.querySelectorAll("table")).find((t) => !t.closest(OURS) && t.querySelectorAll("tbody tr").length > 4 && Array.from(t.querySelectorAll("th")).some((x) => /^points$/i.test(clean(x.textContent))));
    if (!table2) return null;
    const at = Array.from(table2.querySelectorAll("th")).findIndex((x) => /^points$/i.test(clean(x.textContent)));
    const rows2 = [];
    for (const tr of Array.from(table2.querySelectorAll("tr"))) {
      const cells = Array.from(tr.querySelectorAll("td"));
      const a = Array.from(tr.querySelectorAll("a")).find((x) => /^\/(rider|team|nation|race)\//.test(local(x.getAttribute("href"))) && clean(x.textContent));
      const value = Number(clean(cells[at]?.textContent).replace(/[^\d]/g, ""));
      if (!a || !cells[0] || !value) continue;
      const isRider = kindOf(local(a.getAttribute("href"))) === "rider";
      const team = isRider ? Array.from(tr.querySelectorAll("a")).find((x) => kindOf(local(x.getAttribute("href"))) === "team") : null;
      const d = /([▲▼])\s*(\d+)/.exec(clean(tr.textContent));
      rows2.push({ pos: clean(cells[0].textContent), name: { ...isRider ? person(clean(a.textContent)) : { first: "", last: clean(a.textContent) }, href: local(a.getAttribute("href")), flag: flagIn(tr), team: "", time: "", value }, plain: clean(a.textContent), href: local(a.getAttribute("href")), flag: flagIn(tr), sub: clean(team?.textContent), value, move: d ? Number(d[2]) * (d[1] === "▲" ? 1 : -1) : 0 });
    }
    return rows2.length > 4 ? { rows: rows2, form: readForm(doc, table2) } : null;
  }
  function readSearch(doc) {
    const out = [];
    let flag = "";
    for (const t of body(doc)) {
      if (t.k === "f") {
        flag = t.t;
        continue;
      }
      if (t.kind !== "other" && t.k === "a" && !out.some((x) => x.href === t.href)) out.push({ kind: t.kind, t: t.kind === "rider" ? (({ first, last }) => `${first} ${last}`.trim())(person(t.t, t.last)) : plainRace(t.t), href: t.href, flag, sub: "" });
      flag = "";
    }
    return out;
  }
  var NAV = { results: "Ergebnis", startlist: "Startliste", live: "Verlauf", livestats: "Verlauf", history: "Geschichte", info: "Infos", stats: "Statistik", statistics: "Statistik", teams: "Teams", route: "Strecke", overview: "Übersicht", specialties: "Stärken", program: "Programm", programs: "Programm", "men elite": "Männer", "women elite": "Frauen", individual: "Einzeln", nations: "Länder", races: "Rennen", uci: "Straße", "cyclo-cross": "Cyclocross", championships: "Meisterschaften", national: "National", gravel: "Gravel" };
  function readNav(doc) {
    const me = location.pathname.split("/")[1] || "";
    const base = /^(race|rider|team)$/.test(me) ? "/" + location.pathname.split("/").slice(1, 3).join("/") : "";
    const out = [];
    for (const a of Array.from(doc.querySelectorAll("a"))) {
      if (a.closest(OURS) || a.closest("header,.topnav,footer")) continue;
      const key = clean(a.textContent).replace(/\s*▼.*$/, "").toLowerCase();
      const t = NAV[key];
      const href = local(a.getAttribute("href"));
      if (!t || !href || href === "/" || out.some((x) => x.t === t)) continue;
      if (base ? href !== base && !href.startsWith(base + "/") : /^\/(race|rider|team)\//.test(href)) continue;
      out.push({ t, href, on: /(^|\s)(cur|active)(\s|$)/.test(a.className) || !!a.closest(".cur") || href === location.pathname });
    }
    return out.slice(0, 9);
  }
  var pageTitle = (doc) => titleOf(words(heading(doc)) || clean(heading(doc)?.textContent) || clean(doc.title));
  var WORD = { rnk: "Platz", rider: "Fahrer", team: "Team", date: "Datum", race: "Rennen", races: "Rennen", wins: "Siege", victories: "Siege", points: "Punkte", pnt: "Punkte", time: "Zeit", timelag: "Rückstand", winner: "Sieg", class: "Klasse", stage: "Etappe", stages: "Etappen", distance: "Länge", nation: "Land", nations: "Länder", age: "Alter", year: "Jahr", season: "Saison", name: "Name", riders: "Fahrer", startlist: "Startliste", results: "Ergebnisse", result: "Ergebnis", "most wins": "Meiste Siege", statistics: "Statistik", history: "Geschichte", incoming: "Zugänge", outgoing: "Abgänge", winners: "Sieger", "last winners": "Letzte Sieger", "pcs#": "Weltrang", "uci#": "UCI-Rang", from: "Von", to: "Bis", position: "Platz", teams: "Teams", climbs: "Anstiege", length: "Länge", info: "Infos", "top competitors": "Favoriten", "stage winners": "Etappensieger", birthday: "Geburtstag", birthdays: "Geburtstage", transfers: "Wechsel", average: "Schnitt", prev: "Vorher", "prev.": "Vorher", "diff.": "Änderung", speed: "Tempo", "days": "Tage", program: "Programm" };
  var german = (t) => WORD[t.toLowerCase().replace(/:$/, "")] || t;
  function cellOf(n) {
    const a = Array.from(n.querySelectorAll("a")).find((x) => words(x) && !hidden(x)) || Array.from(n.querySelectorAll("a")).find((x) => kindOf(local(x.getAttribute("href"))) !== "other");
    const href = local(a?.getAttribute("href") || null);
    const all = words(n);
    if (!a || !href || href === "/") return { t: all, href: "", flag: flagIn(n), sub: "" };
    const own = words(a) || all;
    const t = kindOf(href) === "rider" ? (({ first, last }) => `${first} ${last}`.trim())(person(own, clean(a.querySelector(".uppercase")?.textContent))) : kindOf(href) === "race" ? plainRace(own) : own;
    return { t, href, flag: flagIn(n), sub: clean(all.replace(own, "")).replace(/^[\s,·|-]+|[\s,·|-]+$/g, "") };
  }
  function readAny(doc) {
    const out = [];
    const root2 = doc.querySelector(".page-content") || doc.body;
    const walk = (box) => {
      for (const n of Array.from(box.children)) {
        if (n.matches(`${OURS},header,footer,nav,script,style,noscript,iframe,svg,form,select,input,button,label,.topnav,.pagenav-cont,.selectNav,.thumbnav,.titleCont,.page-title,.tabs,[class*="tabnav"],[class*="leaderbord"],.toggleSideMenu`) || hidden(n)) continue;
        if (/^H[1-5]$/.test(n.tagName)) {
          const t2 = words(n);
          if (t2) out.push({ k: "title", t: german(t2) });
          continue;
        }
        if (n.matches(".ttt-results li")) {
          const team = Array.from(n.querySelectorAll("a")).find((x) => kindOf(local(x.getAttribute("href"))) === "team");
          if (team) out.push({ k: "list", rows: [{ a: { t: `${/^\d{1,2}/.exec(words(n))?.[0] || ""}  ${words(team)}`.trim(), href: local(team.getAttribute("href")), flag: "", sub: "" }, val: words(n.querySelector(".time")) }] });
        }
        if (n.tagName === "TABLE") {
          const trs = Array.from(n.querySelectorAll("tr")).filter((x) => !hidden(x));
          const ths = Array.from(trs.find((x) => x.querySelector("th"))?.querySelectorAll("th") || []);
          const rows2 = trs.map((x) => Array.from(x.querySelectorAll("td")).filter((c) => !hidden(c)).map(cellOf)).filter((c) => c.some((x) => x.t));
          const head = ths.filter((x) => !hidden(x)).map((x) => german(words(x)));
          const wide = Math.max(0, ...rows2.map((x) => x.length));
          const keep = Array.from({ length: wide }, (_, i) => rows2.some((x) => x[i]?.t));
          if (rows2.length) out.push({ k: "table", head: head.length === wide ? head.filter((_, i) => keep[i]) : [], rows: rows2.map((x) => x.filter((_, i) => keep[i])) });
          continue;
        }
        if (/^(UL|OL)$/.test(n.tagName) && !n.querySelector("table,h2,h3,h4")) {
          const rows2 = [];
          for (const li of Array.from(n.querySelectorAll("li")).filter((x) => !x.querySelector("li") && !hidden(x) && !x.querySelector("input,select"))) {
            const c = cellOf(li);
            if (!c.t) continue;
            const parts = Array.from(li.children).map((x) => words(x)).filter(Boolean);
            const count = parts.length === 2 && /^[\d.,]+$/.test(c.t) ? parts.find((x) => x !== c.t) : "";
            if (count) rows2.push({ a: { ...c, t: german(count), sub: "" }, val: c.t });
            else if (c.href && kindOf(c.href) !== "other") rows2.push({ a: { ...c, sub: "" }, val: c.sub.length < 16 ? c.sub : "" });
            else rows2.push(parts.length === 2 ? { a: { t: german(parts[0]), href: "", flag: "", sub: "" }, val: parts[1] } : { a: { ...c, t: german(c.t) }, val: "" });
          }
          if (rows2.length) out.push({ k: "list", rows: rows2 });
          continue;
        }
        if (n.querySelector("table,ul,ol,h1,h2,h3,h4,h5")) {
          walk(n);
          continue;
        }
        const t = words(n);
        if (t.length > 40 && !n.querySelector("input,select")) out.push({ k: "text", t });
        else if (n.children.length && !t) walk(n);
      }
    };
    walk(root2);
    if (!out.length && root2 !== doc.body) walk(doc.querySelector(".content,.wrapper") || doc.body);
    return out.filter((b, i) => b.k !== "title" || out[i + 1] && out[i + 1].k !== "title");
  }

  // words.ts
  var SKILL = {
    gc: { name: "Rundfahrt", tone: "gc", say: "Ist nach drei Wochen in der Gesamtzeit vorne. Dafür gibt es das Gelbe Trikot." },
    climb: { name: "Berge", tone: "climb", say: "Fährt lange Anstiege schneller hoch als die anderen. Bei der Tour trägt der Beste das Bergtrikot mit roten Punkten." },
    tt: { name: "Zeitfahren", tone: "tt", say: "Allein gegen die Uhr, ohne Windschatten." },
    sprint: { name: "Sprint", tone: "sprint", say: "Gewinnt, wenn viele zusammen ankommen. Bei der Tour gibt es dafür das Grüne Trikot." },
    hill: { name: "Hügel", tone: "hill", say: "Kurze, steile Rampen, bei denen man explodieren muss." },
    one: { name: "Klassiker", tone: "one", say: "Rennen, die an einem Tag entschieden werden, wie Paris-Roubaix." }
  };
  function classOf(c) {
    const x = c.replace(/\s/g, "");
    const many = x.startsWith("2.") ? "Rundfahrt über mehrere Tage. " : x.startsWith("1.") ? "Rennen an einem Tag. " : "";
    if (/UWT|WWT/.test(x)) return { short: "WorldTour", say: many + "WorldTour ist die höchste Liga im Straßenradsport. Hier starten die besten Teams der Welt." };
    if (/Pro/i.test(x)) return { short: "ProSeries", say: many + "ProSeries ist die zweithöchste Liga." };
    if (/^[12]\.1/.test(x)) return { short: "Klasse 1", say: many + "Dritthöchste Klasse, oft mit bekannten Namen am Start." };
    if (/^[12]\.2/.test(x)) return { short: "Klasse 2", say: many + "Hier sammeln junge Fahrer und kleine Teams Erfahrung." };
    if (/CDM/.test(x)) return { short: "Weltcup", say: "Weltcup im Cyclocross. Das ist die wichtigste Rennserie im Querfeldein: kurze, matschige Runden, etwa eine Stunde Vollgas." };
    if (/^C\d/.test(x)) return { short: "Cyclocross", say: "Querfeldeinrennen: kurze Runden durch Matsch, Sand und Wiesen. C1 ist höher als C2." };
    if (/^NC/.test(x)) return { short: "Landesmeisterschaft", say: "Wer gewinnt, trägt ein Jahr lang das Trikot in den Farben des Landes." };
    if (/^CC/.test(x)) return { short: "Kontinentalmeisterschaft", say: "Hier fahren die Besten eines Kontinents gegeneinander." };
    return { short: x, say: "" };
  }
  var RACES = [
    [/tour down under/i, "Der Saisonstart im australischen Hochsommer."],
    [/cadel evans/i, "Rundkurs an der australischen Küste, benannt nach dem Tour-Sieger von 2011."],
    [/uae tour/i, "Wüstenwind, Sprints und zwei lange Anstiege in den Emiraten."],
    [/omloop/i, "Eröffnet in Belgien die Saison auf Kopfsteinpflaster."],
    [/strade bianche/i, "Weiße Schotterstraßen durch die Toskana, Ziel mitten in Siena."],
    [/paris-?\s?nice/i, "Das „Rennen zur Sonne“: eine Woche von Paris ans Mittelmeer."],
    [/tirreno/i, "Eine Woche quer durch Italien, von Küste zu Küste."],
    [/milano-?\s?sanremo|milan-?\s?sanremo/i, "Mit fast 300 Kilometern das längste Eintagesrennen. Oft entscheiden die letzten zehn Minuten."],
    [/catalunya/i, "Eine Woche durch Katalonien, viele Berge."],
    [/brugge|bruges/i, "Flaches, windiges Rennen für Sprinter."],
    [/gent-?\s?wevelgem|flanders fields/i, "Flandern mit Wind, Schotter und dem steilen Kemmelberg."],
    [/vlaanderen|tour of flanders/i, "Kopfsteinpflaster und steile Hügel. In Belgien ein Feiertag."],
    [/roubaix/i, "Die „Hölle des Nordens“: über 50 Kilometer grobes Kopfsteinpflaster."],
    [/amstel/i, "Mehr als 30 kurze Anstiege in den Niederlanden."],
    [/li[eè]ge/i, "Ältester Klassiker, seit 1892, durch die hügeligen Ardennen."],
    [/giro d.?italia/i, "Drei Wochen Italien, der Führende trägt Rosa."],
    [/tour de france/i, "Das größte Radrennen der Welt, drei Wochen, Gelbes Trikot."],
    [/vuelta a espa/i, "Drei Wochen Spanien, steil und heiß, der Führende trägt Rot."],
    [/lombardia/i, "Das „Rennen der fallenden Blätter“, der letzte große Klassiker im Herbst."]
  ];
  var GLOSSARY = [
    ["Peloton", "Das große Hauptfeld. Im Windschatten der anderen spart man viel Kraft, deshalb fahren alle so dicht zusammen."],
    ["Ausreißer", "Fahrer, die dem Feld davonfahren. Meist werden sie eingeholt, aber wenn nicht, ist es groß."],
    ["Rückstand", "Steht hinter dem Zweiten 0:11, kam er elf Sekunden nach dem Sieger an."],
    ["PCS-Punkte", "Eigene Punkte dieser Seite für gute Platzierungen. Große Rennen zählen mehr."],
    ["Etappe", "Ein einzelner Renntag in einer Rundfahrt. Die Zeiten aller Tage werden zusammengezählt."],
    ["WorldTour", "Die höchste Liga, quasi die Champions League im Radsport."],
    ["Cyclocross", "Querfeldein im Winter: kurze Runden durch Matsch und Sand, manchmal mit dem Rad auf der Schulter."],
    ["Zeitfahren (ITT)", "Jeder startet allein, die schnellste Zeit gewinnt."],
    ["Domestique", "Helfer, die für ihren Kapitän Wasser holen und im Wind fahren."],
    ["ME, WE, MU", "Kürzel für Männer, Frauen und Männer unter 23."],
    ["DNF", "Did not finish: Rennen nicht beendet."]
  ];

  // style.ts
  var GUARD = `html[data-vl] body{animation:vl-show 0s 2.5s both}@keyframes vl-show{from{visibility:hidden}to{visibility:visible}}html[data-vl]{background:#f3f4f1}@media (prefers-color-scheme:dark){html[data-vl]{background:#0e1113}}html:is([data-vl=ready],[data-vl=skin],[data-vl=read]) body{animation:none;visibility:visible}@view-transition{navigation:auto}`;
  var CSS = `
html[data-vl] :is(input:not([type=checkbox],[type=radio]),select,textarea){font-size:max(16px,1em)!important}
html:is([data-vl=ready],[data-vl=skin]),html:is([data-vl=ready],[data-vl=skin]) body{overflow-x:clip!important}
html[data-vl=ready] body{margin:0!important;padding:0!important;background:var(--road)!important;min-width:0!important;width:auto!important;max-width:none!important}
html[data-vl=ready] body>*:not(#vl):not(.vl-sheet):not(.vl-bar){display:none!important}
:root{--road:#f3f4f1;--ink:#101418;--mute:#596369;--line:#d8ddd9;--card:#fff;--night:#101418;--white:#f7f8f5;
--gc:#ffd21f;--climb:#e0261c;--tt:#1b5cff;--sprint:#00875a;--hill:#ff7a1a;--one:#7a3ff2;--foe:#d9267f}
@media (prefers-color-scheme:dark){:root{--road:#0e1113;--ink:#f3f4f1;--mute:#a3adb2;--line:#2b3236;--card:#181d20;--night:#1a2024;--tt:#6b95ff;--sprint:#1fb981;--climb:#ff5b50;--one:#a783ff;--foe:#ff6db3}}
#vl,#vl *,.vl-sheet,.vl-sheet *,.vl-bar,.vl-bar *{box-sizing:border-box;font-family:system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif;letter-spacing:0;text-transform:none;-webkit-tap-highlight-color:transparent}
#vl{display:block;max-width:760px;margin:0 auto;padding:calc(10px + env(safe-area-inset-top)) 0 calc(110px + env(safe-area-inset-bottom));color:var(--ink);font-size:17px;line-height:1.45;-webkit-font-smoothing:antialiased;overflow-x:clip}
#vl a,.vl-sheet a,.vl-bar a{color:inherit;text-decoration:none}
#vl button,.vl-sheet button,.vl-bar button{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;text-align:inherit}
#vl :is(a,button,input,select):focus-visible,.vl-bar :is(a,button):focus-visible,.vl-sheet button:focus-visible{outline:3px solid var(--tt);outline-offset:3px;border-radius:8px}
#vl h1,#vl h2,#vl h3,#vl p,.vl-sheet h2,.vl-sheet p{margin:0;padding:0;border:0;background:none;color:inherit}
#vl .d,.vl-sheet h2{font-stretch:expanded;font-weight:800;letter-spacing:-.035em;line-height:1.02;text-wrap:balance}
#vl .num{font-variant-numeric:tabular-nums}
.v-top{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:8px 20px 18px}
.v-top .d{font-size:21px}
.v-search{display:flex;flex:1;max-width:210px}
#vl .v-search input{width:100%;min-height:46px;border-radius:23px;border:1.5px solid var(--line);background:var(--card);color:var(--ink);font-size:17px;padding:0 18px;margin:0;appearance:none;-webkit-appearance:none}
#vl .v-search input::placeholder{color:var(--mute);opacity:1}
.v-sec{padding:0 20px;margin:52px 0 0;scroll-margin-top:22px}
.v-sec>header{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin:0 0 16px;background:none;height:auto;position:static}
.v-sec h2{font-size:clamp(28px,7.6vw,38px)}
.v-hl>header{align-items:center;justify-content:flex-start}
.v-beta{font:700 12px/1 system-ui,-apple-system,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--mute);border:1.5px solid var(--line);border-radius:99px;padding:6px 9px}
.v-hl-list{display:grid;gap:12px}
#vl .v-hl-card{display:grid;grid-template-columns:min(42%,170px) 1fr;gap:14px;align-items:center;width:100%;margin:0;padding:10px;border:1px solid var(--line);border-radius:20px;background:var(--card);color:var(--ink);text-align:left;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .15s}
#vl .v-hl-card:active{transform:scale(.98)}
.v-hl-pic{position:relative;display:block;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:var(--line)}
.v-hl-pic img{display:block;width:100%;height:100%;object-fit:cover}
.v-hl-len{position:absolute;right:6px;bottom:6px;padding:2px 6px;border-radius:6px;background:rgba(0,0,0,.78);color:#fff;font-size:12px;font-weight:650}
.v-hl-go{position:absolute;left:50%;top:50%;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;background:rgba(0,0,0,.6)}
.v-hl-go::after{content:"";position:absolute;left:15px;top:11px;border-style:solid;border-width:8px 0 8px 13px;border-color:transparent transparent transparent #fff}
.v-hl-txt{display:flex;flex-direction:column;gap:6px;min-width:0}
.v-hl-txt b{font-size:16px;line-height:1.3;font-weight:650;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.v-hl-txt small,.v-hl-open small{font-size:14px;color:var(--mute)}
.v-hl-open{border:1px solid var(--line);border-radius:20px;background:var(--card);overflow:hidden}
.v-hl-frame{position:relative;aspect-ratio:16/9;background:#000}
.v-hl-frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
#vl .v-hl-open p{margin:0!important;padding:14px 16px 4px!important;display:flex;flex-direction:column;gap:4px}
.v-hl-open b{font-size:17px;line-height:1.3}
#vl .v-hl-yt{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;margin:4px 0 10px;color:var(--ink);font-weight:650;text-decoration:underline;text-underline-offset:3px}
#vl .v-hl-open .v-hl-yt{margin:0 0 6px}
.v-hl-warn{font-size:13px!important;font-style:italic}
.v-hl-note{margin:0!important;color:var(--mute);font-size:17px;line-height:1.45}
.v-fresh:empty{display:none}.v-fresh{padding:18px 20px 0;max-width:760px;margin:0 auto}.v-fresh button{display:block;width:100%;text-align:left;font:inherit;background:#ffd21f;color:#101418;border:0;border-radius:18px;padding:16px 20px;min-height:64px}.v-fresh b{display:block;font-size:19px}.v-fresh span{display:block;font-size:16px}
.v-say{color:var(--mute);margin:-6px 0 18px!important;max-width:34em;text-wrap:pretty}
/* Sieger des Tages */
.v-reel{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 20px;padding:0 20px;scrollbar-width:none}
.v-reel::-webkit-scrollbar{display:none}
.v-win{position:relative;flex:0 0 min(100%,460px);scroll-snap-align:start;background:var(--night);color:var(--white);border-radius:26px;overflow:hidden;display:flex;flex-direction:column}
.v-win .in{padding:22px 22px 0;min-height:264px;position:relative;display:flex;flex-direction:column}
.v-win .race{font-size:18px;font-weight:650;line-height:1.25;max-width:15em}
.v-win .meta{color:#aeb8bd;font-size:15px;margin-top:4px}
.v-win .who{margin-top:auto;padding:40px 0 20px;max-width:62%}
.v-win .who small{display:block;font-size:19px;font-weight:500;line-height:1.2;margin-bottom:4px}
.v-win .who .d{font-size:clamp(33px,10.2vw,46px);overflow-wrap:break-word;hyphens:auto;-webkit-hyphens:auto}
.v-photo{position:absolute;right:0;bottom:0;width:41%;height:78%;object-fit:cover;object-position:50% 12%;border-radius:22px 0 0 0;background:#243038}
.v-bib{position:absolute;right:18px;bottom:16px;width:34%;aspect-ratio:1/1.08;border-radius:10px;background:var(--gc);color:#101418;display:flex;align-items:center;justify-content:center;font-size:clamp(70px,25vw,110px)!important;transform:rotate(-3deg)}
.v-road{padding:18px 22px 22px;background:#1b2227}
@media (prefers-color-scheme:dark){.v-road{background:#222a2f}}
.v-line{position:relative;height:46px;margin:0 6px 28px 16px;border-bottom:3px solid #4a565d}
.v-line::after{content:'';position:absolute;right:-6px;bottom:-3px;width:12px;height:46px;background:repeating-conic-gradient(#fff 0 25%,#101418 0 50%) 0 0/12px 12px}
.v-dot{position:absolute;bottom:-13px;left:var(--at);width:32px;height:32px;margin-left:-16px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;background:#dfe5e2;color:#101418;box-shadow:0 0 0 3px #1b2227}
.v-dot:nth-child(1){background:var(--gc);z-index:3}.v-dot:nth-child(2){z-index:2}
.v-row{display:grid;grid-template-columns:26px 1fr auto;gap:10px;align-items:baseline;padding:7px 0;font-size:17px}
.v-row b{font-weight:800}.v-row span:last-child{color:#c6cfd3}
#vl .v-more{display:inline-flex;align-items:center;min-height:48px;padding:0 22px;border-radius:24px;background:var(--ink);color:var(--road);font-weight:650;margin-top:18px}
#vl .v-win .v-more{background:var(--white);color:#101418;margin:14px 0 0}
#vl .v-win .v-more.ghost{background:none;color:var(--white);box-shadow:inset 0 0 0 1.5px #66737a;margin-left:8px}
/* Umschalter */
.v-switch{display:inline-flex;background:var(--line);border-radius:22px;padding:3px;flex:none}
#vl .v-switch button{min-height:40px;padding:0 15px;border-radius:20px;font-size:16px;font-weight:600;color:var(--mute)}
#vl .v-switch button[aria-pressed=true]{background:var(--card);color:var(--ink);box-shadow:0 1px 4px rgba(0,0,0,.14)}
/* Der Berg */
.v-peak{position:relative;margin:0 -20px;touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:ew-resize}
.v-peak svg{display:block;width:100%;height:auto;overflow:visible}
.v-peak .hill{fill:var(--ink)}.v-peak .rest{fill:var(--line)}
.v-peak line{stroke:var(--climb);stroke-width:2.5}.v-peak circle{fill:var(--gc);stroke:var(--climb);stroke-width:3.5}
.v-peak input{position:absolute;left:0;right:0;bottom:0;width:100%;height:44px;opacity:0;pointer-events:none;margin:0}
.v-now{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;min-height:96px;margin:4px 0 6px}
.v-now small{display:block;font-size:17px;color:var(--mute)}
.v-now .d{font-size:clamp(28px,8vw,38px)}
.v-now .num{font-size:26px;font-weight:800;text-align:right;flex:none}
.v-list{list-style:none;margin:14px 0 0;padding:0}
.v-list>li{border-top:1px solid var(--line);margin:0;padding:0;list-style:none;background:none}
.v-list>li>a,.v-list>li>div{display:grid;grid-template-columns:auto 1fr auto;gap:4px 14px;align-items:center;min-height:58px;padding:10px 0}
.v-list small{display:block;color:var(--mute);font-size:15px;line-height:1.35}
.v-list .pos{width:30px;font-weight:800;font-size:18px}
.v-list .val{font-weight:700;text-align:right}
.v-list b{font-weight:650}
/* Kalender */
.v-card{flex:0 0 min(78%,320px);scroll-snap-align:start;background:var(--card);border:1px solid var(--line);border-radius:22px;padding:18px;display:flex;flex-direction:column;min-height:270px}
.v-card .in-d{font-size:62px!important;letter-spacing:-.06em!important;line-height:.9!important}
.v-card .day{color:var(--mute);margin-top:6px}
.v-card h3{font-size:23px;font-weight:750;line-height:1.12;letter-spacing:-.02em;margin:22px 0 6px!important}
.v-card p{color:var(--mute);font-size:16px;line-height:1.4}
.v-card footer{margin-top:auto;padding-top:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;background:none;height:auto}
#vl .v-tag{display:inline-flex;align-items:center;min-height:34px;padding:0 13px;border-radius:17px;border:1.5px solid var(--line);font-size:15px;font-weight:600;color:var(--ink)}
#vl .v-star{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:25px;line-height:1;color:var(--mute);border:1.5px solid var(--line)}
#vl .v-star[aria-pressed=true]{background:var(--gc);border-color:var(--gc);color:#101418}
.v-card[data-on]{border:2px solid var(--gc)}
/* Teams */
.v-teams{display:grid;gap:12px}
.v-teams a{display:grid;grid-template-columns:1fr auto;gap:6px 12px;font-weight:650}
.v-teams i{grid-column:1/-1;height:12px;border-radius:6px;background:var(--ink);width:var(--w)}
.v-teams a:first-child i{background:var(--gc)}
/* Fahrer */
.v-head{position:relative;margin:0 12px;background:var(--night);color:var(--white);border-radius:28px;overflow:hidden;min-height:330px;display:flex;flex-direction:column;padding:22px}
.v-head .v-photo{width:46%;height:86%}
.v-ava{position:absolute;right:0;bottom:0;width:41%;height:78%;border-radius:22px 0 0 0;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:0 8px;color:#fff;background:linear-gradient(140deg,hsl(var(--h) 62% 50%),hsl(calc(var(--h) + 40) 60% 26%))}
.v-ava::before{content:'';position:absolute;inset:-30%;background:linear-gradient(115deg,transparent 44%,rgba(255,255,255,.17) 44% 55%,transparent 55%),radial-gradient(circle at 30% 20%,rgba(255,255,255,.22),transparent 55%)}
#vl .v-ava span{position:relative;font-size:clamp(46px,14vw,74px);font-weight:800;letter-spacing:-.04em;line-height:1;text-shadow:0 2px 14px rgba(0,0,0,.25)}
#vl .v-ava small{position:relative;max-width:100%;font-size:13px;font-weight:650;line-height:1.2;text-align:center;opacity:.9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.v-head .v-ava{width:46%;height:86%}
.v-head h1{margin-top:auto!important;max-width:64%;position:relative}
.v-head h1 small{display:block;font-size:21px;font-weight:500;line-height:1.2;margin-bottom:4px;letter-spacing:0;font-stretch:normal}
.v-head h1 .d{display:block;font-size:clamp(36px,11vw,58px);overflow-wrap:break-word;hyphens:auto;-webkit-hyphens:auto}
.v-head .team{font-size:17px;color:#c6cfd3;max-width:80%;position:relative}
.v-head .v-star{position:absolute;right:16px;top:16px;z-index:2;color:var(--white)!important;border-color:#66737a!important}
.v-head .v-star[aria-pressed=true]{color:#101418!important;border-color:var(--gc)!important}
.v-facts{display:flex;flex-wrap:wrap;gap:22px 34px;padding:24px 20px 0}
.v-facts div b{display:block;font-size:27px;font-weight:800;letter-spacing:-.03em;line-height:1.1}
.v-facts div span{color:var(--mute);font-size:16px}
.v-web{display:block;width:100%;max-width:430px;margin:0 auto;overflow:visible}
.v-web .grid{fill:none;stroke:var(--line);stroke-width:1.5}
.v-web .me{fill:var(--ink);fill-opacity:.13;stroke:var(--ink);stroke-width:3;stroke-linejoin:round}
.v-web .foe{fill:var(--foe);fill-opacity:.12;stroke:var(--foe);stroke-width:3;stroke-dasharray:7 5;stroke-linejoin:round}
.v-web text{font-size:15px;font-weight:650;fill:var(--ink)}
.v-skill{display:grid;grid-template-columns:1fr auto;gap:5px 12px;width:100%;padding:12px 0;border-top:1px solid var(--line)}
.v-skill b{font-weight:700}.v-skill .bar{grid-column:1/-1;height:12px;border-radius:6px;background:var(--line);overflow:hidden}
.v-skill .bar i{display:block;height:100%;width:var(--w);background:var(--tone);border-radius:6px}
.v-skill .bar.foe{height:6px}.v-skill .bar.foe i{background:var(--foe)}
#vl .v-skill{text-align:left}
.v-skill small{grid-column:1/-1;color:var(--mute);font-size:15px;line-height:1.35}
#vl select{width:100%;min-height:52px;font-size:17px;border-radius:14px;border:1.5px solid var(--line);background:var(--card);color:var(--ink);padding:0 14px;margin:18px 0 0;appearance:none;-webkit-appearance:none}
.v-prof{display:block;width:100%;height:auto;border-radius:18px;background:#fff;padding:10px;margin-top:8px}
.v-list .gap{grid-column:2/-1;height:5px;border-radius:3px;background:var(--line);position:relative}
.v-list .gap i{position:absolute;left:0;top:0;height:5px;border-radius:3px;width:var(--w);background:var(--ink)}
.v-foot{padding:44px 20px 0;color:var(--mute);font-size:15px}
#vl .v-foot button{text-decoration:underline;text-underline-offset:3px;min-height:44px;font-size:16px}
.v-get{display:block!important;width:100%;text-align:left!important;min-height:64px;padding:14px 18px!important;margin:18px 0 8px!important;border-radius:18px!important;border:1.5px solid var(--line)!important;background:var(--card)!important;color:var(--ink)!important;text-decoration:none!important;font-family:system-ui,-apple-system,sans-serif!important}
.v-get b{display:block;font-size:17px;font-weight:700}.v-get span{display:block;font-size:15px;font-weight:400;color:var(--mute)}
/* Leiste und Erklärblatt */
.vl-bar{position:fixed;z-index:2147483000;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));display:flex;gap:2px;background:var(--night);color:var(--white);border-radius:32px;padding:6px;box-shadow:0 8px 30px rgba(0,0,0,.28)}
.vl-bar :is(a,button){display:flex!important;align-items:center;min-height:50px;padding:0 17px!important;border-radius:26px;font-size:16px!important;font-weight:650;white-space:nowrap}
.vl-bar [aria-current]{color:#101418!important}
.vl-sheet{position:fixed;inset:0;z-index:2147483600;background:rgba(8,11,13,.55);display:flex;align-items:flex-end;justify-content:center}
.vl-sheet>div{background:var(--card);color:var(--ink);width:100%;max-width:760px;max-height:82vh;overflow:auto;border-radius:28px 28px 0 0;padding:28px 22px calc(26px + env(safe-area-inset-bottom));font-size:18px;line-height:1.5}
.vl-sheet h2{font-size:32px;margin-bottom:14px!important}
.vl-sheet dt{font-weight:750;margin-top:18px}.vl-sheet dd{margin:2px 0 0;color:var(--mute)}
.vl-sheet .v-close{display:block;width:100%;min-height:54px;border-radius:27px;background:var(--ink)!important;color:var(--road)!important;text-align:center!important;font-weight:650;margin-top:26px!important}
@media (max-width:370px){.vl-bar :is(a,button){padding:0 13px!important}}
@media (min-width:640px){.v-win{flex-basis:440px}}
/* Neu in 2.0 */
.v-list small,.v-now small{font-weight:400}
.v-title{padding:10px 20px 20px}
#vl .v-title h1{font-size:clamp(36px,11vw,58px);overflow-wrap:break-word;hyphens:auto;-webkit-hyphens:auto}
.v-title p{color:var(--mute);font-size:17px}#vl .v-title p+h1{margin-top:4px}#vl .v-title h1+p{margin-top:10px}
.v-chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:0 20px;margin:0 0 20px}.v-chips::-webkit-scrollbar{display:none}
.v-sec .v-chips{margin:0 -20px 6px}
#vl .v-chips>*{flex:none;display:flex;align-items:center;min-height:44px;padding:0 17px;border-radius:22px;border:1.5px solid var(--line);font-size:16px;font-weight:600;background:none;color:var(--ink)}
#vl .v-chips>:is([aria-current],[aria-pressed=true]){background:var(--ink);border-color:var(--ink);color:var(--road)}
div:has(>.v-win)+.v-chips{margin:18px 0 0}
#vl .v-story{padding:24px 20px 0;font-size:20px;line-height:1.4;text-wrap:pretty}
.v-soon .in{min-height:0;padding:24px 22px 24px}
#vl .v-soon :is(h1,.big){display:block;font-size:clamp(34px,10vw,52px);margin:8px 0 6px;overflow-wrap:break-word;hyphens:auto;-webkit-hyphens:auto}
.v-soon .meta{font-size:17px}.v-soon .say{margin-top:12px!important;font-size:18px;line-height:1.4}
.v-count{display:flex;align-items:baseline;gap:12px;margin-top:22px!important;font-size:19px;color:#c6cfd3}
#vl .v-count .d{font-size:84px;letter-spacing:-.06em;line-height:.9;color:var(--white)}
.v-off{margin-top:18px!important;font-size:21px;font-weight:700;color:#ff8a80}
#vl .v-win .v-gold{background:var(--gc);color:#101418;gap:10px;align-self:flex-start;margin-top:22px;min-height:52px;border-radius:26px}
:is(.v-plus,.v-gold) svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
#vl .v-plus{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:1.5px solid var(--line);color:var(--ink);flex:none}
.v-gap{flex:1}
.v-year{display:flex;gap:5px;align-items:flex-end}
#vl .v-year button{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:7px;height:128px;font-size:16px;font-weight:600;color:var(--mute)}
.v-year i{display:block;width:100%;height:var(--h);border-radius:7px;background:var(--ink);transform-origin:bottom}
.v-year [data-now] i{background:var(--gc)}#vl .v-year [data-now]{color:var(--ink)}
.v-fields{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:34px}
.v-fields label:only-child,.v-fields label:last-child:nth-child(odd){grid-column:1/-1}
.v-fields label{min-width:0}.v-fields span{display:block;color:var(--mute);font-size:15px;margin:0 0 5px 2px}
#vl .v-fields select{margin:0;text-overflow:ellipsis}
#vl select{padding-right:38px;background:var(--card) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='m1 1.500 5 5 5-5' fill='none' stroke='%237d888e' stroke-width='1.800' stroke-linecap='round'/%3E%3C/svg%3E") right 15px center/12px no-repeat}
.v-month{padding:0 20px;margin:46px 0 0;scroll-margin-top:16px}.v-month h2{font-size:clamp(28px,7.6vw,38px)}
.v-cal{list-style:none;margin:14px 0 0;padding:0}
.v-cal>li{display:grid;grid-template-columns:58px minmax(0,1fr) auto;gap:12px;align-items:center;border-top:1px solid var(--line);margin:0;padding:12px 0;min-height:76px;list-style:none;background:none}
.v-date b{display:block;font-size:32px;font-weight:800;letter-spacing:-.05em;line-height:1}
.v-date span{color:var(--mute);font-size:15px;white-space:nowrap}
.v-cal a b{display:block;font-weight:650;font-size:18px;line-height:1.25;overflow-wrap:break-word}.v-cal a small{display:block;color:var(--mute);font-size:15px;line-height:1.35;margin-top:3px}
.v-cal .off a b{text-decoration:line-through;color:var(--mute)}
.v-cal [data-mine] .v-date b::after{content:'★';color:var(--hill);font-size:17px;vertical-align:top;letter-spacing:0;margin-left:3px}
.v-list [data-mine] .pos{color:#101418;background:var(--gc);border-radius:8px;text-align:center}
.v-past{margin:34px 0 0}.v-past summary{display:flex;align-items:center;justify-content:space-between;list-style:none;margin:0 20px;padding:0 18px;min-height:54px;border-radius:16px;border:1.5px solid var(--line);font-weight:650;cursor:pointer}
.v-past summary::-webkit-details-marker{display:none}.v-past summary::after{content:'+';font-size:26px;font-weight:400}.v-past[open] summary::after{content:'–'}
.v-glyph{width:72px;height:30px;overflow:visible}.v-glyph path{fill:none;stroke:var(--ink);stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round}.v-glyph .fill{fill:var(--line);stroke:none}
.v-squads{display:grid;gap:14px;padding:22px 20px 0;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}
.v-squad{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:18px}
.v-squad .top{display:flex;justify-content:space-between;align-items:center;gap:14px;font-size:20px;line-height:1.2;letter-spacing:-.01em}.v-squad .top b{font-weight:750}.v-squad img{width:54px;height:54px;object-fit:contain;flex:none}
.v-squad ul{list-style:none;margin:10px 0 0;padding:0}.v-squad li{margin:0;padding:0;list-style:none;background:none}.v-squad li a{display:grid;grid-template-columns:38px 1fr;align-items:center;min-height:44px}.v-squad li .num{color:var(--mute);font-size:15px}
.v-squad .off a{color:var(--mute);text-decoration:line-through}.v-squad [data-mine] a{font-weight:750}
.v-any{padding:0 20px}#vl .v-any h2{font-size:clamp(27px,7.4vw,36px);margin:44px 0 12px}.v-any>p{margin:14px 0!important;max-width:36em;text-wrap:pretty}.v-any>div{margin:12px 0 0}
#vl .v-list .v-pair{grid-template-columns:minmax(0,1fr) auto}
.v-scroll{overflow-x:auto;margin:0 -20px;padding:0 20px;scrollbar-width:none}.v-scroll::-webkit-scrollbar{display:none}
#vl .v-table{display:table;width:100%;border-collapse:collapse;margin:0;font-size:17px;background:none}
#vl .v-table :is(th,td){text-align:left;padding:13px 16px 13px 0;border:0;border-bottom:1px solid var(--line);vertical-align:middle;background:none;color:var(--ink);font-size:17px}
#vl .v-table th{color:var(--mute);font-weight:500;font-size:15px;white-space:nowrap}#vl .v-table td.num{white-space:nowrap}#vl .v-table :is(th,td):last-child{padding-right:0}
#vl .v-table a{font-weight:650;display:block;min-width:9em}.v-table small{display:block;color:var(--mute);font-size:15px;font-weight:400}
/* Kalenderblatt */
.vl-sheet p{margin:0 0 12px!important}.vl-sheet .v-when{font-size:19px;font-weight:650}.vl-sheet .v-soft{color:var(--mute)}.vl-sheet .small{font-size:16px;line-height:1.4}
.v-adds{display:grid;gap:10px;margin:18px 0 16px}
.vl-sheet .v-add{display:flex;align-items:center;justify-content:center;min-height:58px;border-radius:29px;font-weight:700;font-size:18px;border:1.5px solid var(--line)}
.vl-sheet .v-add.apple{background:var(--gc);border-color:var(--gc);color:#101418}
.vl-sheet .v-link{min-height:44px;font-size:16px;text-decoration:underline;text-underline-offset:3px}
.v-keep{display:flex;align-items:center;justify-content:space-between;border-top:1px solid var(--line);margin-top:12px;padding-top:14px;font-weight:650}
.v-keep .v-star{width:46px;height:46px;border-radius:50%;font-size:25px!important;line-height:1;text-align:center!important;color:var(--mute);border:1.5px solid var(--line)!important}
.v-keep .v-star[aria-pressed=true]{background:var(--gc)!important;border-color:var(--gc)!important;color:#101418!important}
.vl-bar>i{position:absolute;left:0;top:6px;height:50px;border-radius:26px;background:var(--white);transition:transform .38s cubic-bezier(.3,1.250,.5,1),width .3s,opacity .2s;pointer-events:none}
.vl-bar :is(a,button){position:relative;transition:color .2s}
@media (prefers-reduced-motion:no-preference){
#vl:not(.still) .v-line:not(.seen) .v-dot{left:0}
#vl:not(.still) .v-line.seen .v-dot{animation:v-ride 1.5s cubic-bezier(.2,.7,.2,1) backwards;animation-delay:calc(var(--i)*.12s)}@keyframes v-ride{from{left:0}}
#vl:not(.still) :is(.v-teams a,.v-skill):not(.seen) i{width:0}
#vl:not(.still) :is(.v-teams a,.v-skill).seen i{animation:v-grow .9s cubic-bezier(.2,.8,.2,1) backwards}@keyframes v-grow{from{width:0}}
#vl:not(.still) .v-year:not(.seen) i{transform:scaleY(0)}
#vl:not(.still) .v-year.seen i{animation:v-tall .7s cubic-bezier(.2,.8,.2,1) backwards}@keyframes v-tall{from{transform:scaleY(0)}}
#vl:not(.still) .v-web.seen :is(.me,.foe){transform-origin:200px 170px;animation:v-pop .7s cubic-bezier(.2,.9,.2,1) backwards}@keyframes v-pop{from{transform:scale(.1);opacity:0}}
.vl-sheet>div{animation:v-up .28s cubic-bezier(.2,.8,.2,1)}@keyframes v-up{from{transform:translateY(60px)}}
}`;
  var SKIN = `
html[data-vl=skin]{-webkit-text-size-adjust:100%}
html[data-vl=skin] body{margin:0!important;font-family:system-ui,-apple-system,sans-serif!important;font-size:17px!important;line-height:1.5;padding:0 0 calc(110px + env(safe-area-inset-bottom))!important;background:var(--road)!important;color:var(--ink)!important;min-width:0!important}
#vl.lite{padding-bottom:0}
html[data-vl=skin] :is(header,footer,.pagenav-cont,.titleCont,.page-title,.thumbnav,.thumbnails,.top-cont,.top-cont-mobile,.desktop-ad,.mob-ad,[class*="leaderbord"],ins.adsbygoogle,[id^="google_ads"],[class*="adslot"],.toggleSideMenu):not(#vl *,.vl-sheet *,.v-sec>header){display:none!important}
html[data-vl=skin] :is(.wrapper,.content,.page-content,.page-content [class*="borderbox"]){float:none!important;width:auto!important;max-width:760px!important;min-width:0!important;height:auto!important;background:none!important;border:0!important;box-shadow:none!important;margin-left:auto!important;margin-right:auto!important}
html[data-vl=skin] .page-content{padding:0 20px!important}
html[data-vl=skin] .page-content :not([class*="icon"],[class*="flag"],[class*="svg_"],[class*="shirt"],svg *){font-family:system-ui,-apple-system,sans-serif!important}
html[data-vl=skin] .page-content :is(div,span,p,li,td,th,tr,ul,ol,b,strong,font,label,h1,h2,h3,h4,h5):not([class*="icon"],[class*="flag"],[class*="svg_"],[class*="bg"],[class*="bar"]){background-color:transparent!important;color:inherit!important}
html[data-vl=skin] .page-content :is(h2,h3,h4){font-size:27px!important;font-weight:800!important;letter-spacing:-.03em!important;line-height:1.1!important;margin:38px 0 14px!important;padding:0!important;border:0!important;text-transform:none!important}
html[data-vl=skin] .page-content a{color:var(--ink)!important;text-decoration:none!important;font-weight:600}
html[data-vl=skin] .page-content :is(p,li,div,span,font){font-size:max(16px,1em)!important}
html[data-vl=skin] .page-content table{display:block;overflow-x:auto;border-collapse:collapse!important;width:auto!important;max-width:100%!important;margin:12px 0!important;scrollbar-width:none}
html[data-vl=skin] .page-content :is(td,th){padding:13px 14px 13px 0!important;font-size:16px!important;border:0!important;border-bottom:1px solid var(--line)!important;text-align:left!important}
html[data-vl=skin] .page-content th{color:var(--mute)!important;font-weight:600!important;text-transform:none!important}
html[data-vl=skin] .page-content :is(select,input[type=text],input[type=search]){min-height:46px!important;height:auto!important;border-radius:14px!important;border:1.5px solid var(--line)!important;background:var(--card)!important;color:var(--ink)!important;padding:0 14px!important;max-width:100%!important;width:auto!important}
html[data-vl=skin] .page-content :is(input[type=submit],button){min-height:46px;border-radius:23px;border:0;padding:0 20px;background:var(--ink)!important;color:var(--road)!important;font-size:16px!important;font-weight:650;-webkit-appearance:none}
html[data-vl=skin] .page-content img{max-width:100%!important;height:auto}
html[data-vl=skin] .page-content :is(ul,ol):not(ul ul){list-style:none!important;padding:0!important;margin:14px 0!important}
html[data-vl=skin] .page-content ul ul{list-style:none!important;padding:0!important;margin:0!important}
html[data-vl=skin] .page-content li{list-style:none!important;float:none!important;width:auto!important;height:auto!important;display:flex!important;flex-wrap:wrap;align-items:center;gap:4px 12px;margin:0!important;padding:12px 0!important;border:0!important;border-bottom:1px solid var(--line)!important}
html[data-vl=skin] .page-content li:is(:empty,.hide),html[data-vl=skin] .page-content .hide{display:none!important}
html[data-vl=skin] .page-content li>:is(div,span,a){float:none!important;width:auto!important;margin:0!important;padding:0!important}
html[data-vl=skin] .page-content li:not(:has(img))>div:last-child:not(:first-child){margin-left:auto!important}
html[data-vl=skin] .page-content li img{width:46px!important;height:46px!important;object-fit:cover;object-position:50% 10%;border-radius:50%;background:var(--line)}
html[data-vl=skin] .selectNav{float:none!important;width:auto!important;max-width:760px;margin:0 auto!important;padding:0 20px 8px!important;background:none!important}
html[data-vl=skin] .selectNav form{float:none!important;margin:0!important}
html[data-vl=skin] .selectNav select{width:100%!important;max-width:none!important;min-height:52px!important;border-radius:14px!important;border:1.5px solid var(--line)!important;background:var(--card)!important;color:var(--ink)!important;padding:0 14px!important;font-family:system-ui,-apple-system,sans-serif!important}
html[data-vl=skin] .selectNav>a,html[data-vl=skin] .selectNav .desk{display:none!important}
html:not([data-vl=skin]) .v-back{display:none!important}
html:not([data-vl=skin]) .v-hint{display:none!important}
.v-hint{margin:6px 20px 18px;padding:16px 18px;border-radius:18px;background:var(--card);border:1.5px solid var(--line)}
#vl .v-hint b{display:block;font-size:18px;font-weight:750}#vl .v-hint p{margin:4px 0 12px;color:var(--mute);font-size:16px}
#vl .v-hint button{min-height:46px;padding:0 20px;border-radius:23px;background:var(--ink);color:var(--road);font-weight:650}
.v-back{padding:30px 20px 0;max-width:760px;margin:0 auto}.v-back button{font:inherit;font-size:16px;color:var(--mute);background:none;border:0;padding:0;min-height:44px;text-decoration:underline;text-underline-offset:3px}`;

  // Bewegung: frisch, aber ruhig. Mit „Bewegung reduzieren“ am iPhone bleibt alles still.
  var FX = `@media (prefers-reduced-motion:no-preference){
.vl-bar{animation:vl-bar-in .65s cubic-bezier(.2,1.25,.3,1) both}
@keyframes vl-bar-in{from{transform:translate(-50%,150%);opacity:0}}
.vl-bar :is(a,button){transition:transform .18s cubic-bezier(.3,1.6,.5,1),background-color .2s,color .2s}
.vl-bar :is(a,button):active{transform:scale(.9);background:color-mix(in srgb,currentColor 15%,transparent)}
#vl button,.vl-sheet button{transition:transform .18s cubic-bezier(.3,1.6,.5,1)}
#vl button:active:not(:disabled),.vl-sheet button:active{transform:scale(.95)}
#vl a.v-win{transition:transform .2s cubic-bezier(.3,1.4,.5,1)}#vl a.v-win:active{transform:scale(.985)}
.v-star.v-burst{animation:v-pop .55s cubic-bezier(.3,1.8,.5,1)}
@keyframes v-pop{35%{transform:scale(.65)}70%{transform:scale(1.3) rotate(12deg)}}
.v-photo,.v-ava{animation:v-fade .5s ease-out}@keyframes v-fade{from{opacity:0;transform:scale(1.04)}}
}`;

  // main.ts
  var rawInsert = Node.prototype.insertBefore;
  var rawRemove = Node.prototype.removeChild;
  var asNode = (x) => typeof x === "string" ? document.createTextNode(x) : x;
  function put(to, ...kids) {
    for (const x of kids) rawInsert.call(to, asNode(x), null);
  }
  function putFirst(to, kid) {
    rawInsert.call(to, kid, to.firstChild);
  }
  function wipe(n) {
    if (n?.parentNode) rawRemove.call(n.parentNode, n);
  }
  function refill(to, ...kids) {
    while (to.firstChild) rawRemove.call(to, to.firstChild);
    put(to, ...kids.filter((x) => !!x));
  }
  function swap(old, now) {
    if (old.parentNode) {
      rawInsert.call(old.parentNode, now, old);
      wipe(old);
    }
  }
  function el(tag2, props = {}, ...kids) {
    const n = document.createElement(tag2);
    for (const [k, v] of Object.entries(props)) {
      if (v === void 0 || v === false) continue;
      if (typeof v === "function") n.addEventListener(k, v);
      else if (k === "style") n.style.cssText = String(v);
      else n.setAttribute(k, v === true ? "" : String(v));
    }
    put(n, ...kids.filter((x) => !!x));
    return n;
  }
  function svg(tag2, props = {}, ...kids) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag2);
    for (const [k, v] of Object.entries(props)) if (k === "style") n.style.cssText = String(v);
    else n.setAttribute(k, String(v));
    put(n, ...kids);
    return n;
  }
  function load(k, d) {
    try {
      const v = typeof GM_getValue === "function" ? GM_getValue(k) : JSON.parse(localStorage.getItem("vl." + k) || "null");
      return v ?? d;
    } catch {
      return d;
    }
  }
  function save(k, v) {
    try {
      if (typeof GM_setValue === "function") GM_setValue(k, v);
      else localStorage.setItem("vl." + k, JSON.stringify(v));
    } catch {
    }
  }
  var flagOf = (c) => /^[a-z]{2}$/.test(c) ? String.fromCodePoint(...[...c].map((x) => 127397 + x.toUpperCase().charCodeAt(0))) : "";
  var land = (c) => {
    try {
      return c ? new Intl.DisplayNames(["de"], { type: "region" }).of(c.toUpperCase()) || "" : "";
    } catch {
      return "";
    }
  };
  var num = (n) => n.toLocaleString("de-DE");
  var full = (r) => `${r.first} ${r.last}`.trim();
  var DAY = 864e5;
  var daysTo = (d) => {
    const n = /* @__PURE__ */ new Date();
    return Math.round((d.getTime() - new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()) / DAY);
  };
  var longDay = (d) => d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
  var shortDay = (d) => d.toLocaleDateString("de-DE", { day: "numeric", month: "short" });
  var ago = (t) => {
    const m = /(\d+)\s*(h|m|d)/i.exec(t);
    return !m ? "" : m[2].toLowerCase() === "h" ? `vor ${m[1]} Std.` : m[2].toLowerCase() === "d" ? `vor ${m[1]} Tagen` : `vor ${m[1]} Min.`;
  };
  var isWomen = (r) => /-(we|wj|wu)(-|\/)|women|ladies|femmes|feminin|femenin|donne|vrouwen/i.test(r.href) || /\b(WE|WU|WJ)\b/.test(r.race) || /WWT/.test(r.cls);
  function sheet(title, ...kids) {
    wipe(document.querySelector(".vl-sheet"));
    const back = document.activeElement;
    const close = () => {
      wipe(box);
      mark();
      back?.focus?.({ preventScroll: true });
    };
    const b = el("button", { type: "button", class: "v-close", click: close }, "Verstanden");
    const box = el("div", { class: "vl-sheet", role: "dialog", "aria-modal": "true", "aria-label": title, click: ((e) => {
      if (e.target === box) close();
    }), keydown: ((e) => {
      if (e.key === "Escape") close();
    }) }, el("div", {}, el("h2", {}, title), ...kids, b));
    put(document.body, box);
    mark();
    b.focus({ preventScroll: true });
  }
  var glossary = () => sheet("Kurz erklärt", el("dl", {}, ...GLOSSARY.flatMap(([a, b]) => [el("dt", {}, a), el("dd", {}, b)])), freshButton());
  function tag(cls) {
    if (!cls) return null;
    const c = classOf(cls);
    return c.say ? el("button", { type: "button", class: "v-tag", "aria-label": `${c.short} erklären`, click: () => sheet(c.short, el("p", {}, c.say)) }, c.short) : el("span", { class: "v-tag" }, c.short);
  }
  var two = (n) => String(n).padStart(2, "0");
  var stamp = (d) => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}`;
  var next = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  var link = (h) => "https://www.procyclingstats.com" + h;
  function ics(e) {
    const safe = (t) => t.replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
    const fold = (l) => {
      let out = "";
      let n = 0;
      for (const c of l) {
        const b = new TextEncoder().encode(c).length;
        if (n + b > 73) {
          out += "\r\n ";
          n = 1;
        }
        out += c;
        n += b;
      }
      return out;
    };
    return [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Radsport//DE",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${e.href.replace(/[^\w-]+/g, "-").replace(/^-/, "")}@radsport`,
      `DTSTAMP:${(/* @__PURE__ */ new Date()).toISOString().replace(/[-:]|\.\d+/g, "")}`,
      `DTSTART;VALUE=DATE:${stamp(e.start)}`,
      `DTEND;VALUE=DATE:${stamp(next(e.end))}`,
      `SUMMARY:${safe(e.title)}`,
      `DESCRIPTION:${safe(e.say)}`,
      `URL:${link(e.href)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
      "END:VCALENDAR"
    ].map(fold).join("\r\n") + "\r\n";
  }
  var google = (e) => "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${stamp(e.start)}/${stamp(next(e.end))}`, details: `${e.say}
${link(e.href)}`.trim() }).toString();
  var span = (a, b) => a.getTime() === b.getTime() ? longDay(a) : a.getMonth() === b.getMonth() ? `${a.getDate()}. bis ${b.toLocaleDateString("de-DE", { day: "numeric", month: "long" })}` : `${a.toLocaleDateString("de-DE", { day: "numeric", month: "long" })} bis ${b.toLocaleDateString("de-DE", { day: "numeric", month: "long" })}`;
  function addSheet(e, extra) {
    const text = ics(e);
    const name = `${e.title.normalize("NFD").replace(/[^\w ]/g, "").trim().replace(/ +/g, "-") || "Rennen"}.ics`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
    setTimeout(() => URL.revokeObjectURL(url), 6e5);
    let file = null;
    try {
      const f = new File([text], name, { type: "text/calendar" });
      if (navigator.canShare?.({ files: [f] })) file = f;
    } catch {
    }
    sheet(
      e.title,
      el("p", { class: "v-when" }, `${span(e.start, e.end)} ${e.start.getFullYear()}`),
      e.say && el("p", { class: "v-soft" }, e.say),
      el("div", { class: "v-adds" }, el("a", { class: "v-add apple", href: url, download: name }, "iPhone-Kalender"), el("a", { class: "v-add", href: google(e), target: "_blank", rel: "noopener" }, "Google Kalender")),
      el("p", { class: "v-soft small" }, "Beim iPhone-Kalender lädt Safari eine kleine Datei. Öffne sie und tippe auf „Hinzufügen“."),
      file && el("button", { type: "button", class: "v-link", click: () => {
        navigator.share({ files: [file] }).catch(() => {
        });
      } }, "Klappt nicht? Datei teilen"),
      extra
    );
  }
  var plus = (e, extra) => el("button", { type: "button", class: "v-plus", "aria-label": `${e.title} in den Kalender`, click: () => addSheet(e, extra?.()) }, calIcon());
  function calIcon() {
    return svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }, svg("path", { d: "M20 11V7.5A2.5 2.5 0 0 0 17.500 5h-11A2.500 2.500 0 0 0 4 7.500v10A2.500 2.500 0 0 0 6.500 20H11M8 3v4M16 3v4M4 10h16M17.500 14.500v6M14.500 17.500h6" }));
  }
  var stars = () => load("stars", {});
  var plainPath = (h) => h.replace(/\/(\d{4})(\/.*)?$/, "").replace(/\/(result|overview|startlist).*$/, "");
  function star(href, name, after2) {
    const key = plainPath(href);
    const b = el("button", { type: "button", class: "v-star" });
    const paint = () => {
      const on = !!stars()[key];
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", on ? `${name} nicht mehr merken` : `${name} merken`);
      b.textContent = on ? "★" : "☆";
    };
    b.addEventListener("click", () => {
      const s = { ...stars() };
      if (s[key]) delete s[key];
      else s[key] = name;
      save("stars", s);
      paint();
      b.classList.remove("v-burst");
      void b.offsetWidth;
      b.classList.add("v-burst");
      after2?.(!!s[key]);
    });
    paint();
    return b;
  }
  var section = (title, say, ...kids) => el("section", { class: "v-sec" }, el("header", {}, el("h2", { class: "d" }, title)), say && el("p", { class: "v-say" }, say), ...kids);
  var more = (href, t) => href && el("a", { class: "v-more", href }, t);
  // Porträt eines Fahrers: steht es nicht auf der Seite, holt es das Skript einmal von seiner Fahrerseite und merkt es sich
  var WEEK = 7 * 864e5;
  async function faceOf(who) {
    const key = plainPath(who);
    const all = load("faces", {});
    const known = all[key];
    if (known && (known.s || Date.now() - known.at < WEEK)) return known.s;
    const r = await fetch(key, { credentials: "include" });
    if (!r.ok) throw new Error(String(r.status));
    const doc = new DOMParser().parseFromString(await r.text(), "text/html");
    const s = Array.from(doc.querySelectorAll("img")).map(picture).find((x) => /rider/i.test(x) && !/flag|icon|logo|shirt|jersey/i.test(x)) || "";
    const keep = Object.entries({ ...load("faces", {}), [key]: { s, at: Date.now() } }).sort((a, b) => b[1].at - a[1].at).slice(0, 400);
    save("faces", Object.fromEntries(keep));
    return s;
  }
  // Ohne Foto: Avatar mit Initialen, eingefärbt nach Team (sonst nach Namen), mit Trikot-Streifen
  var hue = (t) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  function avatar(p) {
    const ini = typeof p === "string" ? p : `${(p.first || "").trim().charAt(0)}${(p.last || "").trim().charAt(0)}`;
    const team = typeof p === "string" ? "" : clean(p.team);
    const key = typeof p === "string" ? p : team || `${p.first} ${p.last}`;
    return el("div", { class: "v-ava d", "aria-hidden": "true", style: `--h:${hue(key || "?")}` }, el("span", {}, (ini || "?").toUpperCase()), team ? el("small", {}, team) : null);
  }
  function photo(src, box, who, href) {
    const plate = () => avatar(who);
    const pic = (s) => {
      const i = el("img", { class: "v-photo", src: s, alt: "" });
      i.addEventListener("error", () => swap(i, plate()));
      return i;
    };
    if (src) {
      put(box, pic(src));
      return;
    }
    const p = plate();
    put(box, p);
    if (href && kindOf(plainPath(href)) === "rider") faceOf(href).then((s) => {
      if (s && p.isConnected) swap(p, pic(s));
    }).catch(() => {
    });
  }
  function winner(r) {
    const [a, ...rest] = r.podium;
    const gaps = rest.map((x) => x.time ? seconds(x.time) : 0);
    const top = Math.max(10, ...gaps);
    let edge = 108;
    const dots = [0, ...gaps].map((g, i) => {
      edge = Math.min(edge - 12, 96 - g / top * 84);
      return el("span", { class: "v-dot", style: `--at:${edge.toFixed(1)}%;--i:${i}` }, String(i + 1));
    });
    const box = el("div", { class: "in" }, el("a", { class: "race", href: r.href }, r.race), el("p", { class: "meta" }, [isWomen(r) ? "Frauen" : "", r.cls ? classOf(r.cls).short : "", ago(r.ago)].filter(Boolean).join(", ")), r.sub && el("p", { class: "meta" }, r.sub));
    photo(r.img, box, a, a.href);
    put(box, el("a", { class: "who", href: a.href }, el("small", {}, `${flagOf(a.flag)} ${a.first}`.trim()), el("span", { class: "d", lang: "nl" }, a.last)));
    return el("article", { class: "v-win" }, box, el(
      "div",
      { class: "v-road" },
      rest.length ? el("div", { class: "v-line", role: "img", "aria-label": `Abstände: ${rest.map((x, i) => x.time ? `Platz ${i + 2} mit ${x.time} Rückstand` : `Platz ${i + 2} in gleicher Zeit`).join(", ")}` }, ...dots) : null,
      ...r.podium.map((x, i) => el("a", { class: "v-row", href: x.href }, el("b", {}, String(i + 1)), el("span", {}, `${full(x)} ${flagOf(x.flag)}`), el("span", { class: "num" }, i ? x.time ? seconds(x.time) ? "+" + x.time : "gleiche Zeit" : "" : x.time))),
      el("a", { class: "v-more", href: r.href }, "Alle Ergebnisse"),
      r.live && el("a", { class: "v-more ghost", href: r.live }, "Verlauf")
    ));
  }
  var reel = (list, label) => el("div", { class: "v-reel", role: "region", "aria-label": label, tabindex: 0 }, ...list.map((r) => part("Rennen", () => winner(r))));
  var climbed = false;
  function mountain(list) {
    const rs = list.slice().reverse();
    const W = 390;
    const H = 230;
    const hi = Math.max(...rs.map((r) => r.value));
    const lo = Math.min(...rs.map((r) => r.value));
    const X = (i) => 26 + i * (W - 56) / Math.max(1, rs.length - 1);
    const Y = (v) => 186 - (v - lo) / Math.max(1, hi - lo) * 158;
    const pts = rs.map((r, i) => [X(i), Y(r.value)]);
    let line = `M0 ${H - 26} C10 ${H - 30} 14 ${pts[0][1] + 6} ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const m = (x0 + x1) / 2;
      line += ` C${m} ${y0} ${m} ${y1} ${x1} ${y1}`;
    }
    const end = pts[pts.length - 1];
    const area = `${line} C${end[0] + 14} ${end[1] + 6} ${W - 8} ${end[1] + 70} ${W} ${end[1] + 84} L${W} ${H} L0 ${H}Z`;
    const id = "c" + Math.random().toString(36).slice(2);
    const cut = svg("rect", { x: 0, y: 0, width: W, height: H });
    const pole = svg("line", {});
    const dot = svg("circle", { r: 9 });
    const name = el("div", {});
    const value = el("div", { class: "num" });
    const range = el("input", { type: "range", min: 0, max: rs.length - 1, step: 1, "aria-label": "Weltrangliste abfahren" });
    let at = -1;
    const set = (i) => {
      if (i === at) return;
      at = i;
      const r = rs[i];
      const [x, y] = pts[i];
      cut.setAttribute("width", String(x));
      pole.setAttribute("x1", String(x));
      pole.setAttribute("x2", String(x));
      pole.setAttribute("y1", String(y));
      pole.setAttribute("y2", String(H));
      dot.setAttribute("cx", String(x));
      dot.setAttribute("cy", String(y));
      refill(name, el("small", {}, `Platz ${rs.length - i}  ${flagOf(r.flag)}`), el("a", { class: "d", href: r.href }, full(r)));
      refill(value, num(r.value), el("small", {}, "Punkte"));
      range.value = String(i);
      range.setAttribute("aria-valuetext", `Platz ${rs.length - i}, ${full(r)}, ${num(r.value)} Punkte`);
    };
    const clip = svg("clipPath", { id }, cut);
    const pic = svg("svg", { viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, svg("defs", {}, clip), svg("path", { class: "rest", d: area }), svg("path", { class: "hill", d: area, "clip-path": `url(#${id})` }), pole, dot);
    const box = el("div", { class: "v-peak" }, pic, range);
    const move = (e) => {
      const b = box.getBoundingClientRect();
      const x = (e.clientX - b.left) / b.width * W;
      set(Math.min(rs.length - 1, Math.max(0, Math.round((x - X(0)) / (X(1) - X(0))))));
    };
    let down = false;
    box.addEventListener("pointerdown", (e) => {
      down = true;
      box.setPointerCapture(e.pointerId);
      move(e);
    });
    box.addEventListener("pointermove", (e) => {
      if (down || e.pointerType === "mouse") move(e);
    });
    for (const t of ["pointerup", "pointercancel"]) box.addEventListener(t, () => {
      down = false;
    });
    range.addEventListener("input", () => set(Number(range.value)));
    set(rs.length - 1);
    if (!climbed && !matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => {
        if (!es[0]?.isIntersecting) return;
        io.disconnect();
        climbed = true;
        let i = 0;
        const step = () => {
          if (down) return;
          set(i++);
          if (i < rs.length) setTimeout(step, 90);
        };
        step();
      }, { threshold: 0.6 });
      io.observe(box);
    }
    return el("div", {}, el("div", { class: "v-now", "aria-live": "polite" }, name, value), box);
  }
  function ranking(h) {
    if (!h.men.length && !h.women.length) return null;
    const hold = el("div", {});
    const tabs = el("div", { class: "v-switch", role: "group", "aria-label": "Rangliste wählen" });
    const show = (w2) => {
      save("women", w2);
      const list = w2 ? h.women : h.men;
      refill(hold, mountain(list), el("ol", { class: "v-list" }, ...list.slice(0, 5).map((r, i) => el("li", {}, el("a", { href: r.href }, el("span", { class: "pos num" }, String(i + 1)), el("b", {}, full(r), el("small", {}, land(r.flag))), el("span", { class: "val num" }, num(r.value)))))), el("div", {}, more(w2 ? h.more.women : h.more.men, "Ganze Rangliste")));
      [...tabs.children].forEach((b, i) => b.setAttribute("aria-pressed", String(!!i === w2)));
    };
    if (h.men.length && h.women.length) put(tabs, el("button", { type: "button", click: () => show(false) }, "Männer"), el("button", { type: "button", click: () => show(true) }, "Frauen"));
    show(h.men.length ? h.women.length > 0 && load("women", false) : true);
    return el("section", { class: "v-sec", id: "v-rank" }, el("header", {}, el("h2", { class: "d" }, "Der Weg nach oben"), tabs.children.length ? tabs : null), el("p", { class: "v-say" }, "Die zehn Besten der Welt als Berg. Zieh mit dem Finger darüber."), hold);
  }
  var TOURS = /\btour\b(?! of flanders)|giro|vuelta|volta|tirreno|paris-?\s?nice|dauphin/i;
  function calendar(h) {
    const own = stars();
    const seen = /* @__PURE__ */ new Set();
    const all = [...h.wt.map((x) => ({ ...x, cls: x.cls || "1.UWT", w: false })), ...h.wwt.map((x) => ({ ...x, cls: x.cls || "1.WWT", w: true })), ...h.next.map((x) => ({ ...x, w: isWomen(x) }))].filter((x) => x.date && x.race && (h.wt.length + h.wwt.length === 0 || h.wt.some((y) => y.href === x.href) || h.wwt.some((y) => y.href === x.href) || !!own[plainPath(x.href)])).filter((x) => {
      if (seen.has(x.href)) return false;
      seen.add(x.href);
      return true;
    }).map((x) => ({ ...x, cls: h.next.find((y) => y.href === x.href)?.cls || x.cls.replace(/^1\./, "") })).sort((a, b) => a.date.getTime() - b.date.getTime());
    if (!all.length) return null;
    const cards = all.map((x) => {
      const n = daysTo(x.date);
      const c = el(
        "article",
        { class: "v-card", "data-on": !!own[plainPath(x.href)] },
        el("div", { class: "d in-d num" }, n <= 0 ? "Heute" : String(n)),
        el("p", { class: "day" }, n <= 0 ? longDay(x.date) : `${n === 1 ? "Tag" : "Tage"} noch, ${shortDay(x.date)}`),
        el("a", { href: x.href }, el("h3", {}, x.race)),
        el("p", {}, RACES.find((r) => r[0].test(x.race))?.[1] || [flagOf(x.flag), land(x.flag)].join(" ").trim())
      );
      put(c, el("footer", {}, x.w ? el("span", { class: "v-tag" }, "Frauen") : tag(x.cls), el("span", { class: "v-gap" }), plus({ title: /^2\./.test(x.cls) || TOURS.test(x.race) ? `Start: ${x.race}` : x.race, start: x.date, end: x.date, href: x.href, say: RACES.find((r) => r[0].test(x.race))?.[1] || "" }), star(x.href, x.race, (on) => c.toggleAttribute("data-on", on))));
      return c;
    });
    const s = section("Darauf kannst du dich freuen", "Die nächsten großen Rennen. Mit dem Stern merkst du dir deine Favoriten.");
    put(s, el("div", { class: "v-reel", style: "margin:0 -20px" }, ...cards), el("div", {}, more(h.more.wt || h.more.next, "Ganzer Kalender")));
    s.id = "v-cal";
    return s;
  }
  var rows = (list) => el("ul", { class: "v-list" }, ...list.map((x) => el("li", {}, el("a", { href: x.href }, el("span", { class: "num", style: "width:62px;color:var(--mute);white-space:nowrap;font-size:16px" }, x.date ? shortDay(x.date) : ""), el("b", {}, x.race, el("small", {}, x.rider ? `Sieg: ${full(x.rider)}` : land(x.flag))), el("span", { class: "val" }, flagOf(x.flag))))));
  var trouble = [];
  function part(name, make) {
    try {
      return make();
    } catch (e) {
      {
        const t = `${name}: ${e.message}`;
        if (!trouble.includes(t)) trouble.push(t);
      }
      ;
      return null;
    }
  }
  var VERSION = "2.11";
  var SOURCE = "https://raw.githubusercontent.com/Julian1612/lighthouse/main/pcs";
  var newer = (a, b) => {
    const x = a.split(".").map(Number), y = b.split(".").map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  };
  var latest = () => new Promise((ok, no) => {
    if (typeof GM_xmlhttpRequest !== "function") {
      no(new Error("ohne"));
      return;
    }
    const bad = () => no(new Error("netz"));
    GM_xmlhttpRequest({ method: "GET", url: `${SOURCE}.meta.js?t=${Math.floor(Date.now() / 6e4)}`, timeout: 12e3, onerror: bad, ontimeout: bad, onload: (r) => {
      const v = r.status === 200 ? /@version\s+([\d.]+)/.exec(r.responseText)?.[1] : "";
      if (v) ok(v);
      else bad();
    } });
  });
  var install = () => location.assign(`${SOURCE}.user.js`);
  // Wie bei den anderen Apps: Knopf in der App, der nach einer neuen Fassung schaut
  function freshButton() {
    const note = el("span", {}, `Du hast Fassung ${VERSION}`);
    return el("button", { type: "button", class: "v-get", click: () => {
      note.textContent = "Ich schaue nach";
      latest().then((v) => {
        if (newer(v, VERSION)) {
          note.textContent = `Fassung ${v} wird geöffnet`;
          install();
        } else note.textContent = `Du hast schon die neueste, ${VERSION}`;
      }).catch(() => {
        note.textContent = "Gerade nicht erreichbar, versuch es gleich noch mal";
      });
    } }, el("b", {}, "Neueste Fassung holen"), note);
  }
  function freshCard() {
    const box = el("div", { class: "v-fresh" });
    latest().then((v) => {
      if (newer(v, VERSION)) {
        const b = el("button", { type: "button" }, el("b", {}, "Neue Fassung da"), el("span", {}, `Tippen, um ${v} zu installieren`));
        b.addEventListener("click", install);
        box.append(b);
      }
    }).catch(() => {
    });
    return box;
  }
  function home(h) {
    const own = stars();
    const mine = Object.entries(own).filter(([k]) => k.startsWith("/rider/"));
    const other = [...h.latest, ...h.cross, ...h.national].filter((x, i, all) => all.findIndex((y) => y.href === x.href) === i && !h.today.some((t) => plainPath(t.href) === plainPath(x.href))).sort((a, b) => (b.date?.getTime() || 0) - (a.date?.getTime() || 0));
    const top = Math.max(1, ...h.teams.map((t) => t.value));
    return [
      freshCard(),
      part("Sieger", () => h.today.length ? reel(h.today, "Sieger von heute") : h.yesterday.length ? el("div", {}, el("p", { class: "v-say", style: "padding:0 20px;margin:0 0 14px!important" }, "Heute gibt es noch keine Ergebnisse. Das war gestern:"), reel(h.yesterday, "Sieger von gestern")) : section("Heute ist Ruhetag", "Für heute gibt es keine Ergebnisse. Unten siehst du, wann es weitergeht.")),
      mine.length ? section("Deine Fahrer", "", el("ul", { class: "v-list", style: "margin:0" }, ...mine.map(([k, n]) => el("li", {}, el("a", { href: k }, el("span", { class: "pos" }, "★"), el("b", {}, n), el("span", {})))))) : null,
      part("Rennen", () => calendar(h)),
      part("Rangliste", () => ranking(h)),
      h.popular.length ? section("Über wen heute alle reden", "Die meistgesuchten Fahrerinnen und Fahrer des Tages.", el("ol", { class: "v-list", style: "margin:0" }, ...h.popular.slice(0, 5).map((r, i) => el("li", {}, el("a", { href: r.href }, el("span", { class: "pos num" }, String(i + 1)), el("b", {}, full(r), el("small", {}, land(r.flag))), el("span", { class: "val num" }, `${num(r.value)}`)))))) : null,
      h.teams.length ? section("Beliebteste Teams", "", el("div", { class: "v-teams" }, ...h.teams.map((t) => el("a", { href: t.href }, t.name, el("span", { class: "num" }, num(t.value)), el("i", { style: `--w:${(t.value / top * 100).toFixed(1)}%` }))))) : null,
      h.transfers.length ? section("Neue Trikots", "Wer gerade das Team wechselt.", el("ul", { class: "v-list", style: "margin:0" }, ...h.transfers.slice(0, 6).map((x) => el("li", {}, el("a", { href: x.rider.href }, el("span", {}, flagOf(x.flag)), el("b", {}, full(x.rider), el("small", {}, `jetzt bei ${x.team}`)), el("span", { class: "num", style: "color:var(--mute)" }, x.date ? shortDay(x.date) : ""))))), more(h.more.transfers, "Alle Wechsel")) : null,
      other.length ? section("Zuletzt gefahren", "", rows(other.slice(0, 8)), more(h.more.latest || h.more.cross, "Alle Ergebnisse")) : null,
      h.birthdays.length ? section("Heute hat Geburtstag", "", el("ul", { class: "v-list", style: "margin:0" }, ...h.birthdays.map((b) => el("li", {}, el("a", { href: b.rider.href }, el("span", {}, flagOf(b.rider.flag)), el("b", {}, full(b.rider)), el("span", { class: "val num" }, b.age && `${b.age} Jahre`)))))) : null
    ];
  }
  var scale = (v, max) => Math.sqrt(v / Math.max(1, max));
  function web(me, foe) {
    const keys = SKILLS.map((s) => s[0]);
    const order = ["gc", "climb", "hill", "one", "sprint", "tt"].filter((k) => keys.includes(k));
    const max = Math.max(...order.map((k) => me[k] || 0), ...foe ? order.map((k) => foe[k] || 0) : [0]);
    const at = (i, r) => {
      const a = i / order.length * Math.PI * 2 - Math.PI / 2;
      return `${(200 + Math.cos(a) * r).toFixed(1)},${(170 + Math.sin(a) * r).toFixed(1)}`;
    };
    const shape = (s) => order.map((k, i) => at(i, 8 + scale(s[k] || 0, max) * 112)).join(" ");
    const g = svg("svg", { class: "v-web", viewBox: "-14 6 428 326", role: "img", "aria-label": "Fähigkeiten: " + order.map((k) => `${SKILL[k].name} ${num(me[k] || 0)}`).join(", ") });
    for (const r of [40, 80, 120]) put(g, svg("polygon", { class: "grid", points: order.map((_, i) => at(i, r)).join(" ") }));
    put(g, svg("polygon", { class: "me", points: shape(me) }));
    if (foe) put(g, svg("polygon", { class: "foe", points: shape(foe) }));
    order.forEach((k, i) => {
      const [x, y] = at(i, 141).split(",").map(Number);
      const side = Math.abs(x - 200) < 8 ? "middle" : x > 200 ? "start" : "end";
      const [cx, cy] = at(i, 8 + scale(me[k] || 0, max) * 112).split(",");
      put(g, svg("circle", { cx, cy, r: 7, style: `fill:var(--${SKILL[k].tone});stroke:var(--road);stroke-width:2.5` }), svg("text", { x: side === "middle" ? x : x + (side === "start" ? 2 : -2), y: y + 5, "text-anchor": side }, SKILL[k].name));
    });
    return g;
  }
  function riderPage(p) {
    const me = Object.fromEntries(p.skills.map((s) => [s.key, s.value]));
    const has = p.skills.filter((s) => s.value > 0).length >= 3;
    const base = plainPath(p.name.href);
    const known = load("known", []);
    if (has) save("known", [{ name: full(p.name), href: base, skills: me }, ...known.filter((k) => k.href !== base)].slice(0, 30));
    const rivals = known.filter((k) => k.href !== base);
    const head = el("div", { class: "v-head" }, p.team && el("a", { class: "team", href: p.teamHref }, p.team), star(base, full(p.name)));
    photo(p.img, head, { ...p.name, team: p.team || "" });
    put(head, el("h1", {}, el("small", {}, `${flagOf(p.name.flag)} ${p.name.first}`.trim()), el("span", { class: "d" }, p.name.last)));
    const hold = el("div", {});
    const draw = (foe) => {
      const max = Math.max(...Object.values(me), ...foe ? Object.values(foe.skills) : [0]);
      const list = p.skills.slice().sort((a, b) => b.value - a.value);
      refill(hold, web(me, foe?.skills || null), el("div", {}, ...list.map((s) => el(
        "div",
        { class: "v-skill", style: `--tone:var(--${SKILL[s.key].tone})` },
        el("b", {}, SKILL[s.key].name),
        el("span", { class: "num" }, foe ? `${num(s.value)} zu ${num(foe.skills[s.key] || 0)}` : num(s.value)),
        el("div", { class: "bar" }, el("i", { style: `--w:${(s.value / max * 100).toFixed(1)}%` })),
        foe && el("div", { class: "bar foe" }, el("i", { style: `--w:${((foe.skills[s.key] || 0) / max * 100).toFixed(1)}%` })),
        !foe && el("small", {}, SKILL[s.key].say)
      ))));
    };
    if (has) draw(null);
    const pick = el("select", { "aria-label": "Duell starten" }, el("option", { value: "" }, "Duell: mit wem vergleichen?"), ...rivals.map((k) => el("option", { value: k.href }, k.name)));
    pick.addEventListener("change", () => draw(rivals.find((k) => k.href === pick.value) || null));
    const best = p.skills.slice().sort((a, b) => b.value - a.value)[0];
    const wins = p.results.filter((r) => r.pos === "1").length;
    const races = p.results.filter((r) => r.pos);
    return [
      head,
      el("div", { class: "v-facts" }, ...[...p.facts, ...wins ? [["Siege in dieser Liste", String(wins)]] : []].map(([l, v]) => el("div", {}, el("b", { class: "num" }, v), el("span", {}, l)))),
      has ? section(`Am stärksten: ${SKILL[best.key].name}`, "Punkte aus der ganzen Karriere. Je weiter die Form nach außen reicht, desto stärker.", hold, rivals.length ? pick : el("p", { class: "v-say", style: "margin:18px 0 0!important" }, "Öffne noch eine Fahrerin oder einen Fahrer, dann kannst du hier ein Duell starten.")) : null,
      races.length ? section("Letzte Rennen", "", el("ul", { class: "v-list", style: "margin:0" }, ...races.slice(0, 14).map((r) => el("li", {}, el("a", { href: r.href }, el("span", { class: "pos num", style: r.pos === "1" ? "background:var(--gc);color:#101418;border-radius:8px;text-align:center;width:34px;padding:4px 0" : "width:34px;text-align:center" }, r.pos.replace("DNF", "–")), el("b", {}, r.race, r.cls && el("small", {}, /^Etappe|^Prolog/.test(r.cls) ? r.cls : classOf(r.cls).short)), el("span", { class: "num", style: "color:var(--mute)" }, r.date)))))) : null
    ];
  }
  var chips = (label, list) => list.length > 1 && el("nav", { class: "v-chips", "aria-label": label }, ...list.map((x) => el("a", { href: x.href, "aria-current": x.on ? "page" : void 0 }, x.t)));
  var choose = (label, list, now = "") => {
    const g = el("select", { "aria-label": label }, !now && el("option", { value: "" }, label), ...list.map((s) => el("option", { value: s.href, selected: s.href === now }, s.t)));
    g.addEventListener("change", () => {
      if (g.value) location.assign(g.value);
    });
    return g;
  };
  function table(rows2) {
    const a = rows2[0];
    const timed = !!a?.rider.time;
    let last = a?.rider.time || "";
    const list = rows2.map((r, i) => {
      if (r.rider.time) last = r.rider.time;
      return { ...r, gap: i && last && last !== a?.rider.time ? seconds(last) : 0, shown: i ? last : a?.rider.time || "", pts: Number(r.points.replace(/\D/g, "")) || 0 };
    });
    const top = Math.max(1, ...list.slice(0, 20).map((r) => r.gap));
    const most = Math.max(1, ...list.map((r) => r.pts));
    const own = stars();
    const body2 = el("ol", { class: "v-list" });
    const row = (r) => {
      const width = r.gap ? Math.min(100, r.gap / top * 100) : !timed && r.pts ? r.pts / most * 100 : 0;
      const val = !/^\d/.test(r.pos) ? "" : !timed ? r.points && `${r.points} P.` : r.gap ? "+" + r.shown : r === list[0] ? r.shown : "gleiche Zeit";
      return el("li", { "data-mine": !!own[plainPath(r.rider.href)] }, el("a", { href: r.rider.href }, el("span", { class: "pos num" }, r.pos.replace("DNF", "–")), el("b", {}, `${full(r.rider)} ${flagOf(r.rider.flag)}`, el("small", {}, r.rider.team)), el("span", { class: "val num" }, val), width ? el("span", { class: "gap", "aria-hidden": "true" }, el("i", { style: `--w:${width.toFixed(1)}%` })) : null));
    };
    const fill = (n) => refill(body2, ...list.slice(0, n).map(row));
    fill(10);
    const all = el("button", { type: "button", class: "v-more", click: () => {
      fill(list.length);
      wipe(all);
    } }, `Alle ${list.length} zeigen`);
    return el("div", {}, body2, list.length > 10 ? all : null);
  }
  var TYPES = [["", ""], ["Flach", "M2 25H70"], ["Hügelig, flaches Ziel", "M2 25C12 25 13 14 20 14S30 24 37 23 46 12 53 13 60 25 70 25"], ["Hügelig, Ziel bergauf", "M2 25C12 25 13 16 20 16S30 24 38 23 50 24 70 9"], ["Berge, flaches Ziel", "M2 25C10 25 14 6 22 5S32 24 38 22 46 3 53 4 61 25 70 25"], ["Berge, Ziel oben", "M2 25C10 25 13 9 21 8S31 24 39 22 54 20 70 3"]];
  function glyph(t) {
    const x = TYPES[t];
    return x?.[1] ? svg("svg", { class: "v-glyph", viewBox: "0 0 72 30", role: "img", "aria-label": x[0] }, svg("path", { class: "fill", d: `${x[1]}V30H2Z` }), svg("path", { d: x[1] })) : null;
  }
  function plan(p) {
    return p.plan.length > 1 && section("Alle Etappen", "", el("ol", { class: "v-list v-plan", style: "margin:0" }, ...p.plan.map((x) => {
      const m = /^Stage (\d+\w?)\s*(\(ITT\)|\(TTT\))?\s*[|-]?\s*(.*)$/i.exec(x.name);
      const way = (m?.[3] || x.name).replace(/\s+-\s+/, " nach ").replace(/\s*›\s*/, " nach ");
      return el("li", {}, el("a", { href: x.href }, el("span", { class: "pos num" }, m?.[1] || "P"), el("b", {}, way, el("small", {}, [x.date.replace(/\.?$/, "."), x.km && `${x.km.replace(".", ",")} km`, m?.[2] ? /TTT/.test(m[2]) ? "Teamzeitfahren" : "Zeitfahren" : TYPES[x.type]?.[0] || ""].filter(Boolean).join(", "))), glyph(x.type)));
    })));
  }
  // ───────────── Highlights (Beta): englische Zusammenfassungen von YouTube direkt unter dem Rennen ─────────────
  // Sucht auf YouTube nach Rennen, Jahr und Etappe und lässt nur durch, was wirklich passt: richtiges Jahr, richtige Etappe,
  // Englisch (keine deutschen, niederländischen, französischen … Sender), passende Länge, nach dem Rennen hochgeladen.
  var HL_ALIAS = {
    "ronde-van-vlaanderen": ["tour of flanders", "ronde van vlaanderen"], "milano-sanremo": ["milan san remo", "milano sanremo", "milan sanremo"],
    "liege-bastogne-liege": ["liege bastogne liege"], "il-lombardia": ["il lombardia", "lombardia", "tour of lombardy"], "giro-d-italia": ["giro d italia", "giro"],
    "vuelta-a-espana": ["vuelta a espana", "vuelta"], "la-fleche-wallone": ["fleche wallonne"], "criterium-du-dauphine": ["criterium du dauphine", "dauphine"],
    "tour-auvergne-rhone-alpes": ["dauphine", "auvergne rhone alpes"], "itzulia-basque-country": ["itzulia", "basque country"], "volta-a-catalunya": ["volta a catalunya", "catalunya"],
    "e3-harelbeke": ["e3 saxo classic", "e3"], "omloop-het-nieuwsblad": ["omloop het nieuwsblad", "omloop"], "tour-de-france-femmes": ["tour de france femmes"],
    "world-championship": ["world championships", "world championship", "worlds"], "world-championship-itt": ["world championships", "worlds"], "tirreno-adriatico": ["tirreno adriatico", "tirreno"],
    "paris-nice": ["paris nice"], "strade-bianche": ["strade bianche"], "amstel-gold-race": ["amstel gold race", "amstel"], "gent-wevelgem": ["gent wevelgem", "ghent wevelgem"],
    "tour-de-suisse": ["tour de suisse", "tour of switzerland"], "giro-d-italia-women": ["giro d italia women", "giro women"], "la-vuelta-femenina": ["vuelta femenina"]
  };
  var HL_GOOD = [[/^tnt sports( cycling)?$/i, 6], [/^(x.?o badkamers trofee|golazo group|superprestige|exact cross|uci and flanders classics|uci cyclo-?cross)$/i, 4], [/^(tour de france|giro d.?italia|la vuelta|paris-?roubaix|flanders classics|uae tour)$/i, 5], [/^flobikes$/i, 4], [/^eurosport$/i, 5], [/^gcn racing$/i, 4], [/^(velon|uci|sbs sport|nbc sports|peacock)$/i, 3], [/^lanterne rouge$/i, 1]];
  var HL_FOREIGN = /eurosport\s+\S|sportschau|sporza|\bnos\b|\brai\b|rtve|france ?tv|rtbf|\btv ?2\b|\bdr ?sport|sport1|\bzdf|\bard\b|teledeporte|l.?[eé]quipe|gazzetta|marca|servus|\borf\b|\bsrf\b|\brts\b|\bvtm\b|\bgol\b|\bdazn (es|it|de)|cyclism.?actu|corriere/i;
  var HL_FOREIGN_T = /zusammenfassung|h[öo]e?hepunkte|\betappe\b|\bdeutsch\b|samenvatting|\brit\b|sintesi|\btappa\b|resumen|\betapa\b|r[ée]sum[ée]|[ée]tape|finale der|skr[óo]t|sammendrag|sammanfattning|\bclassement\b|\bvainqueur\b|\bganador\b|\bvincitore\b|\bsieg\b|\bgara\b|\buomini\b|ciclismo|\bconquista\b|\bvittoria\b|\bla sua\b|\bcarrera\b|\bcourse\b|\bhommes\b|\bvictoire\b|\bmagnifique\b|\bherren\b|\bradsport\b|\brennen\b|\bund\b|\bwint\b|\bwinnaar\b|\bkoers\b|\bgerman\b|\bitaliano\b|\bfran[cç]ais\b|\bespa[nñ]ol\b|\bultimi\b|\bmaschile\b|\bfemminile\b|prestazione|sensazional|\btrionf|\bvince\b|\bimpresa\b|\bcorsa\b|spettacol|incredibil|\bdella\b|\bnel\b|\bultimos\b|últimos|incre[íi]ble|\bgana\b|\btriunfo\b|incroyable|\bderniers?\b|arriv[ée]e|\bletzten?\b|\blaatste\b|\bhumilla\b|\btras\b|exhibici[óo]n|\bveldrijden\b|\bveldrit\b|\bvan start\b|\bop\b|\bde\s+onemanshow\b|comment[ée]/i;
  var HL_CX_PLACE = { "gp sven nys": "baal", azencross: "loenhout", koppenbergcross: "oudenaarde", duinencross: "koksijde", "hofstade plage cross": "hofstade", "urban cross": "kortrijk", krawatencross: "lille", scheldecross: "antwerpen", flandriencross: "hamme", jaarmarktcross: "niel", kasteelcross: "zonnebeke", "vlaamse aardbeiencross": "hulst", "grote prijs rouwmoer": "essen", "cyclo cross de la citadelle": "namur", citadelcross: "namur", "zilvermeercross": "mol", "waaslandcross": "sint niklaas", "polderscross": "kruibeke", "noordzeecross": "middelkerke", "sylvestercross": "soudal", "cross van diegem": "diegem", "nacht van woerden": "woerden", "brussels universities cyclocross": "brussel" };
  var HL_SERIES = / (x2o|x 2 o|badkamers|trofee|trophy|telenet|superprestige|exact|cross|cyclocross|cyclo|veldrit|uci|world|cup|worldcup|wereldbeker|c1|c2|cdm|gp|grand|prix|grote|prijs|we|me|men|women|elite) /g;
  var hlCx = (slug) => /cross|cyclo|x2o|x²o|superprestige|veldrit|wereldbeker/.test(slug);
  // Woran man genau dieses Rennen im Titel erkennt: bei Querfeldein der Eigenname (ohne Serie) und der Ort
  function hlNames(race) {
    const base = hlBase(race.slug), all = [...HL_ALIAS[race.slug] || [], ...HL_ALIAS[base] || []];
    const full = hlFlat(base).trim();
    if (!race.cx) return [...all, hlFlat(race.slug).trim(), full];
    const own = ` ${full} `.replace(HL_SERIES, " ").replace(HL_SERIES, " ").trim().replace(/\s+/g, " ");
    const out = [...all];
    if (own.length >= 4) out.push(own);
    for (const [k, v] of Object.entries(HL_CX_PLACE)) if (` ${full} `.includes(` ${k} `)) out.push(k, v);
    return [...new Set(out)];
  }
  var hlFlat = (s) => ` ${String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
  var hlBase = (slug) => slug.replace(/-(we|me|donne|women|femmes|feminas?|femenina)$/, "");
  var hlSecs = (t) => String(t || "").split(":").reduce((a, x) => a * 60 + Number(x), 0) || 0;
  function hlAge(t) {
    const m = /(\d+)\s*(seconds?|secs?|s|minutes?|mins?|m(?!o)|hours?|hrs?|h|days?|d|weeks?|wks?|w|months?|mo|years?|yrs?|y)\b/i.exec(String(t || ""));
    if (!m) return null;
    const u = m[2].toLowerCase(), n = Number(m[1]);
    const unit = /^mo/.test(u) ? 30 : /^y/.test(u) ? 365 : /^w/.test(u) ? 7 : /^d/.test(u) ? 1 : /^h/.test(u) ? 1 / 24 : 0;
    return { min: n * unit, max: (n + 1) * Math.max(unit, 1 / 24) };
  }
  var hlText = (t) => (t?.runs || []).map((r) => r.text).join("") || t?.simpleText || "";
  var hlViews = (t) => {
    const m = /([\d.,]+)\s*([KMB])?/i.exec(String(t || "").replace(/,(?=\d{3})/g, ""));
    return m ? Number(m[1].replace(",", ".")) * ({ k: 1e3, m: 1e6, b: 1e9 }[String(m[2] || "").toLowerCase()] || 1) : 0;
  };
  // Nimmt die Antwort der Suchschnittstelle (JSON) oder eine Suchseite, am Computer wie am Handy (dort als Zeichenkette verpackt)
  function hlParse(data) {
    let root = typeof data === "object" ? data : null;
    if (!root) {
      const text = String(data || "");
      if (/^\s*\{/.test(text)) root = JSON.parse(text);
      else {
        const obj = /ytInitialData"?\]?\s*=\s*(\{.+?\});\s*(?:var |window|<\/script>)/s.exec(text);
        const str = obj ? null : /ytInitialData\s*=\s*'((?:[^'\\]|\\.)*)'/s.exec(text);
        if (obj) root = JSON.parse(obj[1]);
        else if (str) root = JSON.parse(str[1].replace(/\\x([0-9a-fA-F]{2})|\\u([0-9a-fA-F]{4})|\\(.)/g, (m, x, u, c) => x ? String.fromCharCode(parseInt(x, 16)) : u ? String.fromCharCode(parseInt(u, 16)) : c));
        else throw new Error("keine Liste");
      }
    }
    const out = [];
    const walk = (o) => {
      if (!o || typeof o !== "object" || out.length > 40) return;
      const v = o.videoRenderer || o.videoWithContextRenderer;
      if (v) {
        const title = hlText(v.title) || hlText(v.headline);
        const len = hlText(v.lengthText);
        if (v.videoId && title && len) out.push({ id: v.videoId, title, channel: hlText(v.ownerText) || hlText(v.shortBylineText) || hlText(v.longBylineText), len: hlSecs(len), age: hlAge(hlText(v.publishedTimeText)), views: hlViews(hlText(v.viewCountText) || hlText(v.shortViewCountText)) });
        return;
      }
      for (const k in o) walk(o[k]);
    };
    walk(root);
    return out;
  }
  function hlPick(list, race) {
    const names = hlNames(race).map((n) => ` ${n} `);
    const since = race.date ? (race.now - race.date) / 864e5 : null;
    const picked = [];
    for (const v of list) {
      const t = hlFlat(v.title), raw = v.title.toLowerCase();
      if (!names.some((n) => t.includes(n))) continue;
      if (v.len < 90 || v.len > 45 * 60) continue;
      if (HL_FOREIGN.test(v.channel) || HL_FOREIGN_T.test(raw)) continue;
      if (/ (interview|interviews|preview|predictions?|reaction|route|podcast|press conference|presentation|shorts|live stream|full race|full stage|analysis) /.test(t)) continue;
      const years = (t.match(/ 20\d\d(?= )/g) || []).map(Number);
      if (years.some((y) => y !== race.year && !(race.cx && y === race.year - 1))) continue; // Querfeldein: Saison 2026/27 heißt oft „2026“
      const stages = [...t.matchAll(/ (?:stage|s) ?(\d{1,2})(?= )/g)].map((x) => Number(x[1]));
      const pro = / prologue /.test(t);
      if (race.stage === "prologue" ? !pro || stages.length : race.stage ? pro || !stages.includes(race.stage) || stages.some((x) => x !== race.stage) : pro || stages.length) continue;
      const her = / (women|womens|woman|femmes|femenina|donne|ladies|we) /.test(t);
      if (her !== !!race.women) continue;
      if (since !== null && v.age) {
        if (v.age.min > since + 1.5) continue; // älter als das Rennen
        if (!years.length && v.age.max < since - 21) continue; // viel später hochgeladen, ohne Jahr im Titel: eher etwas anderes
      }
      const trust = HL_GOOD.find(([re]) => re.test(v.channel.trim()))?.[1] || 0;
      const hl = /highlight|recap|final km|final kms|last km|final kilomet|last kilomet|summary|best moments|race in \d+ minutes/.test(raw);
      if (!hl && trust < 5) continue;
      if (!trust && (!years.length || v.len > 20 * 60)) continue; // unbekannter Kanal ohne Jahr im Titel: zu unsicher
      picked.push({ ...v, trust, score: trust * 2 + (hl ? 2 : 0) + (/extended/.test(raw) ? 1 : 0) + (years.length ? 1 : 0) + Math.log10(v.views + 10) * 0.4 });
    }
    picked.sort((a, b) => b.score - a.score);
    // erst bekannte englische Sender, jeder einmal; unbekannte Kanäle nur, wenn sonst zu wenig da ist
    const known = picked.filter((v) => v.trust), out = [];
    for (const v of known) if (out.length < 3 && !out.some((x) => x.channel === v.channel)) out.push(v);
    for (const v of known) if (out.length < 3 && !out.includes(v)) out.push(v);
    for (const v of picked) if (out.length < 2 && !out.includes(v)) out.push(v);
    return out;
  }
  function hlRace(p, path = location.pathname) {
    // Straße: /race/tour-de-france/2025/stage-21 · Querfeldein: /race/x2o-badkamers-trofee-gp-sven-nys-2027[-9][/result]
    let m = /^\/race\/([^/]+)\/(\d{4})(?:\/([^/?#]+))?/.exec(path);
    if (!m) {
      const c = /^\/race\/(.+?)-(20\d\d)(?:-[^/]*)?(?:\/([^/?#]+))?\/?$/.exec(path);
      if (c) m = [c[0], c[1], c[2], c[3] && /^(result|results)$/.test(c[3]) ? "" : c[3]];
    }
    if (!m || !p.rows.length) return null;
    const part2 = m[3] || "";
    const st = /^stage-(\d{1,2})\b/.exec(part2);
    if (!st && part2 && !/^(prologue|result)$/.test(part2)) return null; // Gesamtwertung, Startliste …
    if (!st && part2 !== "prologue" && p.plan.length) return null; // Übersicht einer Rundfahrt
    const slug = m[1].toLowerCase();
    const date = p.date || p.start;
    const champ = p.rows[0]?.rider;
    return { winner: champ ? hlFlat(full(champ)).trim() : "", slug, cx: hlCx(slug) || /^(C[12]|CDM|CC|CN)$/i.test(p.cls || ""), year: Number(m[2]), stage: st ? Number(st[1]) : part2 === "prologue" ? "prologue" : 0, women: !!p.women || /-we$|femmes|women|femenina/.test(slug), date: date ? date.getTime() : 0, now: Date.now(), key: path };
  }
  var hlQueries = (r) => {
    const who = r.winner ? `${r.winner} ${(HL_ALIAS[r.slug]?.[0] || hlNames(r)[0] || "").trim()} ${r.year}${r.stage === "prologue" ? " prologue" : r.stage ? ` stage ${r.stage}` : ""} highlights` : "";
    if (!r.cx) return [...new Set([hlQuery(r), who].filter(Boolean))];
    const n = hlNames(r), place = n.find((x) => Object.values(HL_CX_PLACE).includes(x));
    const own = n.find((x) => !Object.values(HL_CX_PLACE).includes(x)) || hlBase(r.slug).replace(/-/g, " ");
    return [...new Set([`${own} ${r.women ? "women " : ""}${r.year} highlights`, who, place ? `${place} cyclocross ${r.women ? "women " : ""}highlights ${r.year}` : "", hlQuery(r)].filter(Boolean))];
  };
  var hlQuery = (r) => [HL_ALIAS[r.slug]?.[0] || HL_ALIAS[hlBase(r.slug)]?.[0] || hlBase(r.slug).replace(/-/g, " "), r.women && !/femmes|femenina|women/.test(r.slug) ? "women" : "", String(r.year), r.stage === "prologue" ? "prologue" : r.stage ? `stage ${r.stage}` : "", "highlights"].filter(Boolean).join(" ");
  var HL_DESK = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
  function hlAsk(o) {
    return new Promise((ok, no) => {
      if (typeof GM_xmlhttpRequest !== "function") {
        no(new Error("ohne"));
        return;
      }
      const bad = () => no(new Error("netz"));
      GM_xmlhttpRequest({ timeout: 15e3, ...o, onerror: bad, ontimeout: bad, onload: (r) => {
        try {
          if (r.status && r.status >= 400) throw new Error(`status ${r.status}`);
          const list = hlParse(r.responseText || "");
          if (!list.length) throw new Error("leer");
          ok(list);
        } catch (e) {
          no(e);
        }
      } });
    });
  }
  // Erst YouTubes eigene Suchschnittstelle (liefert reine Daten, egal auf welchem Gerät, ohne Zustimmungsseite),
  // sonst die Suchseite in der Computer-Fassung. Beides ohne eigene Cookies, damit nichts im eigenen YouTube-Verlauf landet.
  function hlFetch(q) {
    const api = () => hlAsk({ method: "POST", url: "https://www.youtube.com/youtubei/v1/search?prettyPrint=false", anonymous: true, headers: { "Content-Type": "application/json" }, data: JSON.stringify({ context: { client: { clientName: "WEB", clientVersion: "2.20250101.00.00", hl: "en", gl: "GB" } }, query: q }) });
    const page = (anon) => hlAsk({ method: "GET", url: `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=en&gl=GB&persist_hl=1&persist_gl=1`, anonymous: anon, cookie: "SOCS=CAI; PREF=hl=en&gl=GB", headers: { "Accept-Language": "en-GB,en;q=0.9", "User-Agent": HL_DESK } });
    return api().catch(() => page(true)).catch(() => page(false));
  }
  async function hlGet(race) {
    const all = load("hl", {});
    const had = all[race.key];
    const fresh = race.now - race.date < 3 * 864e5;
    // frisch gefahren: öfter nachsehen, bis die großen englischen Sender ihre Videos hochgeladen haben
    if (had && race.now - had.at < (had.list.length && (had.sure || !fresh) ? fresh ? 3 * 36e5 : 14 * 864e5 : fresh ? 20 * 6e4 : 6 * 36e5)) return had.list;
    // ohne eigene Cookies, damit die Suche nicht im eigenen YouTube-Verlauf landet; klappt das nicht, einmal normal
    const found = [];
    let ok = 0;
    for (const q of hlQueries(race)) {
      const got = await hlFetch(q).catch(() => null);
      if (!got) continue;
      ok++;
      for (const v of got) if (!found.some((x) => x.id === v.id)) found.push(v);
      if (hlPick(found, race).filter((v) => v.trust).length >= 2) break;
    }
    if (!ok) throw new Error("netz");
    const picks = hlPick(found, race);
    const list = picks.map(({ id, title, channel, len, age, trust }) => ({ id, title, channel, len, age, trust }));
    const sure = picks.some((v) => v.trust);
    const keep = Object.entries({ ...all, [race.key]: { at: race.now, list, sure } }).sort((a, b) => b[1].at - a[1].at).slice(0, 40);
    save("hl", Object.fromEntries(keep));
    return list;
  }
  var hlClock = (s) => s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  var hlWhen = (a) => {
    if (!a) return "";
    const n = (d, one, many) => `vor ${Math.max(1, Math.round(a.min / d))} ${Math.round(a.min / d) > 1 ? many : one}`;
    return a.max <= 1 ? "heute" : a.min < 2 ? "gestern" : a.min < 7 ? n(1, "Tag", "Tagen") : a.min < 30 ? n(7, "Woche", "Wochen") : a.min < 365 ? n(30, "Monat", "Monaten") : n(365, "Jahr", "Jahren");
  };
  // Der Sendername steht schon darunter: im Titel nicht noch einmal
  var hlTitle = (v) => v.title.split(/\s+\|\s+/).filter((x, i, all) => all.length < 2 || x.trim().toLowerCase() !== v.channel.trim().toLowerCase()).join(" | ");
  function highlights(p) {
    const race = hlRace(p);
    if (!race) return null;
    const search = `https://m.youtube.com/results?search_query=${encodeURIComponent(hlQueries(race)[0])}`;
    const list = el("div", { class: "v-hl-list", "aria-live": "polite" }, el("p", { class: "v-hl-note" }, "Ich suche passende Videos …"));
    const box = el("section", { class: "v-sec v-hl" }, el("header", {}, el("h2", { class: "d" }, "Highlights"), el("span", { class: "v-beta" }, "Beta")), list);
    const play = (card, v) => {
      const frame = el("iframe", { src: `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&playsinline=1&rel=0&hl=en&cc_lang_pref=en&persist_hl=1`, title: v.title, allow: "autoplay; encrypted-media; picture-in-picture; fullscreen", allowfullscreen: true, referrerpolicy: "strict-origin-when-cross-origin" });
      swap(card, el("div", { class: "v-hl-open" }, el("div", { class: "v-hl-frame" }, frame), el("p", {}, el("b", {}, hlTitle(v)), el("small", {}, `${v.channel}, ${hlClock(v.len)}`)), el("a", { class: "v-hl-yt", href: `https://m.youtube.com/watch?v=${v.id}` }, "Auf YouTube öffnen ↗")));
    };
    const card = (v) => {
      const pic = el("img", { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: "", loading: "lazy" });
      pic.addEventListener("error", () => pic.remove());
      const b = el("button", { type: "button", class: "v-hl-card", "aria-label": `${v.title} abspielen` }, el("span", { class: "v-hl-pic" }, pic, el("span", { class: "v-hl-len num" }, hlClock(v.len)), el("span", { class: "v-hl-go", "aria-hidden": "true" })), el("span", { class: "v-hl-txt" }, el("b", {}, hlTitle(v)), el("small", {}, [v.channel, hlWhen(v.age)].filter(Boolean).join(" · ")), v.trust === 0 && el("small", { class: "v-hl-warn" }, "Kanal unbekannt, Sprache nicht sicher")));
      b.addEventListener("click", () => play(b, v));
      return b;
    };
    const none = (t) => refill(list, el("p", { class: "v-hl-note" }, t), el("a", { class: "v-hl-yt", href: search }, "Selbst auf YouTube suchen ↗"));
    hlGet(race).then((got) => {
      if (got.length) refill(list, ...got.map(card));
      else none(race.now - race.date < 2 * 864e5 ? race.cx ? "Noch keine englischen Highlights. Bei Querfeldein-Rennen kommen sie meist erst am Abend oder am nächsten Tag, ich schaue dann wieder nach." : "Noch keine englischen Highlights. Meist sind sie ein bis zwei Stunden nach dem Ziel da." : "Dazu habe ich keine englischen Highlights gefunden, bei denen ich mir sicher bin.");
    }).catch(() => none("YouTube ist gerade nicht erreichbar."));
    return box;
  }
  function racePage(p) {
    const story = RACES.find((r) => r[0].test(p.name))?.[1] || "";
    const later1 = p.start && p.end && daysTo(p.end) >= 0;
    const ev = later1 ? { title: p.name + (p.sub ? `, ${p.sub.split(",")[0]}` : ""), start: p.start, end: p.end, href: location.pathname, say: story } : null;
    const add = ev && !p.rows.length ? el("button", { type: "button", class: "v-more v-gold", click: () => addSheet(ev) }, calIcon(), "In meinen Kalender") : null;
    let hero;
    if (p.rows.length) {
      hero = winner({ race: p.name, cls: p.cls, sub: p.sub, href: location.pathname, live: "", img: "", ago: "", podium: p.rows.slice(0, 3).map((r) => r.rider) });
      hero.querySelectorAll(".v-more").forEach((x) => wipe(x));
    } else {
      const n = p.start ? daysTo(p.start) : 0;
      hero = el("article", { class: "v-win v-soon" }, el(
        "div",
        { class: "in" },
        el("p", { class: "meta" }, [p.women ? "Frauen" : "", p.cls && classOf(p.cls).short].filter(Boolean).join(", ")),
        el("h1", { class: "d" }, p.name),
        p.start && el("p", { class: "meta" }, `${span(p.start, p.end || p.start)} ${p.start.getFullYear()}`),
        p.off ? el("p", { class: "v-off" }, "Abgesagt") : p.start && later1 ? el("p", { class: "v-count" }, el("span", { class: "d num" }, n <= 0 ? p.start.getTime() === p.end.getTime() ? "Heute" : "Läuft" : String(n)), n > 0 && el("span", {}, n === 1 ? "Tag noch" : "Tage noch")) : null,
        add
      ));
    }
    const hold = el("div", {});
    const tabs = el("div", { class: "v-chips", role: "group", "aria-label": "Wertung wählen" });
    const show = (i) => {
      refill(hold, table(p.groups[i].rows));
      [...tabs.children].forEach((b, k) => {
        if (b.tagName === "BUTTON") b.setAttribute("aria-pressed", String(k === i));
      });
    };
    p.groups.forEach((g, i) => put(tabs, g.rows.length ? el("button", { type: "button", click: () => show(i) }, g.name) : el("a", { href: g.href }, g.name)));
    const first = p.groups.findIndex((g) => g.rows.length);
    if (p.groups.length > 1 && first >= 0) show(first);
    else if (p.rows.length) refill(hold, table(p.rows));
    const prof = p.profile ? el("img", { class: "v-prof", src: p.profile, alt: "Höhenprofil der Strecke" }) : null;
    prof?.addEventListener("error", () => wipe(prof.closest("section")));
    const timed = !!p.rows[0]?.rider.time;
    return [
      el("div", { style: "padding:0 12px" }, hero),
      p.rows.length ? part("Highlights", () => highlights(p)) : null,
      chips("Mehr zum Rennen", readNav(document)),
      story && el("p", { class: "v-story" }, story),
      p.facts.length ? el("div", { class: "v-facts" }, ...p.facts.map(([l, v]) => el("div", {}, el("b", { class: "num" }, v), el("span", {}, l)))) : null,
      p.facts.some((f) => f[0] === "Schwere") ? el("p", { class: "v-say", style: "padding:14px 20px 0;margin:0!important" }, "Schwere: Je höher die Zahl, desto härter die Berge.") : null,
      prof ? section("Die Strecke", "", prof) : null,
      p.rows.length ? section("Ergebnis", p.groups.length > 1 && !p.groups.every((g) => !g.rows.length || g.rows[0].rider.time) ? "Der Balken zeigt den Rückstand, bei Punktewertungen die Punkte." : timed ? "Der Balken zeigt, wie weit jemand hinter dem Sieg lag." : "", p.groups.length > 1 ? tabs : null, hold) : null,
      plan(p),
      p.stages.length > 1 || p.years.length > 1 ? section("Blättern", "", p.stages.length > 1 && !p.plan.length ? choose("Zu einer anderen Etappe", p.stages) : null, p.years.length > 1 ? choose("Zu einem anderen Jahr", p.years) : null) : null
    ];
  }
  var LABEL = { year: "Jahr", season: "Saison", "uci tour": "Liga", circuit: "Liga", classification: "Klasse", class: "Klasse", nation: "Land", category: "Kategorie", date: "Stand", age: "Alter", page: "Plätze", team: "Team", month: "Monat" };
  var fields = (f, only) => {
    const list = f.picks.filter((p) => p.options.length > 1 && p.options.some((o) => /[\p{L}\d]/u.test(o.t)) && (!only || only.test(p.label) || only.test(p.name)));
    return list.length > 0 && el("div", { class: "v-fields" }, ...list.map((p) => {
      const s = el("select", {}, ...p.options.map((o) => el("option", { value: o.v, selected: o.v === p.now }, o.t.replace(/^-+$/, "Alle"))));
      s.addEventListener("change", () => location.assign(f.go(p.name, s.value)));
      return el("label", {}, el("span", {}, LABEL[p.label.toLowerCase()] || LABEL[p.name.toLowerCase()] || p.label), s);
    }));
  };
  var eventOf = (x) => ({ title: x.name + (x.women ? " (Frauen)" : ""), start: x.start, end: x.end, href: x.href, say: RACES.find((r) => r[0].test(x.name))?.[1] || "" });
  function calendarPage(c) {
    const own = stars();
    const open = c.races.filter((x) => daysTo(x.end) >= 0 && !x.off);
    const now = open[0];
    const keep = (x) => el("div", { class: "v-keep" }, el("span", {}, "Merken"), star(x.href, x.name));
    const row = (x) => {
      const n2 = daysTo(x.start);
      const live = n2 <= 0 && daysTo(x.end) >= 0;
      const many = x.start.getTime() !== x.end.getTime();
      return el(
        "li",
        { class: x.off ? "off" : void 0, "data-mine": !!own[plainPath(x.href)] },
        el("div", { class: "v-date", "aria-hidden": "true" }, el("b", { class: "num" }, String(x.start.getDate())), el("span", {}, many ? `bis ${x.end.getDate()}.${x.end.getMonth() !== x.start.getMonth() ? x.end.getMonth() + 1 + "." : ""}` : x.start.toLocaleDateString("de-DE", { weekday: "short" }).replace(".", ""))),
        el("a", { href: x.href, "aria-label": `${x.name}, ${span(x.start, x.end)}` }, el("b", {}, x.name), el("small", {}, [flagOf(x.flag), x.off ? "Abgesagt" : live ? many ? "Läuft gerade" : "Heute" : x.winner ? `Sieg: ${full(x.winner)}` : [land(x.flag), x.women ? "Frauen" : "", x.cls && !/UWT|WWT/.test(x.cls) ? classOf(x.cls).short : ""].filter(Boolean).join(", ")].join(" ").trim())),
        daysTo(x.end) >= 0 && !x.off ? plus(eventOf(x), () => keep(x)) : null
      );
    };
    const months = /* @__PURE__ */ new Map();
    for (const x of c.races) {
      const k = `${x.start.getFullYear()}-${two(x.start.getMonth() + 1)}`;
      months.set(k, [...months.get(k) || [], x]);
    }
    const days = (list) => list.reduce((a, x) => a + Math.round((x.end.getTime() - x.start.getTime()) / DAY) + 1, 0);
    const busy = Math.max(1, ...[...months.values()].map(days));
    const bars = el("div", { class: "v-year", role: "group", "aria-label": "Zu einem Monat springen" }, ...[...months].map(([k, list]) => {
      const d = list[0].start;
      return el("button", { type: "button", "aria-label": `${d.toLocaleDateString("de-DE", { month: "long" })}, ${list.length} Rennen`, "data-now": !!now && list.includes(now), click: () => {
        const t = document.getElementById("m" + k);
        t?.closest("details")?.setAttribute("open", "");
        t?.scrollIntoView({ behavior: "smooth" });
      } }, el("i", { style: `--h:${Math.max(6, days(list) / busy * 100).toFixed(0)}%` }), el("span", {}, d.toLocaleDateString("de-DE", { month: "narrow" })));
    }));
    const block = ([k, list]) => el("section", { class: "v-month", id: "m" + k }, el("h2", { class: "d" }, list[0].start.toLocaleDateString("de-DE", { month: "long" })), el("ul", { class: "v-cal" }, ...list.map(row)));
    const past = open.length ? [...months].filter(([, l]) => l.every((x) => daysTo(x.end) < 0)) : [];
    const rest = [...months].filter(([k]) => !past.some(([p]) => p === k));
    const n = now ? daysTo(now.start) : 0;
    const story = now ? eventOf(now).say : "";
    return [
      el("div", { class: "v-title" }, el("h1", { class: "d" }, `Kalender ${c.year}`)),
      chips("Art der Rennen", readNav(document)),
      now ? el("div", { style: "padding:0 12px" }, el("article", { class: "v-win v-soon" }, el(
        "div",
        { class: "in" },
        el("p", { class: "meta" }, n > 0 ? "Als Nächstes" : now.start.getTime() === now.end.getTime() ? "Heute" : "Läuft gerade"),
        el("a", { class: "d big", href: now.href }, now.name),
        el("p", { class: "meta" }, `${flagOf(now.flag)} ${span(now.start, now.end)}`.trim()),
        story && el("p", { class: "say" }, story),
        n > 0 && el("p", { class: "v-count" }, el("span", { class: "d num" }, String(n)), el("span", {}, n === 1 ? "Tag noch" : "Tage noch")),
        el("button", { type: "button", class: "v-more v-gold", click: () => addSheet(eventOf(now), keep(now)) }, calIcon(), "In meinen Kalender")
      ))) : null,
      months.size > 2 ? section("Das Jahr auf einen Blick", "Je höher der Balken, desto mehr Renntage. Tippe auf einen Monat.", bars) : null,
      el("div", { style: "padding:0 20px" }, fields(c)),
      past.length ? el("details", { class: "v-past" }, el("summary", {}, "Schon gefahren"), ...past.map(block)) : null,
      ...rest.map(block)
    ];
  }
  function startPage(s) {
    const own = stars();
    const mine = s.squads.flatMap((q) => q.riders.filter((r) => own[plainPath(r.r.href)]));
    return [
      el("div", { class: "v-title" }, el("p", {}, "Startliste"), el("h1", { class: "d" }, s.name), el("p", {}, `${s.squads.length} Teams, ${s.squads.reduce((a, q) => a + q.riders.length, 0)} am Start`)),
      chips("Mehr zum Rennen", readNav(document)),
      mine.length ? section("Deine Fahrer sind dabei", "", el("p", { class: "v-story", style: "padding:0!important" }, mine.map((r) => full(r.r)).join(", "))) : null,
      el("div", { class: "v-squads" }, ...s.squads.map((q) => {
        const img = q.shirt ? el("img", { src: q.shirt, alt: "", loading: "lazy" }) : null;
        img?.addEventListener("error", () => wipe(img));
        return el("article", { class: "v-squad" }, el("a", { class: "top", href: q.href }, el("b", {}, q.team), img), el("ul", {}, ...q.riders.map((r) => el("li", { class: r.out ? "off" : void 0, "data-mine": !!own[plainPath(r.r.href)] }, el("a", { href: r.r.href }, el("span", { class: "num" }, r.bib), el("span", {}, `${full(r.r)} ${flagOf(r.r.flag)}`))))));
      }))
    ];
  }
  function rankPage(p) {
    const people = p.rows.filter((r) => r.href.startsWith("/rider/")).map((r) => ({ ...r.name, value: r.value }));
    const top = p.rows[0].value || 1;
    const body2 = el("ol", { class: "v-list", style: "margin:0" });
    const fill = (n) => refill(body2, ...p.rows.slice(0, n).map((r) => el("li", {}, el("a", { href: r.href }, el("span", { class: "pos num" }, r.pos), el("b", {}, `${full(r.name)} ${flagOf(r.flag)}`.trim(), el("small", {}, [r.sub, r.move ? `${r.move > 0 ? "▲" : "▼"} ${Math.abs(r.move)}` : ""].filter(Boolean).join("  "))), el("span", { class: "val num" }, num(r.value)), el("span", { class: "gap", "aria-hidden": "true" }, el("i", { style: `--w:${(r.value / top * 100).toFixed(1)}%` }))))));
    fill(25);
    const all = el("button", { type: "button", class: "v-more", click: () => {
      fill(p.rows.length);
      wipe(all);
    } }, `Alle ${p.rows.length} zeigen`);
    return [
      el("div", { class: "v-title" }, el("h1", { class: "d" }, "Rangliste")),
      chips("Rangliste wählen", readNav(document)),
      people.length >= 10 ? el("section", { class: "v-sec", style: "margin-top:26px" }, el("p", { class: "v-say" }, "Die zehn Besten als Berg. Zieh mit dem Finger darüber."), mountain(people.slice(0, 10))) : null,
      el("div", { style: "padding:0 20px" }, p.form && fields(p.form, /^(nation|date|offset)$/i)),
      section("Alle Plätze", "Der Pfeil zeigt, wer Plätze gewonnen oder verloren hat.", body2, p.rows.length > 25 ? all : null)
    ];
  }
  function searchPage(hits) {
    const term = new URLSearchParams(location.search).get("term") || "";
    const group = (k, t) => {
      const l = hits.filter((h) => h.kind === k).slice(0, 25);
      return l.length ? section(t, "", el("ul", { class: "v-list", style: "margin:0" }, ...l.map((h) => el("li", {}, el("a", { href: h.href }, el("span", {}, flagOf(h.flag) || (k === "rider" ? "👤" : k === "race" ? "🏁" : "👕")), el("b", {}, h.t), el("span", { class: "val" }, "›")))))) : null;
    };
    return [el("div", { class: "v-title" }, el("p", {}, "Suche"), el("h1", { class: "d" }, term ? `„${term}“` : "Wen suchst du?")), hits.length ? null : el("p", { class: "v-story" }, term ? "Dazu gibt es nichts. Versuch es nur mit dem Nachnamen." : "Gib oben einen Namen, ein Team oder ein Rennen ein."), group("rider", "Fahrerinnen und Fahrer"), group("race", "Rennen"), group("team", "Teams")];
  }
  function anyPage(list) {
    const cell = (c) => {
      const body2 = [`${flagOf(c.flag)} ${c.t}`.trim(), c.sub && el("small", {}, c.sub)];
      return c.href ? [el("a", { href: c.href }, ...body2)] : body2;
    };
    const show = (b) => {
      if (b.k === "title") return el("h2", { class: "d" }, b.t);
      if (b.k === "text") return el("p", {}, b.t);
      const rows2 = b.rows.length;
      const hold = el("div", {});
      const draw = (n) => {
        if (b.k === "list") refill(hold, el("ul", { class: "v-list", style: "margin:0" }, ...b.rows.slice(0, n).map((x) => el("li", {}, el(x.a.href ? "a" : "div", { class: "v-pair", href: x.a.href || void 0 }, el("b", {}, `${flagOf(x.a.flag)} ${x.a.t}`.trim(), x.a.sub && el("small", {}, x.a.sub)), el("span", { class: "val num" }, x.val))))));
        else refill(hold, el("div", { class: "v-scroll", tabindex: 0, role: "region", "aria-label": "Tabelle" }, el("table", { class: "v-table" }, b.head.length ? el("thead", {}, el("tr", {}, ...b.head.map((h) => el("th", {}, h)))) : null, el("tbody", {}, ...b.rows.slice(0, n).map((x) => el("tr", {}, ...x.map((c) => el("td", { class: /^[\d.,:+%-]+$/.test(c.t) ? "num" : void 0 }, ...cell(c)))))))));
        if (n < rows2) put(hold, el("button", { type: "button", class: "v-more", click: () => draw(rows2) }, `Alle ${rows2} zeigen`));
      };
      draw(rows2 > 30 ? 25 : rows2);
      return hold;
    };
    return [el("div", { class: "v-title" }, el("h1", { class: "d" }, german(pageTitle(document)))), chips("Mehr dazu", readNav(document)), el("div", { class: "v-any" }, ...list.map((b) => part("Abschnitt", () => show(b))))];
  }
  var SKIP = "vl.original";
  var held = 0;
  var picked = 0;
  function where() {
    if (document.querySelector('.vl-sheet[aria-label="Kurz erklärt"]')) return 3;
    const p = location.pathname;
    if (!isHome()) return /^\/(race|races|calendar|cyclocross|live)/.test(p) || document.querySelector(".v-cal") ? 1 : /^\/(rider|ranking|statistics|team|nation)/.test(p) ? 2 : -1;
    if (Date.now() < held) return picked;
    const line = window.innerHeight * 0.45;
    const over = (id) => {
      const t = document.getElementById(id);
      return !!t && t.getBoundingClientRect().top < line;
    };
    return over("v-rank") ? 2 : over("v-cal") ? 1 : 0;
  }
  function mark() {
    const b = document.querySelector(".vl-bar");
    if (!b) return;
    const i = b.dataset.sub ? -1 : where();
    const items = Array.from(b.querySelectorAll("a,button"));
    items.forEach((x, k) => {
      if (k === i) x.setAttribute("aria-current", k === 3 ? "true" : "page");
      else x.removeAttribute("aria-current");
    });
    const pill = b.querySelector("i");
    const at = items[i];
    if (pill) {
      pill.style.opacity = at ? "1" : "0";
      if (at) {
        pill.style.width = `${at.offsetWidth}px`;
        pill.style.transform = `translateX(${at.offsetLeft}px)`;
      }
    }
  }
  var ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      mark();
    });
  }, { passive: true });
  window.addEventListener("resize", () => mark());
  function bar() {
    const jump = (i, id) => ((e) => {
      const t = id ? document.getElementById(id) : null;
      if (!isHome() || id && !t) return;
      e.preventDefault();
      picked = i;
      held = Date.now() + 1100;
      mark();
      setTimeout(mark, 1200);
      if (t) t.scrollIntoView({ behavior: "smooth" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    });
    if (!isHome()) {
      // Unterseite: zurück, wo du herkamst, oder zur Startseite
      const back = (e) => {
        e.preventDefault();
        let ours = false;
        try { ours = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch { /* egal */ }
        if (ours && history.length > 1) history.back();
        else location.href = "/";
      };
      return el("nav", { class: "vl-bar", "data-sub": "1", "aria-label": "Navigation" }, el("i", { "aria-hidden": "true" }), el("a", { href: "/", click: back }, "‹ Zurück"), el("a", { href: "/" }, "Start"), el("button", { type: "button", click: glossary }, "Hilfe"));
    }
    return el("nav", { class: "vl-bar", "aria-label": "Hauptmenü" }, el("i", { "aria-hidden": "true" }), el("a", { href: "/", click: jump(0, "") }, "Heute"), el("a", { href: "/#v-cal", click: jump(1, "v-cal") }, "Rennen"), el("a", { href: "/#v-rank", click: jump(2, "v-rank") }, "Beste"), el("button", { type: "button", click: glossary }, "Hilfe"));
  }
  var original = () => el("button", { type: "button", click: () => {
    sessionStorage.setItem(SKIP, location.pathname);
    location.reload();
  } }, "Originalseite zeigen");
  function topBar() {
    const input = el("input", { type: "search", name: "term", placeholder: "Suchen", "aria-label": "Fahrer, Team oder Rennen suchen", autocomplete: "off", autocorrect: "off", autocapitalize: "none", spellcheck: "false", enterkeyhint: "search", value: /search/.test(location.pathname) ? new URLSearchParams(location.search).get("term") || "" : "" });
    input.addEventListener("blur", () => {
      setTimeout(() => window.scrollTo(0, window.scrollY), 60);
    });
    return el("div", { class: "v-top" }, el("a", { class: "d", href: "/" }, "Radsport"), el("form", { class: "v-search", action: "/search.php", method: "get", role: "search" }, input));
  }
  function frame(kids) {
    return el(
      "main",
      { id: "vl" },
      topBar(),
      ...kids,
      el("div", { class: "v-foot" }, el("p", {}, `Alle Daten: ProCyclingStats. Die Ansicht ist dein eigenes Skript, Version ${VERSION}.`), freshButton(), original())
    );
  }
  var root = () => document.documentElement;
  var sheets = 0;
  function style(css) {
    const mark2 = `--vl-ok-${++sheets}`;
    const text = `${css}
:root{${mark2}:1}`;
    const ok = () => getComputedStyle(root()).getPropertyValue(mark2).trim() === "1";
    put(root(), el("style", {}, text));
    if (ok()) return;
    try {
      const s = new CSSStyleSheet();
      s.replaceSync(text);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, s];
    } catch {
    }
    if (!ok() && typeof GM_addStyle === "function") GM_addStyle(text);
  }
  function reveal(state) {
    if (state) root().dataset.vl = state;
    else delete root().dataset.vl;
  }
  var size = (h) => h.today.length + h.yesterday.length + h.men.length + h.women.length + h.wt.length + h.next.length + h.latest.length + h.popular.length;
  var isHome = () => /^\/(index(\.php)?|home(\.php)?)?\/?$/.test(location.pathname);
  var shownOnce = false;
  function motion(main) {
    if (shownOnce || !("IntersectionObserver" in window)) {
      main.classList.add("still");
      return;
    }
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) {
        e.target.classList.add("seen");
        io.unobserve(e.target);
      }
    }, { threshold: 0.35 });
    main.querySelectorAll(".v-line,.v-teams a,.v-skill,.v-web,.v-year").forEach((x) => io.observe(x));
  }
  function lens() {
    let v = document.querySelector('meta[name="viewport"]');
    if (!v) {
      v = el("meta", { name: "viewport" });
      put(document.head, v);
    }
    const want = "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover";
    if (v.getAttribute("content") !== want) v.setAttribute("content", want);
  }
  function clear() {
    for (const q of ["#vl", ".vl-bar", ".vl-note"]) wipe(document.querySelector(q));
  }
  var dressed = false;
  function dress() {
    if (dressed && getComputedStyle(root()).getPropertyValue("--road")) return;
    style(GUARD + CSS + SKIN + FX);
    dressed = true;
  }
  function mount(kids) {
    clear();
    dress();
    lens();
    root().lang = "de";
    const main = frame(kids);
    put(document.body, main, bar());
    reveal("ready");
    motion(main);
    if (!shownOnce && /^#v-/.test(location.hash)) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    mark();
    shownOnce = true;
  }
  function unknownHint() {
    const say = el("p", {}, "Schick mir die Adresse, dann baue ich sie in die neue Ansicht ein.");
    const copy = () => navigator.clipboard?.writeText(location.href).then(() => { say.textContent = "Adresse kopiert."; }, () => {});
    return el("div", { class: "v-hint" }, el("b", {}, "Diese Seite kenne ich noch nicht"), say,
      el("button", { type: "button", click: () => {
        if (typeof navigator.share !== "function") { copy(); return; }
        navigator.share({ title: document.title, url: location.href }).catch((e) => { if (e?.name !== "AbortError") copy(); });
      } }, "Adresse teilen"));
  }
  function skin() {
    clear();
    dress();
    lens();
    const title = part("Titel", () => pageTitle(document));
    putFirst(document.body, el("div", { id: "vl", class: "lite" }, topBar(), title && el("div", { class: "v-title" }, el("h1", { class: "d" }, title)), unknownHint(), part("Reiter", () => chips("Mehr dazu", readNav(document)))));
    put(document.body, bar());
    if (!document.querySelector(".v-back")) put(document.body, el("div", { class: "v-back" }, freshButton(), original()));
    reveal("skin");
    mark();
  }
  function note(h, err) {
    const line = (t) => el("p", { style: "margin:6px 0 0;font-size:16px;line-height:1.4;overflow-wrap:anywhere" }, t);
    putFirst(document.body, el(
      "div",
      { class: "vl-note", style: "background:#ffd21f;color:#101418;padding:20px;margin:0;position:relative;z-index:9" },
      el("b", { style: "font-size:20px" }, `Ansicht nicht erkannt (Version ${VERSION})`),
      line("Bitte schick ein Bild von diesem Kasten."),
      line(`Adresse: ${location.pathname}`),
      err ? line(`Fehler: ${err}`) : null,
      h ? line(`Gefunden: heute ${h.today.length}, gestern ${h.yesterday.length}, Rennen ${h.next.length + h.wt.length}, Rangliste ${h.men.length}, beliebt ${h.popular.length}`) : null,
      h ? line(`Überschriften: ${h.seen.join(" | ") || "keine"}`) : null
    ));
  }
  function build() {
    const p = location.pathname;
    if (/^\/rider\/[^/]+(\/(overview|\d{4}))?\/?$/.test(p)) {
      const r = readRider(document);
      return r && (r.skills.length || r.results.length) ? riderPage(r) : null;
    }
    if (/^\/race\/[^/]+/.test(p)) {
      if (/\/startlist\/?$/.test(p)) {
        const s = readStart(document);
        return s && startPage(s);
      }
      if (!hasResult(document) && /\/(startlist|live|history|info|statistics|stats|game|more|teams|route|results|preview)(\/|$)/.test(p.replace(/\/result\/result.*$/, ""))) return null;
      const r = readRace(document);
      return r && (r.rows.length || r.end && (r.off || daysTo(r.end) >= 0) && (r.plan.length || r.facts.length || r.cls)) ? racePage(r) : null;
    }
    if (/^\/search/.test(p)) return searchPage(readSearch(document));
    const c = readCalendar(document);
    if (c) return calendarPage(c);
    if (/^\/ranking/.test(p)) {
      const r = readRanking(document);
      return r && rankPage(r);
    }
    return null;
  }
  function start() {
    if (/just a moment|attention required/i.test(document.title) || document.querySelector("#challenge-form,#cf-challenge-running")) {
      reveal("");
      return;
    }
    let err = "";
    if (sessionStorage.getItem(SKIP) === location.pathname) {
      sessionStorage.removeItem(SKIP);
      reveal("");
      return;
    }
    if (isHome()) {
      let h = null;
      let kids = null;
      try {
        h = readHome(document.body);
        if (size(h)) kids = home(h);
      } catch (e) {
        err = e.message;
        console.warn("Radsport-Ansicht:", e);
      }
      if (kids) mount(kids);
      else skin();
      later(h, err);
      return;
    }
    let left = 12;
    let best = -1;
    const tool = /\/(live|livestats|game)(\/|$)|^\/(game|h2h|login|user|live)/.test(location.pathname);
    const attempt = () => {
      let kids = null;
      let some = null;
      const was = root().dataset.vl || "";
      const err1 = (e) => {
        const t = `Seite: ${e.message}`;
        if (!trouble.includes(t)) trouble.push(t);
      };
      if (was === "ready") root().dataset.vl = "read";
      try {
        kids = build();
      } catch (e) {
        err1(e);
      }
      if (!kids && !tool) try {
        const l = readAny(document);
        const n = l.reduce((a, x) => a + ("rows" in x ? x.rows.length : 1), 0);
        if (n > Math.max(0, best)) {
          some = anyPage(l);
          best = n;
        }
      } catch (e) {
        err1(e);
      }
      if (was === "ready") root().dataset.vl = was;
      if (kids) {
        mount(kids);
        return;
      }
      if (some && !document.querySelector(".vl-sheet")) mount(some);
      else if (best < 0) {
        best = 0;
        skin();
      }
      left -= 1;
      if (left) setTimeout(attempt, 700);
    };
    attempt();
  }
  function later(first, err = "") {
    let best = first ? size(first) : 0;
    let left = 6;
    const look = () => {
      left -= 1;
      const was = root().dataset.vl || "";
      try {
        root().dataset.vl = "read";
        const h = readHome(document.body);
        root().dataset.vl = was;
        if (size(h) > best && window.scrollY < 80 && !document.querySelector(".vl-sheet")) {
          best = size(h);
          mount(home(h));
        }
        if (!left && !best) note(h, err);
      } catch (e) {
        root().dataset.vl = was;
        err = e.message;
        if (!left && !best) note(first, err);
      }
      if (left) setTimeout(look, 700);
    };
    setTimeout(look, 500);
  }
  var FLAG = "__radsportAnsicht";
  var w = window;
  var finished = null;
  var bodyOf = null;
  var guarded = null;
  var fails = 0;
  var lastError = "";
  function watch() {
    const d = document;
    if (!d.documentElement) return;
    if (guarded !== d.documentElement) {
      guarded = d.documentElement;
      finished = null;
      try {
        style(GUARD);
      } catch {
      }
      dressed = false;
      if (!root().dataset.vl) reveal("load");
    }
    if (d.readyState === "loading" || !d.body) return;
    const lost = finished === d && (bodyOf !== d.body || !d.querySelector(".vl-bar") && root().dataset.vl !== void 0);
    if (finished === d && !lost || fails > 5) return;
    finished = d;
    bodyOf = d.body;
    try {
      start();
    } catch (e) {
      fails += 1;
      lastError = e.message;
      finished = null;
      if (fails > 5) {
        reveal("");
        note(null, e.message);
      }
    }
  }
  if (window.top === window.self && w[FLAG] !== true) {
    w[FLAG] = true;
    try {
      if (typeof GM_registerMenuCommand === "function") GM_registerMenuCommand("Neueste Fassung holen", () => {
        latest().then((v) => {
          if (newer(v, VERSION)) install();
          else alert(`Du hast schon die neueste Fassung, ${VERSION}.`);
        }).catch(() => alert("Gerade nicht erreichbar, versuch es gleich noch mal."));
      });
    } catch {
    }
    try {
      if (typeof GM_registerMenuCommand === "function") GM_registerMenuCommand(`Radsport ${VERSION}: Zustand zeigen`, () => {
        let h = null;
        const was = root().dataset.vl;
        if (was === "ready") root().dataset.vl = "read";
        try {
          h = readHome(document.body);
        } catch (e) {
          lastError = e.message;
        }
        if (was === "ready") root().dataset.vl = was;
        alert([
          `Radsport-Ansicht ${VERSION}`,
          `Zustand: ${root().dataset.vl || "aus"}`,
          `Seite: ${location.pathname}, ${document.readyState}`,
          `Ansicht da: ${document.getElementById("vl") ? "ja" : "nein"}, Leiste da: ${document.querySelector(".vl-bar") ? "ja" : "nein"}`,
          `Gelesen: ${h ? size(h) : "Fehler"}`,
          `Fehler: ${[lastError, ...trouble].filter(Boolean).join("; ") || "keiner"}`
        ].join("\n"));
      });
    } catch {
    }
    watch();
    let n = 0;
    const loop = () => {
      try {
        watch();
      } catch {
      }
      n += 1;
      setTimeout(loop, n < 60 ? 250 : 1500);
    };
    loop();
    for (const t of ["DOMContentLoaded", "load", "pageshow"]) window.addEventListener(t, () => watch(), true);
  }
})();
