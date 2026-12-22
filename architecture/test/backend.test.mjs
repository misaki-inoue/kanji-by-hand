import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { extract } from '../extract.mjs';
import { diffModels } from '../diff.mjs';
import { R } from '../pages.mjs';
import { FILES, writeFixture } from './plan5-fixture.mjs';
import { assertEdgesClear } from './geometry.mjs';

const config = {
  system: { id: 'sys', name: 'Demo', desc: 'Demo system' },
  people: [{ id: 'user', name: 'User', desc: 'A user' }],
  app: { dir: 'web', entry: 'src/main.js' },
  relations: [{ from: 'user', to: 'spa', label: 'Uses' }]
};

function fixture(overrides = {}) {
  return writeFixture({ ...FILES, ...overrides });
}
test('detects the Python backend, database, CDN, proxy and server scripts', () => {
  const root = fixture();
  try {
    const m = extract(root, config);
    const by = Object.fromEntries(m.elements.map((e) => [e.id, e]));
    for (const id of ['spa', 'api', 'database', 'cdn', 'site-bucket', 'proxy', 'ops', 'google-identity', 'api/app-main', 'api/app-db', 'api/app-routes-auth', 'api/app-routes-progress', 'api/migrations', 'ops/deploy', 'ops/bootstrap']) assert.ok(by[id], `missing ${id}`);
    assert.equal(by['api/app'], undefined);
    assert.equal(by['api/tests-test-health'], undefined);
    assert.match(by.api.tech, /Python 3\.12 · FastAPI · uvicorn/);
    assert.equal(by.database.tech, 'PostgreSQL');
    assert.ok(by.database.facts.includes('table users'));
    assert.ok(by.database.facts.includes('column progress.data'));
    assert.ok(!by.database.facts.some((f) => f.includes('CONSTRAINT')));
    assert.ok(by['api/app-routes-auth'].facts.includes('route POST /api/auth/google'));
    assert.ok(by['api/app-routes-progress'].facts.includes('route PUT /api/progress'));
    const keys = new Set(m.rels.map((r) => r.key));
    for (const k of [
      'spa/auth>api/app-routes-auth',
      'spa/sync>api/app-routes-progress',
      'api/app-routes-auth>api/app-db',
      'api/app-routes-progress>api/app-db',
      'api/app-main>api/app-routes-auth',
      'api/app-db>database',
      'api/app-routes-auth>google-identity',
      'api/migrations>database',
      'spa>google-identity',
      'cdn>site-bucket',
      'cdn>proxy',
      'proxy>api',
      'ci/site>site-bucket',
      'ci/site>cdn',
      'ci/api>ops/deploy',
      'ci/api>api',
      'ops/deploy>api/migrations',
      'ops/deploy>api',
      'ops/deploy>database',
      'ops/bootstrap>database',
      'ops/bootstrap>proxy'
    ])
      assert.ok(keys.has(k), `missing relationship ${k}`);
    for (const v of R.viewList(m)) {
      const view = R.buildView(diffModels(null, m), v.id);
      for (const n of view.nodes)
        for (const o of view.nodes)
          if (n !== o) assert.ok(!(n.x < o.x + o.w && n.x + n.w > o.x && n.y < o.y + o.h && n.y + n.h > o.y), `${v.id}: ${n.id} overlaps ${o.id}`);
      assertEdgesClear(view);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a schema migration and a new endpoint show up as changes', () => {
  const a = fixture();
  const b = fixture({
    'api/alembic/versions/0002_locale.py': 'def upgrade():\n    op.execute("ALTER TABLE users ADD COLUMN locale text")\n',
    'api/app/routes/progress.py': FILES['api/app/routes/progress.py'] + '\n@router.get("/progress/history")\ndef history():\n    return []\n'
  });
  try {
    const d = diffModels(extract(a, config), extract(b, config));
    const by = Object.fromEntries(d.elements.map((e) => [e.id, e]));
    assert.equal(by.database.change, 'changed');
    assert.ok(by.database.details.includes('+ column users.locale'));
    assert.equal(by['api/migrations'].change, 'changed');
    assert.equal(by['api/app-routes-progress'].change, 'changed');
    assert.ok(by['api/app-routes-progress'].details.includes('+ route GET /api/progress/history'));
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test('no backend code means no backend boxes', () => {
  const only = Object.fromEntries(Object.entries(FILES).filter(([k]) => k.startsWith('web/')));
  const root = writeFixture(only, 'c4-front-');
  try {
    const ids = extract(root, config).elements.map((e) => e.id);
    for (const id of ['api', 'database', 'cdn', 'proxy', 'ops']) assert.ok(!ids.includes(id), id);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('adds external elements declared in the config and links them', () => {
  const root = fixture();
  const cfg = {
    ...config,
    externals: [{ id: 'dns', name: 'DNS / Route 53', tech: 'Amazon Route 53', desc: 'Holds the domain records.' }],
    relations: [...config.relations, { from: 'dns', to: 'cdn', label: 'Points the site name to' }, { from: 'user', to: 'missing', label: 'Dropped' }]
  };
  const { elements, rels } = extract(root, cfg);
  const dns = elements.find((e) => e.id === 'dns');
  assert.equal(dns.type, 'external');
  assert.equal(dns.name, 'DNS / Route 53');
  const keys = rels.map((r) => r.key);
  assert.ok(keys.includes('dns>cdn'));
  assert.ok(!keys.includes('user>missing'));
  rmSync(root, { recursive: true, force: true });
});

test('finds the site bucket when the workflow takes its name from a variable', () => {
  const root = fixture({
    '.github/workflows/site.yml': 'name: Site\non:\n  push:\njobs:\n  site:\n    runs-on: x\n    steps:\n      - run: aws s3 sync dist "s3://${{ vars.SITE_BUCKET }}" --delete\n      - run: aws cloudfront create-invalidation --paths /index.html\n'
  });
  try {
    const m = extract(root, config);
    const bucket = m.elements.find((e) => e.id === 'site-bucket');
    assert.ok(bucket);
    assert.match(bucket.desc, /SITE_BUCKET/);
    assert.ok(m.rels.some((r) => r.key === 'ci/site>site-bucket'));
    assert.ok(m.rels.some((r) => r.key === 'cdn>site-bucket'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
