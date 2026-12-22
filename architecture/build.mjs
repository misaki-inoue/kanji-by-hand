import { readFileSync, writeFileSync, mkdirSync, rmSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extract } from './extract.mjs';
import { diffModels } from './diff.mjs';
import { interactivePage, staticPages } from './pages.mjs';
import { summaryMarkdown } from './summary.mjs';

const here = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { root: resolve(here, '..'), out: join(here, 'out'), base: null, config: join(here, 'c4.config.json') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--base') args.base = argv[++i];
    else if (a === '--out') args.out = resolve(argv[++i]);
    else if (a === '--root') args.root = resolve(argv[++i]);
    else if (a === '--config') args.config = resolve(argv[++i]);
    else if (a === '--help') {
      console.log('usage: node architecture/build.mjs [--base <git-ref>] [--out <dir>] [--root <dir>] [--config <file>]');
      process.exit(0);
    } else throw new Error(`unknown argument: ${a}`);
  }
  return args;
}

function extractBase(root, ref, config) {
  const dir = mkdtempSync(join(tmpdir(), 'c4-base-'));
  try {
    const tar = execFileSync('git', ['-C', root, 'archive', '--format=tar', ref], { maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    const res = spawnSync('tar', ['-x', '-C', dir], { input: tar });
    if (res.status !== 0) throw new Error('tar failed');
    return extract(dir, config);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const args = parseArgs(process.argv.slice(2));
const t0 = Date.now();
const config = JSON.parse(readFileSync(args.config, 'utf8'));
const head = extract(args.root, config);
let base = null;
if (args.base && !/^0+$/.test(args.base)) {
  try {
    base = extractBase(args.root, args.base, config);
  } catch (err) {
    console.warn(`c4: could not read base "${args.base}", building without highlights (${String(err.message).split('\n')[0]})`);
  }
}
const model = diffModels(base, head);
const title = config.system.name;

rmSync(args.out, { recursive: true, force: true });
mkdirSync(join(args.out, 'static'), { recursive: true });
writeFileSync(join(args.out, 'c4-model.json'), JSON.stringify(model, null, 1));
writeFileSync(join(args.out, 'c4.html'), interactivePage(model, title));
for (const [name, content] of Object.entries(staticPages(model, title))) writeFileSync(join(args.out, 'static', name), content);
writeFileSync(join(args.out, 'summary.md'), summaryMarkdown(model, { title }));

const c = model.counts;
console.log(
  `c4: ${model.elements.length} elements, ${model.rels.length} relationships` +
    (model.hasBase ? `, vs ${args.base}: +${c.added} ~${c.changed} -${c.removed} (${c.touched} edited inside)` : ', no base') +
    ` in ${Date.now() - t0} ms -> ${args.out}`
);
