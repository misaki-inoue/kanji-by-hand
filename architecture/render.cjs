(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.C4Render = factory();
})(typeof self !== 'undefined' ? self : this, function () {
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
  var GAPX = 64;
  var GAPY = 120;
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

  function chunk(arr, n) {
    var out = [];
    for (var i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
    return out;
  }

  function layers(ids, edges) {
    var adj = {};
    ids.forEach(function (id) {
      adj[id] = [];
    });
    edges.forEach(function (e) {
      if (adj[e.a] && adj[e.b] && e.a !== e.b) adj[e.a].push(e.b);
    });
    var indeg = {};
    ids.forEach(function (id) {
      indeg[id] = 0;
    });
    ids.forEach(function (id) {
      adj[id].forEach(function (b) {
        indeg[b]++;
      });
    });
    var order = ids.filter(function (id) {
      return indeg[id] === 0;
    }).concat(ids.filter(function (id) {
      return indeg[id] !== 0;
    }));
    var state = {};
    var back = {};
    function dfs(u) {
      state[u] = 1;
      adj[u].forEach(function (v) {
        if (state[v] === 1) back[u + '>' + v] = true;
        else if (!state[v]) dfs(v);
      });
      state[u] = 2;
    }
    order.forEach(function (id) {
      if (!state[id]) dfs(id);
    });
    var layer = {};
    ids.forEach(function (id) {
      layer[id] = 0;
    });
    for (var pass = 0; pass < ids.length; pass++) {
      var changed = false;
      ids.forEach(function (a) {
        adj[a].forEach(function (b) {
          if (back[a + '>' + b]) return;
          if (layer[b] < layer[a] + 1) {
            layer[b] = layer[a] + 1;
            changed = true;
          }
        });
      });
      if (!changed) break;
    }
    return layer;
  }

  function buildView(model, viewId) {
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

    var outsideNodes = nodes.filter(function (n) {
      return !n.inside;
    });
    var topOut = [];
    var botOut = [];
    outsideNodes.forEach(function (n) {
      var fromInside = false;
      var toInside = false;
      edges.forEach(function (e) {
        if (e.a === n.id && nodeById[e.b] && nodeById[e.b].inside) toInside = true;
        if (e.b === n.id && nodeById[e.a] && nodeById[e.a].inside) fromInside = true;
      });
      if (!insideEls.length) {
        if (n.el.type === 'person') topOut.push(n);
        else if (n.el.type === 'system') topOut.push(n);
        else botOut.push(n);
      } else if (n.el.type === 'person' || (toInside && !fromInside)) topOut.push(n);
      else botOut.push(n);
    });
    if (!insideEls.length) {
      var sysNode = topOut.filter(function (n) {
        return n.el.type === 'system';
      })[0];
      if (sysNode) {
        topOut = topOut.filter(function (n) {
          return n !== sysNode;
        });
        var mid = sysNode;
        var rows0 = [];
        if (topOut.length) rows0.push(chunk(topOut, 4)[0] && topOut);
        rows0 = [topOut, [mid], botOut].filter(function (r) {
          return r.length;
        });
        return finish(spec, rows0.map(function (r) {
          return chunk(r, 4);
        }).reduce(function (a, b) {
          return a.concat(b);
        }, []), null, null, edges, nodes, nodeById, ix, model);
      }
    }

    var inNodes = nodes.filter(function (n) {
      return n.inside;
    });
    var ids = inNodes.map(function (n) {
      return n.id;
    });
    var layer = layers(ids, allEdges);
    var maxL = 0;
    ids.forEach(function (id) {
      if (layer[id] > maxL) maxL = layer[id];
    });
    var pos = {};
    var rows = [];
    for (var L = 0; L <= maxL; L++) {
      var list = inNodes.filter(function (n) {
        return layer[n.id] === L;
      });
      if (!list.length) continue;
      list.forEach(function (n, i) {
        var sum = 0;
        var cnt = 0;
        allEdges.forEach(function (e) {
          var other = e.b === n.id ? e.a : e.a === n.id ? e.b : null;
          if (other && pos[other] !== undefined && layer[other] < L) {
            sum += pos[other];
            cnt++;
          }
        });
        n.bary = cnt ? sum / cnt : i;
      });
      list.sort(function (p, q) {
        return p.bary - q.bary;
      });
      list.forEach(function (n, i) {
        pos[n.id] = i;
      });
      chunk(list, 4).forEach(function (c) {
        rows.push(c);
      });
    }
    var topRows = topOut.length ? chunk(topOut, 4) : [];
    var botRows = botOut.length ? chunk(botOut, 4) : [];
    var v = finish(spec, topRows, rows, botRows, edges, nodes, nodeById, ix, model, boundaryOwner);
    v.notes = hubNotes.length ? 'Calls into ' + hubNotes.join(', ') + ' are not drawn unless they changed.' : '';
    return v;
  }

  function finish(spec, topRows, midRows, botRows, edges, nodes, nodeById, ix, model, boundaryOwner) {
    var allRows;
    var simple = midRows === null;
    if (simple) {
      allRows = topRows;
      topRows = allRows;
      midRows = [];
      botRows = [];
    }
    function rowW(r) {
      return r.reduce(function (s, n) {
        return s + n.w;
      }, 0) + (r.length - 1) * GAPX;
    }
    function rowH(r) {
      return r.reduce(function (m, n) {
        return Math.max(m, n.h);
      }, 0);
    }
    var maxW = 0;
    topRows.concat(midRows, botRows).forEach(function (r) {
      maxW = Math.max(maxW, rowW(r));
    });
    var boundW = Math.max(maxW, 0) + PAD * 2;
    var innerMax = 0;
    midRows.forEach(function (r) {
      innerMax = Math.max(innerMax, rowW(r));
    });
    var contentW = Math.max(maxW + (midRows.length ? PAD * 2 : 0), 420);
    var cx = MARGIN + contentW / 2;
    var y = TOP;
    var lastBottom = TOP;
    var minXe = Infinity;
    var maxXe = -Infinity;
    function place(rows, gap) {
      rows.forEach(function (r) {
        var x = cx - rowW(r) / 2;
        var h = rowH(r);
        r.forEach(function (n, i) {
          n.x = x;
          n.y = y + (h - n.h) / 2;
          n.row = r;
          n.col = i;
          x += n.w + GAPX;
        });
        lastBottom = y + h;
        y += h + gap;
      });
    }
    place(topRows, GAPY);
    var boundary = null;
    if (midRows.length) {
      var startY = topRows.length ? y - 40 : y;
      y = startY + HEAD + 24;
      place(midRows, GAPY - 20);
      var endY = lastBottom + PAD;
      var minX = Infinity;
      var maxX = -Infinity;
      midRows.forEach(function (r) {
        r.forEach(function (n) {
          minX = Math.min(minX, n.x);
          maxX = Math.max(maxX, n.x + n.w);
        });
      });
      boundary = { x: minX - PAD, y: startY, w: maxX - minX + PAD * 2, h: endY - startY, owner: boundaryOwner };
      lastBottom = endY;
      y = endY + 70;
    }
    place(botRows, GAPY);

    route(edges, nodeById);
    edges.forEach(function (e) {
      minXe = Math.min(minXe, e.xmin);
      maxXe = Math.max(maxXe, e.xmax);
    });

    var maxRight = maxXe;
    var minLeft = minXe;
    nodes.forEach(function (n) {
      maxRight = Math.max(maxRight, n.x + n.w);
      minLeft = Math.min(minLeft, n.x);
    });
    if (boundary) {
      maxRight = Math.max(maxRight, boundary.x + boundary.w);
      minLeft = Math.min(minLeft, boundary.x);
    }
    var shift = MARGIN - minLeft;
    nodes.forEach(function (n) {
      n.x += shift;
    });
    if (boundary) boundary.x += shift;
    edges.forEach(function (e) {
      e.pts = e.pts.map(function (p) {
        return [p[0] + shift, p[1]];
      });
      e.lx += shift;
      e.xmin += shift;
      e.xmax += shift;
    });
    var width = maxRight + shift + MARGIN;
    var height = Math.max(lastBottom, boundary ? boundary.y + boundary.h : 0) + MARGIN;
    return { spec: spec, id: spec.id, title: spec.title, subtitle: spec.subtitle, level: spec.level, nodes: nodes, nodeById: nodeById, edges: edges, boundary: boundary, width: Math.ceil(width), height: Math.ceil(height) };
  }

  function route(edges, nodeById) {
    var attach = {};
    function slot(id, side) {
      var k = id + ':' + side;
      return (attach[k] = attach[k] || []);
    }
    edges.forEach(function (e) {
      var A = nodeById[e.a];
      var B = nodeById[e.b];
      var ac = A.y + A.h / 2;
      var bc = B.y + B.h / 2;
      if (B.y >= A.y + A.h - 2) {
        e.sa = 'bottom';
        e.sb = 'top';
      } else if (B.y + B.h <= A.y + 2) {
        e.sa = 'top';
        e.sb = 'bottom';
      } else if (A.row && A.row === B.row && Math.abs(A.col - B.col) > 1) {
        e.sa = 'top';
        e.sb = 'top';
        e.arc = Math.abs(A.col - B.col);
      } else if (B.x > A.x) {
        e.sa = 'right';
        e.sb = 'left';
      } else {
        e.sa = 'left';
        e.sb = 'right';
      }
      slot(e.a, e.sa).push({ e: e, end: 'a' });
      slot(e.b, e.sb).push({ e: e, end: 'b' });
    });
    Object.keys(attach).forEach(function (k) {
      var parts = k.split(':');
      var id = parts[0];
      var side = parts[1];
      var n = nodeById[id];
      var list = attach[k];
      var horizontal = side === 'top' || side === 'bottom';
      list.sort(function (p, q) {
        var po = nodeById[p.end === 'a' ? p.e.b : p.e.a];
        var qo = nodeById[q.end === 'a' ? q.e.b : q.e.a];
        return horizontal ? po.x + po.w / 2 - (qo.x + qo.w / 2) : po.y - qo.y;
      });
      list.forEach(function (item, i) {
        var f = (i + 1) / (list.length + 1);
        var pt =
          side === 'top' ? [n.x + n.w * f, n.y] : side === 'bottom' ? [n.x + n.w * f, n.y + n.h] : side === 'left' ? [n.x, n.y + n.h * f] : [n.x + n.w, n.y + n.h * f];
        item.e[item.end === 'a' ? 'p0' : 'p3'] = pt;
      });
    });
    var all = Object.keys(nodeById).map(function (k) {
      return nodeById[k];
    });
    edges.forEach(function (e) {
      var p0 = e.p0;
      var p3 = e.p3;
      var base;
      if (e.sa === 'bottom') {
        var dy = Math.max(30, (p3[1] - p0[1]) / 2);
        base = [[p0[0], p0[1] + dy], [p3[0], p3[1] - dy]];
      } else if (e.sa === 'top' && e.sb === 'bottom') {
        var dy2 = Math.max(30, (p0[1] - p3[1]) / 2);
        base = [[p0[0], p0[1] - dy2], [p3[0], p3[1] + dy2]];
      } else if (e.sa === 'top') {
        var lift = 46 + 10 * (e.arc || 1);
        base = [[p0[0], p0[1] - lift], [p3[0], p3[1] - lift]];
      } else {
        var dx = Math.max(20, Math.abs(p3[0] - p0[0]) / 2);
        var dir = e.sa === 'right' ? 1 : -1;
        base = [[p0[0] + dir * dx, p0[1]], [p3[0] - dir * dx, p3[1]]];
      }
      var horizontal = e.sa === 'left' || e.sa === 'right';
      var offsets = [0, 90, -90, 180, -180, 270, -270, 360, -360, 450, -450];
      var best = null;
      for (var i = 0; i < offsets.length; i++) {
        var o = offsets[i];
        var c1 = horizontal ? [base[0][0], base[0][1] + o] : [base[0][0] + o, base[0][1]];
        var c2 = horizontal ? [base[1][0], base[1][1] + o] : [base[1][0] + o, base[1][1]];
        var pts = [p0, c1, c2, p3];
        var hits = countHits(pts, all, e.a, e.b);
        if (!best || hits < best.hits) best = { pts: pts, hits: hits };
        if (hits === 0) break;
      }
      e.pts = best.pts;
    });
    var placed = [];
    edges.forEach(function (e) {
      var text = e.label.length > 38 ? e.label.slice(0, 37) + '…' : e.label;
      var w = textW(text, 11) + 14;
      var chosen = null;
      [0.5, 0.38, 0.62, 0.27, 0.73, 0.18, 0.82].forEach(function (t) {
        if (chosen) return;
        var pt = bez(e.pts, t);
        var r = { x: pt[0] - w / 2, y: pt[1] - 16, w: w, h: 20 };
        var bad = all.some(function (n) {
          return overlap(r, { x: n.x - 2, y: n.y - 2, w: n.w + 4, h: n.h + 4 });
        }) || placed.some(function (q) {
          return overlap(r, q);
        });
        if (!bad) chosen = { pt: pt, r: r };
      });
      if (!chosen) {
        var pt2 = bez(e.pts, 0.5);
        chosen = { pt: pt2, r: { x: pt2[0] - w / 2, y: pt2[1] - 16, w: w, h: 20 } };
      }
      placed.push(chosen.r);
      e.lx = chosen.pt[0];
      e.ly = chosen.pt[1];
      e.xmin = Math.min(chosen.r.x, bboxOf(e.pts).xmin);
      e.xmax = Math.max(chosen.r.x + chosen.r.w, bboxOf(e.pts).xmax);
    });
  }

  function bez(p, t) {
    var u = 1 - t;
    var a = u * u * u;
    var b = 3 * u * u * t;
    var c = 3 * u * t * t;
    var d = t * t * t;
    return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]];
  }
  function bboxOf(p) {
    var xmin = Infinity;
    var xmax = -Infinity;
    for (var i = 0; i <= 20; i++) {
      var q = bez(p, i / 20);
      xmin = Math.min(xmin, q[0]);
      xmax = Math.max(xmax, q[0]);
    }
    return { xmin: xmin, xmax: xmax };
  }
  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }
  function countHits(pts, nodes, a, b) {
    var hits = 0;
    for (var i = 1; i < 24; i++) {
      var q = bez(pts, i / 24);
      for (var k = 0; k < nodes.length; k++) {
        var n = nodes[k];
        if (n.id === a || n.id === b) continue;
        if (q[0] > n.x - 6 && q[0] < n.x + n.w + 6 && q[1] > n.y - 6 && q[1] < n.y + n.h + 6) {
          hits++;
          break;
        }
      }
    }
    return hits;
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
    var d = 'M' + p[0][0].toFixed(1) + ' ' + p[0][1].toFixed(1) + ' C' + p[1][0].toFixed(1) + ' ' + p[1][1].toFixed(1) + ' ' + p[2][0].toFixed(1) + ' ' + p[2][1].toFixed(1) + ' ' + p[3][0].toFixed(1) + ' ' + p[3][1].toFixed(1);
    var out = '<g class="edge' + (e.change ? ' chg chg-' + e.change : '') + '" data-a="' + esc(e.a) + '" data-b="' + esc(e.b) + '">';
    out += '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + sw + '"' + (e.change === 'removed' ? ' stroke-dasharray="7 5"' : '') + ' marker-end="url(#arrow-' + (e.change || 'none') + ')"/>';
    out += '</g>';
    return out;
  }

  function edgeLabel(e) {
    var st = e.change && STATUS[e.change];
    var color = st ? st.color : '#555';
    var text = e.label.length > 38 ? e.label.slice(0, 37) + '…' : e.label;
    if (st) text = (e.change === 'added' ? '+ ' : e.change === 'removed' ? '− ' : '~ ') + text;
    return '<text class="elabel' + (e.change ? ' chg chg-' + e.change : '') + '" x="' + e.lx.toFixed(1) + '" y="' + (e.ly - 4).toFixed(1) + '" text-anchor="middle" font-size="11" fill="' + color + '" font-weight="' + (st ? 700 : 500) + '" stroke="#fff" stroke-width="4" paint-order="stroke" stroke-linejoin="round">' + esc(text) + '</text>';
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
    out += '</defs><rect class="bg" x="0" y="0" width="' + view.width + '" height="' + H + '" fill="#ffffff"/>';
    out += '<text x="' + MARGIN + '" y="34" font-size="20" font-weight="700" fill="#1f2328">' + esc(view.title) + '</text>';
    out += '<text x="' + MARGIN + '" y="54" font-size="12" fill="#656d76">' + esc(view.subtitle) + '</text>';
    if (view.notes) out += '<text x="' + MARGIN + '" y="70" font-size="11" fill="#8c959f">' + esc(view.notes) + '</text>';
    if (view.boundary) {
      var b = view.boundary;
      out += '<g class="boundary"><rect x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h + '" rx="14" fill="#f6f8fa" stroke="#8b949e" stroke-width="1.5" stroke-dasharray="10 6"/>';
      out += '<text x="' + (b.x + 16) + '" y="' + (b.y + 24) + '" font-size="13" font-weight="700" fill="#57606a">' + esc(b.owner.name) + ' [' + esc(KIND[b.owner.type]) + ']</text></g>';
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
