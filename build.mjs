// Bundles src/ HTML + CSS + ES Modules into a single 100% offline HTML file: erd-editor.html
// Also syncs examples/*.json from src/js/data/examples.js so examples stay consistent.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { BUILTIN_EXAMPLES } from './src/js/data/examples.js';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');

const CSS_FILES = [
  'css/tokens.css',
  'css/layout.css',
  'css/canvas.css',
];

// Topological module order (dependencies first, bootstrap last)
const JS_FILES = [
  'js/core/constants.js',
  'js/core/state.js',
  'js/core/crowsfoot.js',
  'js/core/routing.js',
  'js/core/auto-layout.js',
  'js/export/sql.js',
  'js/export/svg-png.js',
  'js/data/examples.js',
  'js/ui/table-card.js',
  'js/ui/inspector.js',
  'js/ui/canvas.js',
  'js/ui/modals.js',
  'js/ui/ZiehgriffBasis.js',
  'js/ui/SeitenleisteGroesseAendern.js',
  'js/ui/LegendeGroesseAendern.js',
  'js/ui/app.js',
];

function stripModuleSyntax(sourceCode, relPath) {
  // Remove multi-line or single-line ES module import statements
  let cleaned = sourceCode.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  // Strip leading export keywords while keeping declarations intact
  cleaned = cleaned.replace(/^\s*export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b)/gm, '');
  return `// --- ${relPath} ---\n${cleaned.trim()}\n`;
}

function build() {
  const templatePath = path.join(SRC_DIR, 'index.html');
  let html = fs.readFileSync(templatePath, 'utf8');

  const combinedCss = CSS_FILES.map((rel) => {
    const content = fs.readFileSync(path.join(SRC_DIR, rel), 'utf8');
    return `/* === ${rel} === */\n${content.trim()}`;
  }).join('\n\n');

  const combinedJsParts = JS_FILES.map((rel) => {
    const content = fs.readFileSync(path.join(SRC_DIR, rel), 'utf8');
    return stripModuleSyntax(content, rel);
  });

  const bundleScript = `(function () {\n  'use strict';\n\n${combinedJsParts.join('\n')}\n  if (document.readyState === 'loading') {\n    document.addEventListener('DOMContentLoaded', initErdApp);\n  } else {\n    initErdApp();\n  }\n})();`;

  // Syntax check bundled JS via Node vm.Script before emitting HTML
  new vm.Script(bundleScript, { filename: 'erd-editor-bundle.js' });

  html = html.replace('<!-- STYLES_PLACEHOLDER -->', `<style>\n${combinedCss}\n  </style>`);
  html = html.replace('<!-- SCRIPTS_PLACEHOLDER -->', `<script>\n${bundleScript}\n  </script>`);

  const outPath = path.join(ROOT, 'erd-editor.html');
  fs.writeFileSync(outPath, html, 'utf8');

  // Sync standalone JSON example files
  const examplesDir = path.join(ROOT, 'examples');
  fs.mkdirSync(examplesDir, { recursive: true });
  const fileNameById = {
    schule: 'schule-klassen.json',
    onlineshop: 'onlineshop.json',
    bibliothek: 'bibliothek.json',
  };
  for (const ex of BUILTIN_EXAMPLES) {
    const fname = fileNameById[ex.id] || `${ex.id}.json`;
    fs.writeFileSync(
      path.join(examplesDir, fname),
      JSON.stringify(ex.diagram, null, 2),
      'utf8'
    );
  }

  const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`Built ${outPath} (${sizeKb} KB) and synced ${BUILTIN_EXAMPLES.length} examples.`);
}

build();
