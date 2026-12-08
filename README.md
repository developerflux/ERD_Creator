# ERD-Werkstatt (Krähenfußnotation für den Unterricht)

Eine eigenständige, **100 % offline lauffähige Einzel-HTML-Anwendung** zum Erstellen, Präsentieren und Exportieren von Entity-Relationship-Diagrammen (ERD) in **Krähenfußnotation (Martin-Notation)** – speziell optimiert für den Informatik- und Datenbankunterricht.

## Direkt starten

Öffne einfach die fertige Einzeldatei im Browser (Doppelklick genügt, kein Server und kein Internet nötig):

- [`erd-editor.html`](./erd-editor.html)

Diese Datei kannst du auch direkt an Schülerinnen und Schüler weitergeben (z. B. per USB-Stick, IServ, Moodle, Teams).

## Ordnerstruktur

```text
Datenbanken_ERD_Creater/
├── erd-editor.html          # Fertige Einzel-HTML-Datei (komplett offline)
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
└── tests/
    └── core.test.mjs        # Automatisierte Unit-Tests (node --test)
```

## Entwicklung & Tests

```powershell
# Unit-Tests ausführen
node --test tests/core.test.mjs

# Einzelne HTML-Datei neu bauen
node build.mjs
```
