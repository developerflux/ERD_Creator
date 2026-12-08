// Central diagram state model, mutations, FK integrity checks, and Undo/Redo history

import { CARDINALITIES, TABLE_COLORS } from './constants.js';

let idCounter = 1;

export function generateId(prefix = 'id') {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function createEmptyState(title = 'Neues ERD-Diagramm') {
  return {
    version: 1,
    meta: {
      title,
      theme: 'light',
      routeStyle: 'orthogonal',
      showSampleData: true,
      showCardinalityText: true,
      showLegend: true,
      sqlDialect: 'mysql',
    },
    viewport: { x: 60, y: 50, zoom: 1 },
    tables: [],
    relations: [],
  };
}

export function normalizeDiagram(raw) {
  const base = createEmptyState(raw?.meta?.title || 'Importiertes ERD');
  if (!raw || typeof raw !== 'object') return base;

  if (raw.meta && typeof raw.meta === 'object') {
    base.meta = {
      ...base.meta,
      ...raw.meta,
      theme: ['light', 'dark', 'beamer'].includes(raw.meta.theme) ? raw.meta.theme : 'light',
      routeStyle: ['orthogonal', 'curved', 'straight'].includes(raw.meta.routeStyle)
        ? raw.meta.routeStyle
        : 'orthogonal',
      sqlDialect: ['mysql', 'postgresql', 'sqlite'].includes(raw.meta.sqlDialect)
        ? raw.meta.sqlDialect
        : 'mysql',
      showSampleData: raw.meta.showSampleData !== false,
      showCardinalityText: raw.meta.showCardinalityText !== false,
      showLegend: raw.meta.showLegend !== false,
    };
  }

  if (raw.viewport && typeof raw.viewport === 'object') {
    base.viewport = {
      x: Number.isFinite(raw.viewport.x) ? raw.viewport.x : 60,
      y: Number.isFinite(raw.viewport.y) ? raw.viewport.y : 50,
      zoom: Number.isFinite(raw.viewport.zoom) ? Math.min(2.5, Math.max(0.25, raw.viewport.zoom)) : 1,
    };
  }

  const validTableIds = new Set();
  const validColIdsByTable = new Map();

  if (Array.isArray(raw.tables)) {
    base.tables = raw.tables.map((tbl, idx) => {
      const tableId = String(tbl.id || generateId('tbl'));
      validTableIds.add(tableId);
      const colIds = new Set();
      const columns = Array.isArray(tbl.columns)
        ? tbl.columns.map((col) => {
            const colId = String(col.id || generateId('col'));
            colIds.add(colId);
            return {
              id: colId,
              name: String(col.name || 'spalte'),
              type: String(col.type || 'VARCHAR(100)'),
              pk: Boolean(col.pk),
              fk: Boolean(col.fk),
              nn: Boolean(col.nn || col.pk),
              uq: Boolean(col.uq),
              autoInc: Boolean(col.autoInc),
            };
          })
        : [];
      validColIdsByTable.set(tableId, colIds);

      const sampleRows = Array.isArray(tbl.sampleRows)
        ? tbl.sampleRows.map((row) => ({
            id: String(row.id || generateId('row')),
            values: row.values && typeof row.values === 'object' ? { ...row.values } : {},
          }))
        : [];

      return {
        id: tableId,
        name: String(tbl.name || `tabelle_${idx + 1}`),
        x: Number.isFinite(tbl.x) ? tbl.x : 80 + idx * 300,
        y: Number.isFinite(tbl.y) ? tbl.y : 80,
        color: String(tbl.color || TABLE_COLORS[idx % TABLE_COLORS.length].hex),
        isWeak: Boolean(tbl.isWeak),
        showSampleRows: tbl.showSampleRows !== false,
        // null bedeutet automatische breite nach inhalt
        width: Number.isFinite(tbl.width) ? tbl.width : null,
        columns,
        sampleRows,
      };
    });
  }

  if (Array.isArray(raw.relations)) {
    base.relations = raw.relations
      .filter((rel) => {
        const srcCols = validColIdsByTable.get(rel.sourceTableId);
        const tgtCols = validColIdsByTable.get(rel.targetTableId);
        return (
          srcCols &&
          tgtCols &&
          srcCols.has(rel.sourceColId) &&
          tgtCols.has(rel.targetColId)
        );
      })
      .map((rel) => ({
        id: String(rel.id || generateId('rel')),
        sourceTableId: rel.sourceTableId,
        sourceColId: rel.sourceColId,
        targetTableId: rel.targetTableId,
        targetColId: rel.targetColId,
        sourceCard: CARDINALITIES[rel.sourceCard] ? rel.sourceCard : 'exactly_one',
        targetCard: CARDINALITIES[rel.targetCard] ? rel.targetCard : 'zero_or_many',
        identifying: rel.identifying !== false,
        label: String(rel.label || ''),
        sourceSide: ['auto', 'left', 'right'].includes(rel.sourceSide) ? rel.sourceSide : 'auto',
        targetSide: ['auto', 'left', 'right'].includes(rel.targetSide) ? rel.targetSide : 'auto',
      }));
  }

  return base;
}

export function createColumn(overrides = {}) {
  return {
    name: 'attribut',
    type: 'VARCHAR(100)',
    pk: false,
    fk: false,
    nn: false,
    uq: false,
    autoInc: false,
    ...overrides,
    id: overrides.id || generateId('col'),
  };
}

export function createTable(state, overrides = {}) {
  const index = state.tables.length;
  const color = overrides.color || TABLE_COLORS[index % TABLE_COLORS.length].hex;
  const name = overrides.name || makeUniqueTableName(state, `tabelle_${index + 1}`);
  const idCol = createColumn({
    name: 'id',
    type: 'INT',
    pk: true,
    nn: true,
    uq: true,
    autoInc: true,
  });
  const nameCol = createColumn({
    name: 'bezeichnung',
    type: 'VARCHAR(100)',
    nn: true,
  });

  const table = {
    id: generateId('tbl'),
    name,
    x: Number.isFinite(overrides.x) ? overrides.x : 80 + (index % 3) * 320,
    y: Number.isFinite(overrides.y) ? overrides.y : 80 + Math.floor(index / 3) * 260,
    color,
    isWeak: Boolean(overrides.isWeak),
    showSampleRows: true,
    columns: overrides.columns || [idCol, nameCol],
    sampleRows: overrides.sampleRows || [],
  };

  state.tables.push(table);
  return table;
}

export function makeUniqueTableName(state, baseName) {
  const existing = new Set(state.tables.map((t) => t.name.toLowerCase()));
  if (!existing.has(baseName.toLowerCase())) return baseName;
  let n = 2;
  while (existing.has(`${baseName}_${n}`.toLowerCase())) n += 1;
  return `${baseName}_${n}`;
}

export function findTable(state, tableId) {
  return state.tables.find((t) => t.id === tableId) || null;
}

export function findColumn(table, colId) {
  if (!table) return null;
  return table.columns.find((c) => c.id === colId) || null;
}

export function findRelation(state, relId) {
  return state.relations.find((r) => r.id === relId) || null;
}

export function deleteTableById(state, tableId) {
  state.tables = state.tables.filter((t) => t.id !== tableId);
  state.relations = state.relations.filter(
    (r) => r.sourceTableId !== tableId && r.targetTableId !== tableId
  );
}

export function deleteColumnById(state, tableId, colId) {
  const table = findTable(state, tableId);
  if (!table) return;
  table.columns = table.columns.filter((c) => c.id !== colId);
  for (const row of table.sampleRows) {
    if (row.values && colId in row.values) {
      delete row.values[colId];
    }
  }
  state.relations = state.relations.filter(
    (r) =>
      !(r.sourceTableId === tableId && r.sourceColId === colId) &&
      !(r.targetTableId === tableId && r.targetColId === colId)
  );
}

export function moveColumnOrder(state, tableId, colId, direction) {
  const table = findTable(state, tableId);
  if (!table) return false;
  const idx = table.columns.findIndex((c) => c.id === colId);
  if (idx < 0) return false;
  const targetIdx = idx + direction;
  if (targetIdx < 0 || targetIdx >= table.columns.length) return false;
  const [item] = table.columns.splice(idx, 1);
  table.columns.splice(targetIdx, 0, item);
  return true;
}

export function suggestSampleValue(state, table, col) {
  const upperType = (col.type || '').toUpperCase();

  // If this column references a parent PK via a relation, suggest an existing parent value
  const fkTarget = getReferencedColumn(state, table.id, col.id);
  if (fkTarget && fkTarget.table.sampleRows.length > 0) {
    const firstVal = fkTarget.table.sampleRows[0].values[fkTarget.col.id];
    if (firstVal !== undefined && firstVal !== '') return String(firstVal);
  }

  if (col.pk && (upperType.includes('INT') || col.autoInc)) {
    let maxId = 0;
    for (const row of table.sampleRows) {
      const parsed = parseInt(row.values[col.id], 10);
      if (!Number.isNaN(parsed) && parsed > maxId) maxId = parsed;
    }
    return String(maxId + 1);
  }

  if (upperType.includes('BOOL')) return 'true';
  if (upperType.includes('DATETIME') || upperType.includes('TIMESTAMP')) return '2026-09-01 08:30';
  if (upperType.includes('DATE')) return '2026-09-01';
  if (upperType.includes('DECIMAL') || upperType.includes('FLOAT') || upperType.includes('DOUBLE')) {
    return '19.99';
  }
  if (upperType.includes('INT')) return String(table.sampleRows.length + 1);
  return `${col.name}_${table.sampleRows.length + 1}`;
}

export function addSampleRow(state, tableId, customValues = null) {
  const table = findTable(state, tableId);
  if (!table) return null;
  const values = {};
  for (const col of table.columns) {
    if (customValues && col.id in customValues) {
      values[col.id] = String(customValues[col.id]);
    } else {
      values[col.id] = suggestSampleValue(state, table, col);
    }
  }
  const row = { id: generateId('row'), values };
  table.sampleRows.push(row);
  table.showSampleRows = true;
  return row;
}

export function getReferencedColumn(state, tableId, colId) {
  for (const rel of state.relations) {
    if (rel.targetTableId === tableId && rel.targetColId === colId) {
      const srcTable = findTable(state, rel.sourceTableId);
      const srcCol = findColumn(srcTable, rel.sourceColId);
      if (srcTable && srcCol && (srcCol.pk || !rel.sourceCard.includes('many'))) {
        return { table: srcTable, col: srcCol, relation: rel };
      }
    }
    if (rel.sourceTableId === tableId && rel.sourceColId === colId) {
      const tgtTable = findTable(state, rel.targetTableId);
      const tgtCol = findColumn(tgtTable, rel.targetColId);
      const selfCol = findColumn(findTable(state, tableId), colId);
      if (tgtTable && tgtCol && tgtCol.pk && selfCol && !selfCol.pk) {
        return { table: tgtTable, col: tgtCol, relation: rel };
      }
    }
  }
  return null;
}

export function checkForeignKeyIntegrity(state, tableId, colId, value) {
  const col = findColumn(findTable(state, tableId), colId);
  if (!col || !col.fk) return { valid: true, allowedValues: [] };
  if (value === '' || value === null || value === undefined || String(value).toUpperCase() === 'NULL') {
    return { valid: !col.nn, allowedValues: [], reason: col.nn ? 'NOT NULL verletzt' : '' };
  }
  const ref = getReferencedColumn(state, tableId, colId);
  if (!ref) return { valid: true, allowedValues: [] };

  const allowedValues = ref.table.sampleRows
    .map((r) => String(r.values[ref.col.id] ?? ''))
    .filter((v) => v !== '');

  if (allowedValues.length === 0) return { valid: true, allowedValues: [], parentTableName: ref.table.name };
  const valid = allowedValues.includes(String(value));
  return {
    valid,
    parentTableName: ref.table.name,
    parentColName: ref.col.name,
    allowedValues,
    reason: valid ? '' : `Wert "${value}" existiert nicht in ${ref.table.name}.${ref.col.name}`,
  };
}

/**
 * Creates a relation between two columns, smartly orienting Parent (PK) -> Child (FK)
 * so the Crow's Foot defaults to 1 (||) on the PK side and 0..n (0<) on the FK side.
 */
export function createRelationSmart(state, params) {
  const srcTable = findTable(state, params.sourceTableId);
  const tgtTable = findTable(state, params.targetTableId);
  const srcCol = findColumn(srcTable, params.sourceColId);
  const tgtCol = findColumn(tgtTable, params.targetColId);
  if (!srcTable || !tgtTable || !srcCol || !tgtCol) return null;

  // Prevent exact duplicate connection between the same two columns
  const duplicate = state.relations.find(
    (r) =>
      (r.sourceTableId === srcTable.id &&
        r.sourceColId === srcCol.id &&
        r.targetTableId === tgtTable.id &&
        r.targetColId === tgtCol.id) ||
      (r.sourceTableId === tgtTable.id &&
        r.sourceColId === tgtCol.id &&
        r.targetTableId === srcTable.id &&
        r.targetColId === srcCol.id)
  );
  if (duplicate) return duplicate;

  // If user dragged FROM a non-PK column TO a PK column, orient Parent=PK as source, Child=FK as target
  let finalSourceTable = srcTable;
  let finalSourceCol = srcCol;
  let finalTargetTable = tgtTable;
  let finalTargetCol = tgtCol;

  if (!srcCol.pk && tgtCol.pk) {
    finalSourceTable = tgtTable;
    finalSourceCol = tgtCol;
    finalTargetTable = srcTable;
    finalTargetCol = srcCol;
  }

  // Mark target column as FK if it's not solely an independent PK or if it references another table
  if (finalSourceCol.pk && finalTargetTable.id !== finalSourceTable.id) {
    finalTargetCol.fk = true;
  } else if (finalSourceTable.id === finalTargetTable.id && !finalTargetCol.pk) {
    finalTargetCol.fk = true;
  }

  const sourceCard =
    params.sourceCard || (finalSourceCol.pk ? 'exactly_one' : 'zero_or_many');
  const targetCard =
    params.targetCard ||
    (finalTargetCol.pk && !finalTargetCol.fk ? 'zero_or_many' : finalTargetCol.nn ? 'zero_or_many' : 'zero_or_many');

  const rel = {
    id: generateId('rel'),
    sourceTableId: finalSourceTable.id,
    sourceColId: finalSourceCol.id,
    targetTableId: finalTargetTable.id,
    targetColId: finalTargetCol.id,
    sourceCard,
    targetCard,
    identifying: params.identifying !== undefined ? Boolean(params.identifying) : true,
    label: params.label || '',
    sourceSide: 'auto',
    targetSide: 'auto',
  };

  state.relations.push(rel);
  return rel;
}

/**
 * Resolves an n:m relation into an explicit junction table ("Zwischentabelle")
 * placed halfway between source and target tables, with composite PK+FK columns.
 */
export function resolveManyToManyRelation(state, relId) {
  const rel = findRelation(state, relId);
  if (!rel) return null;
  const tableA = findTable(state, rel.sourceTableId);
  const tableB = findTable(state, rel.targetTableId);
  const colA = findColumn(tableA, rel.sourceColId);
  const colB = findColumn(tableB, rel.targetColId);
  if (!tableA || !tableB || !colA || !colB) return null;

  const junctionName = makeUniqueTableName(state, `${tableA.name}_${tableB.name}`);
  const fkColA = createColumn({
    name: `${tableA.name}_id`,
    type: colA.type || 'INT',
    pk: true,
    fk: true,
    nn: true,
  });
  const fkColB = createColumn({
    name: `${tableB.name}_id`,
    type: colB.type || 'INT',
    pk: true,
    fk: true,
    nn: true,
  });

  const junctionTable = {
    id: generateId('tbl'),
    name: junctionName,
    x: Math.round((tableA.x + tableB.x) / 2),
    y: Math.round((tableA.y + tableB.y) / 2 + 120),
    color: '#7c3aed',
    isWeak: true,
    showSampleRows: true,
    columns: [fkColA, fkColB],
    sampleRows: [],
  };

  state.tables.push(junctionTable);
  state.relations = state.relations.filter((r) => r.id !== relId);

  const rel1 = {
    id: generateId('rel'),
    sourceTableId: tableA.id,
    sourceColId: colA.id,
    targetTableId: junctionTable.id,
    targetColId: fkColA.id,
    sourceCard: 'exactly_one',
    targetCard: 'zero_or_many',
    identifying: true,
    label: rel.label || '',
    sourceSide: 'auto',
    targetSide: 'auto',
  };

  const rel2 = {
    id: generateId('rel'),
    sourceTableId: tableB.id,
    sourceColId: colB.id,
    targetTableId: junctionTable.id,
    targetColId: fkColB.id,
    sourceCard: 'exactly_one',
    targetCard: 'zero_or_many',
    identifying: true,
    label: '',
    sourceSide: 'auto',
    targetSide: 'auto',
  };

  state.relations.push(rel1, rel2);
  return junctionTable;
}

export class HistoryManager {
  constructor(limit = 60) {
    this.limit = limit;
    this.past = [];
    this.future = [];
  }

  reset() {
    this.past = [];
    this.future = [];
  }

  push(snapshot) {
    const serialized = JSON.stringify(snapshot);
    if (this.past.length > 0 && this.past[this.past.length - 1] === serialized) {
      return;
    }
    this.past.push(serialized);
    if (this.past.length > this.limit) {
      this.past.shift();
    }
    this.future = [];
  }

  canUndo() {
    return this.past.length > 0;
  }

  canRedo() {
    return this.future.length > 0;
  }

  undo(currentState) {
    if (!this.canUndo()) return null;
    this.future.push(JSON.stringify(currentState));
    return JSON.parse(this.past.pop());
  }

  redo(currentState) {
    if (!this.canRedo()) return null;
    this.past.push(JSON.stringify(currentState));
    return JSON.parse(this.future.pop());
  }
}
