// Core constants: SQL datatypes, table palette, Crow's Foot definitions, presets

export const TABLE_COLORS = [
  { id: 'blue', name: 'Blau', hex: '#2563eb' },
  { id: 'teal', name: 'Petrol', hex: '#0d9488' },
  { id: 'indigo', name: 'Indigo', hex: '#4f46e5' },
  { id: 'emerald', name: 'Smaragd', hex: '#059669' },
  { id: 'amber', name: 'Bernstein', hex: '#d97706' },
  { id: 'rose', name: 'Koralle', hex: '#e11d48' },
  { id: 'violet', name: 'Violett', hex: '#7c3aed' },
  { id: 'slate', name: 'Schiefer', hex: '#334155' },
];

export const DATA_TYPE_PRESETS = [
  'INT',
  'BIGINT',
  'VARCHAR(50)',
  'VARCHAR(100)',
  'VARCHAR(255)',
  'TEXT',
  'DECIMAL(10,2)',
  'FLOAT',
  'BOOLEAN',
  'DATE',
  'DATETIME',
  'TIMESTAMP',
  'CHAR(1)',
];

export const CARDINALITIES = {
  exactly_one: {
    id: 'exactly_one',
    symbol: '||',
    label: 'Genau eins',
    minMax: '(1,1)',
    short: '1',
    description: 'Genau ein zugehöriger Datensatz (Pflicht)',
  },
  zero_or_one: {
    id: 'zero_or_one',
    symbol: '0|',
    label: 'Null oder eins',
    minMax: '(0,1)',
    short: '0..1',
    description: 'Höchstens ein Datensatz (optional)',
  },
  one_or_many: {
    id: 'one_or_many',
    symbol: '|<',
    label: 'Mindestens eins',
    minMax: '(1,n)',
    short: '1..n',
    description: 'Ein oder mehrere Datensätze (Pflicht)',
  },
  zero_or_many: {
    id: 'zero_or_many',
    symbol: '0<',
    label: 'Null oder viele',
    minMax: '(0,n)',
    short: '0..n',
    description: 'Beliebig viele Datensätze, auch null (optional)',
  },
};

export const CARDINALITY_LIST = [
  CARDINALITIES.exactly_one,
  CARDINALITIES.zero_or_one,
  CARDINALITIES.one_or_many,
  CARDINALITIES.zero_or_many,
];

export const RELATION_PRESETS = [
  {
    id: '1_to_0n',
    label: '1 : n (kann)',
    sourceCard: 'exactly_one',
    targetCard: 'zero_or_many',
  },
  {
    id: '1_to_1n',
    label: '1 : n (mind. 1)',
    sourceCard: 'exactly_one',
    targetCard: 'one_or_many',
  },
  {
    id: '01_to_0n',
    label: '0..1 : n',
    sourceCard: 'zero_or_one',
    targetCard: 'zero_or_many',
  },
  {
    id: '1_to_1',
    label: '1 : 1',
    sourceCard: 'exactly_one',
    targetCard: 'exactly_one',
  },
  {
    id: '1_to_01',
    label: '1 : 0..1',
    sourceCard: 'exactly_one',
    targetCard: 'zero_or_one',
  },
  {
    id: 'n_to_m',
    label: 'n : m',
    sourceCard: 'zero_or_many',
    targetCard: 'zero_or_many',
  },
];

export const DEFAULT_TABLE_WIDTH = 340;
// grenzen für die per ziehgriff eingestellte tabellenbreite
export const TABELLEN_MINDEST_BREITE = 300;
export const TABELLEN_HOECHST_BREITE = 800;
export const TABLE_HEADER_HEIGHT = 42;
export const COLUMN_ROW_HEIGHT = 34;
export const TABLE_FOOTER_HEIGHT = 34;
