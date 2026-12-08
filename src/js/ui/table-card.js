// Table Card DOM renderer with inline schema editing, column ports, and collapsible sample rows

import { checkForeignKeyIntegrity, getReferencedColumn } from '../core/state.js';

export function renderTableCardsLayer(layerEl, state, uiContext) {
  layerEl.innerHTML = '';

  for (const table of state.tables) {
    const card = document.createElement('div');
    card.className = 'table-card';
    if (table.isWeak) card.classList.add('weak-entity');
    if (uiContext.selectedTableId === table.id) card.classList.add('selected');
    if (uiContext.connectSource && uiContext.connectSource.tableId === table.id) {
      card.classList.add('connecting-active');
    }

    card.dataset.tableId = table.id;
    card.style.left = `${table.x}px`;
    card.style.top = `${table.y}px`;
    if (Number.isFinite(table.width)) {
      card.style.width = `${table.width}px`;
      card.classList.add('feste-breite');
    }

    // Header
    const header = document.createElement('div');
    header.className = 'table-header';
    header.style.background = table.color || '#2563eb';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'table-title-wrap';

    const titleEl = document.createElement('span');
    titleEl.className = 'table-title-text';
    titleEl.textContent = table.name;
    titleEl.title = 'Doppelklick zum Umbenennen';
    titleEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      startInlineTextEdit(titleEl, table.name, 'table-title-edit', (newVal) => {
        const clean = newVal.trim();
        if (clean && clean !== table.name) {
          uiContext.commitChange(() => {
            table.name = clean;
          });
        }
      });
    });
    titleWrap.appendChild(titleEl);

    if (table.isWeak) {
      const weakTag = document.createElement('span');
      weakTag.style.cssText =
        'font-size:10px;padding:1px 5px;border-radius:4px;background:rgba(255,255,255,0.24);font-weight:700;';
      weakTag.textContent = 'schwach';
      weakTag.title = 'Schwache Entität';
      titleWrap.appendChild(weakTag);
    }

    const actions = document.createElement('div');
    actions.className = 'table-header-actions';

    const addColBtn = document.createElement('button');
    addColBtn.type = 'button';
    addColBtn.className = 'table-icon-btn';
    addColBtn.textContent = '+';
    addColBtn.title = 'Spalte hinzufügen';
    addColBtn.addEventListener('mousedown', (e) => e.stopPropagation());
    addColBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      uiContext.onAddColumn(table.id);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'table-icon-btn';
    delBtn.textContent = '×';
    delBtn.title = 'Tabelle löschen';
    delBtn.addEventListener('mousedown', (e) => e.stopPropagation());
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      uiContext.onDeleteTable(table.id);
    });

    actions.append(addColBtn, delBtn);
    header.append(titleWrap, actions);

    // Drag table by header
    header.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.tagName === 'INPUT') return;
      e.stopPropagation();
      uiContext.onStartTableDrag(table.id, e);
    });

    card.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      uiContext.onSelectTable(table.id);
    });

    card.appendChild(header);

    // Columns
    const colsWrap = document.createElement('div');
    colsWrap.className = 'table-columns';

    for (const col of table.columns) {
      const row = document.createElement('div');
      row.className = 'column-row';
      row.dataset.colId = col.id;

      if (
        uiContext.highlightedColumns &&
        uiContext.highlightedColumns.has(`${table.id}:${col.id}`)
      ) {
        row.classList.add('highlight-link');
      }

      // Click row in connect-mode to link columns without dragging
      row.addEventListener('click', (e) => {
        if (!uiContext.connectMode) return;
        e.stopPropagation();
        uiContext.onPortClick(table.id, col.id, e);
      });

      const leftPort = createPortElement(table.id, col.id, 'left', uiContext);
      const rightPort = createPortElement(table.id, col.id, 'right', uiContext);
      row.append(leftPort, rightPort);

      const leftSide = document.createElement('div');
      leftSide.className = 'column-left';

      // Key badges (clickable to toggle PK / FK directly on the card)
      if (col.pk) {
        leftSide.appendChild(
          makeBadge('PK', 'pk', 'Primärschlüssel (Klick zum Umschalten)', () => {
            uiContext.commitChange(() => {
              col.pk = !col.pk;
              if (col.pk) col.nn = true;
            });
          })
        );
      }
      if (col.fk) {
        leftSide.appendChild(
          makeBadge('FK', 'fk', 'Fremdschlüssel (Klick zum Umschalten)', () => {
            uiContext.commitChange(() => {
              col.fk = !col.fk;
            });
          })
        );
      }
      if (!col.pk && !col.fk && col.uq) {
        leftSide.appendChild(makeBadge('UQ', 'uq', 'Unique', null));
      }

      const nameSpan = document.createElement('span');
      nameSpan.className = `column-name${col.pk ? ' is-pk' : ''}`;
      nameSpan.textContent = col.name;
      nameSpan.title = 'Doppelklick zum Bearbeiten des Spaltennamens';
      nameSpan.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        startInlineTextEdit(nameSpan, col.name, 'col-inline-input', (val) => {
          const clean = val.trim();
          if (clean && clean !== col.name) {
            uiContext.commitChange(() => {
              col.name = clean;
            });
          }
        });
      });
      leftSide.appendChild(nameSpan);

      const rightSide = document.createElement('div');
      rightSide.className = 'column-right';

      const hoverActs = document.createElement('span');
      hoverActs.className = 'col-hover-actions';

      const pkToggle = document.createElement('button');
      pkToggle.type = 'button';
      pkToggle.className = `col-mini-btn${col.pk ? ' active-pk' : ''}`;
      pkToggle.textContent = 'PK';
      pkToggle.title = 'Primärschlüssel umschalten';
      pkToggle.addEventListener('mousedown', (e) => e.stopPropagation());
      pkToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        uiContext.commitChange(() => {
          col.pk = !col.pk;
          if (col.pk) col.nn = true;
        });
      });

      const fkToggle = document.createElement('button');
      fkToggle.type = 'button';
      fkToggle.className = `col-mini-btn${col.fk ? ' active-fk' : ''}`;
      fkToggle.textContent = 'FK';
      fkToggle.title = 'Fremdschlüssel umschalten';
      fkToggle.addEventListener('mousedown', (e) => e.stopPropagation());
      fkToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        uiContext.commitChange(() => {
          col.fk = !col.fk;
        });
      });

      const delColBtn = document.createElement('button');
      delColBtn.type = 'button';
      delColBtn.className = 'col-mini-btn';
      delColBtn.textContent = '×';
      delColBtn.title = 'Spalte löschen';
      delColBtn.addEventListener('mousedown', (e) => e.stopPropagation());
      delColBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        uiContext.onDeleteColumn(table.id, col.id);
      });

      hoverActs.append(pkToggle, fkToggle, delColBtn);
      rightSide.appendChild(hoverActs);

      if (col.nn && !col.pk) {
        const nnBadge = document.createElement('span');
        nnBadge.className = 'key-badge nn';
        nnBadge.textContent = 'NN';
        nnBadge.title = 'NOT NULL';
        rightSide.appendChild(nnBadge);
      }

      const typePill = document.createElement('span');
      typePill.className = 'column-type';
      typePill.textContent = col.type;
      typePill.title = 'Doppelklick zum Ändern des Datentyps';
      typePill.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        startInlineTextEdit(
          typePill,
          col.type,
          'col-inline-input type-input',
          (val) => {
            const clean = val.trim();
            if (clean && clean !== col.type) {
              uiContext.commitChange(() => {
                col.type = clean;
              });
            }
          },
          'erd-datatype-list'
        );
      });
      rightSide.appendChild(typePill);

      row.append(leftSide, rightSide);
      colsWrap.appendChild(row);
    }

    card.appendChild(colsWrap);

    // Compact Sample Data Preview on Card
    if (state.meta.showSampleData && table.showSampleRows) {
      card.appendChild(renderCardSampleSection(state, table, uiContext));
    }

    // Card Footer Bar
    const footer = document.createElement('div');
    footer.className = 'table-footer-bar';

    const footerAddCol = document.createElement('button');
    footerAddCol.type = 'button';
    footerAddCol.className = 'table-footer-btn';
    footerAddCol.textContent = '+ Spalte';
    footerAddCol.addEventListener('mousedown', (e) => e.stopPropagation());
    footerAddCol.addEventListener('click', (e) => {
      e.stopPropagation();
      uiContext.onAddColumn(table.id);
    });

    const footerDataBtn = document.createElement('button');
    footerDataBtn.type = 'button';
    footerDataBtn.className = 'table-footer-btn';
    const rowCount = table.sampleRows.length;
    footerDataBtn.textContent = table.showSampleRows
      ? `Daten (${rowCount}) ▾`
      : `Daten (${rowCount}) ▸`;
    footerDataBtn.title = 'Beispieldatensätze in dieser Tabelle ein-/ausblenden';
    footerDataBtn.addEventListener('mousedown', (e) => e.stopPropagation());
    footerDataBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      uiContext.onToggleTableSamples(table.id);
    });

    footer.append(footerAddCol, footerDataBtn);
    card.appendChild(footer);

    // griff unten rechts statt am ganzen rand, damit die verbindungspunkte rechts frei bleiben
    const breitenGriff = document.createElement('div');
    breitenGriff.className = 'tabellen-breiten-griff';
    breitenGriff.title = 'Ziehen ändert die Breite, Doppelklick setzt sie zurück';
    breitenGriff.addEventListener('mousedown', (ereignis) =>
    {
        if (ereignis.button !== 0) return;

        ereignis.stopPropagation();
        ereignis.preventDefault();
        // detail zählt die klicks, so klappt der doppelklick auch wenn die karte dazwischen neu gezeichnet wird
        if (ereignis.detail >= 2)
        {
            uiContext.onTabellenBreiteZuruecksetzen(table.id);
            return;
        }
        uiContext.onTabellenBreiteZiehenStarten(table.id, ereignis);
    });
    card.appendChild(breitenGriff);

    layerEl.appendChild(card);
  }
}

function createPortElement(tableId, colId, side, uiContext) {
  const port = document.createElement('div');
  port.className = `col-port ${side}`;
  port.title = 'Ziehen oder klicken, um Beziehung zu verbinden';
  if (
    uiContext.connectSource &&
    uiContext.connectSource.tableId === tableId &&
    uiContext.connectSource.colId === colId
  ) {
    port.classList.add('port-selected');
  }

  port.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    uiContext.onStartPortDrag(tableId, colId, side, e);
  });

  port.addEventListener('mouseup', (e) => {
    if (!uiContext.isDraggingPort) return;
    e.stopPropagation();
    uiContext.onFinishPortDrag(tableId, colId);
  });

  return port;
}

function makeBadge(text, variant, title, onClick) {
  const el = document.createElement('span');
  el.className = `key-badge ${variant}`;
  el.textContent = text;
  el.title = title;
  if (onClick) {
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
  }
  return el;
}

function renderCardSampleSection(state, table, uiContext) {
  const section = document.createElement('div');
  section.className = 'card-sample-section';

  const header = document.createElement('div');
  header.className = 'card-sample-header';
  const label = document.createElement('span');
  label.textContent = `Beispieldaten (${table.sampleRows.length})`;

  const addRowBtn = document.createElement('button');
  addRowBtn.type = 'button';
  addRowBtn.className = 'table-footer-btn';
  addRowBtn.textContent = '+ Zeile';
  addRowBtn.addEventListener('mousedown', (e) => e.stopPropagation());
  addRowBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    uiContext.onAddSampleRow(table.id);
  });

  header.append(label, addRowBtn);
  section.appendChild(header);

  if (table.sampleRows.length === 0 || table.columns.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'font-size:11px;color:var(--text-muted);padding:2px 2px;';
    empty.textContent = 'Noch keine Zeilen – Klick auf "+ Zeile"';
    section.appendChild(empty);
    return section;
  }

  const wrap = document.createElement('div');
  wrap.className = 'card-sample-table-wrap';
  const tbl = document.createElement('table');
  tbl.className = 'card-sample-table';

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  // Compute natural character width per column so short IDs stay compact and dates/names fit cleanly
  const colCharWidths = new Map();
  for (const col of table.columns) {
    let maxLen = Math.min(col.name.length, 12);
    for (const row of table.sampleRows) {
      const len = String(row.values?.[col.id] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    colCharWidths.set(col.id, Math.min(18, Math.max(3, maxLen + 1)));

    const th = document.createElement('th');
    th.textContent = col.name;
    headRow.appendChild(th);
  }
  const thDel = document.createElement('th');
  thDel.className = 'card-sample-del-col';
  headRow.appendChild(thDel);
  thead.appendChild(headRow);
  tbl.appendChild(thead);

  const tbody = document.createElement('tbody');
  const createdLists = new Set();
  for (const row of table.sampleRows) {
    const tr = document.createElement('tr');
    for (const col of table.columns) {
      const td = document.createElement('td');
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'card-sample-input';
      input.style.width = `${colCharWidths.get(col.id) || 6}ch`;
      input.dataset.sampleCell = `${table.id}:${row.id}:${col.id}`;
      const val = row.values?.[col.id] ?? '';
      input.value = val;

      const fkCheck = checkForeignKeyIntegrity(state, table.id, col.id, val);
      if (!fkCheck.valid) {
        input.classList.add('fk-missing');
        input.title = fkCheck.reason;
      }

      // Provide quick datalist suggestions for FK columns (once per column)
      const fkRef = col.fk ? getReferencedColumn(state, table.id, col.id) : null;
      if (fkRef && fkRef.table.sampleRows.length > 0) {
        const listId = `fk_dl_${table.id}_${col.id}`;
        if (!createdLists.has(listId)) {
          createdLists.add(listId);
          const dl = document.createElement('datalist');
          dl.id = listId;
          dl.innerHTML = fkRef.table.sampleRows
            .map((pr) => `<option value="${escapeAttr(pr.values?.[fkRef.col.id] ?? '')}"></option>`)
            .join('');
          section.appendChild(dl);
        }
        input.setAttribute('list', listId);
      }

      input.addEventListener('mousedown', (e) => e.stopPropagation());
      input.addEventListener('change', (e) => {
        uiContext.onUpdateSampleCell(table.id, row.id, col.id, e.target.value);
      });
      td.appendChild(input);
      tr.appendChild(td);
    }

    const tdDel = document.createElement('td');
    tdDel.className = 'card-sample-del-col';
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'table-footer-btn card-sample-del-btn';
    delBtn.textContent = '×';
    delBtn.title = 'Zeile löschen';
    delBtn.addEventListener('mousedown', (e) => e.stopPropagation());
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      uiContext.onDeleteSampleRow(table.id, row.id);
    });
    tdDel.appendChild(delBtn);
    tr.appendChild(tdDel);
    tbody.appendChild(tr);
  }
  tbl.appendChild(tbody);
  wrap.appendChild(tbl);
  section.appendChild(wrap);
  return section;
}

function escapeAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function startInlineTextEdit(targetEl, initialValue, inputClass, onCommit, listId = null) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = inputClass;
  input.value = initialValue;
  if (listId) input.setAttribute('list', listId);

  let finished = false;
  const finish = (commit) => {
    if (finished) return;
    finished = true;
    const val = input.value;
    if (input.parentNode) {
      input.replaceWith(targetEl);
    }
    if (commit) {
      onCommit(val);
    }
  };

  input.addEventListener('mousedown', (e) => e.stopPropagation());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));

  targetEl.replaceWith(input);
  input.focus();
  input.select();
}
