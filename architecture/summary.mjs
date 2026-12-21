import { R } from './pages.mjs';

const ICON = { added: '🟢 new', changed: '🟠 changed', removed: '🔴 removed', touched: '🟣 edited inside' };
const mdEsc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function mermaid(model, changes) {
  const ix = R.index(model);
  const hot = new Set();
  for (const c of changes) {
    if (c.kind === 'el') hot.add(c.id);
    else {
      hot.add(c.from);
      hot.add(c.to);
    }
  }
  const nodes = new Set();
  for (const id of hot) {
    const e = ix.byId[id];
    if (e && e.type !== 'system') nodes.add(id);
  }
  const rels = model.rels.filter((r) => ix.byId[r.from] && ix.byId[r.to] && (r.change || (nodes.has(r.from) && nodes.has(r.to))));
  for (const r of rels) {
    nodes.add(r.from);
    nodes.add(r.to);
  }
  const ids = [...nodes].slice(0, 40);
  if (!ids.length) return '';
  const set = new Set(ids);
  const name = new Map(ids.map((id, i) => [id, `n${i}`]));
  const lines = ['flowchart LR'];
  const byParent = new Map();
  for (const id of ids) {
    const e = ix.byId[id];
    const p = e.type === 'component' ? e.parent : '';
    (byParent.get(p) || byParent.set(p, []).get(p)).push(id);
  }
  const label = (e) => `${e.name.replace(/["\[\]]/g, "'")}${e.change ? ` (${R.STATUS[e.change].word.toLowerCase()})` : ''}`;
  const parents = new Set([...byParent.keys()].filter((p) => p && ix.byId[p]));
  const sgId = (p) => name.get(p) || 's_' + p.replace(/\W/g, '_');
  for (const [p, list] of byParent) {
    if (parents.has(p)) lines.push(`  subgraph ${sgId(p)}["${label(ix.byId[p])}"]`);
    for (const id of list) {
      if (parents.has(id)) continue;
      lines.push(`    ${name.get(id)}["${label(ix.byId[id])}"]`);
    }
    if (parents.has(p)) lines.push('  end');
  }
  const link = [];
  const shown = rels.filter((r) => set.has(r.from) && set.has(r.to));
  shown.forEach((r, i) => {
    const arrow = r.change === 'removed' ? '-.->' : '-->';
    lines.push(`  ${name.get(r.from)} ${arrow}|"${r.label.replace(/["|]/g, "'")}"| ${name.get(r.to)}`);
    if (r.change === 'added') link.push(`  linkStyle ${i} stroke:#1a7f37,stroke-width:3px`);
    else if (r.change === 'removed') link.push(`  linkStyle ${i} stroke:#cf222e,stroke-width:2px`);
    else if (r.change === 'changed') link.push(`  linkStyle ${i} stroke:#bf8700,stroke-width:3px`);
  });
  lines.push(...link);
  lines.push('  classDef added fill:#dafbe1,stroke:#1a7f37,stroke-width:3px,color:#1f2328');
  lines.push('  classDef changed fill:#fff8c5,stroke:#bf8700,stroke-width:3px,color:#1f2328');
  lines.push('  classDef removed fill:#ffebe9,stroke:#cf222e,stroke-width:2px,stroke-dasharray:5 4,color:#1f2328');
  lines.push('  classDef touched fill:#fbefff,stroke:#8250df,stroke-width:2px,stroke-dasharray:2 3,color:#1f2328');
  lines.push('  classDef context fill:#f6f8fa,stroke:#8b949e,color:#1f2328');
  for (const id of ids) {
    if (parents.has(id)) continue;
    const e = ix.byId[id];
    lines.push(`  class ${name.get(id)} ${e.change || 'context'}`);
  }
  return '```mermaid\n' + lines.join('\n') + '\n```';
}

export function summaryMarkdown(model, { title, links = {} } = {}) {
  const changes = R.changeList(model);
  const out = [`### C4 architecture: ${title}`, ''];
  if (!model.hasBase) {
    out.push('No comparison base was available, so nothing is highlighted.');
  } else if (!changes.length) {
    out.push('**No architectural changes.** Components, containers and their relationships are the same as on the base branch.');
  } else {
    const c = model.counts;
    out.push(`**${c.added}** new · **${c.changed}** changed · **${c.removed}** removed · **${c.touched}** edited inside, plus **${model.relCounts.added}** new, **${model.relCounts.changed}** changed and **${model.relCounts.removed}** removed relationships.`, '');
    out.push(mermaid(model, changes), '');
    out.push('| | What | Where | Details |', '|---|---|---|---|');
    const order = { added: 0, removed: 1, changed: 2, touched: 3 };
    const sorted = [...changes].sort((a, b) => order[a.status] - order[b.status]);
    for (const ch of sorted.slice(0, 60)) {
      out.push(`| ${ICON[ch.status]} | ${mdEsc(ch.name)} (${ch.type.toLowerCase()}) | ${mdEsc(ch.path)} | ${mdEsc(ch.details.slice(0, 4).join('; '))} |`);
    }
    if (sorted.length > 60) out.push('', `…and ${sorted.length - 60} more in the viewer.`);
  }
  const l = [];
  if (links.interactive) l.push(`[Interactive viewer](${links.interactive})`);
  if (links.static) l.push(`[Static layers (zip)](${links.static})`);
  if (links.run) l.push(`[Workflow run](${links.run})`);
  if (l.length) out.push('', l.join(' · '));
  return out.join('\n') + '\n';
}
