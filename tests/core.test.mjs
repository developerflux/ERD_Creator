import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  addSampleRow,
  checkForeignKeyIntegrity,
  createColumn,
  createEmptyState,
  createRelationSmart,
  createTable,
  deepClone,
  HistoryManager,
  normalizeDiagram,
  resolveManyToManyRelation,
} from '../src/js/core/state.js';
import { getCrowsFootGeometry } from '../src/js/core/crowsfoot.js';
import { computeAllRelationRoutes } from '../src/js/core/routing.js';
import { autoLayoutTables } from '../src/js/core/auto-layout.js';
import { generateSql, parseQuickSchema } from '../src/js/export/sql.js';
import { buildStandaloneSvg } from '../src/js/export/svg-png.js';
import { BUILTIN_EXAMPLES } from '../src/js/data/examples.js';

test('Crow\'s Foot geometry renders all 4 cardinalities accurately', () => {
  const oneOne = getCrowsFootGeometry('exactly_one', { x: 100, y: 50 }, 'left');
  assert.equal(oneOne.lines.length, 2);
  assert.equal(oneOne.circles.length, 0);
  assert.equal(oneOne.stemOffset, 0);

  const zeroOne = getCrowsFootGeometry('zero_or_one', { x: 100, y: 50 }, 'left');
  assert.equal(zeroOne.lines.length, 1);
  assert.equal(zeroOne.circles.length, 1);
  assert.equal(zeroOne.stemOffset, 0);

  const oneMany = getCrowsFootGeometry('one_or_many', { x: 100, y: 50 }, 'right');
  assert.equal(oneMany.lines.length, 4); // 1 bar + 3 prongs
  assert.equal(oneMany.circles.length, 0);
  assert.equal(oneMany.stemOffset, 13);
  assert.ok(oneMany.transform.includes('rotate(180)'));
  assert.equal(Math.round(oneMany.stemPoint.x), 113);

  const zeroMany = getCrowsFootGeometry('zero_or_many', { x: 100, y: 50 }, 'left');
  assert.equal(zeroMany.lines.length, 3); // 3 prongs touching box x=0
  assert.equal(zeroMany.circles.length, 1);
  assert.equal(zeroMany.stemOffset, 13);
  assert.equal(Math.round(zeroMany.stemPoint.x), 87);
});

test('Smart relation creation orients PK -> FK and checks referential integrity', () => {
  const state = createEmptyState('Test');
  const klasse = createTable(state, { name: 'klasse', x: 50, y: 50 });
  const schueler = createTable(state, { name: 'schueler', x: 450, y: 50 });
  const fkCol = createColumn({ name: 'klasse_id', type: 'INT', fk: false });
  schueler.columns.push(fkCol);

  // Dragged backwards from child non-PK column to parent PK column
  const rel = createRelationSmart(state, {
    sourceTableId: schueler.id,
    sourceColId: fkCol.id,
    targetTableId: klasse.id,
    targetColId: klasse.columns[0].id,
  });

  assert.equal(rel.sourceTableId, klasse.id);
  assert.equal(rel.targetTableId, schueler.id);
  assert.equal(rel.sourceCard, 'exactly_one');
  assert.equal(rel.targetCard, 'zero_or_many');
  assert.equal(fkCol.fk, true);

  addSampleRow(state, klasse.id, { [klasse.columns[0].id]: '1', [klasse.columns[1].id]: '10a' });
  const validCheck = checkForeignKeyIntegrity(state, schueler.id, fkCol.id, '1');
  assert.equal(validCheck.valid, true);

  const invalidCheck = checkForeignKeyIntegrity(state, schueler.id, fkCol.id, '999');
  assert.equal(invalidCheck.valid, false);
});

test('Many-to-many resolution creates junction table with composite PK+FK', () => {
  const state = createEmptyState('NM Test');
  const schueler = createTable(state, { name: 'schueler', x: 60, y: 80 });
  const fach = createTable(state, { name: 'fach', x: 520, y: 80 });

  const rel = createRelationSmart(state, {
    sourceTableId: schueler.id,
    sourceColId: schueler.columns[0].id,
    targetTableId: fach.id,
    targetColId: fach.columns[0].id,
    sourceCard: 'zero_or_many',
    targetCard: 'zero_or_many',
  });

  const junction = resolveManyToManyRelation(state, rel.id);
  assert.ok(junction);
  assert.equal(junction.isWeak, true);
  assert.equal(junction.columns.length, 2);
  assert.ok(junction.columns.every((c) => c.pk && c.fk));
  assert.equal(state.relations.length, 2);
});

test('HistoryManager supports undo and redo cleanly', () => {
  const history = new HistoryManager(10);
  const s1 = createEmptyState('V1');
  history.push(deepClone(s1));
  const s2 = deepClone(s1);
  s2.meta.title = 'V2';

  const undone = history.undo(s2);
  assert.equal(undone.meta.title, 'V1');
  assert.equal(history.canRedo(), true);

  const redone = history.redo(undone);
  assert.equal(redone.meta.title, 'V2');
});

test('Orthogonal routing avoids intermediate obstacle tables and handles self-relations', () => {
  const rects = {
    t1: { id: 't1', x: 50, y: 100, width: 240, height: 140, colRects: { c1: { offsetY: 45, height: 30 } } },
    obstacle: { id: 'obstacle', x: 350, y: 80, width: 240, height: 180, colRects: {} },
    t2: { id: 't2', x: 680, y: 100, width: 240, height: 140, colRects: { c2: { offsetY: 45, height: 30 } } },
  };
  const rels = [
    {
      id: 'r1',
      sourceTableId: 't1',
      sourceColId: 'c1',
      targetTableId: 't2',
      targetColId: 'c2',
      sourceCard: 'exactly_one',
      targetCard: 'zero_or_many',
      identifying: true,
      label: 'umgeht',
      sourceSide: 'auto',
      targetSide: 'auto',
    },
    {
      id: 'r_self',
      sourceTableId: 't1',
      sourceColId: 'c1',
      targetTableId: 't1',
      targetColId: 'c1',
      sourceCard: 'zero_or_one',
      targetCard: 'zero_or_many',
      identifying: false,
      label: 'rekursiv',
      sourceSide: 'auto',
      targetSide: 'auto',
    },
  ];

  const routes = computeAllRelationRoutes(rects, rels, 'orthogonal');
  assert.equal(routes.length, 2);

  // Verify segment of r1 avoids center of obstacle (x in 350..590, y in 80..260)
  const r1Pts = routes[0].points;
  for (let i = 0; i < r1Pts.length - 1; i++) {
    const a = r1Pts[i];
    const b = r1Pts[i + 1];
    if (Math.abs(a.y - b.y) < 1 && a.y > 85 && a.y < 255) {
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      assert.equal(minX < 350 && maxX > 590, false, 'Path must route around obstacle instead of cutting through it');
    }
  }
  assert.ok(routes[1].srcTextPos && routes[1].tgtTextPos);
});

test('SQL generation produces valid DDL + INSERTs across dialects and parses back cleanly', () => {
  const schule = normalizeDiagram(deepClone(BUILTIN_EXAMPLES[0].diagram));
  const mysql = generateSql(schule, 'mysql', true);
  assert.match(mysql, /CREATE TABLE `lehrer`/);
  assert.match(mysql, /FOREIGN KEY \(`klasse_id`\) REFERENCES `klasse` \(`id`\)/);
  assert.match(mysql, /INSERT INTO `schueler`/);

  const pg = generateSql(schule, 'postgresql', false);
  assert.match(pg, /SERIAL NOT NULL/);
  assert.doesNotMatch(pg, /INSERT INTO/);

  const sqlite = generateSql(schule, 'sqlite', false);
  assert.match(sqlite, /INTEGER PRIMARY KEY AUTOINCREMENT/);

  const parsedQuick = parseQuickSchema(`
    abteilung
    - id INT PK AI
    - name VARCHAR(50) NN

    mitarbeiter
    - id INT PK AI
    - abt_id INT FK -> abteilung.id
  `);
  assert.equal(parsedQuick.tables.length, 2);
  assert.equal(parsedQuick.relations.length, 1);

  const parsedSql = parseQuickSchema(mysql);
  assert.equal(parsedSql.tables.length, 5);
  assert.equal(parsedSql.relations.length, 5);

  // SQL without trailing semicolon & inline REFERENCES
  const inlineSql = parseQuickSchema(`
    CREATE TABLE kurs (id INT PRIMARY KEY, titel VARCHAR(50))
    CREATE TABLE teilnahme (id INT PRIMARY KEY, kurs_id INT REFERENCES kurs(id))
  `);
  assert.equal(inlineSql.tables.length, 2);
  assert.equal(inlineSql.relations.length, 1);
  assert.equal(inlineSql.tables[1].columns[1].fk, true);
});

test('createColumn always generates a valid unique id even if id: undefined is passed', () => {
  const c1 = createColumn({ name: 'a', id: undefined });
  const c2 = createColumn({ name: 'b', id: undefined });
  assert.ok(typeof c1.id === 'string' && c1.id.startsWith('col_'));
  assert.ok(typeof c2.id === 'string' && c2.id.startsWith('col_'));
  assert.notEqual(c1.id, c2.id);
});

test('Standalone vector SVG export contains no foreignObject and includes tables & sample data', () => {
  const shop = normalizeDiagram(deepClone(BUILTIN_EXAMPLES[1].diagram));
  autoLayoutTables(shop);
  const svg = buildStandaloneSvg(shop, null);
  assert.ok(svg.startsWith('<svg'));
  assert.equal(svg.includes('<foreignObject'), false);
  assert.ok(svg.includes('bestellposition'));
  assert.ok(svg.includes('USB-C Kabel'));
  assert.ok(svg.includes('Krähenfußnotation (Legende)'));
});

test('Bundled erd-editor.html exists, is self-contained offline, and has valid markup', () => {
  const htmlPath = path.join(process.cwd(), 'erd-editor.html');
  assert.equal(fs.existsSync(htmlPath), true, 'erd-editor.html should be generated by build.mjs');
  const html = fs.readFileSync(htmlPath, 'utf8');
  assert.equal(/https?:\/\//i.test(html.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '')), false);
  assert.equal(html.includes('<script>'), true);
  assert.equal(html.includes('<style>'), true);
  assert.equal(html.includes('initErdApp()'), true);
});
