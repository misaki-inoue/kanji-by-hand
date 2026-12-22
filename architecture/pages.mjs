import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const R = createRequire(import.meta.url)('./render.cjs');
export { R };

const BASE_CSS = `
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;color:#1f2328;background:#fff;font-size:14px}
button{font:inherit}
.muted{color:#656d76}
.ok{color:#1a7f37;font-weight:600}
.chip{display:inline-block;color:#fff;font-size:10px;font-weight:700;border-radius:9px;padding:1px 7px;vertical-align:middle;letter-spacing:.02em}
.count{display:inline-block;border:2px solid;border-radius:8px;padding:2px 8px;margin-right:6px;font-size:12px}
`;

const HOVER_CSS = `
svg.c4 .edge,svg.c4 .elabel{transition:opacity .15s}
svg.c4.hl .edge:not(.out),svg.c4.hl .elabel:not(.out){opacity:.12}
svg.c4 .edge.out,svg.c4 .elabel.out{opacity:1!important}
svg.c4 .edge.out path{stroke-width:3.2}
svg.c4 .edge.out:not(.chg) path{stroke:#0969da;marker-end:url(#arrow-hl)}
svg.c4 .elabel.out{font-weight:700}
svg.c4 .elabel.out:not(.chg){fill:#0969da}
`;

const HOVER_JS = `(function () {
  function mark(svg, id) {
    if (!svg) return;
    svg.classList.toggle('hl', !!id);
    var list = svg.querySelectorAll('.edge,.elabel');
    for (var i = 0; i < list.length; i++) list[i].classList.toggle('out', !!id && list[i].getAttribute('data-a') === id);
  }
  function nodeOf(t) {
    return t && t.closest ? t.closest('svg.c4 .node') : null;
  }
  function enter(ev) {
    var n = nodeOf(ev.target);
    if (n) mark(n.closest('svg'), n.getAttribute('data-id'));
  }
  function leave(ev) {
    var n = nodeOf(ev.target);
    if (!n || (ev.relatedTarget && n.contains(ev.relatedTarget))) return;
    mark(n.closest('svg'), null);
  }
  document.addEventListener('mouseover', enter);
  document.addEventListener('mouseout', leave);
  document.addEventListener('focusin', enter);
  document.addEventListener('focusout', leave);
})();`;

const VIEWER_CSS = `
body{display:flex;flex-direction:column;overflow:hidden}
header{display:flex;align-items:center;gap:12px;padding:8px 14px;border-bottom:1px solid #d0d7de;background:#f6f8fa;flex-wrap:wrap}
header h1{font-size:15px;margin:0 8px 0 0}
#back,#fit{border:1px solid #d0d7de;background:#fff;border-radius:6px;padding:4px 10px;cursor:pointer}
#back:disabled{opacity:.4;cursor:default}
.crumb{border:0;background:none;color:#0969da;cursor:pointer;padding:2px 4px;border-radius:4px}
.crumb.here{color:#1f2328;font-weight:700;cursor:default}
.spacer{flex:1}
label.tog{display:flex;align-items:center;gap:6px;cursor:pointer}
main{flex:1;display:flex;min-height:0}
#stage{flex:1;min-width:0;background:#fff;position:relative}
#stage svg{width:100%;height:100%;display:block;touch-action:none;user-select:none;-webkit-user-select:none}
aside{width:340px;border-left:1px solid #d0d7de;overflow:auto;background:#fff;flex:none}
aside section{padding:12px 14px;border-bottom:1px solid #eaeef2}
aside h2{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#656d76;margin:0 0 8px}
aside h3{margin:0 0 4px;font-size:16px}
.det,.rels{margin:6px 0;padding-left:18px}
.rels{list-style:none;padding-left:0}
.rels li{margin:3px 0}
.facts{font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;margin:6px 0}
.file{font-family:ui-monospace,Menlo,monospace;font-size:11px}
.change{display:block;width:100%;text-align:left;border:1px solid #d0d7de;background:#fff;border-radius:8px;padding:8px 10px;margin-bottom:8px;cursor:pointer;line-height:1.4}
.change:hover{background:#f6f8fa}
.node{cursor:default;outline:none}
.node.zoomable{cursor:zoom-in}
.node:focus .halo,.node:hover>rect:not(.halo),.node:hover>path{filter:brightness(1.07)}
.node:focus>rect:not(.halo){stroke:#0969da;stroke-width:3}
svg .node,svg .edge,svg .elabel,svg .boundary{transition:opacity .25s}
svg.zooming .node:not(.focus),svg.zooming .edges,svg.zooming .labels,svg.zooming .boundary{opacity:.12}
svg.entering .node,svg.entering .edges,svg.entering .labels{opacity:0}
svg.only-changes .node:not(.chg):not(.chg-below),svg.only-changes .edge:not(.chg),svg.only-changes .elabel:not(.chg){opacity:.18}
@keyframes pulse{0%{filter:drop-shadow(0 0 0 #0969da)}50%{filter:drop-shadow(0 0 12px #0969da)}100%{filter:none}}
.node.pulse{animation:pulse 1s ease 2}
@media (max-width:820px){main{flex-direction:column}aside{width:auto;max-height:40%;border-left:0;border-top:1px solid #d0d7de}}
`;

const STATIC_CSS = `
body{height:auto}
header{padding:10px 18px;border-bottom:1px solid #d0d7de;background:#f6f8fa;display:flex;gap:14px;align-items:center;flex-wrap:wrap}
header a{color:#0969da;text-decoration:none}
header a.here{color:#1f2328;font-weight:700}
.wrap{padding:14px 18px;overflow:auto}
.wrap svg{max-width:100%;height:auto;border:1px solid #d0d7de;border-radius:8px}
.nodelink{cursor:zoom-in}
table{border-collapse:collapse;margin:14px 0;width:100%;max-width:980px}
td,th{border-bottom:1px solid #eaeef2;padding:6px 8px;text-align:left;vertical-align:top}
`;

export function safeJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16));
}

export function interactivePage(model, title) {
  const render = readFileSync(join(here, 'render.cjs'), 'utf8');
  const viewer = readFileSync(join(here, 'viewer.js'), 'utf8');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${R.esc(title)} — C4 model</title>
<style>${BASE_CSS}${VIEWER_CSS}${HOVER_CSS}</style></head>
<body>
<header>
<h1>${R.esc(title)}</h1>
<button id="back" type="button" title="Zoom out (Esc)">◂ Zoom out</button>
<nav id="crumbs"></nav>
<button id="fit" type="button" title="Show the whole diagram">Fit all</button>
<span class="spacer"></span>
<span id="summary"></span>
<label class="tog"><input type="checkbox" id="only-changes"> Dim unchanged</label>
</header>
<main>
<div id="stage" aria-label="C4 diagram"></div>
<aside>
<section><h2>Selected</h2><div id="panel"></div></section>
<section><h2>Changes</h2><div id="changes"></div></section>
<section class="muted">Click a box with “▸” to zoom in. Esc zooms out. Scroll or drag to pan, Ctrl/⌘ + scroll to zoom.</section>
</aside>
</main>
<script id="c4-model" type="application/json">${safeJson(model)}</script>
<script id="c4-layout" type="application/json">${safeJson(Object.fromEntries(R.viewList(model).map((v) => [v.id, R.buildView(model, v.id).layout])))}</script>
<script>${render.replace(/<\/script/gi, '<\\/script')}</script>
<script>${viewer.replace(/<\/script/gi, '<\\/script')}</script>
<script>${HOVER_JS}</script>
</body></html>`;
}

export function staticFileName(viewId, ext) {
  return viewId === 'context' ? `context.${ext}` : viewId === 'containers' ? `containers.${ext}` : `components-${viewId.slice(2)}.${ext}`;
}

export function staticPages(model, title) {
  const views = R.viewList(model);
  const changes = R.changeList(model);
  const out = {};
  const nav = (cur) =>
    `<header><b>${R.esc(title)}</b>` +
    [`<a href="index.html">Overview</a>`]
      .concat(views.map((v) => `<a href="${staticFileName(v.id, 'html')}"${v.id === cur ? ' class="here"' : ''}>${R.esc(v.level === 3 ? v.title.replace(' — components', '') : v.level === 1 ? 'Context' : 'Containers')}</a>`))
      .join('') +
    `</header>`;
  const changeTable = (list) =>
    list.length
      ? `<table><tr><th>Change</th><th>What</th><th>Where</th><th>Details</th></tr>${list
          .map((c) => `<tr><td><span class="chip" style="background:${R.STATUS[c.status].color}">${R.STATUS[c.status].label}</span></td><td>${R.esc(c.name)}<br><span class="muted">${R.esc(c.type)}</span></td><td>${R.esc(c.path)}</td><td>${R.esc(c.details.join(' · '))}</td></tr>`)
          .join('')}</table>`
      : model.hasBase
        ? '<p class="ok">No architectural changes on this layer.</p>'
        : '';
  for (const v of views) {
    const view = R.buildView(model, v.id);
    const href = (id) => staticFileName(id, 'html');
    const svgHtml = R.svg(view, { legend: model.hasBase, href });
    const svgFile = R.svg(view, { legend: model.hasBase, href: (id) => staticFileName(id, 'svg') });
    const local = changes.filter((c) => R.whereShown(model, c) === v.id);
    out[staticFileName(v.id, 'svg')] = `<?xml version="1.0" encoding="UTF-8"?>\n${svgFile}`;
    out[staticFileName(v.id, 'html')] = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${R.esc(v.title)}</title><style>${BASE_CSS}${STATIC_CSS}${HOVER_CSS}</style></head><body>${nav(v.id)}<div class="wrap">${svgHtml}<h2>Changes on this layer</h2>${changeTable(local)}</div><script>${HOVER_JS}</script></body></html>`;
  }
  const c = model.counts;
  const summary = model.hasBase
    ? `<p>${['added', 'changed', 'removed', 'touched'].map((k) => `<span class="count" style="border-color:${R.STATUS[k].color}"><b>${c[k]}</b> ${R.STATUS[k].word.toLowerCase()}</span>`).join('')}<span class="count" style="border-color:#656d76"><b>${model.relCounts.added + model.relCounts.removed + model.relCounts.changed}</b> relationships</span></p>`
    : '<p class="muted">No comparison base: nothing is highlighted.</p>';
  out['index.html'] = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${R.esc(title)} — C4 layers</title><style>${BASE_CSS}${STATIC_CSS}</style></head><body>${nav('index')}<div class="wrap"><h1>${R.esc(title)}</h1>${summary}<ul>${views.map((v) => `<li><a href="${staticFileName(v.id, 'html')}">${R.esc(v.title)}</a> <span class="muted">· ${R.esc(v.subtitle)} · <a href="${staticFileName(v.id, 'svg')}">svg</a></span></li>`).join('')}</ul><p><a href="../c4.html">Interactive viewer</a></p><h2>All changes</h2>${changeTable(changes)}</div></body></html>`;
  return out;
}
