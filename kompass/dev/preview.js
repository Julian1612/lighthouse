// Lokale Vorschau der Kompass-Seite mit ausgedachten Daten: node dev/preview.js > /tmp/x.html
const fs = require('fs');
const P = require('../src/Profil.js');
const now = Date.now();
const T = [
  ['Wie schwarze Löcher Licht verschlucken', 'Kurzgesagt'], ['Schwarze Löcher und Quantenphysik erklärt', 'Kurzgesagt'], ['James Webb Teleskop: neue Bilder von Galaxien', 'Kurzgesagt'],
  ['Marathon Training: Intervalle richtig planen', 'Laufcoach'], ['Radsport Tour de France Analyse', 'GCN'], ['FTP Test auf dem Peloton erklärt', 'GCN'],
  ['Bitcoin Crash: was jetzt?', 'Finanzfluss'], ['ETF Sparplan für Anfänger', 'Finanzfluss'], ['Die Geschichte der Römer in 20 Minuten', 'MrWissen2go'],
  ['Wie Claude Code Software baut', 'Fireship'], ['Linux Kernel erklärt', 'Fireship'], ['Schlaf und Testosteron: was die Forschung sagt', 'Doc Felix'],
  ['Stoische Philosophie im Alltag', 'Einfach Philosophie'], ['Dopamin Detox: Gewohnheiten ändern', 'Doc Felix'], ['Galaxien Kollision simuliert', 'Kurzgesagt'],
];
const ev = [];
T.forEach(([t, q], i) => { const bad = /Bitcoin|ETF/.test(t); ev.push({ t: now - i * 2 * 864e5, app: 'youtube', a: 'schauen', id: 'v' + i, ti: t, q, v: bad ? 0.05 : 0.6 + (i % 4) / 10, s: bad ? 20 : 300 + i * 60 }); if (i % 3 === 0 && !bad) ev.push({ t: now, app: 'youtube', a: 'daumen', id: 'v' + i, ti: t, q, v: 1 }); if (bad) ev.push({ t: now, app: 'youtube', a: 'daumen', id: 'v' + i, ti: t, q, v: -1 }); });
const p = P.kompassProfile(ev, now);
p.weeks = [0, 1, 2, 3, 4, 5].map((i) => ({ week: new Date(now - (5 - i) * 7 * 864e5).toISOString().slice(0, 10), apps: { youtube: 60 + i * 25 } }));
const html = fs.readFileSync(__dirname + '/../src/Kompass.html', 'utf8').replace('<base target="_top">', '<base target="_top"><meta name="viewport" content="width=device-width, initial-scale=1">').replace('<?!= data ?>', JSON.stringify({ profile: process.argv[2] === 'leer' ? P.kompassProfile([], now) : p, url: 'https://script.google.com/macros/s/x/exec', k: 'k'.repeat(30), sheet: '#', total: ev.length, counts: { youtube: { schauen: 15, daumen: 4 } }, recent: ev.slice(-5).reverse(), hasKey: true, aiState: { at: now, err: '' }, ai: { at: now, summary: 'Deine Neugier zeigt gerade Richtung Weltraum und Ausdauersport. Finanzthemen überspringst du meist.', interests: [{ name: 'Astrophysik', weight: 0.9, words: ['schwarze', 'löcher'], why: 'Du schaust Erklärvideos bis zum Ende.' }, { name: 'Radsport und Training', weight: 0.7, words: ['ftp'], why: 'Viele Suchen nach Trainingsplänen.' }], avoid: [{ name: 'Börsen-Panik', words: ['crash'], why: 'Brichst du fast immer ab.' }], grow: [{ topic: 'Allgemeine Relativitätstheorie verstehen', why: 'Das Fundament hinter den Schwarzen Löchern, die dich fesseln.', search: { youtube: 'Relativitätstheorie einfach erklärt', wikipedia: 'Allgemeine Relativitätstheorie', arxiv: 'black hole review', reddit: '', hackernews: '' } }] } }));
process.stdout.write(html);
