// Right Inspector Panel: Table Editor, Crow's Foot Relation Editor, Sample Data Grid, Live SQL Preview

import {
  CARDINALITIES,
  CARDINALITY_LIST,
  RELATION_PRESETS,
  TABLE_COLORS,
} from '../core/constants.js';
import { renderCrowsFootLegendSvg } from '../core/crowsfoot.js';
import {
  checkForeignKeyIntegrity,
  findColumn,
  findRelation,
  findTable,
  getReferencedColumn,
} from '../core/state.js';
import { generateSql } from '../export/sql.js';

export function renderInspector(container, state, uiContext) {
  const activeTab = uiContext.inspectorTab || 'properties';

  const tabsHtml = `
    <div class="inspector-tabs">
      <button type="button" class="inspector-tab ${activeTab === 'properties' ? 'active' : ''}" data-tab="properties">Eigenschaften</button>
      <button type="button" class="inspector-tab ${activeTab === 'samples' ? 'active' : ''}" data-tab="samples">Beispieldaten</button>
      <button type="button" class="inspector-tab ${activeTab === 'sql' ? 'active' : ''}" data-tab="sql">SQL-Code</button>
    </div>
    <div class="inspector-body" id="inspector-body-content"></div>
  `;
  container.innerHTML = tabsHtml;

  container.querySelectorAll('.inspector-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiContext.onChangeInspectorTab(btn.dataset.tab);
    });
  });

  const body = container.querySelector('#inspector-body-content');
  if (activeTab === 'samples') {
    renderSamplesTab(body, state, uiContext);
  } else if (activeTab === 'sql') {
    renderSqlTab(body, state, uiContext);
  } else {
    renderPropertiesTab(body, state, uiContext);
  }
}

function renderPropertiesTab(body, state, uiContext) {
  const selectedTable = uiContext.selectedTableId
    ? findTable(state, uiContext.selectedTableId)
    : null;
  const selectedRel = uiContext.selectedRelationId
    ? findRelation(state, uiContext.selectedRelationId)
    : null;

  if (selectedRel) {
    renderRelationInspector(body, state, selectedRel, uiContext);
    return;
  }

  if (selectedTable) {
    renderTableInspector(body, state, selectedTable, uiContext);
    return;
  }

  // Overview when nothing is selected
  const overview = document.createElement('div');
  overview.className = 'panel-section';
  overview.innerHTML = `
    <div class="panel-section-title">Diagramm-Übersicht</div>
    <p style="margin:0;color:var(--text-secondary);line-height:1.5;">
      Klicke auf eine <strong>Tabelle</strong> oder eine <strong>Krähenfuß-Verbindung</strong>, um Spalten, Datentypen, Kardinalitäten oder Beispieldatensätze zu bearbeiten.
    </p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px;">
      <div style="padding:8px;border-radius:6px;background:var(--bg-surface);border:1px solid var(--border-subtle);">
        <div style="font-size:11px;color:var(--text-muted);">Tabellen</div>
        <div style="font-size:18px;font-weight:700;">${state.tables.length}</div>
      </div>
      <div style="padding:8px;border-radius:6px;background:var(--bg-surface);border:1px solid var(--border-subtle);">
        <div style="font-size:11px;color:var(--text-muted);">Beziehungen</div>
        <div style="font-size:18px;font-weight:700;">${state.relations.length}</div>
      </div>
    </div>
  `;

  const routeSec = document.createElement('div');
  routeSec.className = 'panel-section';
  routeSec.innerHTML = `
    <div class="panel-section-title">Linienführung & Darstellung</div>
    <div class="field-row">
      <label class="field-label" for="insp-route-style">Verbindungsstil</label>
      <select id="insp-route-style" class="select">
        <option value="orthogonal" ${state.meta.routeStyle === 'orthogonal' ? 'selected' : ''}>Orthogonal (Rechtwinklig, Standard)</option>
        <option value="curved" ${state.meta.routeStyle === 'curved' ? 'selected' : ''}>Geschwungen (Bezier)</option>
        <option value="straight" ${state.meta.routeStyle === 'straight' ? 'selected' : ''}>Gerade Linien</option>
      </select>
    </div>
    <div class="field-row-inline" style="justify-content:space-between;margin-top:4px;">
      <button type="button" class="btn btn-sm" id="insp-add-table">+ Neue Tabelle</button>
      <button type="button" class="btn btn-sm" id="insp-auto-layout">Auto-Anordnen</button>
    </div>
  `;

  body.append(overview, routeSec);

  routeSec.querySelector('#insp-route-style').addEventListener('change', (e) => {
    uiContext.commitChange(() => {
      state.meta.routeStyle = e.target.value;
    });
  });
  routeSec.querySelector('#insp-add-table').addEventListener('click', () => uiContext.onAddTable());
  routeSec.querySelector('#insp-auto-layout').addEventListener('click', () => uiContext.onAutoLayout());
}

function renderTableInspector(body, state, table, uiContext) {
  // General Table Settings
  const generalSec = document.createElement('div');
  generalSec.className = 'panel-section';

  const colorSwatches = TABLE_COLORS.map(
    (c) =>
      `<button type="button" class="color-swatch ${
        table.color === c.hex ? 'active' : ''
      }" data-color="${c.hex}" style="background:${c.hex};" title="${c.name}"></button>`
  ).join('');

  generalSec.innerHTML = `
    <div class="panel-section-title">
      <span>Tabelle bearbeiten</span>
      <button type="button" class="btn btn-sm btn-danger" id="insp-del-table">Löschen</button>
    </div>
    <div class="field-row">
      <label class="field-label" for="insp-tbl-name">Tabellenname</label>
      <input id="insp-tbl-name" class="input" type="text" value="${escHtml(table.name)}" />
    </div>
    <div class="field-row">
      <span class="field-label">Kopfzeilenfarbe</span>
      <div class="color-swatches">${colorSwatches}</div>
    </div>
    <label class="field-row-inline" style="cursor:pointer;margin-top:2px;">
      <input type="checkbox" id="insp-tbl-weak" ${table.isWeak ? 'checked' : ''} />
      <span>Schwache Entität (doppelter Rahmen)</span>
    </label>
    <div class="field-row-inline" style="justify-content:space-between;margin-top:4px;">
      <button type="button" class="btn btn-sm" id="insp-dup-table">Duplizieren</button>
      <button type="button" class="btn btn-sm" id="insp-goto-samples">Beispieldaten (${table.sampleRows.length}) →</button>
    </div>
  `;

  generalSec.querySelector('#insp-tbl-name').addEventListener('change', (e) => {
    const val = e.target.value.trim();
    if (val) {
      uiContext.commitChange(() => {
        table.name = val;
      });
    }
  });
  generalSec.querySelectorAll('.color-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiContext.commitChange(() => {
        table.color = btn.dataset.color;
      });
    });
  });
  generalSec.querySelector('#insp-tbl-weak').addEventListener('change', (e) => {
    uiContext.commitChange(() => {
      table.isWeak = e.target.checked;
    });
  });
  generalSec.querySelector('#insp-del-table').addEventListener('click', () => {
    uiContext.onDeleteTable(table.id);
  });
  generalSec.querySelector('#insp-dup-table').addEventListener('click', () => {
    uiContext.onDuplicateTable(table.id);
  });
  generalSec.querySelector('#insp-goto-samples').addEventListener('click', () => {
    uiContext.onChangeInspectorTab('samples');
  });

  // Columns Section
  const colsSec = document.createElement('div');
  colsSec.className = 'panel-section';
  colsSec.innerHTML = `
    <div class="panel-section-title">
      <span>Spalten (${table.columns.length})</span>
      <button type="button" class="btn btn-sm btn-primary" id="insp-add-col">+ Spalte</button>
    </div>
  `;

  colsSec.querySelector('#insp-add-col').addEventListener('click', () => {
    uiContext.onAddColumn(table.id);
  });

  for (let idx = 0; idx < table.columns.length; idx++) {
    const col = table.columns[idx];
    const row = document.createElement('div');
    row.className = 'inspector-col-row';
    row.innerHTML = `
      <input type="text" class="input col-name-inp" value="${escHtml(col.name)}" placeholder="Spaltenname" />
      <input type="text" class="input col-type-inp" value="${escHtml(col.type)}" list="erd-datatype-list" placeholder="Typ" style="font-family:var(--font-mono);font-size:11.5px;" />
      <div style="display:flex;gap:3px;">
        <button type="button" class="btn btn-sm btn-icon col-up-btn" title="Nach oben" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="btn btn-sm btn-icon col-down-btn" title="Nach unten" ${idx === table.columns.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="btn btn-sm btn-icon btn-danger col-del-btn" title="Spalte löschen">×</button>
      </div>
      <div class="inspector-col-flags">
        <label style="display:inline-flex;align-items:center;gap:3px;cursor:pointer;" title="Primärschlüssel">
          <input type="checkbox" class="flag-pk" ${col.pk ? 'checked' : ''} /> <span class="key-badge pk">PK</span>
        </label>
        <label style="display:inline-flex;align-items:center;gap:3px;cursor:pointer;" title="Fremdschlüssel">
          <input type="checkbox" class="flag-fk" ${col.fk ? 'checked' : ''} /> <span class="key-badge fk">FK</span>
        </label>
        <label style="display:inline-flex;align-items:center;gap:3px;cursor:pointer;" title="NOT NULL">
          <input type="checkbox" class="flag-nn" ${col.nn ? 'checked' : ''} /> <span class="key-badge nn">NN</span>
        </label>
        <label style="display:inline-flex;align-items:center;gap:3px;cursor:pointer;" title="UNIQUE">
          <input type="checkbox" class="flag-uq" ${col.uq ? 'checked' : ''} /> <span class="key-badge uq">UQ</span>
        </label>
        <label style="display:inline-flex;align-items:center;gap:3px;cursor:pointer;" title="Auto Increment">
          <input type="checkbox" class="flag-ai" ${col.autoInc ? 'checked' : ''} /> <span style="font-size:11px;font-weight:600;color:var(--text-muted);">AI</span>
        </label>
      </div>
    `;

    row.querySelector('.col-name-inp').addEventListener('change', (e) => {
      const val = e.target.value.trim();
      if (val) uiContext.commitChange(() => { col.name = val; });
    });
    row.querySelector('.col-type-inp').addEventListener('change', (e) => {
      const val = e.target.value.trim();
      if (val) uiContext.commitChange(() => { col.type = val; });
    });
    row.querySelector('.col-up-btn').addEventListener('click', () => {
      uiContext.onMoveColumn(table.id, col.id, -1);
    });
    row.querySelector('.col-down-btn').addEventListener('click', () => {
      uiContext.onMoveColumn(table.id, col.id, 1);
    });
    row.querySelector('.col-del-btn').addEventListener('click', () => {
      uiContext.onDeleteColumn(table.id, col.id);
    });
    row.querySelector('.flag-pk').addEventListener('change', (e) => {
      uiContext.commitChange(() => {
        col.pk = e.target.checked;
        if (col.pk) col.nn = true;
      });
    });
    row.querySelector('.flag-fk').addEventListener('change', (e) => {
      uiContext.commitChange(() => { col.fk = e.target.checked; });
    });
    row.querySelector('.flag-nn').addEventListener('change', (e) => {
      uiContext.commitChange(() => { col.nn = e.target.checked; });
    });
    row.querySelector('.flag-uq').addEventListener('change', (e) => {
      uiContext.commitChange(() => { col.uq = e.target.checked; });
    });
    row.querySelector('.flag-ai').addEventListener('change', (e) => {
      uiContext.commitChange(() => { col.autoInc = e.target.checked; });
    });

    colsSec.appendChild(row);
  }

  body.append(generalSec, colsSec);
}

function renderRelationInspector(body, state, rel, uiContext) {
  const srcTable = findTable(state, rel.sourceTableId);
  const tgtTable = findTable(state, rel.targetTableId);
  const srcCol = findColumn(srcTable, rel.sourceColId);
  const tgtCol = findColumn(tgtTable, rel.targetColId);

  const isManyToMany = rel.sourceCard.includes('many') && rel.targetCard.includes('many');

  const headerSec = document.createElement('div');
  headerSec.className = 'panel-section';
  headerSec.innerHTML = `
    <div class="panel-section-title">
      <span>Beziehung (Krähenfuß)</span>
      <button type="button" class="btn btn-sm btn-danger" id="insp-del-rel">Löschen</button>
    </div>
    <div style="font-size:12px;color:var(--text-secondary);line-height:1.45;">
      <strong>${escHtml(srcTable?.name)}.${escHtml(srcCol?.name)}</strong>
      <span style="margin:0 4px;">↔</span>
      <strong>${escHtml(tgtTable?.name)}.${escHtml(tgtCol?.name)}</strong>
    </div>
    <div class="field-row">
      <label class="field-label" for="insp-rel-label">Beschriftung auf der Linie (Verb)</label>
      <input id="insp-rel-label" class="input" type="text" value="${escHtml(rel.label)}" placeholder="z. B. bestellt, gehört zu, unterrichtet" />
    </div>
    <label class="field-row-inline" style="cursor:pointer;">
      <input type="checkbox" id="insp-rel-identifying" ${rel.identifying ? 'checked' : ''} />
      <span>Durchgezogene Linie (identifizierend / Pflicht)</span>
    </label>
    <div class="field-row">
      <span class="field-label">Schnellauswahl Kardinalität</span>
      <div style="display:flex;flex-wrap:wrap;gap:5px;">
        ${RELATION_PRESETS.map(
          (p) =>
            `<button type="button" class="btn btn-sm rel-preset-btn" data-src="${p.sourceCard}" data-tgt="${p.targetCard}">${p.label}</button>`
        ).join('')}
      </div>
    </div>
  `;

  headerSec.querySelector('#insp-del-rel').addEventListener('click', () => {
    uiContext.onDeleteRelation(rel.id);
  });
  headerSec.querySelector('#insp-rel-label').addEventListener('change', (e) => {
    uiContext.commitChange(() => {
      rel.label = e.target.value.trim();
    });
  });
  headerSec.querySelector('#insp-rel-identifying').addEventListener('change', (e) => {
    uiContext.commitChange(() => {
      rel.identifying = e.target.checked;
    });
  });
  headerSec.querySelectorAll('.rel-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      uiContext.commitChange(() => {
        rel.sourceCard = btn.dataset.src;
        rel.targetCard = btn.dataset.tgt;
      });
    });
  });

  const endsSec = document.createElement('div');
  endsSec.className = 'panel-section';
  endsSec.innerHTML = `
    <div class="panel-section-title">
      <span>Linienenden einzeln wählen</span>
      <button type="button" class="btn btn-sm" id="insp-swap-rel">Enden tauschen</button>
    </div>
    <div class="field-row">
      <span class="field-label">Ende an: <strong>${escHtml(srcTable?.name)}</strong> (${CARDINALITIES[rel.sourceCard]?.minMax})</span>
      <div class="card-picker" id="src-card-picker"></div>
    </div>
    <div class="field-row" style="margin-top:4px;">
      <span class="field-label">Ende an: <strong>${escHtml(tgtTable?.name)}</strong> (${CARDINALITIES[rel.targetCard]?.minMax})</span>
      <div class="card-picker" id="tgt-card-picker"></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px;">
      <div class="field-row">
        <label class="field-label">Seite Quelle</label>
        <select class="select" id="insp-src-side">
          <option value="auto" ${rel.sourceSide === 'auto' ? 'selected' : ''}>Automatisch</option>
          <option value="left" ${rel.sourceSide === 'left' ? 'selected' : ''}>Links</option>
          <option value="right" ${rel.sourceSide === 'right' ? 'selected' : ''}>Rechts</option>
        </select>
      </div>
      <div class="field-row">
        <label class="field-label">Seite Ziel</label>
        <select class="select" id="insp-tgt-side">
          <option value="auto" ${rel.targetSide === 'auto' ? 'selected' : ''}>Automatisch</option>
          <option value="left" ${rel.targetSide === 'left' ? 'selected' : ''}>Links</option>
          <option value="right" ${rel.targetSide === 'right' ? 'selected' : ''}>Rechts</option>
        </select>
      </div>
    </div>
  `;

  populateCardPicker(endsSec.querySelector('#src-card-picker'), rel.sourceCard, (cardId) => {
    uiContext.commitChange(() => {
      rel.sourceCard = cardId;
    });
  });
  populateCardPicker(endsSec.querySelector('#tgt-card-picker'), rel.targetCard, (cardId) => {
    uiContext.commitChange(() => {
      rel.targetCard = cardId;
    });
  });

  endsSec.querySelector('#insp-swap-rel').addEventListener('click', () => {
    uiContext.onSwapRelation(rel.id);
  });
  endsSec.querySelector('#insp-src-side').addEventListener('change', (e) => {
    uiContext.commitChange(() => { rel.sourceSide = e.target.value; });
  });
  endsSec.querySelector('#insp-tgt-side').addEventListener('change', (e) => {
    uiContext.commitChange(() => { rel.targetSide = e.target.value; });
  });

  body.append(headerSec, endsSec);

  if (isManyToMany) {
    const nmBox = document.createElement('div');
    nmBox.className = 'panel-section';
    nmBox.style.borderColor = 'var(--warning)';
    nmBox.style.background = 'var(--warning-soft)';
    nmBox.innerHTML = `
      <div class="panel-section-title" style="color:var(--warning);">Unterrichts-Hinweis: n:m</div>
      <p style="margin:0;font-size:12px;line-height:1.45;">
        Eine <strong>n:m-Beziehung</strong> wird im relationalen Datenbankmodell über eine <strong>Zwischentabelle</strong> mit zusammengesetztem Primärschlüssel aufgelöst.
      </p>
      <button type="button" class="btn btn-primary btn-sm" id="insp-resolve-nm">n:m in Zwischentabelle auflösen</button>
    `;
    nmBox.querySelector('#insp-resolve-nm').addEventListener('click', () => {
      uiContext.onResolveManyToMany(rel.id);
    });
    body.appendChild(nmBox);
  }
}

function populateCardPicker(container, activeCard, onSelect) {
  for (const item of CARDINALITY_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-option ${activeCard === item.id ? 'active' : ''}`;
    btn.title = item.description;
    btn.innerHTML = `
      ${renderCrowsFootLegendSvg(item.id, 'currentColor', 'var(--bg-surface)')}
      <div style="min-width:0;">
        <div style="font-size:11.5px;font-weight:700;">${item.label}</div>
        <div style="font-size:10.5px;color:var(--text-muted);">${item.minMax}</div>
      </div>
    `;
    btn.addEventListener('click', () => onSelect(item.id));
    container.appendChild(btn);
  }
}

function renderSamplesTab(body, state, uiContext) {
  if (state.tables.length === 0) {
    body.innerHTML = `<div class="panel-section"><p style="margin:0;color:var(--text-muted);">Erstelle zuerst mindestens eine Tabelle, um Beispieldatensätze einzutragen.</p></div>`;
    return;
  }

  const targetTable =
    findTable(state, uiContext.selectedTableId) || state.tables[0];

  const selectorSec = document.createElement('div');
  selectorSec.className = 'panel-section';
  selectorSec.innerHTML = `
    <div class="panel-section-title">
      <span>Tabelle wählen</span>
      <button type="button" class="btn btn-sm btn-primary" id="samp-add-row">+ Zeile</button>
    </div>
    <select class="select" id="samp-table-select">
      ${state.tables
        .map(
          (t) =>
            `<option value="${t.id}" ${t.id === targetTable.id ? 'selected' : ''}>${escHtml(
              t.name
            )} (${t.sampleRows.length} Zeilen)</option>`
        )
        .join('')}
    </select>
    <div class="field-row-inline" style="justify-content:space-between;">
      <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-size:12px;">
        <input type="checkbox" id="samp-show-on-card" ${targetTable.showSampleRows ? 'checked' : ''} />
        Auf Tabellenkarte anzeigen
      </label>
      <button type="button" class="btn btn-sm" id="samp-clear-rows" ${
        targetTable.sampleRows.length === 0 ? 'disabled' : ''
      }>Leeren</button>
    </div>
  `;

  selectorSec.querySelector('#samp-table-select').addEventListener('change', (e) => {
    uiContext.onSelectTable(e.target.value);
  });
  selectorSec.querySelector('#samp-add-row').addEventListener('click', () => {
    uiContext.onAddSampleRow(targetTable.id);
  });
  selectorSec.querySelector('#samp-show-on-card').addEventListener('change', (e) => {
    uiContext.commitChange(() => {
      targetTable.showSampleRows = e.target.checked;
      if (e.target.checked) state.meta.showSampleData = true;
    });
  });
  selectorSec.querySelector('#samp-clear-rows').addEventListener('click', () => {
    uiContext.commitChange(() => {
      targetTable.sampleRows = [];
    });
  });

  body.appendChild(selectorSec);

  const gridSec = document.createElement('div');
  gridSec.className = 'sample-grid-wrap';

  if (targetTable.columns.length === 0) {
    gridSec.innerHTML = `<p style="padding:12px;margin:0;color:var(--text-muted);">Diese Tabelle hat noch keine Spalten.</p>`;
    body.appendChild(gridSec);
    return;
  }

  const tbl = document.createElement('table');
  tbl.className = 'sample-grid';

  const thead = document.createElement('thead');
  const headTr = document.createElement('tr');
  for (const col of targetTable.columns) {
    const th = document.createElement('th');
    const tag = col.pk ? ' [PK]' : col.fk ? ' [FK]' : '';
    th.textContent = `${col.name}${tag}`;
    th.title = `${col.name} (${col.type})`;
    headTr.appendChild(th);
  }
  const actTh = document.createElement('th');
  actTh.style.width = '28px';
  headTr.appendChild(actTh);
  thead.appendChild(headTr);
  tbl.appendChild(thead);

  const tbody = document.createElement('tbody');
  const warnings = [];

  for (const row of targetTable.sampleRows) {
    const tr = document.createElement('tr');
    for (const col of targetTable.columns) {
      const td = document.createElement('td');
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'sample-cell-input';
      inp.dataset.sampleCell = `insp:${targetTable.id}:${row.id}:${col.id}`;
      const val = row.values?.[col.id] ?? '';
      inp.value = val;

      const check = checkForeignKeyIntegrity(state, targetTable.id, col.id, val);
      if (!check.valid) {
        inp.classList.add('sample-cell-invalid');
        inp.title = check.reason;
        warnings.push(check.reason);
      }

      const fkRef = col.fk ? getReferencedColumn(state, targetTable.id, col.id) : null;
      if (fkRef && fkRef.table.sampleRows.length > 0) {
        const dlId = `insp_dl_${targetTable.id}_${col.id}`;
        let dl = body.querySelector(`#${dlId}`);
        if (!dl) {
          dl = document.createElement('datalist');
          dl.id = dlId;
          body.appendChild(dl);
        }
        dl.innerHTML = fkRef.table.sampleRows
          .map((r) => `<option value="${escHtml(r.values?.[fkRef.col.id] ?? '')}"></option>`)
          .join('');
        inp.setAttribute('list', dlId);
      }

      inp.addEventListener('change', (e) => {
        uiContext.onUpdateSampleCell(targetTable.id, row.id, col.id, e.target.value);
      });
      td.appendChild(inp);
      tr.appendChild(td);
    }

    const delTd = document.createElement('td');
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-sm btn-icon';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => {
      uiContext.onDeleteSampleRow(targetTable.id, row.id);
    });
    delTd.appendChild(delBtn);
    tr.appendChild(delTd);
    tbody.appendChild(tr);
  }

  tbl.appendChild(tbody);
  gridSec.appendChild(tbl);
  body.appendChild(gridSec);

  if (warnings.length > 0) {
    const warnBox = document.createElement('div');
    warnBox.className = 'panel-section';
    warnBox.style.background = 'var(--warning-soft)';
    warnBox.style.borderColor = 'var(--warning)';
    warnBox.innerHTML = `
      <div class="panel-section-title" style="color:var(--warning);">Referenzielle Integrität</div>
      <div style="font-size:11.5px;line-height:1.4;">${escHtml(warnings[0])}</div>
    `;
    body.appendChild(warnBox);
  }
}

function renderSqlTab(body, state, uiContext) {
  const sqlCode = generateSql(state, state.meta.sqlDialect, true);

  const sec = document.createElement('div');
  sec.className = 'panel-section';
  sec.innerHTML = `
    <div class="panel-section-title">SQL-Export (DDL & INSERT)</div>
    <div class="field-row">
      <label class="field-label" for="sql-dialect-sel">SQL-Dialekt</label>
      <select id="sql-dialect-sel" class="select">
        <option value="mysql" ${state.meta.sqlDialect === 'mysql' ? 'selected' : ''}>MySQL / MariaDB</option>
        <option value="postgresql" ${state.meta.sqlDialect === 'postgresql' ? 'selected' : ''}>PostgreSQL</option>
        <option value="sqlite" ${state.meta.sqlDialect === 'sqlite' ? 'selected' : ''}>SQLite</option>
      </select>
    </div>
    <div class="field-row-inline" style="justify-content:space-between;">
      <button type="button" class="btn btn-sm btn-primary" id="sql-copy-btn">Kopieren</button>
      <button type="button" class="btn btn-sm" id="sql-dl-btn">.sql herunterladen</button>
    </div>
  `;

  const pre = document.createElement('pre');
  pre.className = 'code-preview';
  pre.textContent = sqlCode;

  sec.querySelector('#sql-dialect-sel').addEventListener('change', (e) => {
    uiContext.commitChange(() => {
      state.meta.sqlDialect = e.target.value;
    });
  });
  sec.querySelector('#sql-copy-btn').addEventListener('click', () => {
    uiContext.onCopyText(sqlCode, 'SQL-Code in Zwischenablage kopiert');
  });
  sec.querySelector('#sql-dl-btn').addEventListener('click', () => {
    uiContext.onDownloadSql(sqlCode);
  });

  body.append(sec, pre);
}

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
