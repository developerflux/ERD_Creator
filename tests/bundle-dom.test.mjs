import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function createMiniDom(html) {
  const idMap = new Map();
  const listeners = new Map();

  class MiniElement {
    constructor(tagName, attrs = {}) {
      this.tagName = tagName.toUpperCase();
      this.attributes = { ...attrs };
      this.children = [];
      this.parentNode = null;
      this.style = {};
      this.value = attrs.value || '';
      this.checked = 'checked' in attrs;
      this.disabled = 'disabled' in attrs;
      this.hidden = 'hidden' in attrs;
      this.offsetWidth = 264;
      this.offsetHeight = this.tagName === 'DIV' && attrs.class === 'column-row' ? 30 : 210;
      this.clientWidth = 1000;
      this.clientHeight = 700;
      this._innerHTML = '';
      this._textContent = '';
      this.events = {};

      const classSet = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
      this.classList = {
        add: (...cls) => cls.forEach((c) => classSet.add(c)),
        remove: (...cls) => cls.forEach((c) => classSet.delete(c)),
        toggle: (c, force) => {
          const on = force !== undefined ? Boolean(force) : !classSet.has(c);
          if (on) classSet.add(c);
          else classSet.delete(c);
          return on;
        },
        contains: (c) => classSet.has(c),
      };
      this._classSet = classSet;

      this.dataset = {};
      for (const [k, v] of Object.entries(attrs)) {
        if (k.startsWith('data-')) {
          const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
          this.dataset[camel] = v;
        }
      }
      if (attrs.id) {
        this.id = attrs.id;
        idMap.set(attrs.id, this);
      }
    }

    get className() {
      return [...this._classSet].join(' ');
    }
    set className(val) {
      this._classSet.clear();
      String(val || '')
        .split(/\s+/)
        .filter(Boolean)
        .forEach((c) => this._classSet.add(c));
    }

    set innerHTML(val) {
      this._innerHTML = String(val || '');
      this.children = [];
      for (const m of this._innerHTML.matchAll(/<([a-z0-9-]+)\b([^>]*)>/gi)) {
        const tag = m[1];
        const attrStr = m[2];
        const attrs = {};
        for (const am of attrStr.matchAll(/([a-zA-Z0-9-]+)(?:="([^"]*)")?/g)) {
          attrs[am[1]] = am[2] ?? '';
        }
        const el = new MiniElement(tag, attrs);
        el.parentNode = this;
        this.children.push(el);
      }
    }
    get innerHTML() {
      return this._innerHTML;
    }

    set textContent(val) {
      this._textContent = String(val ?? '');
    }
    get textContent() {
      return this._textContent;
    }

    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === 'id') {
        this.id = String(v);
        idMap.set(this.id, this);
      } else if (k === 'class') {
        this.className = String(v);
      } else if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = String(v);
      }
    }
    getAttribute(k) {
      return this.attributes[k] ?? null;
    }

    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    append(...nodes) {
      nodes.forEach((n) => this.appendChild(n));
    }
    remove() {}
    focus() {}
    select() {}
    closest() {
      return null;
    }

    addEventListener(type, fn) {
      if (!this.events[type]) this.events[type] = [];
      this.events[type].push(fn);
    }
    dispatchClick() {
      (this.events.click || []).forEach((fn) =>
        fn({ target: this, stopPropagation() {}, preventDefault() {} })
      );
    }

    getBoundingClientRect() {
      return { left: 0, top: 0, width: this.offsetWidth, height: this.offsetHeight };
    }

    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }

    querySelectorAll(sel) {
      const results = [];
      const walk = (node) => {
        for (const ch of node.children) {
          if (matches(ch, sel)) results.push(ch);
          walk(ch);
        }
      };
      walk(this);
      if (results.length === 0 && sel.startsWith('#')) {
        const found = idMap.get(sel.slice(1));
        if (found) results.push(found);
      }
      return results;
    }
  }

  function matches(el, sel) {
    if (sel.startsWith('#')) return el.id === sel.slice(1);
    if (sel.startsWith('.')) return el.classList.contains(sel.slice(1));
    if (sel.startsWith('[') && sel.endsWith(']')) {
      const attr = sel.slice(1, -1).split('=')[0];
      return attr in el.attributes || attr.replace('data-', '') in el.dataset;
    }
    return el.tagName.toLowerCase() === sel.toLowerCase();
  }

  const root = new MiniElement('html');
  const body = new MiniElement('body');
  root.appendChild(body);

  // Extract all id="..." and [data-theme-choice] / [data-dropdown-btn] from index.html
  for (const m of html.matchAll(/<([a-z0-9-]+)\b([^>]*)>/gi)) {
    const tag = m[1];
    const attrStr = m[2];
    const attrs = {};
    for (const am of attrStr.matchAll(/([a-zA-Z0-9-]+)(?:="([^"]*)")?/g)) {
      attrs[am[1]] = am[2] ?? '';
    }
    if (attrs.id || attrs['data-theme-choice'] || attrs['data-dropdown-btn']) {
      body.appendChild(new MiniElement(tag, attrs));
    }
  }

  const storage = new Map();
  const documentObj = {
    readyState: 'complete',
    documentElement: root,
    body,
    activeElement: body,
    getElementById: (id) => idMap.get(id) || null,
    querySelector: (sel) => body.querySelector(sel),
    querySelectorAll: (sel) => body.querySelectorAll(sel),
    createElement: (tag) => new MiniElement(tag),
    createElementNS: (_ns, tag) => new MiniElement(tag),
    elementFromPoint: () => null,
    addEventListener: (t, fn) => {
      if (!listeners.has(t)) listeners.set(t, []);
      listeners.get(t).push(fn);
    },
  };

  const windowObj = {
    addEventListener: (t, fn) => {
      if (!listeners.has(t)) listeners.set(t, []);
      listeners.get(t).push(fn);
    },
    navigator: {},
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
  };

  return { documentObj, windowObj, idMap, storage };
}

test('Bundled erd-editor.html references only existing DOM IDs and executes cleanly on startup & interactions', () => {
  const htmlPath = path.join(process.cwd(), 'erd-editor.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'Bundle should contain inline <script>');
  const scriptCode = scriptMatch[1];

  // Verify every getElementById(...) in app bootstrap matches an ID present in index.html
  const indexHtml = fs.readFileSync(path.join(process.cwd(), 'src/index.html'), 'utf8');
  const appCode = fs.readFileSync(path.join(process.cwd(), 'src/js/ui/app.js'), 'utf8');
  for (const m of appCode.matchAll(/document\.getElementById\('([^']+)'\)/g)) {
    const id = m[1];
    assert.equal(indexHtml.includes(`id="${id}"`), true, `Missing id="${id}" in src/index.html`);
  }

  // Execute bundled script inside isolated VM with mini DOM
  const { documentObj, windowObj, idMap, storage } = createMiniDom(indexHtml);
  const context = {
    document: documentObj,
    window: windowObj,
    localStorage: windowObj.localStorage,
    navigator: windowObj.navigator,
    setTimeout,
    clearTimeout,
    console,
    Blob: class MockBlob {
      constructor(parts, opts) {
        this.parts = parts;
        this.type = opts?.type;
      }
    },
    URL: {
      createObjectURL: () => 'blob:mock',
      revokeObjectURL: () => {},
    },
  };

  vm.runInNewContext(scriptCode, context, { filename: 'erd-editor.html' });

  // Verify initial default example rendered 5 tables and 5 Crow's Foot edges
  const tablesLayer = idMap.get('tables-layer');
  const edgesSvg = idMap.get('edges-svg');
  const legend = idMap.get('canvas-legend');
  const statusPill = idMap.get('canvas-status-pill');

  assert.equal(tablesLayer.children.length, 5);
  assert.equal(edgesSvg.children.length, 5);
  assert.ok(legend.innerHTML.includes('Genau eins'));
  assert.equal(statusPill.textContent, '5 Tabellen · 5 Beziehungen');

  // Test clicking "+ Tabelle" increases table count and updates status
  idMap.get('btn-add-table').dispatchClick();
  assert.equal(tablesLayer.children.length, 6);
  assert.equal(statusPill.textContent, '6 Tabellen · 5 Beziehungen');

  // Test Undo restores back to 5 tables
  idMap.get('btn-undo').dispatchClick();
  assert.equal(tablesLayer.children.length, 5);
  assert.equal(statusPill.textContent, '5 Tabellen · 5 Beziehungen');

  // Test localStorage autosave persisted valid JSON
  const saved = JSON.parse(storage.get('erd_werkstatt_state_v1'));
  assert.equal(saved.tables.length, 5);
  assert.equal(saved.relations.length, 5);

  // Test toggling Beamer theme, sample data, legend, auto-layout, and presentation mode
  const themeBtns = documentObj.querySelectorAll('[data-theme-choice]');
  const beamerBtn = themeBtns.find((b) => b.dataset.themeChoice === 'beamer');
  assert.ok(beamerBtn);
  beamerBtn.dispatchClick();
  assert.equal(documentObj.documentElement.attributes['data-theme'], 'beamer');

  idMap.get('btn-toggle-samples').dispatchClick();
  idMap.get('btn-toggle-samples').dispatchClick();
  idMap.get('btn-auto-layout').dispatchClick();
  idMap.get('btn-presentation').dispatchClick();
  assert.equal(documentObj.body.classList.contains('presentation-mode'), true);
  idMap.get('btn-exit-presentation').dispatchClick();
  assert.equal(documentObj.body.classList.contains('presentation-mode'), false);

  // Test switching inspector tabs to Beispieldaten and SQL-Code
  const inspector = idMap.get('inspector-panel');
  const samplesTab = inspector.querySelectorAll('.inspector-tab').find((t) => t.dataset.tab === 'samples');
  assert.ok(samplesTab);
  samplesTab.dispatchClick();
  assert.ok(inspector.querySelector('#samp-add-row'));

  const sqlTab = inspector.querySelectorAll('.inspector-tab').find((t) => t.dataset.tab === 'sql');
  assert.ok(sqlTab);
  sqlTab.dispatchClick();
  assert.ok(inspector.querySelector('.code-preview').textContent.includes('CREATE TABLE'));

  // Test switching built-in examples
  const exampleBtns = idMap.get('examples-menu-items').querySelectorAll('[data-example-id]');
  assert.equal(exampleBtns.length, 3);
  exampleBtns[1].dispatchClick(); // Online-Shop
  assert.equal(statusPill.textContent, '4 Tabellen · 3 Beziehungen');
  exampleBtns[2].dispatchClick(); // Schulbibliothek
  assert.equal(statusPill.textContent, '5 Tabellen · 4 Beziehungen');
});
