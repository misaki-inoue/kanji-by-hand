import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, basename, extname, posix } from 'node:path';
import { createHash } from 'node:crypto';
import { extractBackend } from './backend.mjs';

const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
const uniq = (a) => [...new Set(a)];
const unique = (a) => [...new Set(a)].sort();

const readText = (root, rel) => {
  const p = join(root, rel);
  return existsSync(p) && statSync(p).isFile() ? readFileSync(p, 'utf8') : '';
};
const readJson = (root, rel) => {
  try {
    return JSON.parse(readText(root, rel) || '{}');
  } catch {
    return {};
  }
};
const listFiles = (root, dir, exts, skip = []) => {
  const base = join(root, dir);
  if (!existsSync(base)) return [];
  const out = [];
  for (const name of readdirSync(base).sort()) {
    if (name.startsWith('.') || name === 'node_modules' || skip.includes(name)) continue;
    const rel = posix.join(dir, name);
    const st = statSync(join(root, rel));
    if (st.isDirectory()) out.push(...listFiles(root, rel, exts, skip));
    else if (exts.includes(extname(name))) out.push(rel);
  }
  return out;
};

const IMPORT_RE =
  /import\s+(?:([\w$]+)\s*,?\s*)?(?:\{([^}]*)\}\s*)?(?:\*\s+as\s+([\w$]+)\s*)?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g;

function parseImports(text) {
  const out = [];
  for (const m of text.matchAll(IMPORT_RE)) {
    const spec = m[4] || m[5] || m[6] || m[7];
    const names = [];
    if (m[1]) names.push(m[1]);
    if (m[3]) names.push(m[3]);
    if (m[2]) for (const part of m[2].split(',')) {
      const n = part.trim().split(/\s+as\s+/).pop();
      if (n) names.push(n);
    }
    out.push({ spec, names, sideEffect: !!m[5] });
  }
  return out;
}

const pkgName = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);

function symbolsOf(text) {
  const fns = [];
  const consts = [];
  for (const m of text.matchAll(/^(?:export\s+)?(?:async\s+)?function\s*\*?\s*([\w$]+)/gm)) fns.push(m[1]);
  for (const m of text.matchAll(/^(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=/gm)) consts.push(m[1]);
  return { fns: uniq(fns), consts: uniq(consts) };
}

const stripLineComments = (t) => t.replace(/(^|\s)\/\/.*$/gm, '$1');
const normBody = (t) => sha(stripLineComments(t).replace(/\s+/g, ' ').trim());
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const usesSymbol = (text, name) =>
  new RegExp(`(?<![.\\w$'"\`])${esc(name)}(?![\\w$])(?!\\s*:)${name.length < 3 ? '(?=\\s*\\()' : ''}`).test(text);

function splitSections(text) {
  const lines = text.split('\n');
  const marks = [];
  lines.forEach((l, i) => {
    const m = /^\/\/\s*-{3,}\s*(.*?)\s*-{3,}\s*$/.exec(l);
    if (m && m[1]) marks.push({ i, title: m[1] });
  });
  if (!marks.length) return [{ title: null, text, lines: lines.length }];
  const out = [];
  if (marks[0].i > 0) out.push({ title: null, text: lines.slice(0, marks[0].i).join('\n'), lines: marks[0].i });
  marks.forEach((mk, k) => {
    const end = k + 1 < marks.length ? marks[k + 1].i : lines.length;
    out.push({ title: mk.title, text: lines.slice(mk.i + 1, end).join('\n'), lines: end - mk.i - 1 });
  });
  return out;
}

function workflowInfo(text) {
  const name = /^name:\s*(.+)$/m.exec(text)?.[1]?.trim().replace(/^['"]|['"]$/g, '');
  const onBlock = /^on:\s*([\s\S]*?)(?=^\S)/m.exec(text)?.[1] ?? '';
  const triggers = unique([...onBlock.matchAll(/\b(push|pull_request|pull_request_target|workflow_dispatch|schedule|release|workflow_call)\b/g)].map((m) => m[1]));
  const jobsBlock = /^jobs:\s*\n([\s\S]*)$/m.exec(text)?.[1] ?? '';
  const jobs = [...jobsBlock.matchAll(/^ {2}([\w-]+):\s*$/gm)].map((m) => m[1]);
  return { name, triggers, jobs };
}

export function extract(root, config) {
  const elements = [];
  const rels = [];
  const ov = config.overrides || {};
  const add = (el) => {
    const o = ov[el.id] || {};
    const full = { desc: '', tech: '', facts: [], body: '', meta: {}, ...el, ...o };
    full.sig = sha(JSON.stringify([full.type, full.kind || '', full.name, full.tech, full.desc, full.facts]));
    elements.push(full);
    return full;
  };
  const rel = (from, to, label) => rels.push({ from, to, label });

  const sys = config.system;
  add({ id: sys.id, type: 'system', name: sys.name, desc: sys.desc, parent: null });
  for (const p of config.people || []) add({ id: p.id, type: 'person', name: p.name, desc: p.desc, parent: null });

  const appDir = config.app?.dir || '.';
  const pkg = readJson(root, posix.join(appDir, 'package.json'));
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  const workflowFiles = listFiles(root, '.github/workflows', ['.yml', '.yaml']);
  const workflows = workflowFiles.map((f) => ({ file: f, text: readText(root, f), id: `ci/${slug(basename(f).replace(extname(f), ''))}` }));
  const frontend = [];
  const hasWorkflow = (needle) => workflows.some((w) => w.text.includes(needle));

  const srcFiles = listFiles(root, posix.join(appDir, 'src'), ['.js', '.mjs', '.ts', '.css', '.jsx', '.tsx']);
  const entryRel = config.app?.entry ? posix.join(appDir, config.app.entry) : null;
  const srcTexts = srcFiles.map((f) => ({ file: f, text: readText(root, f) }));
  const usesLocalStorage = srcTexts.some((s) => s.text.includes('localStorage'));

  const scriptsDir = posix.join(appDir, 'scripts');
  const scriptFiles = listFiles(root, scriptsDir, ['.mjs', '.js', '.cjs']);
  const staticDirs = unique(
    scriptFiles.flatMap((f) => [...readText(root, f).matchAll(/['"]public['"]\s*,\s*['"]([\w-]+)['"]/g)].map((m) => m[1]))
  );

  const hasSpa = srcFiles.length > 0;
  const hasBuild = !!pkg.scripts || existsSync(join(root, appDir, 'vite.config.js'));
  const hasPages = hasWorkflow('deploy-pages');
  const hasNpm = Object.keys(deps).length > 0;

  if (hasPages) add({ id: 'github-pages', type: 'external', name: 'GitHub Pages', tech: 'Static hosting', desc: 'Hosts the static build.', parent: null });
  if (hasNpm) add({ id: 'npm', type: 'external', name: 'npm registry', tech: 'Package registry', desc: 'Source of build tools and libraries.', parent: null });

  const bundler = ['vite', 'webpack', 'parcel', 'rollup', 'esbuild'].find((b) => deps[b]);
  if (hasSpa) add({ id: 'spa', type: 'container', name: 'Browser app', tech: ['JavaScript', bundler && bundler[0].toUpperCase() + bundler.slice(1)].filter(Boolean).join(' · '), desc: 'Single-page app.', parent: sys.id });
  if (usesLocalStorage) add({ id: 'storage', type: 'container', kind: 'db', name: 'Browser storage', tech: 'localStorage', desc: 'Data kept on the device.', parent: sys.id });
  for (const d of staticDirs) add({ id: `static-${d}`, type: 'container', kind: 'db', name: `Static data: ${d}`, tech: 'JSON files', desc: `Files in public/${d}.`, parent: sys.id });
  if (hasBuild) add({ id: 'build', type: 'container', name: 'Build pipeline', tech: 'npm scripts' + (bundler ? ` · ${bundler}` : ''), desc: 'Turns sources into a static site.', parent: sys.id });
  if (workflows.length) add({ id: 'ci', type: 'container', name: 'CI/CD workflows', tech: 'GitHub Actions', desc: 'Automation that runs on GitHub.', parent: sys.id });

  const spaComponents = new Map();
  const libComponents = new Map();
  const fileComp = new Map();

  const ensureLib = (container, spec) => {
    const name = pkgName(spec);
    const id = `${container}/lib-${slug(name)}`;
    if (!libComponents.has(id)) {
      libComponents.set(id, true);
      add({ id, type: 'component', kind: 'lib', name, tech: 'npm package', desc: 'Third-party library bundled into the app.', parent: container });
    }
    return id;
  };

  const resolveRel = (fromFile, spec) => {
    const base = posix.join(posix.dirname(fromFile), spec);
    const cands = [base, `${base}.js`, `${base}.mjs`, `${base}.ts`, `${base}.cjs`, posix.join(base, 'index.js')];
    return cands.find((c) => fileComp.has(c));
  };

  const fileComponent = (container, file, text, extra = {}) => {
    const stem = basename(file);
    const id = `${container}/${slug(stem.replace(extname(stem), ''))}`;
    const { fns, consts } = symbolsOf(text);
    const exported = unique([...text.matchAll(/^export\s+(?:async\s+)?(?:function\s*\*?|const|let|var|class)\s+([\w$]+)/gm)].map((m) => m[1]));
    const facts = extname(file) === '.css' ? [] : [...exported.map((e) => `exports ${e}`), ...unique(fns.filter((f) => !exported.includes(f))).map((f) => `fn ${f}`)];
    const el = add({ id, type: 'component', name: stem, tech: extname(file).slice(1).toUpperCase(), parent: container, desc: '', facts, body: normBody(text), meta: { lines: text.split('\n').length, file }, ...extra });
    fileComp.set(file, { id, text, symbols: unique([...fns, ...consts]) });
    return el;
  };

  if (hasSpa) {
    for (const { file, text } of srcTexts) {
      if (file === entryRel) continue;
      const fc = fileComponent('spa', file, text, { tech: extname(file) === '.css' ? 'CSS' : 'JavaScript module' });
      if (extname(file) !== '.css') frontend.push({ id: fc.id, text });
    }
    const entryText = entryRel ? readText(root, entryRel) : '';
    const sections = entryText ? splitSections(entryText) : [];
    const secComps = [];
    const used = new Set();
    for (const s of sections) {
      let title = s.title || 'app entry';
      let id = `spa/${slug(title)}`;
      let n = 2;
      while (used.has(id)) id = `spa/${slug(title)}-${n++}`;
      used.add(id);
      const { fns, consts } = symbolsOf(s.text);
      const facts = [...unique(fns).map((f) => `fn ${f}`)];
      const nm = s.title ? s.title.replace(/\s*\(.*?\)\s*$/, '') : 'app entry';
      add({ id, type: 'component', name: nm, tech: 'main.js section', parent: 'spa', desc: s.title ? '' : 'Imports and module setup of main.js.', facts, body: normBody(s.text), meta: { lines: s.lines, file: entryRel, section: s.title || null } });
      secComps.push({ id, text: stripLineComments(s.text), symbols: unique([...fns, ...consts]), raw: s.text });
      frontend.push({ id, text: s.text });
    }
    const imports = parseImports(entryText);
    const linkImport = (fromId, imp, text) => {
      if (imp.spec.startsWith('.')) {
        const target = resolveRel(entryRel, imp.spec);
        if (!target) return;
        const tid = fileComp.get(target).id;
        const usedNames = imp.names.filter((n) => usesSymbol(text, n));
        if (imp.sideEffect) rel(fromId, tid, 'Imports styles');
        else if (usedNames.length) rel(fromId, tid, `Uses ${usedNames.slice(0, 2).join(', ')}${usedNames.length > 2 ? ` +${usedNames.length - 2}` : ''}`);
      } else if (imp.names.some((n) => usesSymbol(text, n))) {
        rel(fromId, ensureLib('spa', imp.spec), 'Uses library');
      }
    };
    for (const sc of secComps) for (const imp of imports) if (sc.id !== 'spa/app-entry' && !imp.sideEffect) linkImport(sc.id, imp, sc.text);
    const entryComp = secComps.find((s) => s.id === 'spa/app-entry');
    if (entryComp) for (const imp of imports.filter((i) => i.sideEffect)) linkImport(entryComp.id, imp, '');
    for (const a of secComps) for (const b of secComps) {
      if (a === b || a.id === 'spa/app-entry') continue;
      const hits = b.symbols.filter((n) => usesSymbol(a.text, n));
      if (hits.length) rel(a.id, b.id, `Calls ${hits.slice(0, 2).join(', ')}${hits.length > 2 ? ` +${hits.length - 2}` : ''}`);
    }
    for (const a of srcTexts) {
      if (a.file === entryRel) continue;
      const from = fileComp.get(a.file).id;
      for (const imp of parseImports(a.text)) {
        if (imp.spec.startsWith('.')) {
          const t = resolveRel(a.file, imp.spec);
          if (t) rel(from, fileComp.get(t).id, 'Imports');
        } else rel(from, ensureLib('spa', imp.spec), 'Uses library');
      }
    }
    for (const sc of secComps) {
      const t = sc.text;
      if (t.includes('localStorage')) {
        const r = /getItem/.test(t);
        const w = /setItem|removeItem/.test(t);
        rel(sc.id, 'storage', r && w ? 'Reads and writes' : w ? 'Writes' : 'Reads');
      }
      for (const d of staticDirs) if (/fetch\s*\(/.test(t) && t.includes(`${d}/`)) rel(sc.id, `static-${d}`, `Fetches ${d}/*.json`);
    }
  }

  if (hasBuild) {
    const scripts = pkg.scripts || {};
    const scriptIds = {};
    for (const [name, cmd] of Object.entries(scripts)) {
      const id = `build/script-${slug(name)}`;
      scriptIds[name] = id;
      add({ id, type: 'component', name: `npm run ${name}`, tech: 'npm script', desc: cmd, parent: 'build', body: sha(cmd), meta: { file: posix.join(appDir, 'package.json') } });
    }
    const vitePath = ['vite.config.js', 'vite.config.mjs', 'vite.config.ts'].map((f) => posix.join(appDir, f)).find((f) => existsSync(join(root, f)));
    let viteId = null;
    if (vitePath) {
      const text = readText(root, vitePath);
      viteId = fileComponent('build', vitePath, text, { tech: 'Bundler config', desc: 'Base path and bundler settings.' }).id;
    }
    for (const f of scriptFiles) fileComponent('build', f, readText(root, f), { tech: 'Node script' });
    for (const [name, cmd] of Object.entries(scripts)) {
      const id = scriptIds[name];
      if (name.startsWith('pre') && scriptIds[name.slice(3)]) rel(scriptIds[name.slice(3)], id, 'Runs first');
      if (name.startsWith('post') && scriptIds[name.slice(4)]) rel(scriptIds[name.slice(4)], id, 'Runs after');
      for (const m of cmd.matchAll(/npm run ([\w:-]+)/g)) if (scriptIds[m[1]]) rel(id, scriptIds[m[1]], 'Runs');
      if (viteId && /^vite\b/.test(cmd.trim())) rel(id, viteId, 'Runs the bundler');
      for (const m of cmd.matchAll(/node\s+([\w./-]+)/g)) {
        const target = fileComp.get(posix.join(appDir, m[1].replace(/^\.\//, '')));
        if (target) rel(id, target.id, 'Runs');
      }
    }
    for (const f of scriptFiles) {
      const text = readText(root, f);
      const from = fileComp.get(f).id;
      for (const m of text.matchAll(/['"]public['"]\s*,\s*['"]([\w-]+)['"]/g)) rel(from, `static-${m[1]}`, `Writes public/${m[1]}`);
      for (const m of text.matchAll(/['"]node_modules['"]\s*,\s*['"]([\w@/-]+)['"]/g)) if (hasNpm) rel(from, 'npm', `Reads ${m[1]}`);
    }
    if (hasNpm) rel('build', 'npm', 'Installs packages from');
    if (hasSpa) rel('build', 'spa', 'Produces static files for');
  }

  if (workflows.length) {
    const toolFiles = new Map();
    for (const t of config.tooling || []) {
      for (const f of listFiles(root, t.dir, t.ext || ['.mjs', '.js', '.cjs'], t.skip || [])) toolFiles.set(f, t);
    }
    for (const w of workflows) {
      const info = workflowInfo(w.text);
      const id = w.id;
      add({
        id,
        type: 'component',
        name: info.name || basename(w.file),
        tech: 'GitHub Actions workflow',
        desc: `On ${info.triggers.join(', ') || 'manual run'}. Jobs: ${info.jobs.join(', ') || 'none'}.`,
        parent: 'ci',
        body: sha(w.text),
        facts: info.jobs.map((j) => `job ${j}`),
        meta: { file: w.file, lines: w.text.split('\n').length }
      });
      const scripts = pkg.scripts || {};
      for (const m of w.text.matchAll(/npm run ([\w:-]+)/g)) if (scripts[m[1]]) rel(id, `build/script-${slug(m[1])}`, `Runs npm run ${m[1]}`);
      if (/npm (ci|install)\b/.test(w.text) && hasNpm) rel(id, 'npm', 'Installs dependencies from');
      if (w.text.includes('deploy-pages') && hasPages) {
        rel(id, 'github-pages', 'Deploys to');
        if (hasSpa) rel('github-pages', 'spa', 'Serves');
      }
      for (const m of w.text.matchAll(/node\s+([\w./-]+\.(?:mjs|cjs|js))/g)) {
        const f = m[1].replace(/^\.\//, '');
        if (toolFiles.has(f)) rel(id, `${toolFiles.get(f).id}/${slug(basename(f).replace(extname(f), ''))}`, 'Runs');
      }
    }
  }

  for (const t of config.tooling || []) {
    const files = listFiles(root, t.dir, t.ext || ['.mjs', '.js', '.cjs'], t.skip || []);
    if (!files.length) continue;
    add({ id: t.id, type: 'container', name: t.name, tech: t.tech || 'Node.js', desc: t.desc || '', parent: sys.id });
    for (const f of files) fileComponent(t.id, f, readText(root, f), { tech: 'Node module' });
    for (const f of files) {
      const from = fileComp.get(f).id;
      for (const imp of parseImports(fileComp.get(f).text)) {
        if (imp.spec.startsWith('.')) {
          const target = resolveRel(f, imp.spec);
          if (target) rel(from, fileComp.get(target).id, 'Imports');
        }
      }
    }
  }

  extractBackend({
    root,
    config,
    add,
    rel,
    workflows,
    frontend,
    indexHtml: readText(root, posix.join(appDir, 'index.html')),
    skipDirs: [appDir, '.github', ...(config.tooling || []).map((t) => t.dir)]
  });

  for (const x of config.externals || []) add({ id: x.id, type: 'external', name: x.name, tech: x.tech || '', desc: x.desc || '', parent: null });
  for (const r of config.relations || []) rel(r.from, r.to, r.label);

  const ids = new Set(elements.map((e) => e.id));
  const seen = new Set();
  const cleaned = [];
  for (const r of rels) {
    const key = `${r.from}>${r.to}`;
    if (!ids.has(r.from) || !ids.has(r.to) || r.from === r.to || seen.has(key)) continue;
    seen.add(key);
    cleaned.push({ ...r, key });
  }
  return { elements, rels: cleaned };
}
