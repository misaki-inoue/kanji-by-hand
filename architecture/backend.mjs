import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, posix, basename, extname } from 'node:path';
import { createHash } from 'node:crypto';

const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
const unique = (a) => [...new Set(a)].sort();
const norm = (t) => sha(t.replace(/(^|\s)#.*$/gm, '$1').replace(/\s+/g, ' ').trim());

const SKIP_DIRS = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', 'dist', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.claude', 'product-brainstorm', 'mockup-brainstorm']);

function walk(root, skip) {
  const out = [];
  const go = (dir) => {
    let names;
    try {
      names = readdirSync(join(root, dir)).sort();
    } catch {
      return;
    }
    for (const name of names) {
      const rel = dir ? posix.join(dir, name) : name;
      if (SKIP_DIRS.has(name) || skip.has(rel)) continue;
      let st;
      try {
        st = statSync(join(root, rel));
      } catch {
        continue;
      }
      if (st.isDirectory()) go(rel);
      else out.push(rel);
    }
  };
  go('');
  return out;
}

const read = (root, rel) => {
  try {
    return readFileSync(join(root, rel), 'utf8');
  } catch {
    return '';
  }
};

const isTest = (rel) => /(^|\/)tests?\//.test(rel) || /(^|\/)(test_[^/]*|[^/]*_test|conftest)\.py$/.test(rel);
const isMigration = (rel) => /(^|\/)(alembic|migrations)\/versions\//.test(rel);

function pyDeps(root, apiDir) {
  const text = read(root, posix.join(apiDir, 'pyproject.toml')) + '\n' + read(root, posix.join(apiDir, 'requirements.txt')) + '\n' + read(root, 'pyproject.toml');
  const deps = new Set();
  for (const m of text.matchAll(/^\s*["']?([A-Za-z][\w.-]*)\s*(?:\[[^\]]*\])?\s*(?:[<>=~!]=?[^"'\n,]*)?["']?\s*,?\s*$/gm)) deps.add(m[1].toLowerCase().replace(/_/g, '-'));
  const py = /requires-python\s*=\s*["'][^0-9]*(\d+\.\d+)/.exec(text)?.[1];
  return { deps, py };
}

function routesOf(text) {
  const prefixes = {};
  for (const m of text.matchAll(/(\w+)\s*=\s*APIRouter\(([^)]*)\)/g)) {
    const p = /prefix\s*=\s*["']([^"']*)["']/.exec(m[2]);
    prefixes[m[1]] = p ? p[1] : '';
  }
  const routes = [];
  for (const m of text.matchAll(/@(\w+)\.(get|post|put|delete|patch)\(\s*["']([^"']*)["']/g)) {
    routes.push({ method: m[2].toUpperCase(), path: (prefixes[m[1]] || '') + m[3], router: m[1] });
  }
  return routes;
}

function includePrefixes(text) {
  const out = {};
  for (const m of text.matchAll(/include_router\(\s*([\w.]+)\s*(?:,\s*prefix\s*=\s*["']([^"']*)["'])?/g)) {
    const mod = m[1].split('.').slice(-2)[0];
    if (m[2]) out[mod] = m[2];
  }
  return out;
}

function pyImports(text) {
  const out = [];
  for (const m of text.matchAll(/^\s*from\s+([.\w]+)\s+import\s+\(?([^)\n]+)/gm)) out.push({ mod: m[1], names: m[2].split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean) });
  for (const m of text.matchAll(/^\s*import\s+([\w.]+(?:\s*,\s*[\w.]+)*)/gm)) for (const part of m[1].split(',')) out.push({ mod: part.trim(), names: [] });
  return out;
}

function schemaOf(sqlTexts) {
  const tables = new Map();
  for (const text of sqlTexts) {
    const sql = text.replace(/--.*$/gm, '');
    const stmts = sql.split(';');
    for (const st of stmts) {
      let m = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["']?(\w+)["']?\s*\(([\s\S]*)\)/i.exec(st);
      if (m) {
        const cols = [];
        let depth = 0;
        let cur = '';
        for (const ch of m[2]) {
          if (ch === '(') depth++;
          if (ch === ')') depth--;
          if (ch === ',' && depth === 0) {
            cols.push(cur);
            cur = '';
          } else cur += ch;
        }
        cols.push(cur);
        const names = cols
          .map((c) => c.trim().split(/\s+/)[0])
          .filter((c) => c && !/^(CONSTRAINT|PRIMARY|UNIQUE|FOREIGN|CHECK|EXCLUDE)$/i.test(c))
          .map((c) => c.replace(/["']/g, ''));
        tables.set(m[1], new Set(names));
        continue;
      }
      m = /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?["']?(\w+)["']?\s+ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?["']?(\w+)/i.exec(st);
      if (m && tables.has(m[1])) tables.get(m[1]).add(m[2]);
      m = /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?["']?(\w+)["']?\s+DROP\s+(?:COLUMN\s+)?(?:IF\s+EXISTS\s+)?["']?(\w+)/i.exec(st);
      if (m && tables.has(m[1])) tables.get(m[1]).delete(m[2]);
      m = /DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?["']?(\w+)/i.exec(st);
      if (m) tables.delete(m[1]);
    }
  }
  const facts = [];
  for (const [t, cols] of [...tables].sort((a, b) => a[0].localeCompare(b[0]))) {
    facts.push(`table ${t}`);
    for (const c of [...cols].sort()) facts.push(`column ${t}.${c}`);
  }
  return { tables: [...tables.keys()].sort(), facts };
}

export function extractBackend(ctx) {
  const { root, config, add, rel, workflows, frontend, indexHtml, skipDirs } = ctx;
  const files = walk(root, new Set(skipDirs));
  const pyFiles = files.filter((f) => f.endsWith('.py'));
  const apiMarkers = pyFiles.filter((f) => !isTest(f) && /\bfrom\s+fastapi\b|\bimport\s+fastapi\b|\bFastAPI\s*\(|\bAPIRouter\s*\(/.test(read(root, f)));
  const apiDir = config.backend?.dir || (apiMarkers.length ? apiMarkers[0].split('/')[0] : null);
  const api = apiDir && apiMarkers.length ? { dir: apiMarkers[0].includes('/') ? apiDir : '' } : null;
  const wfText = workflows.map((w) => w.text).join('\n');
  const result = { api: false };

  let routeIndex = [];
  let hasDb = false;
  const shFiles = files.filter((f) => f.endsWith('.sh'));
  const caddyFiles = files.filter((f) => basename(f) === 'Caddyfile');
  const sqlFiles = files.filter((f) => f.endsWith('.sql'));

  if (api) {
    const base = api.dir;
    const inApi = (f) => (base ? f.startsWith(base + '/') : !f.includes('/'));
    const mods = pyFiles.filter((f) => inApi(f) && !isTest(f) && !isMigration(f) && !/(^|\/)(alembic|migrations)\/env\.py$/.test(f));
    const migFiles = pyFiles.filter((f) => inApi(f) && isMigration(f)).sort();
    const tests = pyFiles.filter((f) => inApi(f) && isTest(f));
    const { deps, py } = pyDeps(root, base || '.');
    const texts = new Map(mods.map((f) => [f, read(root, f)]));
    const allPy = [...texts.values()].join('\n');
    const dbDrivers = ['psycopg', 'psycopg2', 'psycopg-pool', 'psycopg-binary', 'asyncpg', 'sqlalchemy', 'alembic'];
    hasDb = dbDrivers.some((d) => deps.has(d)) || /\bimport\s+(psycopg|psycopg2|psycopg_pool|asyncpg|sqlalchemy)\b|\bfrom\s+(psycopg|psycopg2|psycopg_pool|asyncpg|sqlalchemy)\b/.test(allPy) || migFiles.length > 0;
    const postgres = ['psycopg', 'psycopg2', 'psycopg-pool', 'psycopg-binary', 'asyncpg'].some((d) => deps.has(d)) || /psycopg|asyncpg|postgres/i.test(allPy + wfText);

    const tech = ['Python' + (py ? ` ${py}` : ''), 'FastAPI', deps.has('uvicorn') || /uvicorn/.test(allPy + wfText) ? 'uvicorn' : null].filter(Boolean).join(' · ');
    add({ id: 'api', type: 'container', name: 'API', tech, desc: 'Backend HTTP API.', parent: config.system.id, meta: { file: base || '.' } });
    result.api = true;

    const modName = (f) => (base ? f.slice(base.length + 1) : f);
    const idOf = (f) => `api/${slug(modName(f).replace(/\.py$/, '').replace(/\/__init__$/, ''))}`;
    const prefixByMod = {};
    for (const t of texts.values()) Object.assign(prefixByMod, includePrefixes(t));
    const dotted = new Map();
    for (const f of mods) {
      const m = modName(f).replace(/\.py$/, '').replace(/\/__init__$/, '').split('/');
      for (let i = 0; i < m.length; i++) dotted.set(m.slice(i).join('.'), f);
    }
    const kept = [];
    for (const f of mods) {
      const text = texts.get(f);
      if (basename(f) === '__init__.py' && text.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#')).length < 2) continue;
      const stem = basename(f, '.py') === '__init__' ? posix.basename(posix.dirname(f)) : basename(f, '.py');
      const prefix = prefixByMod[stem] || '';
      const routes = routesOf(text).map((r) => ({ ...r, path: prefix + r.path }));
      const fns = unique([...text.matchAll(/^(?:async\s+)?def\s+(\w+)/gm)].map((m) => m[1]));
      const facts = [...routes.map((r) => `route ${r.method} ${r.path}`), ...fns.map((n) => `fn ${n}`)];
      const id = idOf(f);
      add({ id, type: 'component', name: modName(f), tech: routes.length ? 'FastAPI routes' : 'Python module', desc: routes.length ? `${routes.length} endpoint${routes.length > 1 ? 's' : ''}` : '', parent: 'api', facts, body: norm(text), meta: { file: f, lines: text.split('\n').length } });
      kept.push(f);
      for (const r of routes) routeIndex.push({ ...r, id });
    }
    const keptSet = new Set(kept);
    for (const f of kept) {
      const text = texts.get(f);
      const from = idOf(f);
      const pkgParts = modName(f).split('/').slice(0, -1);
      for (const imp of pyImports(text)) {
        let cands;
        if (imp.mod.startsWith('.')) {
          const dots = imp.mod.match(/^\.+/)[0].length;
          const baseParts = pkgParts.slice(0, pkgParts.length - (dots - 1));
          const rest = imp.mod.slice(dots);
          const pkg = [...baseParts, ...(rest ? rest.split('.') : [])].join('.');
          cands = [pkg, ...imp.names.map((n) => (pkg ? `${pkg}.${n}` : n))];
        } else {
          cands = [imp.mod, ...imp.names.map((n) => `${imp.mod}.${n}`)];
          if (/^(psycopg|psycopg2|psycopg_pool|asyncpg|sqlalchemy)\b/.test(imp.mod)) rel(from, 'database', 'Reads and writes SQL');
          if (/^google\.(oauth2|auth)\b/.test(imp.mod)) rel(from, 'google-identity', 'Verifies Google ID tokens with');
        }
        for (const c of cands) {
          const target = dotted.get(c);
          if (target && target !== f && keptSet.has(target)) rel(from, idOf(target), 'Imports');
        }
      }
    }
    if (migFiles.length) {
      const migTexts = migFiles.map((f) => read(root, f));
      add({ id: 'api/migrations', type: 'component', name: 'Alembic migrations', tech: 'Alembic', desc: `${migFiles.length} revision${migFiles.length > 1 ? 's' : ''}`, parent: 'api', facts: migFiles.map((f) => `revision ${basename(f, '.py')}`), body: norm(migTexts.join('\n')), meta: { file: posix.dirname(migFiles[0]) } });
      rel('api/migrations', 'database', 'Migrates the schema of');
    }
    if (hasDb) {
      const sqlSources = [...migFiles.map((f) => read(root, f)), ...sqlFiles.filter(inApi).map((f) => read(root, f))];
      const schema = schemaOf(sqlSources);
      add({ id: 'database', type: 'container', kind: 'db', name: 'Database', tech: postgres ? 'PostgreSQL' : 'SQL database', desc: schema.tables.length ? `Tables: ${schema.tables.join(', ')}.` : 'Relational database.', parent: config.system.id, facts: schema.facts });
    }
    if (tests.length && /\bpytest\b/.test(wfText)) {
      for (const w of workflows) if (/\bpytest\b/.test(w.text)) rel(w.id, 'api', 'Runs the API tests against');
    }
  }

  const usesGis = /accounts\.google\.com\/gsi/.test(indexHtml) || frontend.some((u) => /accounts\.google\.com\/gsi|google\.accounts\.id/.test(u.text));
  const verifiesGoogle = files.some((f) => f.endsWith('.py') && /google\.oauth2|id_token\.verify_oauth2_token/.test(read(root, f)));
  if (usesGis || verifiesGoogle) {
    add({ id: 'google-identity', type: 'external', name: 'Google Identity Services', tech: 'OAuth 2.0 / OpenID Connect', desc: 'Signs learners in with their Google account.', parent: null });
    if (usesGis) {
      const units = frontend.filter((u) => /accounts\.google\.com\/gsi|google\.accounts\.id/.test(u.text));
      if (units.length) for (const u of units) rel(u.id, 'google-identity', 'Shows Sign in with Google from');
      else rel('spa', 'google-identity', 'Shows Sign in with Google from');
    }
  }

  if (result.api) {
    for (const u of frontend) {
      const paths = unique([...u.text.matchAll(/["'`][^"'`]*?(\/api\/[\w\/{}.-]*)/g)].map((m) => m[1].replace(/\/+$/, '')));
      const byTarget = new Map();
      for (const p of paths) {
        const match = routeIndex
          .filter((r) => {
            const rp = r.path.replace(/\{[^}]+\}/g, '').replace(/\/+$/, '');
            return p === rp || p.startsWith(rp + '/') || rp.startsWith(p);
          })
          .sort((a, b) => b.path.length - a.path.length)[0];
        const t = match ? match.id : 'api';
        if (!byTarget.has(t)) byTarget.set(t, []);
        byTarget.get(t).push(p);
      }
      for (const [t, ps] of byTarget) rel(u.id, t, `Calls ${ps.slice(0, 2).join(', ')}${ps.length > 2 ? ` +${ps.length - 2}` : ''}`);
    }
  }

  const bucketRaw = /aws\s+s3\s+sync\s+\S+\s+["']?s3:\/\/(\$\{\{\s*[\w.]+\s*\}\}|[\w.-]+)/.exec(wfText)?.[1];
  const bucket = bucketRaw ? bucketRaw.replace(/^\$\{\{\s*(?:[\w]+\.)*([\w]+)\s*\}\}$/, '$1') : null;
  const hasCdn = /cloudfront/i.test(wfText) || files.some((f) => /\.(tf|ya?ml|json|sh)$/.test(f) && /cloudfront/i.test(f));
  if (bucket) add({ id: 'site-bucket', type: 'container', kind: 'db', name: 'Site bucket', tech: 'Amazon S3', desc: bucketRaw && bucketRaw.startsWith('$') ? `Holds the built app (bucket from ${bucket}).` : `Holds the built app (s3://${bucket}).`, parent: config.system.id });
  if (hasCdn) add({ id: 'cdn', type: 'container', name: 'CDN', tech: 'Amazon CloudFront', desc: 'Serves the app and forwards /api/* to the backend.', parent: config.system.id });
  const hasProxy = caddyFiles.length > 0;
  if (hasProxy) {
    const text = caddyFiles.map((f) => read(root, f)).join('\n');
    const targets = unique([...text.matchAll(/reverse_proxy\s+([^\s{]+)/g)].map((m) => m[1]));
    add({ id: 'proxy', type: 'container', name: 'Reverse proxy', tech: 'Caddy', desc: 'Terminates TLS on the server and forwards to the API.', parent: config.system.id, facts: targets.map((t) => `reverse_proxy ${t}`), body: norm(text), meta: { file: caddyFiles[0] } });
    if (result.api && targets.length) rel('proxy', 'api', 'Forwards requests to');
  }
  if (hasCdn) {
    if (bucket) rel('cdn', 'site-bucket', 'Serves /* from');
    if (hasProxy) rel('cdn', 'proxy', 'Forwards /api/* to');
    else if (result.api) rel('cdn', 'api', 'Forwards /api/* to');
    rel('cdn', 'spa', 'Delivers the app files for');
  }

  if (shFiles.length) {
    add({ id: 'ops', type: 'container', name: 'Server scripts', tech: 'bash · systemd', desc: 'Sets up the server and releases new versions.', parent: config.system.id });
    for (const f of shFiles) {
      const text = read(root, f);
      const id = `ops/${slug(basename(f, '.sh'))}`;
      const cmds = unique(
        [
          [/alembic\s+upgrade/, 'alembic upgrade'],
          [/systemctl\s+restart/, 'systemctl restart'],
          [/pg_dump/, 'pg_dump'],
          [/pg_restore/, 'pg_restore'],
          [/uv\s+sync/, 'uv sync'],
          [/apt(-get)?\s+install/, 'apt install'],
          [/aws\s+s3\s+(cp|sync)/, 'aws s3']
        ]
          .filter(([re]) => re.test(text))
          .map(([, n]) => `runs ${n}`)
      );
      add({ id, type: 'component', name: basename(f), tech: 'bash script', desc: f, parent: 'ops', facts: cmds, body: norm(text), meta: { file: f, lines: text.split('\n').length } });
      if (/alembic\s+upgrade/.test(text)) rel(id, result.api ? 'api/migrations' : 'database', 'Runs migrations');
      if (/systemctl\s+restart/.test(text) && result.api) rel(id, 'api', 'Releases and restarts');
      if (/uv\s+sync/.test(text) && result.api) rel(id, 'api', 'Installs dependencies for');
      if (/pg_dump/.test(text) && hasDb) rel(id, 'database', 'Backs up');
      if (/postgresql/i.test(text) && /apt(-get)?\s+install/.test(text) && hasDb) rel(id, 'database', 'Installs');
      if (/caddy/i.test(text) && /apt(-get)?\s+install/.test(text) && hasProxy) rel(id, 'proxy', 'Installs');
    }
  }

  for (const w of workflows) {
    if (/aws\s+s3\s+sync/.test(w.text) && bucket) rel(w.id, 'site-bucket', 'Uploads the build to');
    if (/create-invalidation/.test(w.text) && hasCdn) rel(w.id, 'cdn', 'Invalidates the cache of');
    if (/ssm\s+send-command/.test(w.text)) {
      const script = shFiles.find((f) => w.text.includes(basename(f)));
      if (script) rel(w.id, `ops/${slug(basename(script, '.sh'))}`, 'Runs over SSM');
      else if (result.api) rel(w.id, 'api', 'Deploys over SSM');
    }
  }
  return result;
}
