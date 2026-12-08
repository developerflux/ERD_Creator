// SQL DDL + INSERT generator (MySQL, PostgreSQL, SQLite) and Quick-Text / SQL importer

import { TABLE_COLORS } from '../core/constants.js';
import { createColumn, createEmptyState, findColumn, findTable, generateId } from '../core/state.js';

function quoteIdent(name, dialect) {
  const safe = String(name || 'unnamed').replace(/[`"]/g, '');
  if (dialect === 'mysql') return `\`${safe}\``;
  return `"${safe}"`;
}

function mapSqlType(typeStr, col, dialect, isSingleAutoPk) {
  const raw = String(typeStr || 'VARCHAR(100)').trim();
  const upper = raw.toUpperCase();

  if (dialect === 'postgresql') {
    if (col.autoInc) {
      return upper.includes('BIG') ? 'BIGSERIAL' : 'SERIAL';
    }
    if (upper === 'DATETIME') return 'TIMESTAMP';
    if (upper === 'INT' || upper === 'INTEGER') return 'INTEGER';
  } else if (dialect === 'sqlite') {
    if (isSingleAutoPk) return 'INTEGER';
    if (upper.startsWith('VARCHAR') || upper === 'CHAR(1)') return 'TEXT';
    if (upper === 'BOOLEAN') return 'INTEGER';
    if (upper === 'DATETIME' || upper === 'TIMESTAMP') return 'TEXT';
  }
  return raw;
}

function formatSqlLiteral(val, colType) {
  if (val === null || val === undefined || val === '' || String(val).toUpperCase() === 'NULL') {
    return 'NULL';
  }
  const str = String(val);
  const upper = (colType || '').toUpperCase();
  if (upper.includes('BOOL')) {
    const low = str.trim().toLowerCase();
    if (low === 'true' || low === '1' || low === 'ja') return 'TRUE';
    if (low === 'false' || low === '0' || low === 'nein') return 'FALSE';
  }
  if (
    (upper.includes('INT') || upper.includes('DECIMAL') || upper.includes('FLOAT') || upper.includes('DOUBLE') || upper.includes('NUMERIC')) &&
    /^-?\d+(\.\d+)?$/.test(str.trim())
  ) {
    return str.trim();
  }
  return `'${str.replace(/'/g, "''")}'`;
}

/**
 * Determines parent (referenced) and child (FK) sides for a relation.
 */
function resolveForeignKeyDirection(state, rel) {
  const srcTable = findTable(state, rel.sourceTableId);
  const tgtTable = findTable(state, rel.targetTableId);
  const srcCol = findColumn(srcTable, rel.sourceColId);
  const tgtCol = findColumn(tgtTable, rel.targetColId);
  if (!srcTable || !tgtTable || !srcCol || !tgtCol) return null;

  // Prefer FK flag or non-PK side as child; PK side as parent
  if (tgtCol.fk && !srcCol.fk) {
    return { parentTable: srcTable, parentCol: srcCol, childTable: tgtTable, childCol: tgtCol };
  }
  if (srcCol.fk && !tgtCol.fk) {
    return { parentTable: tgtTable, parentCol: tgtCol, childTable: srcTable, childCol: srcCol };
  }
  if (srcCol.pk && !tgtCol.pk) {
    return { parentTable: srcTable, parentCol: srcCol, childTable: tgtTable, childCol: tgtCol };
  }
  if (tgtCol.pk && !srcCol.pk) {
    return { parentTable: tgtTable, parentCol: tgtCol, childTable: srcTable, childCol: srcCol };
  }
  if (rel.targetCard.includes('many') && !rel.sourceCard.includes('many')) {
    return { parentTable: srcTable, parentCol: srcCol, childTable: tgtTable, childCol: tgtCol };
  }
  return { parentTable: srcTable, parentCol: srcCol, childTable: tgtTable, childCol: tgtCol };
}

function sortTablesTopologically(state) {
  const deps = new Map(state.tables.map((t) => [t.id, new Set()]));
  for (const rel of state.relations) {
    const dir = resolveForeignKeyDirection(state, rel);
    if (dir && dir.parentTable.id !== dir.childTable.id) {
      deps.get(dir.childTable.id)?.add(dir.parentTable.id);
    }
  }

  const ordered = [];
  const visited = new Set();
  const visiting = new Set();

  function visit(tableId) {
    if (visited.has(tableId) || visiting.has(tableId)) return;
    visiting.add(tableId);
    for (const parentId of deps.get(tableId) || []) {
      visit(parentId);
    }
    visiting.delete(tableId);
    visited.add(tableId);
    const tbl = findTable(state, tableId);
    if (tbl) ordered.push(tbl);
  }

  for (const t of state.tables) visit(t.id);
  return ordered;
}

export function generateSql(state, dialect = state?.meta?.sqlDialect || 'mysql', includeInserts = true) {
  const orderedTables = sortTablesTopologically(state);
  const lines = [
    `-- Generiert von ERD-Werkstatt (${dialect.toUpperCase()})`,
    `-- Diagramm: ${state.meta?.title || 'ERD'}`,
    '',
  ];

  // Collect FKs grouped by child table
  const fksByTable = new Map(state.tables.map((t) => [t.id, []]));
  for (const rel of state.relations) {
    const dir = resolveForeignKeyDirection(state, rel);
    if (!dir) continue;
    // Skip pure n:m without resolution table in DDL comment
    if (rel.sourceCard.includes('many') && rel.targetCard.includes('many')) {
      lines.push(
        `-- Hinweis: n:m-Beziehung zwischen "${dir.parentTable.name}" und "${dir.childTable.name}" erfordert relational eine Zwischentabelle.`
      );
      continue;
    }
    fksByTable.get(dir.childTable.id)?.push(dir);
  }

  for (const table of orderedTables) {
    if (table.columns.length === 0) {
      lines.push(`-- Tabelle ${quoteIdent(table.name, dialect)} enthält noch keine Spalten.`);
      lines.push('');
      continue;
    }

    const pkCols = table.columns.filter((c) => c.pk);
    const isSingleAutoPk =
      pkCols.length === 1 && pkCols[0].autoInc && (pkCols[0].type || '').toUpperCase().includes('INT');

    lines.push(`CREATE TABLE ${quoteIdent(table.name, dialect)} (`);
    const defs = [];

    for (const col of table.columns) {
      const parts = [
        `  ${quoteIdent(col.name, dialect)}`,
        mapSqlType(col.type, col, dialect, isSingleAutoPk && col.pk),
      ];

      if (dialect === 'sqlite' && isSingleAutoPk && col.pk) {
        parts.push('PRIMARY KEY AUTOINCREMENT');
      } else {
        if (col.nn || col.pk) parts.push('NOT NULL');
        if (col.uq && !col.pk) parts.push('UNIQUE');
        if (dialect === 'mysql' && col.autoInc) parts.push('AUTO_INCREMENT');
      }

      defs.push(parts.join(' '));
    }

    if (pkCols.length > 0 && !(dialect === 'sqlite' && isSingleAutoPk)) {
      const pkList = pkCols.map((c) => quoteIdent(c.name, dialect)).join(', ');
      defs.push(`  PRIMARY KEY (${pkList})`);
    }

    for (const fk of fksByTable.get(table.id) || []) {
      defs.push(
        `  FOREIGN KEY (${quoteIdent(fk.childCol.name, dialect)}) REFERENCES ${quoteIdent(
          fk.parentTable.name,
          dialect
        )} (${quoteIdent(fk.parentCol.name, dialect)})`
      );
    }

    lines.push(defs.join(',\n'));
    lines.push(');');
    lines.push('');
  }

  if (includeInserts) {
    let hasInserts = false;
    for (const table of orderedTables) {
      if (!table.sampleRows || table.sampleRows.length === 0 || table.columns.length === 0) continue;
      if (!hasInserts) {
        lines.push('-- Beispieldatensätze');
        hasInserts = true;
      }
      const colNames = table.columns.map((c) => quoteIdent(c.name, dialect)).join(', ');
      for (const row of table.sampleRows) {
        const vals = table.columns
          .map((c) => formatSqlLiteral(row.values?.[c.id], c.type))
          .join(', ');
        lines.push(`INSERT INTO ${quoteIdent(table.name, dialect)} (${colNames}) VALUES (${vals});`);
      }
      lines.push('');
    }
  }

  return lines.join('\n').trim() + '\n';
}

/**
 * Parses either simple quick-schema text:
 *   TableName
 *   - id INT PK AI
 *   - klasse_id INT FK -> Klasse.id
 * OR basic SQL CREATE TABLE statements into tables & relations.
 */
export function parseQuickSchema(text) {
  const input = String(text || '').trim();
  const state = createEmptyState('Schnell-Import');
  if (!input) return state;

  if (/CREATE\s+TABLE/i.test(input)) {
    return parseCreateTableSql(input);
  }

  const lines = input.split(/\r?\n/);
  let currentTable = null;
  const pendingRefs = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith('#') || line.startsWith('--')) continue;

    if (!line.startsWith('-') && !line.startsWith('*')) {
      const tableName = line.replace(/[:{]/g, '').trim();
      if (!tableName) continue;
      const idx = state.tables.length;
      currentTable = {
        id: generateId('tbl'),
        name: tableName,
        x: 80 + (idx % 3) * 320,
        y: 80 + Math.floor(idx / 3) * 260,
        color: TABLE_COLORS[idx % TABLE_COLORS.length].hex,
        isWeak: false,
        showSampleRows: true,
        columns: [],
        sampleRows: [],
      };
      state.tables.push(currentTable);
      continue;
    }

    if (!currentTable) continue;
    const body = line.replace(/^[-*]\s*/, '').trim();
    const arrowSplit = body.split('->');
    const colPart = arrowSplit[0].trim();
    const refPart = arrowSplit[1]?.trim() || '';

    const tokens = colPart.split(/\s+/);
    const colName = tokens[0] || 'spalte';
    const colType = tokens[1] || 'VARCHAR(100)';
    const flags = tokens.slice(2).map((t) => t.toUpperCase());

    const col = createColumn({
      name: colName,
      type: colType,
      pk: flags.includes('PK'),
      fk: flags.includes('FK') || Boolean(refPart),
      nn: flags.includes('NN') || flags.includes('NOTNULL') || flags.includes('PK'),
      uq: flags.includes('UQ') || flags.includes('UNIQUE'),
      autoInc: flags.includes('AI') || flags.includes('AUTO_INCREMENT'),
    });
    currentTable.columns.push(col);

    if (refPart && refPart.includes('.')) {
      const [refTableName, refColName] = refPart.split('.').map((s) => s.trim());
      pendingRefs.push({ childTable: currentTable, childCol: col, refTableName, refColName });
    }
  }

  for (const ref of pendingRefs) {
    const parentTable = state.tables.find(
      (t) => t.name.toLowerCase() === ref.refTableName.toLowerCase()
    );
    const parentCol = parentTable?.columns.find(
      (c) => c.name.toLowerCase() === ref.refColName.toLowerCase()
    );
    if (parentTable && parentCol) {
      state.relations.push({
        id: generateId('rel'),
        sourceTableId: parentTable.id,
        sourceColId: parentCol.id,
        targetTableId: ref.childTable.id,
        targetColId: ref.childCol.id,
        sourceCard: 'exactly_one',
        targetCard: 'zero_or_many',
        identifying: true,
        label: '',
        sourceSide: 'auto',
        targetSide: 'auto',
      });
    }
  }

  return state;
}

function extractCreateTableBlocks(sql) {
  const blocks = [];
  const headerRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?([a-zA-Z0-9_]+)[`"]?\s*\(/gi;
  let match;
  while ((match = headerRegex.exec(sql)) !== null) {
    const tableName = match[1];
    let idx = headerRegex.lastIndex;
    let depth = 1;
    while (idx < sql.length && depth > 0) {
      const ch = sql[idx];
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      idx += 1;
    }
    if (depth === 0) {
      blocks.push({ tableName, body: sql.slice(headerRegex.lastIndex, idx - 1) });
      headerRegex.lastIndex = idx;
    }
  }
  return blocks;
}

function parseCreateTableSql(sql) {
  const state = createEmptyState('SQL-Import');
  const pendingFks = [];
  const blocks = extractCreateTableBlocks(sql);

  for (const { tableName, body } of blocks) {
    const idx = state.tables.length;
    const table = {
      id: generateId('tbl'),
      name: tableName,
      x: 80 + (idx % 3) * 320,
      y: 80 + Math.floor(idx / 3) * 260,
      color: TABLE_COLORS[idx % TABLE_COLORS.length].hex,
      isWeak: false,
      showSampleRows: true,
      columns: [],
      sampleRows: [],
    };

    // Split top-level commas (ignore commas inside parentheses like DECIMAL(10,2))
    const parts = [];
    let current = '';
    let depth = 0;
    for (const ch of body) {
      if (ch === '(') depth += 1;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      if (ch === ',' && depth === 0) {
        parts.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim()) parts.push(current.trim());

    for (const rawDef of parts) {
      const def = rawDef.trim();
      if (!def) continue;

      const pkConstraint = /^PRIMARY\s+KEY\s*\(([^)]+)\)/i.exec(def);
      if (pkConstraint) {
        const pkNames = pkConstraint[1]
          .split(',')
          .map((s) => s.replace(/[`"\s]/g, '').toLowerCase());
        for (const col of table.columns) {
          if (pkNames.includes(col.name.toLowerCase())) {
            col.pk = true;
            col.nn = true;
          }
        }
        continue;
      }

      const fkConstraint =
        /(?:CONSTRAINT\s+[`"]?\w+[`"]?\s+)?FOREIGN\s+KEY\s*\([`"]?(\w+)[`"]?\)\s*REFERENCES\s+[`"]?(\w+)[`"]?\s*\([`"]?(\w+)[`"]?\)/i.exec(
          def
        );
      if (fkConstraint) {
        pendingFks.push({
          childTable: table,
          childColName: fkConstraint[1],
          parentTableName: fkConstraint[2],
          parentColName: fkConstraint[3],
        });
        continue;
      }

      if (/^(KEY|INDEX|UNIQUE|CHECK|CONSTRAINT)\b/i.test(def)) continue;

      const colMatch = /^[`"]?([a-zA-Z0-9_]+)[`"]?\s+([a-zA-Z0-9_]+(?:\s*\([^)]+\))?)(.*)$/i.exec(def);
      if (!colMatch) continue;
      const colName = colMatch[1];
      const colType = colMatch[2].replace(/\s+/g, '');
      const rest = colMatch[3].toUpperCase();

      const col = createColumn({
        name: colName,
        type: colType,
        pk: rest.includes('PRIMARY KEY'),
        fk: false,
        nn: rest.includes('NOT NULL') || rest.includes('PRIMARY KEY'),
        uq: rest.includes('UNIQUE'),
        autoInc: rest.includes('AUTO_INCREMENT') || rest.includes('AUTOINCREMENT') || colType.toUpperCase().includes('SERIAL'),
      });
      table.columns.push(col);

      const inlineRef = /REFERENCES\s+[`"]?(\w+)[`"]?\s*\([`"]?(\w+)[`"]?\)/i.exec(colMatch[3]);
      if (inlineRef) {
        pendingFks.push({
          childTable: table,
          childColName: colName,
          parentTableName: inlineRef[1],
          parentColName: inlineRef[2],
        });
      }
    }

    state.tables.push(table);
  }

  for (const fk of pendingFks) {
    const childCol = fk.childTable.columns.find(
      (c) => c.name.toLowerCase() === fk.childColName.toLowerCase()
    );
    const parentTable = state.tables.find(
      (t) => t.name.toLowerCase() === fk.parentTableName.toLowerCase()
    );
    const parentCol = parentTable?.columns.find(
      (c) => c.name.toLowerCase() === fk.parentColName.toLowerCase()
    );
    if (childCol && parentTable && parentCol) {
      childCol.fk = true;
      state.relations.push({
        id: generateId('rel'),
        sourceTableId: parentTable.id,
        sourceColId: parentCol.id,
        targetTableId: fk.childTable.id,
        targetColId: childCol.id,
        sourceCard: 'exactly_one',
        targetCard: 'zero_or_many',
        identifying: true,
        label: '',
        sourceSide: 'auto',
        targetSide: 'auto',
      });
    }
  }

  return state;
}
