// Modals: Quick-Text / SQL Schema Importer and Classroom Help & Shortcuts

import { CARDINALITY_LIST } from '../core/constants.js';
import { renderCrowsFootLegendSvg } from '../core/crowsfoot.js';
import { parseQuickSchema } from '../export/sql.js';

const QUICK_TEMPLATE = `abteilung
- id INT PK AI
- name VARCHAR(80) NN UQ

mitarbeiter
- id INT PK AI
- vorname VARCHAR(50) NN
- nachname VARCHAR(50) NN
- abteilung_id INT FK -> abteilung.id`;

export function openQuickImportModal(modalRoot, onImportParsed) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="imp-title">
        <div class="modal-header">
          <h2 id="imp-title">Schnell-Import (Kurztext oder SQL CREATE TABLE)</h2>
          <button type="button" class="btn btn-sm" id="modal-close-btn">×</button>
        </div>
        <div class="modal-body">
          <p style="margin:0;color:var(--text-secondary);line-height:1.45;">
            Gib Tabellen in Kurznotation (<code>- spalte TYP PK FK NN UQ AI -&gt; ZielTabelle.id</code>) oder direkt als SQL-<code>CREATE TABLE</code>-Befehle ein:
          </p>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-sm" id="imp-fill-template">Beispiel-Kurzsyntax einfügen</button>
          </div>
          <textarea class="textarea" id="imp-textarea" rows="12" style="font-family:var(--font-mono);font-size:12px;" placeholder="Tabellenname&#10;- id INT PK AI&#10;- name VARCHAR(80) NN"></textarea>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" id="imp-cancel-btn">Abbrechen</button>
          <button type="button" class="btn" id="imp-append-btn">Zum Diagramm hinzufügen</button>
          <button type="button" class="btn btn-primary" id="imp-replace-btn">Als neues Diagramm laden</button>
        </div>
      </div>
    </div>
  `;

  const close = () => { modalRoot.innerHTML = ''; };
  const textarea = modalRoot.querySelector('#imp-textarea');
  textarea.value = QUICK_TEMPLATE;

  modalRoot.querySelector('#modal-close-btn').addEventListener('click', close);
  modalRoot.querySelector('#imp-cancel-btn').addEventListener('click', close);
  modalRoot.querySelector('#modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') close();
  });
  modalRoot.querySelector('#imp-fill-template').addEventListener('click', () => {
    textarea.value = QUICK_TEMPLATE;
  });

  modalRoot.querySelector('#imp-append-btn').addEventListener('click', () => {
    const parsed = parseQuickSchema(textarea.value);
    onImportParsed(parsed, false);
    close();
  });

  modalRoot.querySelector('#imp-replace-btn').addEventListener('click', () => {
    const parsed = parseQuickSchema(textarea.value);
    onImportParsed(parsed, true);
    close();
  });
}

export function openHelpModal(modalRoot) {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="help-title">
        <div class="modal-header">
          <h2 id="help-title">Hilfe: Krähenfußnotation & Bedienung</h2>
          <button type="button" class="btn btn-sm" id="modal-close-btn">×</button>
        </div>
        <div class="modal-body">
          <div class="panel-section">
            <div class="panel-section-title">Die 4 Symbole der Krähenfußnotation</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px;">
              ${CARDINALITY_LIST.map(
                (c) => `
                <div style="display:flex;align-items:center;gap:10px;padding:8px;border:1px solid var(--border-subtle);border-radius:7px;background:var(--bg-surface);">
                  ${renderCrowsFootLegendSvg(c.id, 'var(--edge-stroke)', 'var(--bg-surface)')}
                  <div>
                    <div style="font-weight:700;font-size:12.5px;">${c.label} ${c.minMax}</div>
                    <div style="font-size:11.5px;color:var(--text-muted);">${c.description}</div>
                  </div>
                </div>`
              ).join('')}
            </div>
            <p style="margin:6px 0 0;font-size:12px;color:var(--text-secondary);">
              <strong>Merkregel:</strong> Das Symbol <em>direkt an der Tabellenkante</em> gibt das Maximum an (<code>|</code> = 1, <code>&lt;</code> = viele), das innere Symbol zur Linienmitte hin gibt das Minimum an (<code>|</code> = Pflicht/1, <code>○</code> = optional/0).
            </p>
          </div>

          <div class="panel-section">
            <div class="panel-section-title">Schnelle Bedienung im Unterricht</div>
            <ul style="margin:0;padding-left:18px;line-height:1.65;color:var(--text-secondary);">
              <li><strong>Doppelklick</strong> auf freie Fläche: Neue Tabelle erstellen.</li>
              <li><strong>Doppelklick</strong> auf Tabellennamen, Spaltennamen oder Datentyp: Direkt bearbeiten.</li>
              <li><strong>Verbinden:</strong> Über Spalte fahren und blauen Punkt auf Zielspalte ziehen – oder oben <code>Verbinden</code> aktivieren und 2 Spalten anklicken.</li>
              <li><strong>Beispieldaten:</strong> Oben ein-/ausblenden, um erst das Modell zu besprechen und dann konkrete Zeilen aufzudecken.</li>
              <li><strong>Beamer-Modus &amp; Präsentieren:</strong> Optimierter Schwarz-Weiß-Kontrast bzw. Vollbild ohne Ablenkung.</li>
            </ul>
          </div>

          <div class="panel-section">
            <div class="panel-section-title">Tastenkürzel</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:12px;">
              <div><code>T</code> Neue Tabelle einfügen</div>
              <div><code>C</code> Verbinden-Modus an/aus</div>
              <div><code>Strg + Z</code> Rückgängig</div>
              <div><code>Strg + Y</code> Wiederholen</div>
              <div><code>F</code> Diagramm einpassen</div>
              <div><code>P</code> Präsentationsmodus</div>
              <div><code>Entf</code> Auswahl löschen</div>
              <div><code>Mausrad</code> Zoomen · <code>Hintergrund ziehen</code> Verschieben</div>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-primary" id="help-ok-btn">Verstanden</button>
        </div>
      </div>
    </div>
  `;

  const close = () => { modalRoot.innerHTML = ''; };
  modalRoot.querySelector('#modal-close-btn').addEventListener('click', close);
  modalRoot.querySelector('#help-ok-btn').addEventListener('click', close);
  modalRoot.querySelector('#modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') close();
  });
}
