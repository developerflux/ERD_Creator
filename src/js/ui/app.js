// Main Application Controller: State store, Pan/Zoom, Drag-and-Drop, Exports, Shortcuts

import { autoLayoutTables } from '../core/auto-layout.js';
import { DATA_TYPE_PRESETS, TABELLEN_HOECHST_BREITE, TABELLEN_MINDEST_BREITE } from '../core/constants.js';
import {
  addSampleRow,
  createColumn,
  createEmptyState,
  createRelationSmart,
  createTable,
  deepClone,
  deleteColumnById,
  deleteTableById,
  findTable,
  HistoryManager,
  makeUniqueTableName,
  moveColumnOrder,
  normalizeDiagram,
  resolveManyToManyRelation,
} from '../core/state.js';
import { BUILTIN_EXAMPLES } from '../data/examples.js';
import { generateSql } from '../export/sql.js';
import { buildStandaloneSvg, renderSvgToPngBlob } from '../export/svg-png.js';
import {
  clearDraftEdge,
  fitViewportToDiagram,
  measureRenderedTableRects,
  renderDraftEdge,
  renderEdgePopover,
  renderEdgesSvg,
  renderLegendOverlay,
} from './canvas.js';
import { renderInspector } from './inspector.js';
import { LegendeGroesseAendern } from './LegendeGroesseAendern.js';
import { SeitenleisteGroesseAendern } from './SeitenleisteGroesseAendern.js';
import { openHelpModal, openQuickImportModal } from './modals.js';
import { renderTableCardsLayer } from './table-card.js';

const STORAGE_KEY = 'erd_werkstatt_state_v1';

export function initErdApp() {
  const history = new HistoryManager(60);
  let state = loadInitialState();

  const uiState = {
    selectedTableId: state.tables[0]?.id || null,
    selectedRelationId: null,
    inspectorTab: 'properties',
    inspectorCollapsed: false,
    connectMode: false,
    connectSource: null,
    isDraggingPort: false,
    portDragStartWorld: null,
  };

  // DOM References
  const els = {
    titleInput: document.getElementById('diagram-title-input'),
    btnAddTable: document.getElementById('btn-add-table'),
    btnConnectMode: document.getElementById('btn-connect-mode'),
    btnAutoLayout: document.getElementById('btn-auto-layout'),
    btnToggleSamples: document.getElementById('btn-toggle-samples'),
    btnToggleCardText: document.getElementById('btn-toggle-card-text'),
    btnToggleLegend: document.getElementById('btn-toggle-legend'),
    btnUndo: document.getElementById('btn-undo'),
    btnRedo: document.getElementById('btn-redo'),
    btnPresentation: document.getElementById('btn-presentation'),
    btnExitPresentation: document.getElementById('btn-exit-presentation'),
    btnPresSamples: document.getElementById('btn-pres-samples'),
    btnToggleInspector: document.getElementById('btn-toggle-inspector'),
    btnHelp: document.getElementById('btn-help'),
    themeButtons: document.querySelectorAll('[data-theme-choice]'),

    examplesMenu: document.getElementById('examples-menu-items'),
    btnNewEmpty: document.getElementById('btn-new-empty'),
    btnQuickImport: document.getElementById('btn-quick-import'),
    btnLoadJson: document.getElementById('btn-load-json'),
    jsonFileInput: document.getElementById('json-file-input'),

    btnExportSvg: document.getElementById('btn-export-svg'),
    btnExportPng: document.getElementById('btn-export-png'),
    btnExportSql: document.getElementById('btn-export-sql'),
    btnExportJson: document.getElementById('btn-export-json'),

    viewport: document.getElementById('canvas-viewport'),
    world: document.getElementById('canvas-world'),
    edgesSvg: document.getElementById('edges-svg'),
    tablesLayer: document.getElementById('tables-layer'),
    edgePopover: document.getElementById('edge-popover'),
    legendOverlay: document.getElementById('canvas-legend'),
    connectBanner: document.getElementById('connect-banner'),
    connectBannerText: document.getElementById('connect-banner-text'),
    btnCancelConnect: document.getElementById('btn-cancel-connect'),

    zoomOut: document.getElementById('btn-zoom-out'),
    zoomReset: document.getElementById('btn-zoom-reset'),
    zoomIn: document.getElementById('btn-zoom-in'),
    zoomFit: document.getElementById('btn-zoom-fit'),
    statusPill: document.getElementById('canvas-status-pill'),

    inspector: document.getElementById('inspector-panel'),
    modalRoot: document.getElementById('modal-root'),
    toastContainer: document.getElementById('toast-container'),
    datatypeList: document.getElementById('erd-datatype-list'),
    presentationBar: document.getElementById('presentation-exit-bar'),
  };

  // Populate datatype autocomplete list
  if (els.datatypeList) {
    els.datatypeList.innerHTML = DATA_TYPE_PRESETS.map((t) => `<option value="${t}"></option>`).join('');
  }

  // seitenleiste per ziehgriff in der breite veränderbar machen
  new SeitenleisteGroesseAendern(document.getElementById('inspector-resizer'), els.inspector);
  // legende per eckgriff vergrößern oder verkleinern
  new LegendeGroesseAendern(els.legendOverlay);

  // Populate built-in classroom examples menu
  if (els.examplesMenu) {
    els.examplesMenu.innerHTML = BUILTIN_EXAMPLES.map(
      (ex) => `
      <button type="button" class="dropdown-item" data-example-id="${ex.id}">
        <span>
          <strong style="display:block;">${ex.name}</strong>
          <small>${ex.description}</small>
        </span>
      </button>`
    ).join('');

    els.examplesMenu.querySelectorAll('[data-example-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = BUILTIN_EXAMPLES.find((e) => e.id === btn.dataset.exampleId);
        if (!found) return;
        closeAllDropdowns();
        commitChange(() => {
          state = normalizeDiagram(deepClone(found.diagram));
          uiState.selectedTableId = state.tables[0]?.id || null;
          uiState.selectedRelationId = null;
        });
        fitViewportToDiagram(els.viewport, els.tablesLayer, state);
        applyTransform();
        showToast(`Beispiel "${found.name}" geladen`);
      });
    });
  }

  let currentRoutes = [];

  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in restricted private contexts
    }
  }

  function showToast(message) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = message;
    els.toastContainer.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.meta.theme || 'light');
    els.themeButtons.forEach((b) => {
      b.classList.toggle('active', b.dataset.themeChoice === state.meta.theme);
    });
  }

  function applyTransform() {
    els.viewport.scrollLeft = 0;
    els.viewport.scrollTop = 0;
    const { x, y, zoom } = state.viewport;
    els.world.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    const gridSize = 24 * zoom;
    els.viewport.style.backgroundSize = `${gridSize}px ${gridSize}px`;
    els.viewport.style.backgroundPosition = `${x}px ${y}px`;
    els.zoomReset.textContent = `${Math.round(zoom * 100)}%`;
  }

  function screenToWorld(clientX, clientY) {
    const rect = els.viewport.getBoundingClientRect();
    return {
      x: (clientX - rect.left - state.viewport.x) / state.viewport.zoom,
      y: (clientY - rect.top - state.viewport.y) / state.viewport.zoom,
    };
  }

  function updateToolbarStates() {
    if (document.activeElement !== els.titleInput) {
      els.titleInput.value = state.meta.title || '';
    }
    els.btnUndo.disabled = !history.canUndo();
    els.btnRedo.disabled = !history.canRedo();
    els.btnConnectMode.classList.toggle('btn-active', uiState.connectMode);
    els.viewport.classList.toggle('connect-mode', uiState.connectMode);

    els.btnToggleSamples.classList.toggle('btn-active', state.meta.showSampleData);
    els.btnToggleCardText.classList.toggle('btn-active', state.meta.showCardinalityText);
    els.btnToggleLegend.classList.toggle('btn-active', state.meta.showLegend);
    els.btnToggleInspector.classList.toggle('btn-active', !uiState.inspectorCollapsed);
    els.inspector.classList.toggle('collapsed', uiState.inspectorCollapsed);

    els.statusPill.textContent = `${state.tables.length} Tabellen · ${state.relations.length} Beziehungen`;

    if (uiState.connectMode) {
      els.connectBanner.hidden = false;
      if (uiState.connectSource) {
        const t = findTable(state, uiState.connectSource.tableId);
        const c = t?.columns.find((col) => col.id === uiState.connectSource.colId);
        els.connectBannerText.textContent = `Quelle: ${t?.name}.${c?.name} – Zielspalte anklicken`;
      } else {
        els.connectBannerText.textContent = 'Verbinden-Modus: Quellspalte anklicken (Esc zum Abbrechen)';
      }
    } else {
      els.connectBanner.hidden = true;
    }
  }

  function getHighlightedColumnsSet() {
    const set = new Set();
    if (uiState.selectedRelationId) {
      const rel = state.relations.find((r) => r.id === uiState.selectedRelationId);
      if (rel) {
        set.add(`${rel.sourceTableId}:${rel.sourceColId}`);
        set.add(`${rel.targetTableId}:${rel.targetColId}`);
      }
    }
    if (uiState.connectSource) {
      set.add(`${uiState.connectSource.tableId}:${uiState.connectSource.colId}`);
    }
    return set;
  }

  const uiContext = {
    get selectedTableId() {
      return uiState.selectedTableId;
    },
    get selectedRelationId() {
      return uiState.selectedRelationId;
    },
    get inspectorTab() {
      return uiState.inspectorTab;
    },
    get connectMode() {
      return uiState.connectMode;
    },
    get connectSource() {
      return uiState.connectSource;
    },
    get isDraggingPort() {
      return uiState.isDraggingPort;
    },
    get highlightedColumns() {
      return getHighlightedColumnsSet();
    },

    commitChange,
    onChangeInspectorTab(tab) {
      uiState.inspectorTab = tab;
      uiState.inspectorCollapsed = false;
      renderAll();
    },
    onSelectTable(tableId) {
      if (uiState.selectedTableId === tableId && uiState.selectedRelationId === null) return;
      uiState.selectedTableId = tableId;
      uiState.selectedRelationId = null;
      renderAll();
    },
    onSelectRelation(relId) {
      uiState.selectedRelationId = relId;
      uiState.selectedTableId = null;
      uiState.inspectorTab = 'properties';
      renderAll();
    },
    onAddTable(pos = null) {
      let created;
      commitChange(() => {
        const vpCenter = pos || screenToWorld(
          els.viewport.getBoundingClientRect().left + els.viewport.clientWidth * 0.45,
          els.viewport.getBoundingClientRect().top + els.viewport.clientHeight * 0.42
        );
        created = createTable(state, {
          x: Math.max(20, Math.round(vpCenter.x - 130)),
          y: Math.max(20, Math.round(vpCenter.y - 70)),
        });
        uiState.selectedTableId = created.id;
        uiState.selectedRelationId = null;
      });
    },
    onDeleteTable(tableId) {
      commitChange(() => {
        deleteTableById(state, tableId);
        if (uiState.selectedTableId === tableId) uiState.selectedTableId = null;
        if (uiState.connectSource?.tableId === tableId) uiState.connectSource = null;
        if (
          uiState.selectedRelationId &&
          !state.relations.some((r) => r.id === uiState.selectedRelationId)
        ) {
          uiState.selectedRelationId = null;
        }
      });
    },
    onDuplicateTable(tableId) {
      const orig = findTable(state, tableId);
      if (!orig) return;
      commitChange(() => {
        const copyCols = orig.columns.map(({ id: _oldId, ...rest }) => createColumn(rest));
        const dup = createTable(state, {
          name: makeUniqueTableName(state, `${orig.name}_kopie`),
          x: orig.x + 40,
          y: orig.y + 40,
          color: orig.color,
          isWeak: orig.isWeak,
          columns: copyCols,
          sampleRows: [],
        });
        uiState.selectedTableId = dup.id;
      });
    },
    onAddColumn(tableId) {
      const tbl = findTable(state, tableId);
      if (!tbl) return;
      commitChange(() => {
        tbl.columns.push(createColumn({ name: `spalte_${tbl.columns.length + 1}`, type: 'VARCHAR(100)' }));
        uiState.selectedTableId = tableId;
        uiState.selectedRelationId = null;
      });
    },
    onDeleteColumn(tableId, colId) {
      commitChange(() => {
        deleteColumnById(state, tableId, colId);
        if (uiState.connectSource?.tableId === tableId && uiState.connectSource?.colId === colId) {
          uiState.connectSource = null;
        }
        if (
          uiState.selectedRelationId &&
          !state.relations.some((r) => r.id === uiState.selectedRelationId)
        ) {
          uiState.selectedRelationId = null;
        }
      });
    },
    onMoveColumn(tableId, colId, dir) {
      commitChange(() => {
        moveColumnOrder(state, tableId, colId, dir);
      });
    },
    onToggleTableSamples(tableId) {
      const tbl = findTable(state, tableId);
      if (!tbl) return;
      commitChange(() => {
        tbl.showSampleRows = !tbl.showSampleRows;
        if (tbl.showSampleRows) state.meta.showSampleData = true;
      });
    },
    onAddSampleRow(tableId) {
      commitChange(() => {
        addSampleRow(state, tableId);
        state.meta.showSampleData = true;
      });
    },
    onUpdateSampleCell(tableId, rowId, colId, value) {
      const tbl = findTable(state, tableId);
      const row = tbl?.sampleRows.find((r) => r.id === rowId);
      if (!row) return;
      commitChange(() => {
        row.values[colId] = value;
      });
    },
    onDeleteSampleRow(tableId, rowId) {
      const tbl = findTable(state, tableId);
      if (!tbl) return;
      commitChange(() => {
        tbl.sampleRows = tbl.sampleRows.filter((r) => r.id !== rowId);
      });
    },
    onDeleteRelation(relId) {
      commitChange(() => {
        state.relations = state.relations.filter((r) => r.id !== relId);
        if (uiState.selectedRelationId === relId) uiState.selectedRelationId = null;
      });
    },
    onSwapRelation(relId) {
      const rel = state.relations.find((r) => r.id === relId);
      if (!rel) return;
      commitChange(() => {
        const tmpT = rel.sourceTableId;
        const tmpC = rel.sourceColId;
        const tmpCard = rel.sourceCard;
        const tmpSide = rel.sourceSide;
        rel.sourceTableId = rel.targetTableId;
        rel.sourceColId = rel.targetColId;
        rel.sourceCard = rel.targetCard;
        rel.sourceSide = rel.targetSide;
        rel.targetTableId = tmpT;
        rel.targetColId = tmpC;
        rel.targetCard = tmpCard;
        rel.targetSide = tmpSide;
      });
    },
    onResolveManyToMany(relId) {
      commitChange(() => {
        const junction = resolveManyToManyRelation(state, relId);
        if (junction) {
          uiState.selectedRelationId = null;
          uiState.selectedTableId = junction.id;
          showToast(`Zwischentabelle "${junction.name}" erstellt`);
        }
      });
    },
    onAutoLayout() {
      commitChange(() => {
        autoLayoutTables(state);
      });
      fitViewportToDiagram(els.viewport, els.tablesLayer, state);
      applyTransform();
      renderEdgesOnly();
    },
    onRefreshEdgesOnly() {
      renderEdgesOnly();
    },
    onStartTableDrag,
    onTabellenBreiteZiehenStarten: tabellenBreiteZiehenStarten,
    onTabellenBreiteZuruecksetzen: tabellenBreiteZuruecksetzen,
    onStartPortDrag,
    onFinishPortDrag,
    onPortClick,
    onCopyText(text, toastMsg) {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast(toastMsg)).catch(() => {
          fallbackCopy(text);
          showToast(toastMsg);
        });
      } else {
        fallbackCopy(text);
        showToast(toastMsg);
      }
    },
    onDownloadSql(sqlCode) {
      downloadTextFile(`${slugifyTitle(state.meta.title)}.sql`, sqlCode, 'text/sql;charset=utf-8');
    },
  };

  function commitChange(mutator) {
    history.push(deepClone(state));
    mutator();
    saveToStorage();
    renderAll();
  }

  function renderEdgesOnly() {
    currentRoutes = renderEdgesSvg(els.edgesSvg, els.tablesLayer, state, uiContext);
    renderEdgePopover(els.edgePopover, els.viewport, state, currentRoutes, uiContext);
  }

  function renderAll() {
    const activeCellKey = document.activeElement?.dataset?.sampleCell || null;
    applyTheme();
    applyTransform();
    updateToolbarStates();
    renderTableCardsLayer(els.tablesLayer, state, uiContext);
    currentRoutes = renderEdgesSvg(els.edgesSvg, els.tablesLayer, state, uiContext);
    renderEdgePopover(els.edgePopover, els.viewport, state, currentRoutes, uiContext);
    renderLegendOverlay(els.legendOverlay, state);
    renderInspector(els.inspector, state, uiContext);
    if (activeCellKey) {
      const nextEl = document.querySelector(`[data-sample-cell="${activeCellKey}"]`);
      if (nextEl) nextEl.focus();
    }
  }

  // Table Dragging (60fps DOM + SVG route updates without destroying inputs)
  let dragState = null;

  function onStartTableDrag(tableId, mouseDownEvent) {
    const table = findTable(state, tableId);
    if (!table) return;
    uiState.selectedTableId = tableId;
    uiState.selectedRelationId = null;

    dragState = {
      type: 'table',
      tableId,
      snapshot: deepClone(state),
      startClientX: mouseDownEvent.clientX,
      startClientY: mouseDownEvent.clientY,
      origX: table.x,
      origY: table.y,
      moved: false,
    };
    renderAll();
  }

  // tabellenbreite ändern, läuft wie das verschieben über dragState und die fenster-mausereignisse
  function tabellenBreiteZiehenStarten(tabellenId, ereignis)
  {
      const tabelle = findTable(state, tabellenId);
      if (!tabelle) return;
      const karte = els.tablesLayer.querySelector(`[data-table-id="${tabellenId}"]`);
      if (!karte) return;

      dragState = {
          type: 'tabellenBreite',
          tableId: tabellenId,
          snapshot: deepClone(state),
          startClientX: ereignis.clientX,
          origWidth: karte.offsetWidth,
          moved: false,
      };

      // nur bei geänderter auswahl neu zeichnen, sonst würde der griff unter der maus ersetzt
      if (uiState.selectedTableId === tabellenId && uiState.selectedRelationId === null) return;
      uiState.selectedTableId = tabellenId;
      uiState.selectedRelationId = null;
      renderAll();
  }

  function tabellenBreiteZiehenBewegen(ereignis)
  {
      const tabelle = findTable(state, dragState.tableId);
      if (!tabelle) return;

      const verschiebung = (ereignis.clientX - dragState.startClientX) / state.viewport.zoom;
      if (Math.abs(verschiebung) > 2) dragState.moved = true;
      if (!dragState.moved) return;

      // auf das 8er-raster wie beim verschieben, damit kanten sauber ausgerichtet bleiben
      const gerasterteBreite = Math.round((dragState.origWidth + verschiebung) / 8) * 8;
      tabelle.width = Math.min(TABELLEN_HOECHST_BREITE, Math.max(TABELLEN_MINDEST_BREITE, gerasterteBreite));

      const karte = els.tablesLayer.querySelector(`[data-table-id="${tabelle.id}"]`);
      if (karte)
      {
          karte.style.width = `${tabelle.width}px`;
          karte.classList.add('feste-breite');
      }
      renderEdgesOnly();
  }

  function tabellenBreiteZiehenBeenden()
  {
      if (dragState.moved)
      {
          history.push(dragState.snapshot);
          saveToStorage();
          updateToolbarStates();
      }
      dragState = null;
  }

  function tabellenBreiteZuruecksetzen(tabellenId)
  {
      const tabelle = findTable(state, tabellenId);
      if (!tabelle || !Number.isFinite(tabelle.width)) return;

      commitChange(() =>
      {
          tabelle.width = null;
      });
  }

  // Port Dragging for Crow's Foot Connections
  function onStartPortDrag(tableId, colId, side, mouseDownEvent) {
    const rects = measureRenderedTableRects(els.tablesLayer, state);
    const tblRect = rects[tableId];
    const colRect = tblRect?.colRects?.[colId];
    if (!tblRect || !colRect) return;

    const startWorld = {
      x: side === 'left' ? tblRect.x : tblRect.x + tblRect.width,
      y: tblRect.y + colRect.offsetY + colRect.height / 2,
    };

    uiState.isDraggingPort = true;
    uiState.connectSource = { tableId, colId };
    uiState.portDragStartWorld = startWorld;
    dragState = {
      type: 'port',
      sourceTableId: tableId,
      sourceColId: colId,
      startWorld,
    };
    renderDraftEdge(els.edgesSvg, startWorld, screenToWorld(mouseDownEvent.clientX, mouseDownEvent.clientY));
  }

  function onFinishPortDrag(targetTableId, targetColId) {
    if (!dragState || dragState.type !== 'port') return;
    const { sourceTableId, sourceColId } = dragState;
    clearDraftEdge(els.edgesSvg);
    uiState.isDraggingPort = false;
    uiState.connectSource = null;
    dragState = null;

    if (sourceTableId === targetTableId && sourceColId === targetColId) {
      renderAll();
      return;
    }

    commitChange(() => {
      const rel = createRelationSmart(state, {
        sourceTableId,
        sourceColId,
        targetTableId,
        targetColId,
      });
      if (rel) {
        uiState.selectedRelationId = rel.id;
        uiState.selectedTableId = null;
        showToast('Krähenfuß-Verbindung erstellt');
      }
    });
  }

  function onPortClick(tableId, colId) {
    if (!uiState.connectSource) {
      uiState.connectSource = { tableId, colId };
      renderAll();
      return;
    }
    const src = uiState.connectSource;
    uiState.connectSource = null;
    if (src.tableId === tableId && src.colId === colId) {
      renderAll();
      return;
    }
    commitChange(() => {
      const rel = createRelationSmart(state, {
        sourceTableId: src.tableId,
        sourceColId: src.colId,
        targetTableId: tableId,
        targetColId: colId,
      });
      if (rel) {
        uiState.selectedRelationId = rel.id;
        uiState.selectedTableId = null;
        uiState.connectMode = false;
        showToast('Krähenfuß-Verbindung erstellt');
      }
    });
  }

  // Prevent HUD / Legend overlays inside viewport from bubbling to pan/deselect
  document.querySelectorAll('.canvas-hud-bottom-left, .canvas-legend, .connect-banner').forEach((overlay) => {
    overlay.addEventListener('mousedown', (e) => e.stopPropagation());
    overlay.addEventListener('dblclick', (e) => e.stopPropagation());
  });

  // Panning on Viewport Background
  els.viewport.addEventListener('mousedown', (e) => {
    closeAllDropdowns();
    if (e.button === 1 || e.button === 0) {
      // Clear selection when clicking empty canvas
      if (e.button === 0 && !e.shiftKey) {
        if (uiState.selectedTableId || uiState.selectedRelationId) {
          uiState.selectedTableId = null;
          uiState.selectedRelationId = null;
          renderAll();
        }
      }
      dragState = {
        type: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: state.viewport.x,
        origY: state.viewport.y,
      };
      els.viewport.classList.add('panning');
    }
  });

  els.viewport.addEventListener('dblclick', (e) => {
    if (e.target !== els.viewport && e.target !== els.world && e.target !== els.edgesSvg) return;
    const worldPos = screenToWorld(e.clientX, e.clientY);
    uiContext.onAddTable(worldPos);
  });

  window.addEventListener('mousemove', (e) => {
    if (!dragState) return;
    if (dragState.type === 'pan') {
      state.viewport.x = dragState.origX + (e.clientX - dragState.startClientX);
      state.viewport.y = dragState.origY + (e.clientY - dragState.startClientY);
      applyTransform();
      renderEdgePopover(els.edgePopover, els.viewport, state, currentRoutes, uiContext);
    } else if (dragState.type === 'table') {
      const dx = (e.clientX - dragState.startClientX) / state.viewport.zoom;
      const dy = (e.clientY - dragState.startClientY) / state.viewport.zoom;
      if (Math.hypot(dx, dy) > 2) dragState.moved = true;
      const tbl = findTable(state, dragState.tableId);
      if (!tbl) return;
      tbl.x = Math.round((dragState.origX + dx) / 8) * 8;
      tbl.y = Math.round((dragState.origY + dy) / 8) * 8;
      const cardEl = els.tablesLayer.querySelector(`[data-table-id="${tbl.id}"]`);
      if (cardEl) {
        cardEl.style.left = `${tbl.x}px`;
        cardEl.style.top = `${tbl.y}px`;
      }
      renderEdgesOnly();
    } else if (dragState.type === 'port') {
      renderDraftEdge(els.edgesSvg, dragState.startWorld, screenToWorld(e.clientX, e.clientY));
    } else if (dragState.type === 'tabellenBreite') {
      tabellenBreiteZiehenBewegen(e);
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (!dragState) return;
    if (dragState.type === 'pan') {
      els.viewport.classList.remove('panning');
      saveToStorage();
      dragState = null;
    } else if (dragState.type === 'table') {
      if (dragState.moved) {
        history.push(dragState.snapshot);
        saveToStorage();
        updateToolbarStates();
      }
      dragState = null;
    } else if (dragState.type === 'tabellenBreite') {
      tabellenBreiteZiehenBeenden();
    } else if (dragState.type === 'port') {
      const targetRow = document.elementFromPoint(e.clientX, e.clientY)?.closest('.column-row');
      const targetCard = targetRow?.closest('.table-card');
      if (targetRow && targetCard) {
        onFinishPortDrag(targetCard.dataset.tableId, targetRow.dataset.colId);
      } else {
        clearDraftEdge(els.edgesSvg);
        uiState.isDraggingPort = false;
        uiState.connectSource = null;
        dragState = null;
        renderAll();
      }
    }
  });

  // Wheel Zoom centered at mouse pointer
  els.viewport.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      const newZoom = Math.min(2.5, Math.max(0.25, state.viewport.zoom * factor));
      const rect = els.viewport.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      state.viewport.x = mx - ((mx - state.viewport.x) / state.viewport.zoom) * newZoom;
      state.viewport.y = my - ((my - state.viewport.y) / state.viewport.zoom) * newZoom;
      state.viewport.zoom = newZoom;
      applyTransform();
      renderEdgePopover(els.edgePopover, els.viewport, state, currentRoutes, uiContext);
      saveToStorage();
    },
    { passive: false }
  );

  // Toolbar Actions
  els.titleInput.addEventListener('change', (e) => {
    const val = e.target.value.trim();
    if (val) {
      commitChange(() => {
        state.meta.title = val;
      });
    }
  });

  els.btnAddTable.addEventListener('click', () => uiContext.onAddTable());
  els.btnConnectMode.addEventListener('click', () => {
    uiState.connectMode = !uiState.connectMode;
    uiState.connectSource = null;
    renderAll();
  });
  els.btnCancelConnect.addEventListener('click', () => {
    uiState.connectMode = false;
    uiState.connectSource = null;
    renderAll();
  });
  els.btnAutoLayout.addEventListener('click', () => uiContext.onAutoLayout());

  els.btnToggleSamples.addEventListener('click', () => {
    commitChange(() => {
      state.meta.showSampleData = !state.meta.showSampleData;
      if (state.meta.showSampleData) {
        state.tables.forEach((t) => {
          t.showSampleRows = true;
        });
      }
    });
  });

  els.btnToggleCardText.addEventListener('click', () => {
    commitChange(() => {
      state.meta.showCardinalityText = !state.meta.showCardinalityText;
    });
  });

  els.btnToggleLegend.addEventListener('click', () => {
    commitChange(() => {
      state.meta.showLegend = !state.meta.showLegend;
    });
  });

  els.btnToggleInspector.addEventListener('click', () => {
    uiState.inspectorCollapsed = !uiState.inspectorCollapsed;
    renderAll();
  });

  els.themeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      commitChange(() => {
        state.meta.theme = btn.dataset.themeChoice;
      });
    });
  });

  els.btnUndo.addEventListener('click', performUndo);
  els.btnRedo.addEventListener('click', performRedo);

  function performUndo() {
    const prev = history.undo(deepClone(state));
    if (!prev) return;
    state = normalizeDiagram(prev);
    uiState.selectedTableId = null;
    uiState.selectedRelationId = null;
    saveToStorage();
    renderAll();
    showToast('Rückgängig');
  }

  function performRedo() {
    const next = history.redo(deepClone(state));
    if (!next) return;
    state = normalizeDiagram(next);
    uiState.selectedTableId = null;
    uiState.selectedRelationId = null;
    saveToStorage();
    renderAll();
    showToast('Wiederholt');
  }

  // Presentation Mode
  function togglePresentationMode(force = null) {
    const enable = force !== null ? force : !document.body.classList.contains('presentation-mode');
    document.body.classList.toggle('presentation-mode', enable);
    els.presentationBar.hidden = !enable;
    if (enable) {
      els.btnPresSamples.textContent = state.meta.showSampleData
        ? 'Beispieldaten ausblenden'
        : 'Beispieldaten zeigen';
    }
    setTimeout(() => {
      fitViewportToDiagram(els.viewport, els.tablesLayer, state);
      applyTransform();
      renderEdgesOnly();
    }, 30);
  }

  els.btnPresentation.addEventListener('click', () => togglePresentationMode(true));
  els.btnExitPresentation.addEventListener('click', () => togglePresentationMode(false));
  els.btnPresSamples.addEventListener('click', () => {
    commitChange(() => {
      state.meta.showSampleData = !state.meta.showSampleData;
    });
    els.btnPresSamples.textContent = state.meta.showSampleData
      ? 'Beispieldaten ausblenden'
      : 'Beispieldaten zeigen';
  });

  // Zoom Controls
  els.zoomIn.addEventListener('click', () => setZoom(state.viewport.zoom * 1.15));
  els.zoomOut.addEventListener('click', () => setZoom(state.viewport.zoom * 0.87));
  els.zoomReset.addEventListener('click', () => setZoom(1));
  els.zoomFit.addEventListener('click', () => {
    fitViewportToDiagram(els.viewport, els.tablesLayer, state);
    applyTransform();
    renderEdgesOnly();
    saveToStorage();
  });

  function setZoom(nextZoom) {
    const clamped = Math.min(2.5, Math.max(0.25, nextZoom));
    const cx = els.viewport.clientWidth / 2;
    const cy = els.viewport.clientHeight / 2;
    state.viewport.x = cx - ((cx - state.viewport.x) / state.viewport.zoom) * clamped;
    state.viewport.y = cy - ((cy - state.viewport.y) / state.viewport.zoom) * clamped;
    state.viewport.zoom = clamped;
    applyTransform();
    renderEdgePopover(els.edgePopover, els.viewport, state, currentRoutes, uiContext);
    saveToStorage();
  }

  // Dropdown toggles
  document.querySelectorAll('[data-dropdown-btn]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetId = btn.dataset.dropdownBtn;
      const menu = document.getElementById(targetId);
      const willOpen = menu.hidden;
      closeAllDropdowns();
      menu.hidden = !willOpen;
    });
  });

  function closeAllDropdowns() {
    document.querySelectorAll('.dropdown-menu').forEach((m) => {
      m.hidden = true;
    });
  }
  window.addEventListener('click', closeAllDropdowns);

  // Import / New / Help
  els.btnNewEmpty.addEventListener('click', () => {
    closeAllDropdowns();
    commitChange(() => {
      state = createEmptyState('Neues ERD-Diagramm');
      const first = createTable(state, { name: 'entitaet_1', x: 100, y: 100 });
      uiState.selectedTableId = first.id;
      uiState.selectedRelationId = null;
    });
    showToast('Neues leeres Diagramm erstellt');
  });

  els.btnQuickImport.addEventListener('click', () => {
    closeAllDropdowns();
    openQuickImportModal(els.modalRoot, (parsed, replace) => {
      if (!parsed || parsed.tables.length === 0) {
        showToast('Keine gültigen Tabellen im Text erkannt');
        return;
      }
      commitChange(() => {
        if (replace) {
          state = normalizeDiagram(parsed);
        } else {
          const offsetX = state.tables.length * 40;
          parsed.tables.forEach((t) => {
            t.x += offsetX;
            t.name = makeUniqueTableName(state, t.name);
            state.tables.push(t);
          });
          parsed.relations.forEach((r) => state.relations.push(r));
        }
        autoLayoutTables(state);
        uiState.selectedTableId = state.tables[0]?.id || null;
        uiState.selectedRelationId = null;
      });
      fitViewportToDiagram(els.viewport, els.tablesLayer, state);
      applyTransform();
      renderAll();
      saveToStorage();
      showToast(`${parsed.tables.length} Tabellen importiert`);
    });
  });

  els.btnLoadJson.addEventListener('click', () => {
    closeAllDropdowns();
    els.jsonFileInput.click();
  });

  els.jsonFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        commitChange(() => {
          state = normalizeDiagram(parsed);
          uiState.selectedTableId = state.tables[0]?.id || null;
          uiState.selectedRelationId = null;
        });
        fitViewportToDiagram(els.viewport, els.tablesLayer, state);
        applyTransform();
        renderAll();
        showToast('JSON-Datei geladen');
      } catch {
        showToast('Ungültige JSON-Datei');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  // Exports
  els.btnExportSvg.addEventListener('click', () => {
    closeAllDropdowns();
    const rects = measureRenderedTableRects(els.tablesLayer, state);
    const svgStr = buildStandaloneSvg(state, rects);
    downloadTextFile(`${slugifyTitle(state.meta.title)}.svg`, svgStr, 'image/svg+xml;charset=utf-8');
    showToast('Vektor-SVG exportiert');
  });

  els.btnExportPng.addEventListener('click', async () => {
    closeAllDropdowns();
    try {
      const rects = measureRenderedTableRects(els.tablesLayer, state);
      const svgStr = buildStandaloneSvg(state, rects);
      const pngBlob = await renderSvgToPngBlob(svgStr, 2);
      downloadBlob(`${slugifyTitle(state.meta.title)}.png`, pngBlob);
      showToast('Hochauflösendes PNG exportiert');
    } catch (err) {
      showToast(err.message || 'PNG-Export fehlgeschlagen');
    }
  });

  els.btnExportSql.addEventListener('click', () => {
    closeAllDropdowns();
    const sql = generateSql(state, state.meta.sqlDialect, true);
    downloadTextFile(`${slugifyTitle(state.meta.title)}.sql`, sql, 'text/sql;charset=utf-8');
    showToast(`SQL (${state.meta.sqlDialect.toUpperCase()}) exportiert`);
  });

  els.btnExportJson.addEventListener('click', () => {
    closeAllDropdowns();
    downloadTextFile(
      `${slugifyTitle(state.meta.title)}.erd.json`,
      JSON.stringify(state, null, 2),
      'application/json;charset=utf-8'
    );
    showToast('Projekt als JSON gespeichert');
  });

  els.btnHelp.addEventListener('click', () => openHelpModal(els.modalRoot));

  // Global Keyboard Shortcuts (safely ignored while editing text inputs)
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isEditingText = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.key === 'Escape') {
      if (els.modalRoot.innerHTML !== '') {
        els.modalRoot.innerHTML = '';
        return;
      }
      if (document.body.classList.contains('presentation-mode')) {
        togglePresentationMode(false);
        return;
      }
      if (uiState.connectMode) {
        uiState.connectMode = false;
        uiState.connectSource = null;
        renderAll();
        return;
      }
      uiState.selectedRelationId = null;
      uiState.selectedTableId = null;
      renderAll();
      return;
    }

    if (isEditingText) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) performRedo();
      else performUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      performRedo();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (uiState.selectedRelationId) {
        uiContext.onDeleteRelation(uiState.selectedRelationId);
      } else if (uiState.selectedTableId) {
        uiContext.onDeleteTable(uiState.selectedTableId);
      }
      return;
    }
    if (e.key.toLowerCase() === 't') {
      e.preventDefault();
      uiContext.onAddTable();
    } else if (e.key.toLowerCase() === 'c') {
      e.preventDefault();
      uiState.connectMode = !uiState.connectMode;
      uiState.connectSource = null;
      renderAll();
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      fitViewportToDiagram(els.viewport, els.tablesLayer, state);
      applyTransform();
      renderEdgesOnly();
    } else if (e.key.toLowerCase() === 'p') {
      e.preventDefault();
      togglePresentationMode();
    }
  });

  // Initial Render
  renderAll();
  fitViewportToDiagram(els.viewport, els.tablesLayer, state);
  applyTransform();
  renderEdgesOnly();
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.tables)) {
        return normalizeDiagram(parsed);
      }
    }
  } catch {
    // Fallback to default classroom example
  }
  return normalizeDiagram(deepClone(BUILTIN_EXAMPLES[0].diagram));
}

function slugifyTitle(title) {
  return (
    String(title || 'erd-diagramm')
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'erd-diagramm'
  );
}

function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  downloadBlob(filename, blob);
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
}
