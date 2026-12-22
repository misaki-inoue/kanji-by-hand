(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    var fs = require('fs');
    var path = require('path');
    var vm = require('vm');
    var src = fs.readFileSync(path.join(__dirname, 'vendor', 'dagre.min.js'), 'utf8');
    module.exports = factory(vm.runInThisContext('(function () {' + src + '\nreturn dagre;\n})()'));
  } else root.C4Render = factory(null);
})(typeof self !== 'undefined' ? self : this, function (dagre) {
  'use strict';

  var FONT = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
  var STATUS = {
    added: { color: '#1a7f37', label: 'NEW', word: 'New' },
    changed: { color: '#bf8700', label: 'CHANGED', word: 'Changed' },
    removed: { color: '#cf222e', label: 'REMOVED', word: 'Removed' },
    touched: { color: '#8250df', label: 'EDITED', word: 'Edited inside' }
  };
  var FILL = {
    person: ['#08427b', '#ffffff'],
    system: ['#1168bd', '#ffffff'],
    external: ['#6b6b6b', '#ffffff'],
    container: ['#438dd5', '#ffffff'],
    component: ['#85bbf0', '#0b2540'],
    lib: ['#d9e0e8', '#1f2d3d']
  };
  var KIND = { person: 'Person', system: 'Software System', external: 'External System', container: 'Container', component: 'Component' };
  var PAD = 34;
  var HEAD = 34;
  var MARGIN = 36;
  var TOP = 84;
  var W = 232;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function charW(ch, size) {
    var c = ch.charCodeAt(0);
    if (c >= 0x2e80) return size * 1.0;
    if ('ilI.,:;|!\'` '.indexOf(ch) >= 0) return size * 0.3;
    if ('mwMW@'.indexOf(ch) >= 0) return size * 0.85;
    if (ch >= 'A' && ch <= 'Z') return size * 0.66;
    return size * 0.55;
  }
  function textW(s, size) {
    var w = 0;
    for (var i = 0; i < s.length; i++) w += charW(s[i], size);
    return w;
  }
  function wrap(s, maxW, size, maxLines) {
    var words = String(s || '').split(/\s+/).filter(Boolean);
    var lines = [];
    var cur = '';
    function push(l) {
      lines.push(l);
    }
    words.forEach(function (word) {
      var test = cur ? cur + ' ' + word : word;
      if (textW(test, size) <= maxW) {
        cur = test;
        return;
      }
      if (cur) push(cur);
      cur = '';
      while (textW(word, size) > maxW) {
        var k = 1;
        while (k < word.length && textW(word.slice(0, k + 1), size) <= maxW) k++;
        push(word.slice(0, k));
        word = word.slice(k);
      }
      cur = word;
    });
    if (cur) push(cur);
    if (maxLines && lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length > 1 && textW(last + '…', size) > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
    return lines;
  }

  function index(model) {
    var byId = {};
    var children = {};
    model.elements.forEach(function (e) {
      byId[e.id] = e;
      (children[e.parent || ''] = children[e.parent || ''] || []).push(e);
    });
    return { byId: byId, children: children };
  }

  function viewList(model) {
    var ix = index(model);
    var sys = model.elements.filter(function (e) {
      return e.type === 'system';
    })[0];
    var out = [{ id: 'context', level: 1, title: 'System context', subtitle: 'C4 level 1 · who and what the system talks to', parent: null, via: null }];
    if (!sys) return out;
    out.push({ id: 'containers', level: 2, title: sys.name + ' — containers', subtitle: 'C4 level 2 · deployable and runnable pieces', parent: 'context', via: sys.id });
    model.elements.forEach(function (e) {
      if (e.type === 'container' && (ix.children[e.id] || []).length)
        out.push({ id: 'c:' + e.id, level: 3, title: e.name + ' — components', subtitle: 'C4 level 3 · what is inside this container', parent: 'containers', via: e.id });
    });
    return out;
  }

  function aggStatus(list) {
    var set = {};
    list.forEach(function (c) {
      set[c || 'none'] = true;
    });
    var keys = Object.keys(set);
    if (keys.length === 1) return keys[0] === 'none' ? null : keys[0];
    return 'changed';
  }

  function measure(el) {
    var w = el.type === 'person' ? 200 : W;
    var nameLines = wrap(el.name, w - 28, 14.5, 2);
    var techLine = el.tech ? wrap('[' + el.tech + ']', w - 28, 11, 1)[0] : '';
    var descLines = wrap(el.desc, w - 28, 12, 3);
    var h = 18 + nameLines.length * 18 + (techLine ? 16 : 0) + 6 + descLines.length * 15 + 16;
    if (el.kind === 'db') h += 14;
    return { w: w, h: Math.max(h, 76), nameLines: nameLines, techLine: techLine, descLines: descLines };
  }

  function buildView(model, viewId, pre) {
    var ix = index(model);
    var views = viewList(model);
    var spec = views.filter(function (v) {
      return v.id === viewId;
    })[0];
    if (!spec) return null;
    var els = model.elements;
    var sys = els.filter(function (e) {
      return e.type === 'system';
    })[0];
    var insideEls = [];
    var candidates = [];
    var boundaryOwner = null;
    var persons = els.filter(function (e) {
      return e.type === 'person';
    });
    var externals = els.filter(function (e) {
      return e.type === 'external';
    });
    if (viewId === 'context') {
      candidates = persons.concat(sys ? [sys] : [], externals);
    } else if (viewId === 'containers') {
      insideEls = ix.children[sys.id] || [];
      boundaryOwner = sys;
      candidates = persons.concat(externals);
    } else {
      var cid = viewId.slice(2);
      boundaryOwner = ix.byId[cid];
      insideEls = ix.children[cid] || [];
      candidates = persons.concat(externals, (ix.children[sys.id] || []).filter(function (c) {
        return c.id !== cid;
      }));
    }
    var visible = {};
    insideEls.concat(candidates).forEach(function (e) {
      visible[e.id] = e;
    });
    var insideSet = {};
    insideEls.forEach(function (e) {
      insideSet[e.id] = true;
    });
    function rep(id) {
      var seen = 0;
      var cur = ix.byId[id];
      while (cur && seen++ < 8) {
        if (visible[cur.id]) return cur.id;
        cur = ix.byId[cur.parent];
      }
      return null;
    }
    var agg = {};
    var aggOrder = [];
    model.rels.forEach(function (r) {
      var a = rep(r.from);
      var b = rep(r.to);
      if (!a || !b || a === b) return;
      if (insideEls.length && !insideSet[a] && !insideSet[b]) return;
      var key = a + '>' + b;
      if (!agg[key]) {
        agg[key] = { a: a, b: b, rels: [] };
        aggOrder.push(key);
      }
      agg[key].rels.push(r);
    });
    var edges = aggOrder.map(function (k) {
      var g = agg[k];
      var labels = [];
      g.rels.forEach(function (r) {
        if (labels.indexOf(r.label) < 0) labels.push(r.label);
      });
      var label = labels.length === 1 ? labels[0] : labels.length === 2 ? labels.join(' · ') : g.rels.length + ' interactions';
      return { a: g.a, b: g.b, label: label, change: aggStatus(g.rels.map(function (r) {
        return r.change;
      })), rels: g.rels };
    });

    var allEdges = edges;
    var hubs = {};
    var hubNotes = [];
    if (insideEls.length >= 8) {
      var indeg = {};
      allEdges.forEach(function (e) {
        if (insideSet[e.a] && insideSet[e.b]) indeg[e.b] = (indeg[e.b] || 0) + 1;
      });
      var limit = Math.max(5, Math.ceil(insideEls.length * 0.4));
      Object.keys(indeg).forEach(function (id) {
        if (indeg[id] >= limit) hubs[id] = indeg[id];
      });
      edges = allEdges.filter(function (e) {
        return !(hubs[e.b] && insideSet[e.a] && !e.change);
      });
      Object.keys(hubs).forEach(function (id) {
        hubNotes.push(ix.byId[id].name + ' (used by ' + hubs[id] + ')');
      });
    }
    var touched = {};
    edges.forEach(function (e) {
      touched[e.a] = true;
      touched[e.b] = true;
    });
    var nodes = [];
    var nodeById = {};
    function mk(el, inside) {
      var m = measure(el);
      var zoom = null;
      if (el.type === 'system' && viewId === 'context') zoom = 'containers';
      else if (el.type === 'container' && (ix.children[el.id] || []).length) zoom = 'c:' + el.id;
      var n = { id: el.id, el: el, inside: inside, w: m.w, h: m.h, m: m, zoom: zoom, x: 0, y: 0, hub: hubs[el.id] || 0 };
      nodes.push(n);
      nodeById[el.id] = n;
      return n;
    }
    insideEls.forEach(function (e) {
      mk(e, true);
    });
    candidates.forEach(function (e) {
      if (viewId === 'context' || touched[e.id]) mk(e, false);
    });

    var notes = hubNotes.length ? 'Calls into ' + hubNotes.join(', ') + ' are not drawn unless they changed.' : '';
    var view = { spec: spec, id: spec.id, title: spec.title, subtitle: spec.subtitle, level: spec.level, nodes: nodes, nodeById: nodeById, edges: edges, boundary: null, notes: notes, width: 0, height: 0 };
    if (pre) applyLayout(view, pre, boundaryOwner);
    else applyLayout(view, bestLayout(nodes, edges, boundaryOwner, notes), boundaryOwner);
    return view;
  }

  function labelText(e) {
    var text = e.label.length > 38 ? e.label.slice(0, 37) + '…' : e.label;
    var st = e.change && STATUS[e.change];
    if (st) text = (e.change === 'added' ? '+ ' : e.change === 'removed' ? '− ' : '~ ') + text;
    return text;
  }

  function bestLayout(nodes, edges, boundaryOwner, notes) {
    if (!dagre) throw new Error('C4Render: no precomputed layout and dagre is not loaded');
    var best = null;
    ['TB', 'LR'].forEach(function (dir) {
      var L = computeLayout(nodes, edges, boundaryOwner, notes, dir, false);
      if (!separated(L, nodes, dir)) L = computeLayout(nodes, edges, boundaryOwner, notes, dir, true);
      L.score = layoutScore(L, nodes);
      if (!best || L.score < best.score) best = L;
    });
    return best;
  }

  function separated(L, nodes, dir) {
    var lr = dir === 'LR';
    var lo = Infinity;
    var hi = -Infinity;
    nodes.forEach(function (n) {
      if (!n.inside) return;
      var p = L.n[n.id];
      lo = Math.min(lo, lr ? p[0] : p[1]);
      hi = Math.max(hi, lr ? p[0] + n.w : p[1] + n.h);
    });
    if (lo === Infinity) return true;
    return nodes.every(function (n) {
      if (n.inside) return true;
      var p = L.n[n.id];
      var a = lr ? p[0] : p[1];
      var b = lr ? p[0] + n.w : p[1] + n.h;
      return b + PAD + 8 <= lo || a - PAD - HEAD >= hi;
    });
  }

  function layoutScore(L, nodes) {
    var segs = L.e.map(function (e) {
      return e.p;
    });
    function cross(a, b, c, d) {
      function o(p, q, r) {
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      }
      return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
    }
    var crossings = 0;
    for (var i = 0; i < segs.length; i++) {
      for (var j = i + 1; j < segs.length; j++) {
        for (var s = 1; s < segs[i].length; s++) {
          for (var t = 1; t < segs[j].length; t++) {
            if (cross(segs[i][s - 1], segs[i][s], segs[j][t - 1], segs[j][t])) crossings++;
          }
        }
      }
    }
    var bends = 0;
    segs.forEach(function (p) {
      for (var k = 2; k < p.length; k++) {
        var a1 = Math.atan2(p[k - 1][1] - p[k - 2][1], p[k - 1][0] - p[k - 2][0]);
        var a2 = Math.atan2(p[k][1] - p[k - 1][1], p[k][0] - p[k - 1][0]);
        var da = Math.abs(a1 - a2);
        if (da > Math.PI) da = 2 * Math.PI - da;
        bends += da;
      }
    });
    var fit = Math.min(1, 1100 / L.w, 760 / L.h);
    L.stats = { crossings: crossings, bends: Math.round(bends * 10) / 10, fit: Math.round(fit * 100) / 100 };
    return crossings * 4 + bends * 2 + (1 - fit) * 60;
  }

  function computeLayout(nodes, edges, boundaryOwner, notes, dir, bands) {
    var lr = dir === 'LR';
    var g = new dagre.graphlib.Graph({ multigraph: true });
    g.setGraph({ rankdir: dir, nodesep: lr ? 28 : 48, ranksep: lr ? 64 : 56, edgesep: lr ? 12 : 20, marginx: 0, marginy: 0 });
    nodes.forEach(function (n) {
      g.setNode(n.id, { width: n.w, height: n.h });
    });
    edges.forEach(function (e, i) {
      g.setEdge(e.a, e.b, { width: Math.ceil(textW(labelText(e), 11) + 12), height: 18, labelpos: 'c' }, 'e' + i);
    });
    var inside = nodes.filter(function (n) {
      return n.inside;
    });
    if (bands && boundaryOwner && inside.length) {
      var hasIn = {};
      var hasOut = {};
      var toIn = {};
      var fromIn = {};
      var isIn = {};
      inside.forEach(function (n) {
        isIn[n.id] = true;
      });
      edges.forEach(function (e) {
        if (isIn[e.a] && isIn[e.b]) {
          hasOut[e.a] = true;
          hasIn[e.b] = true;
        }
        if (!isIn[e.a] && isIn[e.b]) toIn[e.a] = true;
        if (isIn[e.a] && !isIn[e.b]) fromIn[e.b] = true;
      });
      var roots = inside.filter(function (n) {
        return !hasIn[n.id];
      });
      var sinks = inside.filter(function (n) {
        return !hasOut[n.id];
      });
      if (!roots.length) roots = inside;
      if (!sinks.length) sinks = inside;
      nodes.forEach(function (n) {
        if (n.inside) return;
        var top = n.el.type === 'person' || (toIn[n.id] && !fromIn[n.id]);
        n.band = top ? 'top' : 'bottom';
        (top ? roots : sinks).forEach(function (m, j) {
          if (top) g.setEdge(n.id, m.id, { minlen: 1, weight: 0, width: 0, height: 0 }, 'band' + j);
          else g.setEdge(m.id, n.id, { minlen: 1, weight: 0, width: 0, height: 0 }, 'band' + j);
        });
      });
    }
    dagre.layout(g);
    var minX = Infinity;
    var minY = Infinity;
    var maxX = -Infinity;
    var maxY = -Infinity;
    function grow(x1, y1, x2, y2) {
      minX = Math.min(minX, x1);
      minY = Math.min(minY, y1);
      maxX = Math.max(maxX, x2);
      maxY = Math.max(maxY, y2);
    }
    var pos = {};
    nodes.forEach(function (n) {
      var d = g.node(n.id);
      pos[n.id] = [d.x - n.w / 2, d.y - n.h / 2];
      grow(d.x - n.w / 2, d.y - n.h / 2 - 10, d.x + n.w / 2 + 6, d.y + n.h / 2 + 10);
    });
    var used = {};
    var byId = {};
    nodes.forEach(function (n) {
      byId[n.id] = n;
    });
    function port(id, toward, isEnd, dry) {
      var n = byId[id];
      var x = pos[id][0];
      var y = pos[id][1];
      var side = lr ? (toward[0] > x + n.w ? 'b' : toward[0] < x ? 't' : null) : toward[1] > y + n.h ? 'b' : toward[1] < y ? 't' : null;
      if (!side) return null;
      var lo = lr ? y + 12 : x + 18;
      var hi = lr ? y + n.h - 12 : x + n.w - 18;
      if (side === 'b' && hasBelow(n.el)) hi = lr ? y + n.h - 26 : x + n.w - 100;
      var px = Math.max(lo, Math.min(hi, toward[lr ? 1 : 0]));
      var key = id + side;
      var list = (used[key] = used[key] || []);
      for (var k = 0; k < 12 && list.some(function (u) {
        return Math.abs(u - px) < 14;
      }); k++) {
        var c = px + (k % 2 ? -1 : 1) * 16 * Math.ceil((k + 1) / 2);
        if (c >= lo && c <= hi) px = c;
      }
      if (!dry) list.push(px);
      var py = lr ? (side === 'b' ? x + n.w : x) : side === 'b' ? y + n.h : y;
      var stub = side === 'b' ? py + 16 : py - 16;
      var a = lr ? [py, px] : [px, py];
      var s2 = lr ? [stub, px] : [px, stub];
      return isEnd ? [s2, a] : [a, s2];
    }
    var placedLabels = [];
    var es = edges.map(function (e, i) {
      var d = g.edge({ v: e.a, w: e.b, name: 'e' + i });
      var pts = d.points.map(function (p) {
        return [p.x, p.y];
      });
      var want = [d.x, d.y];
      if (pts.length >= 3) {
        var A = byId[e.a];
        var Bn = byId[e.b];
        var ca = [pos[e.a][0] + A.w / 2, pos[e.a][1] + A.h / 2];
        var cb = [pos[e.b][0] + Bn.w / 2, pos[e.b][1] + Bn.h / 2];
        var ds = port(e.a, cb, false, true);
        var dt = port(e.b, ca, true, true);
        var direct = ds && dt ? ds.concat(dt) : null;
        var towardA = pts[1];
        var towardB = pts[pts.length - 2];
        var mid = pts.slice(1, pts.length - 1);
        var routed = (port(e.a, towardA, false, true) || [pts[0]]).concat(mid, port(e.b, towardB, true, true) || [pts[pts.length - 1]]);
        if (direct && pathLen(routed) > pathLen(direct) * 1.2 + 30 && clearOf(direct, nodes, pos, e.a, e.b)) {
          towardA = cb;
          towardB = ca;
          want = [(direct[0][0] + direct[3][0]) / 2, (direct[0][1] + direct[3][1]) / 2];
          mid = [];
        }
        var s = port(e.a, towardA, false);
        var t = port(e.b, towardB, true);
        pts = (s || [pts[0]]).concat(mid, t || [pts[pts.length - 1]]);
      }
      pts.forEach(function (p) {
        grow(p[0], p[1], p[0], p[1]);
      });
      var lp = labelSpot(pts, want, d.width, placedLabels, nodes, pos);
      grow(lp[0] - d.width / 2, lp[1] - d.height / 2, lp[0] + d.width / 2, lp[1] + d.height / 2);
      return {
        p: pts.map(function (p) {
          return [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10];
        }),
        l: [Math.round(lp[0] * 10) / 10, Math.round(lp[1] * 10) / 10],
        lw: d.width
      };
    });
    var b = null;
    var titleAt = 'bottom';
    if (boundaryOwner && inside.length) {
      var bx1 = Infinity;
      var by1 = Infinity;
      var bx2 = -Infinity;
      var by2 = -Infinity;
      inside.forEach(function (n) {
        var p = pos[n.id];
        bx1 = Math.min(bx1, p[0]);
        by1 = Math.min(by1, p[1]);
        bx2 = Math.max(bx2, p[0] + n.w);
        by2 = Math.max(by2, p[1] + n.h);
      });
      var tw = textW(boundaryOwner.name + ' [' + KIND[boundaryOwner.type] + ']', 13) + 40;
      var hits = function (rx, ry) {
        var c = 0;
        es.forEach(function (e) {
          if (Math.abs(e.l[0] - (rx + tw / 2)) < (tw + e.lw) / 2 && Math.abs(e.l[1] - (ry + HEAD / 2)) < (HEAD + 18) / 2) c += 3;
          e.p.forEach(function (q) {
            if (q[0] > rx && q[0] < rx + tw && q[1] > ry && q[1] < ry + HEAD) c++;
          });
        });
        return c;
      };
      var bottomHits = hits(bx1 - PAD, by2 + PAD - 10);
      var topHits = hits(bx1 - PAD, by1 - PAD - HEAD + 10);
      if (topHits < bottomHits) titleAt = 'top';
      b = titleAt === 'top' ? [bx1 - PAD, by1 - PAD - HEAD + 10, bx2 - bx1 + PAD * 2, by2 - by1 + PAD * 2 + HEAD - 10] : [bx1 - PAD, by1 - PAD, bx2 - bx1 + PAD * 2, by2 - by1 + PAD * 2 + HEAD - 10];
      grow(b[0], b[1], b[0] + b[2], b[1] + b[3]);
    }
    var top = notes ? TOP + 6 : TOP;
    var dx = MARGIN - minX;
    var dy = top - minY;
    var out = { dir: dir, w: Math.ceil(maxX - minX + MARGIN * 2), h: Math.ceil(maxY - minY + top + MARGIN), n: {}, e: [], b: null };
    Object.keys(pos).forEach(function (id) {
      out.n[id] = [pos[id][0] + dx, pos[id][1] + dy];
    });
    out.e = es.map(function (e) {
      return {
        p: e.p.map(function (q) {
          return [q[0] + dx, q[1] + dy];
        }),
        l: [e.l[0] + dx, e.l[1] + dy]
      };
    });
    if (b) out.b = [b[0] + dx, b[1] + dy, b[2], b[3], titleAt];
    out.w = Math.max(out.w, 420);
    return out;
  }

  function applyLayout(view, L, boundaryOwner) {
    view.layout = L;
    view.nodes.forEach(function (n) {
      var p = L.n[n.id];
      n.x = p[0];
      n.y = p[1];
    });
    view.edges.forEach(function (e, i) {
      e.pts = L.e[i].p;
      e.lx = L.e[i].l[0];
      e.ly = L.e[i].l[1] + 8;
    });
    view.boundary = L.b ? { x: L.b[0], y: L.b[1], w: L.b[2], h: L.b[3], title: L.b[4], owner: boundaryOwner } : null;
    view.width = L.w;
    view.height = L.h;
  }

  function basisSegs(p) {
    if (p.length < 3) return [[p[0], p[0], p[p.length - 1], p[p.length - 1]]];
    var segs = [];
    var x0 = p[0][0];
    var y0 = p[0][1];
    var x1 = p[1][0];
    var y1 = p[1][1];
    var cur = [(5 * x0 + x1) / 6, (5 * y0 + y1) / 6];
    segs.push([p[0], p[0], cur, cur]);
    function bez(x, y) {
      var end = [(x0 + 4 * x1 + x) / 6, (y0 + 4 * y1 + y) / 6];
      segs.push([cur, [(2 * x0 + x1) / 3, (2 * y0 + y1) / 3], [(x0 + 2 * x1) / 3, (y0 + 2 * y1) / 3], end]);
      cur = end;
      x0 = x1;
      y0 = y1;
      x1 = x;
      y1 = y;
    }
    for (var i = 2; i < p.length; i++) bez(p[i][0], p[i][1]);
    bez(x1, y1);
    var last = [x1, y1];
    segs.push([cur, cur, last, last]);
    return segs;
  }

  function bezAt(s, t) {
    var u = 1 - t;
    var a = u * u * u;
    var b = 3 * u * u * t;
    var c = 3 * u * t * t;
    var d = t * t * t;
    return [a * s[0][0] + b * s[1][0] + c * s[2][0] + d * s[3][0], a * s[0][1] + b * s[1][1] + c * s[2][1] + d * s[3][1]];
  }

  function pathLen(p) {
    var s = 0;
    for (var i = 1; i < p.length; i++) s += Math.sqrt((p[i][0] - p[i - 1][0]) * (p[i][0] - p[i - 1][0]) + (p[i][1] - p[i - 1][1]) * (p[i][1] - p[i - 1][1]));
    return s;
  }

  function clearOf(p, nodes, pos, a, b) {
    var segs = basisSegs(p);
    return nodes.every(function (n) {
      if (n.id === a || n.id === b) return true;
      var x = pos[n.id][0] - 10;
      var y = pos[n.id][1] - 10;
      return segs.every(function (s) {
        for (var i = 0; i <= 16; i++) {
          var q = bezAt(s, i / 16);
          if (q[0] > x && q[0] < x + n.w + 20 && q[1] > y && q[1] < y + n.h + 20) return false;
        }
        return true;
      });
    });
  }

  function labelSpot(p, target, w, placed, nodes, pos) {
    var cands = [];
    basisSegs(p).forEach(function (s) {
      for (var i = 0; i <= 16; i++) {
        var q = bezAt(s, i / 16);
        cands.push({ q: q, d: Math.sqrt((q[0] - target[0]) * (q[0] - target[0]) + (q[1] - target[1]) * (q[1] - target[1])) });
      }
    });
    cands.sort(function (a, b) {
      return a.d - b.d;
    });
    function rect(q) {
      return { x: q[0] - w / 2, y: q[1] - 11, w: w, h: 20 };
    }
    function hit(a, b) {
      return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }
    var pick = null;
    for (var i = 0; i < cands.length && !pick; i++) {
      if (cands[i].d > 160) break;
      var rr = rect(cands[i].q);
      var bad = placed.some(function (o) {
        return hit(rr, o);
      }) || nodes.some(function (n) {
        return hit(rr, { x: pos[n.id][0], y: pos[n.id][1], w: n.w, h: n.h });
      });
      if (!bad) pick = cands[i].q;
    }
    if (!pick) pick = cands[0].q;
    placed.push(rect(pick));
    return pick;
  }

  function basisPath(p) {
    function f(v) {
      return (Math.round(v * 10) / 10).toString();
    }
    var segs = basisSegs(p);
    var d = 'M' + f(segs[0][0][0]) + ' ' + f(segs[0][0][1]);
    segs.forEach(function (s) {
      d += ' C' + f(s[1][0]) + ' ' + f(s[1][1]) + ' ' + f(s[2][0]) + ' ' + f(s[2][1]) + ' ' + f(s[3][0]) + ' ' + f(s[3][1]);
    });
    return d;
  }

  function badge(x, y, text, color, solid) {
    var w = Math.round(textW(text, 10) * 1.12 + 14);
    return (
      '<g class="badge"><rect x="' + (x - w) + '" y="' + y + '" width="' + w + '" height="18" rx="9" fill="' + (solid ? color : '#fff') + '" stroke="' + color + '" stroke-width="1.5"/>' +
      '<text x="' + (x - w / 2) + '" y="' + (y + 12.5) + '" text-anchor="middle" font-size="10" font-weight="700" fill="' + (solid ? '#fff' : color) + '">' + esc(text) + '</text></g>'
    );
  }

  function nodeSvg(n, opts) {
    var el = n.el;
    var key = el.kind === 'lib' ? 'lib' : el.type;
    var fill = FILL[key] || FILL.component;
    var st = el.change && STATUS[el.change];
    var cls = 'node' + (n.zoom ? ' zoomable' : '') + (el.change ? ' chg chg-' + el.change : '') + (hasBelow(el) ? ' chg-below' : '');
    var out = '<g class="' + cls + '" data-id="' + esc(el.id) + '"' + (n.zoom ? ' data-zoom="' + esc(n.zoom) + '"' : '') + ' tabindex="0" role="button" aria-label="' + esc(el.name + (st ? ', ' + st.word : '')) + '">';
    out += '<title>' + esc(el.name + (el.desc ? ' — ' + el.desc : '')) + '</title>';
    if (st) {
      out += '<rect class="halo" x="' + (n.x - 6) + '" y="' + (n.y - 6) + '" width="' + (n.w + 12) + '" height="' + (n.h + 12) + '" rx="14" fill="none" stroke="' + st.color + '" stroke-width="' + (el.change === 'touched' ? 2.5 : 4) + '"' + (el.change === 'removed' ? ' stroke-dasharray="9 6"' : el.change === 'touched' ? ' stroke-dasharray="2 5" stroke-linecap="round"' : '') + '/>';
    }
    var op = el.change === 'removed' ? ' opacity="0.7"' : '';
    var dash = el.type === 'external' ? ' stroke="#4a4a4a" stroke-dasharray="6 4"' : el.change === 'removed' ? ' stroke="#cf222e" stroke-dasharray="6 4"' : ' stroke="rgba(0,0,0,.25)"';
    if (el.kind === 'db') {
      var ry = 9;
      out += '<g' + op + '><path d="M' + n.x + ' ' + (n.y + ry) + ' a' + n.w / 2 + ' ' + ry + ' 0 0 1 ' + n.w + ' 0 v' + (n.h - 2 * ry) + ' a' + n.w / 2 + ' ' + ry + ' 0 0 1 ' + -n.w + ' 0 z" fill="' + fill[0] + '"' + dash + '/>' +
        '<path d="M' + n.x + ' ' + (n.y + ry) + ' a' + n.w / 2 + ' ' + ry + ' 0 0 0 ' + n.w + ' 0" fill="none" stroke="rgba(0,0,0,.25)"/></g>';
    } else if (el.type === 'person') {
      out += '<rect' + op + ' x="' + n.x + '" y="' + n.y + '" width="' + n.w + '" height="' + n.h + '" rx="32" fill="' + fill[0] + '"' + dash + '/>';
    } else {
      out += '<rect' + op + ' x="' + n.x + '" y="' + n.y + '" width="' + n.w + '" height="' + n.h + '" rx="8" fill="' + fill[0] + '"' + dash + '/>';
    }
    var m = n.m;
    var cx = n.x + n.w / 2;
    var ty = n.y + 22 + (el.kind === 'db' ? 14 : 0);
    out += '<g fill="' + fill[1] + '" text-anchor="middle"' + op + '>';
    m.nameLines.forEach(function (l, i) {
      out += '<text x="' + cx + '" y="' + (ty + i * 18) + '" font-size="14.5" font-weight="700">' + esc(l) + '</text>';
    });
    ty += (m.nameLines.length - 1) * 18;
    if (m.techLine) {
      ty += 16;
      out += '<text x="' + cx + '" y="' + ty + '" font-size="11" opacity=".85">' + esc(m.techLine) + '</text>';
    }
    ty += 8;
    m.descLines.forEach(function (l, i) {
      out += '<text x="' + cx + '" y="' + (ty + 14 + i * 15) + '" font-size="12" opacity=".95">' + esc(l) + '</text>';
    });
    out += '</g>';
    if (n.hub) out += '<text x="' + (n.x + 12) + '" y="' + (n.y + n.h - 8) + '" font-size="10.5" font-weight="600" fill="' + fill[1] + '" opacity=".85">↘ used by ' + n.hub + '</text>';
    if (n.zoom && opts.hint !== false) {
      out += '<text x="' + (n.x + 12) + '" y="' + (n.y + n.h - 8) + '" font-size="10.5" font-weight="600" fill="' + fill[1] + '" opacity=".9">▸ ' + (n.zoom === 'containers' ? 'containers' : 'components') + '</text>';
    }
    if (st) out += badge(n.x + n.w - 8, n.y - 9, st.label, st.color, true);
    var b = el.below;
    if (b && hasBelow(el)) {
      var total = b.added + b.removed + b.changed + b.touched;
      out += badge(n.x + n.w - 8, n.y + n.h - 9, 'Δ ' + total + ' inside', '#bf8700', false);
    }
    out += '</g>';
    if (n.zoom && opts.href) out = '<a href="' + esc(opts.href(n.zoom)) + '" class="nodelink">' + out + '</a>';
    return out;
  }

  function hasBelow(el) {
    var b = el.below;
    return !!b && b.added + b.removed + b.changed + b.touched > 0;
  }

  function edgeSvg(e) {
    var st = e.change && STATUS[e.change];
    var color = st ? st.color : '#707070';
    var sw = st ? 2.6 : 1.6;
    var p = e.pts;
    var d = basisPath(p);
    var out = '<g class="edge' + (e.change ? ' chg chg-' + e.change : '') + '" data-a="' + esc(e.a) + '" data-b="' + esc(e.b) + '">';
    out += '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + sw + '"' + (e.change === 'removed' ? ' stroke-dasharray="7 5"' : '') + ' marker-end="url(#arrow-' + (e.change || 'none') + ')"/>';
    out += '</g>';
    return out;
  }

  function edgeLabel(e) {
    var st = e.change && STATUS[e.change];
    var color = st ? st.color : '#555';
    var text = labelText(e);
    return '<text class="elabel' + (e.change ? ' chg chg-' + e.change : '') + '" data-a="' + esc(e.a) + '" data-b="' + esc(e.b) + '" x="' + e.lx.toFixed(1) + '" y="' + (e.ly - 4).toFixed(1) + '" text-anchor="middle" font-size="11" fill="' + color + '" font-weight="' + (st ? 700 : 500) + '" stroke="#fff" stroke-width="4" paint-order="stroke" stroke-linejoin="round">' + esc(text) + '</text>';
  }

  function svg(view, opts) {
    opts = opts || {};
    var legendH = opts.legend ? 44 : 0;
    var H = view.height + legendH;
    var out = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" class="c4" viewBox="0 0 ' + view.width + ' ' + H + '" width="' + view.width + '" height="' + H + '" font-family=\'' + FONT + '\'>';
    out += '<defs>';
    ['none'].concat(Object.keys(STATUS)).forEach(function (k) {
      var c = k === 'none' ? '#707070' : STATUS[k].color;
      out += '<marker id="arrow-' + k + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="' + c + '"/></marker>';
    });
    out += '<marker id="arrow-hl" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#0969da"/></marker>';
    out += '</defs><rect class="bg" x="0" y="0" width="' + view.width + '" height="' + H + '" fill="#ffffff"/>';
    out += '<text x="' + MARGIN + '" y="34" font-size="20" font-weight="700" fill="#1f2328">' + esc(view.title) + '</text>';
    out += '<text x="' + MARGIN + '" y="54" font-size="12" fill="#656d76">' + esc(view.subtitle) + '</text>';
    if (view.notes) out += '<text x="' + MARGIN + '" y="70" font-size="11" fill="#8c959f">' + esc(view.notes) + '</text>';
    if (view.boundary) {
      var b = view.boundary;
      out += '<g class="boundary"><rect x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '" rx="14" fill="#f6f8fa" stroke="#8b949e" stroke-width="1.5" stroke-dasharray="10 6"/>';
      out += '<text x="' + (b.x + 16) + '" y="' + (b.title === 'top' ? b.y + 24 : b.y + b.h - 14) + '" font-size="13" font-weight="700" fill="#57606a">' + esc(b.owner.name) + ' [' + esc(KIND[b.owner.type]) + ']</text></g>';
    }
    out += '<g class="edges">' + view.edges.map(edgeSvg).join('') + '</g>';
    out += '<g class="nodes">' + view.nodes.map(function (n) {
      return nodeSvg(n, opts);
    }).join('') + '</g>';
    out += '<g class="labels">' + view.edges.map(edgeLabel).join('') + '</g>';
    if (opts.legend) {
      var x = MARGIN;
      var y = view.height + 8;
      Object.keys(STATUS).forEach(function (k) {
        var s = STATUS[k];
        out += '<rect x="' + x + '" y="' + y + '" width="26" height="18" rx="5" fill="none" stroke="' + s.color + '" stroke-width="3"' + (k === 'removed' ? ' stroke-dasharray="6 4"' : k === 'touched' ? ' stroke-dasharray="2 4" stroke-linecap="round"' : '') + '/>';
        out += '<text x="' + (x + 34) + '" y="' + (y + 13) + '" font-size="12" fill="#1f2328">' + esc(s.word) + '</text>';
        x += 34 + Math.round(textW(s.word, 12)) + 28;
      });
    }
    return out + '</svg>';
  }

  function whereShown(model, change) {
    var ix = index(model);
    var el = change.kind === 'rel' ? null : ix.byId[change.id];
    if (change.kind === 'rel') {
      var a = ix.byId[change.from];
      var b = ix.byId[change.to];
      var comp = [a, b].filter(function (e) {
        return e && e.type === 'component';
      })[0];
      if (comp) return 'c:' + comp.parent;
      return 'containers';
    }
    if (!el) return 'context';
    if (el.type === 'component') return 'c:' + el.parent;
    if (el.type === 'container' || el.type === 'external' || el.type === 'person') return 'containers';
    return 'context';
  }

  function pathOf(model, id) {
    var ix = index(model);
    var parts = [];
    var cur = ix.byId[id];
    var guard = 0;
    while (cur && guard++ < 8) {
      if (cur.type !== 'system') parts.unshift(cur.name);
      cur = ix.byId[cur.parent];
    }
    return parts.join(' › ');
  }

  function changeList(model) {
    var ix = index(model);
    var out = [];
    model.elements.forEach(function (e) {
      if (e.change && e.type !== 'system') out.push({ kind: 'el', id: e.id, status: e.change, name: e.name, path: pathOf(model, e.id), type: KIND[e.type], details: e.details || [] });
    });
    model.rels.forEach(function (r) {
      if (!r.change) return;
      var a = ix.byId[r.from];
      var b = ix.byId[r.to];
      if (!a || !b) return;
      out.push({ kind: 'rel', from: r.from, to: r.to, status: r.change, name: a.name + ' → ' + b.name, path: pathOf(model, r.from), type: 'Relationship', details: [r.label].concat(r.details || []) });
    });
    return out;
  }

  return { STATUS: STATUS, KIND: KIND, FILL: FILL, index: index, viewList: viewList, buildView: buildView, svg: svg, changeList: changeList, whereShown: whereShown, pathOf: pathOf, esc: esc };
});
