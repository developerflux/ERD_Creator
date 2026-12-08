# ERD-Werkstatt (Krähenfußnotation für den Unterricht)

Eine eigenständige, **100 % offline lauffähige Einzel-HTML-Anwendung** zum Erstellen, Präsentieren und Exportieren von Entity-Relationship-Diagrammen (ERD) in **Krähenfußnotation (Martin-Notation)** – speziell optimiert für den Informatik- und Datenbankunterricht.

## Online nutzen

Die aktuelle Version läuft direkt im Browser über GitHub Pages:

- https://developerflux.github.io/ERD_Creator/

Diagramme werden nur im eigenen Browser gespeichert (`localStorage`), es wird nichts hochgeladen. Zum Weitergeben oder Sichern einfach über **Export -> Projekt speichern** eine JSON-Datei herunterladen.

## Direkt starten

Öffne einfach die fertige Einzeldatei im Browser (Doppelklick genügt, kein Server und kein Internet nötig):

- [`erd-editor.html`](./erd-editor.html)

Diese Datei kannst du auch direkt an Schülerinnen und Schüler weitergeben (z. B. per USB-Stick, IServ, Moodle, Teams).

## Oberfläche anpassen

| Element | Bedienung | Zurücksetzen | Gespeichert |
| --- | --- | --- | --- |
| Rechte Seitenleiste | Linken Rand ziehen (260 bis 700 px, max. halbe Fensterbreite) oder Griff anklicken und Pfeiltasten nutzen | Doppelklick auf den Rand | im Browser |
| Tabellenkarten | Griff unten rechts an der Karte ziehen (300 bis 800 px) | Doppelklick auf den Griff (automatische Breite) | im Projekt bzw. in der JSON-Datei |
| Krähenfuß-Legende | Griff oben links an der Legende ziehen (70 bis 180 %) | Doppelklick auf den Griff | im Browser |

- Die Griffe von Tabellen und Legende erscheinen, sobald man mit der Maus darüberfährt.
- Breitenänderungen an Tabellen lassen sich mit **Strg+Z** rückgängig machen und werden beim SVG-/PNG-Export und beim automatischen Anordnen berücksichtigt.
- Im Präsentationsmodus und auf schmalen Bildschirmen (unter 780 px) sind die Griffe ausgeblendet.
- Die Werkzeugleiste ist auf kleineren Bildschirmen kompakter und passt bis 1280 px Fensterbreite in eine Zeile.

## Ordnerstruktur

```text
Datenbanken_ERD_Creater/
├── erd-editor.html          # Fertige Einzel-HTML-Datei (komplett offline)
├── index.html               # Startseite für GitHub Pages, leitet auf erd-editor.html weiter
├── .nojekyll                # GitHub Pages liefert die Dateien unverändert aus
├── build.mjs                # Build-Skript: bündelt src/ -> erd-editor.html
├── README.md                # Projektübersicht
├── docs/
│   └── bedienungsanleitung.md
├── examples/                # Beispiel-ERDs als JSON (auch im Editor integriert)
│   ├── schule-klassen.json
│   ├── onlineshop.json
│   └── bibliothek.json
├── src/
│   ├── index.html           # HTML-Grundgerüst
│   ├── css/
│   │   ├── tokens.css       # Farbpaletten & Themes (Hell, Dunkel, Beamer)
│   │   ├── layout.css       # Toolbar, Inspector-Panel, Modals
│   │   └── canvas.css       # Zeichenfläche, Tabellenkarten, Beispieldaten, SVG
│   └── js/
│       ├── core/            # Datenmodell, Undo/Redo, Krähenfuß-Geometrie, Routing
│       ├── export/          # SQL-Generator (MySQL/PostgreSQL/SQLite), Vektor-SVG & PNG
│       ├── data/            # Eingebaute Unterrichtsbeispiele
│       └── ui/              # Interaktive UI-Komponenten
│           ├── ZiehgriffBasis.js              # Abstrakte Basis für Ziehgriffe (Ziehen, Zurücksetzen, Speichern)
│           ├── SeitenleisteGroesseAendern.js  # Breite der rechten Seitenleiste
│           └── LegendeGroesseAendern.js       # Größe der Krähenfuß-Legende
└── tests/
    ├── core.test.mjs        # Automatisierte Unit-Tests (node --test)
    └── bundle-dom.test.mjs  # Prüft die gebündelte HTML-Datei mit einem Mini-DOM
```

## Entwicklung & Tests

```powershell
# Unit-Tests ausführen
node --test tests/core.test.mjs
node --test tests/bundle-dom.test.mjs

# Einzelne HTML-Datei neu bauen
node build.mjs
```

Nach `node build.mjs` die neue `erd-editor.html` mit committen. Jeder Push auf `main` aktualisiert die Seite auf GitHub Pages nach ein bis zwei Minuten.
