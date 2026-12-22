import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extract } from '../extract.mjs';
import { diffModels } from '../diff.mjs';
import { R, interactivePage, staticPages, safeJson } from '../pages.mjs';
import { summaryMarkdown } from '../summary.mjs';
import { assertEdgesClear } from './geometry.mjs';

const config = {
  system: { id: 'sys', name: 'Demo', desc: 'Demo system' },
  people: [{ id: 'user', name: 'User', desc: 'A user' }],
  app: { dir: 'app', entry: 'src/main.js' },
  relations: [{ from: 'user', to: 'spa', label: 'Uses' }]
};

const MAIN = `import './style.css';
import { ITEMS } from './data.js';

// ---------- state (localStorage) ----------
const KEY = 'k';
function load() {
  return JSON.parse(localStorage.getItem(KEY) || '[]');
}
function save(v) {
  localStorage.setItem(KEY, JSON.stringify(v));
}

// ---------- rendering ----------
function render() {
  document.body.textContent = ITEMS.length + load().length;
}
`;

function fixture(mainText = MAIN) {
  const root = mkdtempSync(join(tmpdir(), 'c4-test-'));
  mkdirSync(join(root, 'app/src'), { recursive: true });
  mkdirSync(join(root, '.github/workflows'), { recursive: true });
  writeFileSync(join(root, 'app/package.json'), JSON.stringify({ scripts: { build: 'vite build' }, devDependencies: { vite: '1' } }));
  writeFileSync(join(root, 'app/src/main.js'), mainText);
  writeFileSync(join(root, 'app/src/data.js'), 'export const ITEMS = [1];\n');
  writeFileSync(join(root, 'app/src/style.css'), 'body{}\n');
  writeFileSync(join(root, '.github/workflows/ci.yml'), 'name: CI\non:\n  push:\njobs:\n  build:\n    runs-on: x\n    steps:\n      - run: npm run build\n');
  return root;
}

test('extracts containers, sections and relationships', () => {
  const root = fixture();
  try {
    const m = extract(root, config);
    const ids = m.elements.map((e) => e.id);
    for (const id of ['sys', 'user', 'spa', 'storage', 'build', 'ci', 'spa/state', 'spa/rendering', 'spa/data', 'spa/style', 'ci/ci']) assert.ok(ids.includes(id), id);
    const keys = m.rels.map((r) => r.key);
    assert.ok(keys.includes('spa/state>storage'));
    assert.ok(keys.includes('spa/rendering>spa/data'));
    assert.ok(keys.includes('spa/rendering>spa/state'));
    assert.ok(keys.includes('ci/ci>build/script-build'));
    assert.ok(keys.includes('user>spa'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('extraction is deterministic', () => {
  const root = fixture();
  try {
    assert.deepEqual(extract(root, config), extract(root, config));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('diff marks added, removed, changed and edited-inside', () => {
  const a = fixture();
  const b = fixture(
    MAIN.replace('// ---------- rendering ----------', 'function exportAll() {\n  return load();\n}\n\n// ---------- sharing ----------\nfunction share() {\n  return exportAll();\n}\n\n// ---------- rendering ----------').replace('ITEMS.length +', 'ITEMS.length * 2 +')
  );
  try {
    const base = extract(a, config);
    const head = extract(b, config);
    const d = diffModels(base, head);
    const by = Object.fromEntries(d.elements.map((e) => [e.id, e]));
    assert.equal(by['spa/sharing'].change, 'added');
    assert.equal(by['spa/state'].change, 'changed');
    assert.ok(by['spa/state'].details.some((x) => x.includes('exportAll')));
    assert.equal(by['spa/rendering'].change, 'touched');
    assert.equal(by['spa'].change, null);
    assert.ok(by['spa'].below.added >= 1);

    const reverse = diffModels(head, base);
    const rby = Object.fromEntries(reverse.elements.map((e) => [e.id, e]));
    assert.equal(rby['spa/sharing'].change, 'removed');
    assert.ok(reverse.rels.some((r) => r.change === 'removed'));
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test('comment-only edits are not reported', () => {
  const a = fixture();
  const b = fixture(MAIN.replace('function load() {', '// reads saved data\nfunction load() {'));
  try {
    const d = diffModels(extract(a, config), extract(b, config));
    assert.equal(d.counts.added + d.counts.changed + d.counts.removed + d.counts.touched, 0);
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test('every layer renders with no overlapping boxes and changes visible', () => {
  const a = fixture();
  const b = fixture(MAIN.replace('// ---------- rendering ----------', '// ---------- sharing ----------\nfunction share() {\n  return load();\n}\n\n// ---------- rendering ----------'));
  try {
    const model = diffModels(extract(a, config), extract(b, config));
    const views = R.viewList(model);
    assert.ok(views.length >= 3);
    for (const v of views) {
      const view = R.buildView(model, v.id);
      for (const n of view.nodes) {
        assert.ok(n.x >= 0 && n.y >= 0 && n.x + n.w <= view.width, `${v.id}:${n.id} inside canvas`);
        for (const o of view.nodes) {
          if (o === n) continue;
          const overlap = n.x < o.x + o.w && n.x + n.w > o.x && n.y < o.y + o.h && n.y + n.h > o.y;
          assert.ok(!overlap, `${v.id}: ${n.id} overlaps ${o.id}`);
        }
      }
      assertEdgesClear(view);
      const svg = R.svg(view, { legend: true });
      assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
    }
    const comp = R.svg(R.buildView(model, 'c:spa'), {});
    assert.match(comp, /chg-added/);
    const pages = staticPages(model, 'Demo');
    assert.ok(pages['index.html'] && pages['context.html'] && pages['containers.html'] && pages['components-spa.svg']);
    assert.match(pages['containers.html'], /href="components-spa\.html"/);
    const html = interactivePage(model, 'Demo');
    assert.match(html, /id="c4-model"/);
    assert.ok(!/<\/script>[^<]*<\/script>/.test(html.slice(0, 200)));
    const md = summaryMarkdown(model, { title: 'Demo' });
    assert.match(md, /sharing/);
    assert.match(md, /```mermaid/);
    const mm = md.split('```mermaid')[1].split('```')[0];
    const subgraphs = [...mm.matchAll(/subgraph (\w+)/g)].map((m) => m[1]);
    const nodes = [...mm.matchAll(/^\s+(\w+)\[/gm)].map((m) => m[1]);
    for (const sg of subgraphs) assert.ok(!nodes.includes(sg), `${sg} is both a node and a subgraph`);
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test('embedded JSON cannot close the script tag', () => {
  assert.ok(!safeJson({ x: '</script><!--' }).includes('<'));
});

test('no base means no highlights', () => {
  const a = fixture();
  try {
    const d = diffModels(null, extract(a, config));
    assert.equal(d.hasBase, false);
    assert.ok(d.elements.every((e) => e.change === null));
    assert.match(summaryMarkdown(d, { title: 'Demo' }), /No comparison base/);
  } finally {
    rmSync(a, { recursive: true, force: true });
  }
});
