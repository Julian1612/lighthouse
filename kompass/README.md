# Lighthouse Kompass

Google Apps Script als Zentrale: Die Apps schicken, was du schaust, merkst und bewertest. Daraus wird ein Interessenprofil, das die Apps zum Sortieren nutzen, und eine Karte deiner Interessen.

- `src/Profil.js`: die Rechnung, ohne Google-Dienste (lokal mit node prüfbar)
- `src/Code.js`: Web-App, Tabelle „Lighthouse Kompass“ in deinem Drive
- `src/Kompass.html`: die Seite mit Karte, Quellen und Verbinden-Knöpfen
- `dev/preview.js`: Vorschau mit ausgedachten Daten

Neue Fassung: `clasp push --force`, dann `clasp update-deployment <ID>`. Der Schlüssel steht nie im Code: Der erste Aufruf mit `?k=…` legt ihn fest. Er liegt lokal in `.key` (nicht im Repo).
