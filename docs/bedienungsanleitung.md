# Kurzanleitung: ERD-Werkstatt für den Unterricht

## 1. Tabellen & Spalten schnell anlegen
- **Neue Tabelle:** Doppelklick auf eine freie Stelle der Zeichenfläche (oder `+ Tabelle` oben links).
- **Tabellennamen bearbeiten:** Doppelklick direkt auf die farbige Überschrift.
- **Spalten bearbeiten:**
  - Klick auf den Spaltennamen oder Typ zum direkten Ändern.
  - Klick auf `PK` (Primärschlüssel) oder `FK` (Fremdschlüssel) direkt in der Zeile zum Umschalten.
  - Weitere Einschränkungen (`NN` = NOT NULL, `UQ` = UNIQUE, `AI` = Auto-Increment) stehen in der rechten Seitenleiste.
- **Schnell-Import:** Über `Import / SQL -> Text / SQL importieren` lassen sich ganze Tabellen per Kurztext oder `CREATE TABLE`-SQL auf einmal anlegen.

## 2. Krähenfuß-Verbindungen (Kardinalitäten)
Es gibt zwei bequeme Wege zum Verbinden:
1. **Ziehen:** Fahre mit der Maus über eine Spaltenzeile, bis links/rechts die kleinen runden Punkte erscheinen, und ziehe eine Linie auf die Zielspalte der anderen Tabelle.
2. **Klick-Modus (`Verbinden`):** Aktivieren, erste Spalte anklicken, zweite Spalte anklicken.

Danach einfach auf eine beliebige Linie klicken:
- **Enden wählen:** `||` (genau eins), `0|` (optional eins), `|<` (mindestens eins), `0<` (null oder viele).
- **Durchgezogen vs. Gestrichelt:** Identifizierend (Pflicht / schwache Entität) vs. Nicht-identifizierend.
- **n:m-Auflösung:** Bei einer `n:m`-Verbindung erscheint ein Button **`n:m in Zwischentabelle auflösen`**, der automatisch eine Verknüpfungstabelle samt zusammengesetztem Primärschlüssel erzeugt.

## 3. Beispieldatensätze für den Unterricht
- Über **`Beispieldaten`** in der oberen Leiste kannst du konkrete Datenzeilen für alle Tabellen auf einmal ein- oder ausblenden (ideal: erst Schema besprechen, dann Daten aufdecken!).
- Fehlen referenzierte Werte beim Fremdschlüssel (`FK`), wird das Feld als Hinweis auf **referenzielle Integrität** gelb markiert.

## 4. Unterrichts-Modi & Export
- **Themes:** `Hell`, `Dunkel` und **`Beamer`** (hoher Kontrast, schwarze Ränder für Projektoren und Arbeitsblätter).
- **Präsentieren:** Blendet Menüs aus, damit nur das Diagramm sichtbar bleibt.
- **Exporte:** Reines Vektor-`SVG`, hochauflösendes `PNG`, `SQL` (MySQL / PostgreSQL / SQLite inkl. `INSERT INTO`) sowie `JSON`.
