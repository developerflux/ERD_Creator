// Canvas Controller: Pan/Zoom, Table Measurement, SVG Crow's Foot Rendering, Floating Edge Popover

import { CARDINALITIES, CARDINALITY_LIST, RELATION_PRESETS } from '../core/constants.js';
import { renderCrowsFootLegendSvg } from '../core/crowsfoot.js';
import { computeAllRelationRoutes } from '../core/routing.js';
import { findRelation, findTable } from '../core/state.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Measures real rendered table card sizes and row vertical offsets in world coordinates
 * so Crow's Foot lines anchor cleanly to every column regardless of width/font differences.
 */
export function measureRenderedTableRects(tablesLayer, state) {
  const rects = {};
  const zoom = state.viewport.zoom || 1;
  const cards = tablesLayer.querySelectorAll('.table-card');

  cards.forEach((card) => {
    const tableId = card.dataset.tableId;
    const table = findTable(state, tableId);
    if (!table) return;

    const cardBox = card.getBoundingClientRect();
    const width = card.offsetWidth || cardBox.width / zoom;
    const height = card.offsetHeight || cardBox.height / zoom;

    const colRects = {};
    card.querySelectorAll('.column-row').forEach((rowEl) => {
      const colId = rowEl.dataset.colId;
      const rowBox = rowEl.getBoundingClientRect();
      const offsetY = (rowBox.top - cardBox.top) / zoom;
      const rowH = rowEl.offsetHeight || rowBox.height / zoom;
      colRects[colId] = { offsetY, height: rowH };
    });

    rects[tableId] = {
      id: tableId,
      x: table.x,
      y: table.y,
      width,
      height,
      colRects,
    };
  });

  return rects;
}

export function renderEdgesSvg(svgLayer, tablesLayer, state, uiContext) {
  svgLayer.innerHTML = '';
  const tableRects = measureRenderedTableRects(tablesLayer, state);
  const routes = computeAllRelationRoutes(tableRects, state.relations, state.meta.routeStyle);

  for (const route of routes) {
    const rel = route.relation;
    const g = svgEl('g', {
      class: `edge-group${uiContext.selectedRelationId === rel.id ? ' selected' : ''}`,
      'data-rel-id': rel.id,
    });

    const hitPath = svgEl('path', {
      class: 'edge-hit-path',
      d: route.svgPath,
    });

    const visAttrs = {
      class: 'edge-visible-path',
      d: route.svgPath,
    };
    if (!rel.identifying) {
      visAttrs['stroke-dasharray'] = '7 5';
    }
    const visiblePath = svgEl('path', visAttrs);

    g.append(hitPath, visiblePath);

    // Draw both Crow's Foot symbols cleanly as solid SVG groups
    for (const geom of [route.srcGeom, route.tgtGeom]) {
      const symG = svgEl('g', {
        class: 'edge-symbol',
        transform: geom.transform,
      });
      for (const l of geom.lines) {
        symG.appendChild(svgEl('line', { x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2 }));
      }
      for (const c of geom.circles) {
        symG.appendChild(svgEl('circle', { cx: c.cx, cy: c.cy, r: c.r }));
      }
      g.appendChild(symG);
    }

    // Optional Min-Max Cardinality Badges ((1,1) / (0,n))
    if (state.meta.showCardinalityText) {
      const sTxt = CARDINALITIES[rel.sourceCard]?.minMax;
      const tTxt = CARDINALITIES[rel.targetCard]?.minMax;
      if (sTxt && route.srcTextPos) {
        const txt = svgEl('text', {
          class: 'edge-card-text',
          x: route.srcTextPos.x.toFixed(1),
          y: route.srcTextPos.y.toFixed(1),
          'text-anchor': 'middle',
        });
        txt.textContent = sTxt;
        g.appendChild(txt);
      }
      if (tTxt && route.tgtTextPos) {
        const txt = svgEl('text', {
          class: 'edge-card-text',
          x: route.tgtTextPos.x.toFixed(1),
          y: route.tgtTextPos.y.toFixed(1),
          'text-anchor': 'middle',
        });
        txt.textContent = tTxt;
        g.appendChild(txt);
      }
    }

    // Optional Relationship Verb Label Pill
    if (rel.label && route.labelPoint) {
      const pillG = svgEl('g', { class: 'edge-label-pill' });
      const w = Math.max(44, rel.label.length * 7.2 + 16);
      pillG.appendChild(
        svgEl('rect', {
          x: (route.labelPoint.x - w / 2).toFixed(1),
          y: (route.labelPoint.y - 11).toFixed(1),
          width: w,
          height: 22,
          rx: 11,
        })
      );
      const lblTxt = svgEl('text', {
        x: route.labelPoint.x.toFixed(1),
        y: (route.labelPoint.y + 4).toFixed(1),
        'text-anchor': 'middle',
      });
      lblTxt.textContent = rel.label;
      pillG.appendChild(lblTxt);
      g.appendChild(pillG);
    }

    g.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      uiContext.onSelectRelation(rel.id);
    });

    svgLayer.appendChild(g);
  }

  return routes;
}

export function renderDraftEdge(svgLayer, startWorld, endWorld) {
  let draft = svgLayer.querySelector('#draft-connection-path');
  if (!draft) {
    draft = svgEl('path', {
      id: 'draft-connection-path',
      class: 'edge-draft-path',
    });
    svgLayer.appendChild(draft);
  }
  const midX = (startWorld.x + endWorld.x) / 2;
  draft.setAttribute(
    'd',
    `M ${startWorld.x.toFixed(1)} ${startWorld.y.toFixed(1)} L ${midX.toFixed(
      1
    )} ${startWorld.y.toFixed(1)} L ${midX.toFixed(1)} ${endWorld.y.toFixed(
      1
    )} L ${endWorld.x.toFixed(1)} ${endWorld.y.toFixed(1)}`
  );
}

export function clearDraftEdge(svgLayer) {
  const draft = svgLayer.querySelector('#draft-connection-path');
  if (draft) draft.remove();
}

export function renderEdgePopover(popoverEl, viewportEl, state, routes, uiContext) {
  if (!popoverEl.dataset.boundStop) {
    popoverEl.dataset.boundStop = '1';
    popoverEl.addEventListener('mousedown', (e) => e.stopPropagation());
    popoverEl.addEventListener('dblclick', (e) => e.stopPropagation());
    popoverEl.addEventListener('click', (e) => e.stopPropagation());
  }

  const relId = uiContext.selectedRelationId;
  if (!relId || document.body.classList.contains('presentation-mode')) {
    popoverEl.hidden = true;
    popoverEl.dataset.activeRelId = '';
    return;
  }
  const rel = findRelation(state, relId);
  const route = routes.find((r) => r.relation.id === relId);
  if (!rel || !route || !route.labelPoint) {
    popoverEl.hidden = true;
    popoverEl.dataset.activeRelId = '';
    return;
  }

  const zoom = state.viewport.zoom;
  const screenX = state.viewport.x + route.labelPoint.x * zoom;
  const screenY = state.viewport.y + route.labelPoint.y * zoom;

  const vpW = viewportEl.clientWidth;
  const vpH = viewportEl.clientHeight;
  const popX = Math.min(Math.max(12, screenX - 150), Math.max(12, vpW - 330));
  const popY = Math.min(Math.max(12, screenY + 18), Math.max(12, vpH - 220));

  popoverEl.style.left = `${popX}px`;
  popoverEl.style.top = `${popY}px`;
  popoverEl.hidden = false;

  // Keep DOM intact while user is actively typing inside the popover's label input
  if (
    popoverEl.dataset.activeRelId === relId &&
    document.activeElement &&
    popoverEl.contains(document.activeElement) &&
    document.activeElement.id === 'pop-label'
  ) {
    return;
  }
  popoverEl.dataset.activeRelId = relId;

  const srcName = findTable(state, rel.sourceTableId)?.name || 'Quelle';
  const tgtName = findTable(state, rel.targetTableId)?.name || 'Ziel';

  popoverEl.innerHTML = `
    <div class="edge-popover-row">
      <strong style="font-size:12px;">${escHtml(srcName)} → ${escHtml(tgtName)}</strong>
      <div style="display:flex;gap:4px;">
        <button type="button" class="btn btn-sm" id="pop-swap" title="Richtung/Enden tauschen">⇄</button>
        <button type="button" class="btn btn-sm btn-danger" id="pop-del" title="Verbindung löschen">×</button>
      </div>
    </div>
    <div style="display:flex;gap:4px;flex-wrap:wrap;">
      ${RELATION_PRESETS.slice(0, 4)
        .map(
          (p) =>
            `<button type="button" class="btn btn-sm pop-preset" data-src="${p.sourceCard}" data-tgt="${p.targetCard}">${p.label}</button>`
        )
        .join('')}
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
      <div>
        <div style="font-size:10.5px;color:var(--text-muted);margin-bottom:2px;">Ende ${escHtml(srcName)}</div>
        <select class="select" id="pop-src-card" style="padding:4px 6px;font-size:12px;">
          ${CARDINALITY_LIST.map(
            (c) =>
              `<option value="${c.id}" ${rel.sourceCard === c.id ? 'selected' : ''}>${c.symbol} ${c.label}</option>`
          ).join('')}
        </select>
      </div>
      <div>
        <div style="font-size:10.5px;color:var(--text-muted);margin-bottom:2px;">Ende ${escHtml(tgtName)}</div>
        <select class="select" id="pop-tgt-card" style="padding:4px 6px;font-size:12px;">
          ${CARDINALITY_LIST.map(
            (c) =>
              `<option value="${c.id}" ${rel.targetCard === c.id ? 'selected' : ''}>${c.symbol} ${c.label}</option>`
          ).join('')}
        </select>
      </div>
    </div>
    <div class="edge-popover-row">
      <input type="text" class="input" id="pop-label" value="${escHtml(rel.label)}" placeholder="Verb (z. B. bestellt)" style="padding:4px 7px;font-size:12px;" />
      <label style="display:inline-flex;align-items:center;gap:4px;white-space:nowrap;font-size:11.5px;cursor:pointer;">
        <input type="checkbox" id="pop-ident" ${rel.identifying ? 'checked' : ''} />
        Durchgezogen
      </label>
    </div>
  `;

  popoverEl.querySelector('#pop-swap').addEventListener('click', () => uiContext.onSwapRelation(rel.id));
  popoverEl.querySelector('#pop-del').addEventListener('click', () => uiContext.onDeleteRelation(rel.id));
  popoverEl.querySelectorAll('.pop-preset').forEach((b) => {
    b.addEventListener('click', () => {
      uiContext.commitChange(() => {
        rel.sourceCard = b.dataset.src;
        rel.targetCard = b.dataset.tgt;
      });
    });
  });
  popoverEl.querySelector('#pop-src-card').addEventListener('change', (e) => {
    uiContext.commitChange(() => { rel.sourceCard = e.target.value; });
  });
  popoverEl.querySelector('#pop-tgt-card').addEventListener('change', (e) => {
    uiContext.commitChange(() => { rel.targetCard = e.target.value; });
  });
  popoverEl.querySelector('#pop-label').addEventListener('input', (e) => {
    rel.label = e.target.value;
    uiContext.onRefreshEdgesOnly?.();
  });
  popoverEl.querySelector('#pop-label').addEventListener('change', (e) => {
    uiContext.commitChange(() => { rel.label = e.target.value.trim(); });
  });
  popoverEl.querySelector('#pop-ident').addEventListener('change', (e) => {
    uiContext.commitChange(() => { rel.identifying = e.target.checked; });
  });
}

export function renderLegendOverlay(legendEl, state) {
  if (!state.meta.showLegend) {
    legendEl.hidden = true;
    return;
  }
  legendEl.hidden = false;
  legendEl.innerHTML = `
    <div class="legende-groesse-griff" title="Ziehen ändert die Größe, Doppelklick setzt sie zurück"></div>
    <div class="canvas-legend-title">
      <span>Krähenfußnotation</span>
      <span style="font-weight:500;color:var(--text-muted);">(min, max)</span>
    </div>
    ${CARDINALITY_LIST.map(
      (c) => `
      <div class="legend-item">
        ${renderCrowsFootLegendSvg(c.id, 'var(--edge-stroke)', 'var(--bg-surface)')}
        <span><strong>${c.label}</strong> <small style="color:var(--text-muted);">${c.minMax}</small></span>
      </div>`
    ).join('')}
    <div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border-subtle);font-size:11px;color:var(--text-muted);display:flex;gap:10px;">
      <span>━━ identifizierend</span>
      <span>┄┄ nicht-identifizierend</span>
    </div>
  `;
}

export function fitViewportToDiagram(viewportEl, tablesLayer, state) {
  if (state.tables.length === 0) {
    state.viewport = { x: 60, y: 50, zoom: 1 };
    return;
  }
  const rects = Object.values(measureRenderedTableRects(tablesLayer, state));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  const padX = 42;
  const padTop = 34;
  const padBottom = state.meta.showLegend ? 148 : 64;
  const availW = Math.max(300, viewportEl.clientWidth - padX * 2);
  const availH = Math.max(220, viewportEl.clientHeight - padTop - padBottom);
  const diagW = Math.max(200, maxX - minX);
  const diagH = Math.max(150, maxY - minY);

  const zoom = Math.min(1.05, Math.max(0.32, Math.min(availW / diagW, availH / diagH)));
  const x = Math.round(padX + (availW - diagW * zoom) / 2 - minX * zoom);
  const y = Math.round(padTop + (availH - diagH * zoom) / 2 - minY * zoom);
  state.viewport = { x, y, zoom };
}

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
