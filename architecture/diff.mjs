const uniq = (a) => [...new Set(a)];

export function diffModels(base, head) {
  const baseEls = new Map(base ? base.elements.map((e) => [e.id, e]) : []);
  const headIds = new Set(head.elements.map((e) => e.id));
  const elements = [];
  for (const e of head.elements) {
    const b = baseEls.get(e.id);
    const out = { ...e, change: null, details: [] };
    if (base) {
      if (!b) out.change = 'added';
      else if (b.sig !== e.sig) {
        out.change = 'changed';
        out.details = detailsOf(b, e);
      } else if (b.body !== e.body) {
        out.change = 'touched';
        out.details = [`internals edited (${linesDelta(b, e)})`];
      }
    }
    elements.push(out);
  }
  if (base) {
    for (const b of base.elements) {
      if (!headIds.has(b.id)) elements.push({ ...b, change: 'removed', details: [] });
    }
  }

  const baseRels = new Map(base ? base.rels.map((r) => [r.key, r]) : []);
  const headKeys = new Set(head.rels.map((r) => r.key));
  const rels = [];
  for (const r of head.rels) {
    const b = baseRels.get(r.key);
    const out = { ...r, change: null, details: [] };
    if (base) {
      if (!b) out.change = 'added';
      else if (b.label !== r.label) {
        out.change = 'changed';
        out.details = [`"${b.label}" → "${r.label}"`];
      }
    }
    rels.push(out);
  }
  if (base) for (const b of base.rels) if (!headKeys.has(b.key)) rels.push({ ...b, change: 'removed', details: [] });

  const byId = new Map(elements.map((e) => [e.id, e]));
  for (const e of elements) {
    e.below = { added: 0, removed: 0, changed: 0, touched: 0 };
  }
  for (const e of elements) {
    if (!e.change) continue;
    let p = byId.get(e.parent);
    const seen = new Set();
    while (p && !seen.has(p.id)) {
      seen.add(p.id);
      p.below[e.change]++;
      p = byId.get(p.parent);
    }
  }
  const counts = { added: 0, removed: 0, changed: 0, touched: 0 };
  for (const e of elements) if (e.change && e.type !== 'system') counts[e.change]++;
  const relCounts = { added: 0, removed: 0, changed: 0 };
  for (const r of rels) if (r.change) relCounts[r.change]++;
  return { elements, rels, hasBase: !!base, counts, relCounts };
}

function detailsOf(b, e) {
  const out = [];
  const add = e.facts.filter((f) => !b.facts.includes(f));
  const del = b.facts.filter((f) => !e.facts.includes(f));
  for (const f of add) out.push(`+ ${f}`);
  for (const f of del) out.push(`− ${f}`);
  if (b.name !== e.name) out.push(`renamed "${b.name}" → "${e.name}"`);
  if (b.tech !== e.tech) out.push(`technology "${b.tech}" → "${e.tech}"`);
  if (b.desc !== e.desc) out.push('description changed');
  return uniq(out);
}

function linesDelta(b, e) {
  const x = b.meta?.lines;
  const y = e.meta?.lines;
  if (typeof x !== 'number' || typeof y !== 'number') return 'content';
  const d = y - x;
  return d === 0 ? `${y} lines, same length` : `${d > 0 ? '+' : ''}${d} lines`;
}
