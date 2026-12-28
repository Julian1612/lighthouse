# Lighthouse: Regeln für die Userscripts

Arbeite direkt auf `main`. Mach vorher `git pull`.

## Wichtig

- DOM nur mit `el()` und `createElementNS` bauen, nie `innerHTML` (YouTube blockiert das).
- Die Leiste (`.sog-bar`) darf nicht in zwei Zeilen umbrechen, auch nicht bei 320 px Breite.
  Die Knöpfe liegen in `.sog-strip` mit `flex-wrap:nowrap`. Ist ein Beitrag, Video oder Artikel offen
  (`data-open="1"`), sind die Abstände enger und die Zeitanzeige kurz (zum Beispiel „12 Min.“). Das Zahnrad bleibt groß.
- `@name` und `@namespace` nie ändern, sonst legt Tampermonkey ein zweites Skript an.

## Neue Fassung

- Die Nummer steht an zwei Stellen und muss gleich sein: im Kopf (`@version`) und im Code (`const VERSION`, bei pcs.user.js `var VERSION`).
- Erzeuge danach jede `.meta.js` neu. Sie ist genau der Kopf der `.user.js`:

  ```sh
  sed '/==\/UserScript==/q' reddit.user.js > reddit.meta.js
  sed '/==\/UserScript==/q' youtube.user.js > youtube.meta.js
  sed '/==\/UserScript==/q' wikipedia.user.js > wikipedia.meta.js
  sed '/==\/UserScript==/q' hackernews.user.js > hackernews.meta.js
  sed '/==\/UserScript==/q' arxiv.user.js > arxiv.meta.js
  sed '/==\/UserScript==/q' youtube-desktop.user.js > youtube-desktop.meta.js
  sed '/==\/UserScript==/q' wikipedia-desktop.user.js > wikipedia-desktop.meta.js
  ```

  Bei `pcs.user.js` genauso, wenn sie sich ändert.
- Schnellprüfung: `node --check` für jede `.user.js` und ob beide Versionsnummern übereinstimmen.

## Testen

- Beim Ausprobieren nur die Schnellprüfung.
- Vor einer richtigen Version erst fragen, ob ausführlich getestet werden soll.
