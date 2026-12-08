// Clean hierarchical / grid auto-layout for classroom ERDs

import {
  COLUMN_ROW_HEIGHT,
  DEFAULT_TABLE_WIDTH,
  TABLE_FOOTER_HEIGHT,
  TABLE_HEADER_HEIGHT,
} from './constants.js';

export function estimateTableSize(table, showSampleData) {
  const sampleExtra =
    showSampleData && table.showSampleRows
      ? 68 + Math.max(1, table.sampleRows.length) * 26
      : 0;
  let tabellenBreite = DEFAULT_TABLE_WIDTH;
  if (Number.isFinite(table.width)) tabellenBreite = Math.max(DEFAULT_TABLE_WIDTH, table.width);
  return {
    width: tabellenBreite,
    height:
      TABLE_HEADER_HEIGHT +
      Math.max(1, table.columns.length) * COLUMN_ROW_HEIGHT +
      TABLE_FOOTER_HEIGHT +
      sampleExtra,
  };
}

/**
 * Arranges tables into clear left-to-right dependency layers (Parents -> Children -> Junctions)
 * so Crow's Foot lines flow cleanly with minimal crossings.
 */
export function autoLayoutTables(state) {
  if (state.tables.length === 0) return;

  const incomingCount = new Map(state.tables.map((t) => [t.id, 0]));
  const adj = new Map(state.tables.map((t) => [t.id, []]));

  for (const rel of state.relations) {
    if (rel.sourceTableId === rel.targetTableId) continue;
    // Parent -> Child direction based on cardinality (one -> many)
    const srcIsMany = rel.sourceCard.includes('many');
    const tgtIsMany = rel.targetCard.includes('many');
    const parentId = srcIsMany && !tgtIsMany ? rel.targetTableId : rel.sourceTableId;
    const childId = parentId === rel.sourceTableId ? rel.targetTableId : rel.sourceTableId;
    adj.get(parentId)?.push(childId);
    incomingCount.set(childId, (incomingCount.get(childId) || 0) + 1);
  }

  // BFS topological layering
  const layerOf = new Map();
  const queue = [];
  for (const t of state.tables) {
    if ((incomingCount.get(t.id) || 0) === 0) {
      layerOf.set(t.id, 0);
      queue.push(t.id);
    }
  }

  while (queue.length > 0) {
    const curr = queue.shift();
    const currLayer = layerOf.get(curr) || 0;
    for (const next of adj.get(curr) || []) {
      const candidateLayer = currLayer + 1;
      if ((layerOf.get(next) ?? -1) < candidateLayer && candidateLayer <= state.tables.length) {
        layerOf.set(next, candidateLayer);
        queue.push(next);
      }
    }
  }

  // Assign remaining cyclic tables
  for (const t of state.tables) {
    if (!layerOf.has(t.id)) layerOf.set(t.id, 0);
  }

  // Group into columns by layer (split large single layers into max 3 rows per column)
  const layers = new Map();
  for (const t of state.tables) {
    const l = layerOf.get(t.id) || 0;
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l).push(t);
  }

  const sortedLayerNums = [...layers.keys()].sort((a, b) => a - b);
  let cursorX = 70;
  const colGap = 200;
  const rowGap = 90;

  for (const lNum of sortedLayerNums) {
    const group = layers.get(lNum);
    let cursorY = 70;
    let maxColWidth = DEFAULT_TABLE_WIDTH;

    for (let i = 0; i < group.length; i++) {
      const tbl = group[i];
      if (i > 0 && i % 3 === 0) {
        cursorX += maxColWidth + colGap;
        cursorY = 70;
      }
      tbl.x = cursorX;
      tbl.y = cursorY;
      const sz = estimateTableSize(tbl, state.meta.showSampleData);
      maxColWidth = Math.max(maxColWidth, sz.width);
      cursorY += sz.height + rowGap;
    }

    cursorX += maxColWidth + colGap;
  }
}
