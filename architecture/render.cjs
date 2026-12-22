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
  var GAPX = 88;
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
    function rowH(r) {
      return r.reduce(function (m, n) {
        return Math.max(m, n.h);
      }, 0);
    }
    var C = 1;
    var colW = 0;
    topRows.concat(midRows, botRows).forEach(function (r) {
      C = Math.max(C, r.length);
      r.forEach(function (n) {
        colW = Math.max(colW, n.w);
      });
    });
    var x0 = MARGIN + PAD;
    function colX(c) {
      return x0 + c * (colW + GAPX);
    }
    var gridMid = x0 + (C * colW + (C - 1) * GAPX) / 2;
    var nbrs = {};
    edges.forEach(function (e) {
      (nbrs[e.a] = nbrs[e.a] || []).push(e.b);
      (nbrs[e.b] = nbrs[e.b] || []).push(e.a);
    });
    var placedX = {};
    function assign(r) {
      r.forEach(function (n, i) {
        var sum = 0;
        var cnt = 0;
        (nbrs[n.id] || []).forEach(function (o) {
          if (placedX[o] !== undefined) {
            sum += placedX[o];
            cnt++;
          }
        });
        n.ideal = cnt ? sum / cnt : gridMid + (i - (r.length - 1) / 2) * (colW + GAPX);
      });
      r.sort(function (p, q) {
        return p.ideal - q.ideal;
      });
      var m = r.length;
      var best = [];
      var cost = [];
      for (var i = 0; i < m; i++) {
        cost.push([]);
        best.push([]);
        for (var c = 0; c < C; c++) {
          var own = Math.abs(colX(c) + colW / 2 - r[i].ideal);
          if (c < i || C - c < m - i) {
            cost[i].push(Infinity);
            best[i].push(-1);
            continue;
          }
          if (i === 0) {
            cost[i].push(own);
            best[i].push(-1);
            continue;
          }
          var bv = Infinity;
          var bc = -1;
          for (var pc = 0; pc < c; pc++) {
            if (cost[i - 1][pc] < bv) {
              bv = cost[i - 1][pc];
              bc = pc;
            }
          }
          cost[i].push(bv + own);
          best[i].push(bc);
        }
      }
      var cc = 0;
      for (var k = 1; k < C; k++) if (cost[m - 1][k] < cost[m - 1][cc]) cc = k;
      for (var j = m - 1; j >= 0; j--) {
        r[j].gcol = cc;
        placedX[r[j].id] = colX(cc) + colW / 2;
        cc = best[j][cc];
      }
    }
    midRows.forEach(assign);
    topRows.concat(botRows).forEach(assign);
    var minXe = Infinity;
    var maxXe = -Infinity;
    var maxYe = 0;
    var extra = {};
    var y, lastBottom, rowMeta, boundary;
    function place(rows, gap) {
      rows.forEach(function (r) {
        var h = rowH(r);
        r.forEach(function (n, i) {
          n.x = colX(n.gcol) + (colW - n.w) / 2;
          n.y = y + (h - n.h) / 2;
          n.row = r;
          n.col = i;
          n.ri = rowMeta.length;
        });
        rowMeta.push({ top: y, bottom: y + h, nodes: r });
        lastBottom = y + h;
        y += h + gap + (extra[rowMeta.length - 1] || 0);
      });
    }
    for (var pass = 0; pass < 3; pass++) {
      y = TOP;
      lastBottom = TOP;
      rowMeta = [];
      boundary = null;
      place(topRows, GAPY);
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
        y = endY + 70 + (extra[rowMeta.length - 1] || 0);
      }
      place(botRows, GAPY);
      var short = route(edges, nodeById, rowMeta, boundary);
      var more = false;
      Object.keys(short).forEach(function (k) {
        if (short[k] > 1) {
          extra[k] = (extra[k] || 0) + short[k];
          more = true;
        }
      });
      if (!more) break;
    }

    edges.forEach(function (e) {
      minXe = Math.min(minXe, e.xmin);
      maxXe = Math.max(maxXe, e.xmax);
      maxYe = Math.max(maxYe, e.ymax);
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
    var height = Math.max(lastBottom, maxYe, boundary ? boundary.y + boundary.h : 0) + MARGIN;
    return { spec: spec, id: spec.id, title: spec.title, subtitle: spec.subtitle, level: spec.level, nodes: nodes, nodeById: nodeById, edges: edges, boundary: boundary, width: Math.ceil(width), height: Math.ceil(height) };
  }

  function route(edges, nodeById, rows, boundary) {
    var all = Object.keys(nodeById).map(function (k) {
      return nodeById[k];
    });
    var R = rows.length;
    var cuts = [];
    if (boundary) {
      cuts.push([boundary.y - 10, boundary.y + HEAD + 2]);
      cuts.push([boundary.y + boundary.h - 10, boundary.y + boundary.h + 10]);
    }
    function chan(k) {
      var a = k < 0 ? rows[0].top - 60 : rows[k].bottom;
      var b = k >= R - 1 ? rows[R - 1].bottom + 70 : k < 0 ? rows[0].top : rows[k + 1].top;
      var parts = [[a, b]];
      cuts.forEach(function (c) {
        var next = [];
        parts.forEach(function (p) {
          if (c[1] <= p[0] || c[0] >= p[1]) next.push(p);
          else {
            if (c[0] > p[0]) next.push([p[0], c[0]]);
            if (c[1] < p[1]) next.push([c[1], p[1]]);
          }
        });
        parts = next;
      });
      var best = parts[0] || [a, b];
      parts.forEach(function (p) {
        if (p[1] - p[0] > best[1] - best[0]) best = p;
      });
      return best;
    }

    var attach = {};
    function slot(id, side) {
      var k = id + ':' + side;
      return (attach[k] = attach[k] || []);
    }
    edges.forEach(function (e) {
      var A = nodeById[e.a];
      var B = nodeById[e.b];
      if (A.ri < B.ri) {
        e.sa = 'bottom';
        e.sb = 'top';
      } else if (A.ri > B.ri) {
        e.sa = 'top';
        e.sb = 'bottom';
      } else if (Math.abs(A.col - B.col) === 1) {
        e.sa = A.col < B.col ? 'right' : 'left';
        e.sb = A.col < B.col ? 'left' : 'right';
      } else {
        var side = A.ri === R - 1 && R > 1 ? 'top' : 'bottom';
        e.sa = side;
        e.sb = side;
      }
      slot(e.a, e.sa).push({ e: e, end: 'a' });
      slot(e.b, e.sb).push({ e: e, end: 'b' });
    });
    Object.keys(attach).forEach(function (k) {
      var i = k.lastIndexOf(':');
      var id = k.slice(0, i);
      var side = k.slice(i + 1);
      var n = nodeById[id];
      var list = attach[k];
      var horizontal = side === 'top' || side === 'bottom';
      list.sort(function (p, q) {
        var po = nodeById[p.end === 'a' ? p.e.b : p.e.a];
        var qo = nodeById[q.end === 'a' ? q.e.b : q.e.a];
        var d = horizontal ? po.x + po.w / 2 - (qo.x + qo.w / 2) : po.y + po.h / 2 - (qo.y + qo.h / 2);
        return d || (p.end === 'a' ? -1 : 1);
      });
      var inset = horizontal ? Math.min(n.w * 0.2, 40) : Math.min(n.h * 0.2, 14);
      var insetEnd = side === 'bottom' && hasBelow(n.el) ? Math.min(n.w * 0.4, 96) : inset;
      var span = (horizontal ? n.w : n.h) - inset - insetEnd;
      list.forEach(function (item, j) {
        var f = inset + span * ((j + 1) / (list.length + 1));
        var pt = side === 'top' ? [n.x + f, n.y] : side === 'bottom' ? [n.x + f, n.y + n.h] : side === 'left' ? [n.x, n.y + f] : [n.x + n.w, n.y + f];
        item.e[item.end === 'a' ? 'p0' : 'p3'] = pt;
      });
    });

    edges.forEach(function (e) {
      var A = nodeById[e.a];
      var B = nodeById[e.b];
      if (Math.abs(A.ri - B.ri) !== 1 || Math.abs(e.p0[0] - e.p3[0]) > 40) return;
      var aOnly = attach[e.a + ':' + e.sa].length === 1;
      var bOnly = attach[e.b + ':' + e.sb].length === 1;
      if (bOnly && e.p0[0] > B.x + 20 && e.p0[0] < B.x + B.w - 20) e.p3 = [e.p0[0], e.p3[1]];
      else if (aOnly && e.p3[0] > A.x + 20 && e.p3[0] < A.x + A.w - 20) e.p0 = [e.p3[0], e.p0[1]];
    });
    var vsegs = [];
    function rowBlocks(ri) {
      return rows[ri].nodes.map(function (n) {
        return [n.x - 14, n.x + n.w + 14];
      });
    }
    function pickLane(r1, r2, want, want2) {
      var blocks = [];
      var lo = Infinity;
      var hi = -Infinity;
      for (var r = r1; r <= r2; r++) {
        rowBlocks(r).forEach(function (b) {
          blocks.push(b);
          lo = Math.min(lo, b[0]);
          hi = Math.max(hi, b[1]);
        });
      }
      function free(x) {
        return !blocks.some(function (b) {
          return x > b[0] && x < b[1];
        });
      }
      function crowd(x) {
        var c = 0;
        vsegs.forEach(function (s) {
          if (s.r2 >= r1 - 1 && s.r1 <= r2 + 1 && Math.abs(s.x - x) < 12) c++;
        });
        return c;
      }
      var cands = [want, want2];
      blocks.forEach(function (b) {
        for (var k = 0; k < 6; k++) {
          cands.push(b[0] - 2 - k * 12);
          cands.push(b[1] + 2 + k * 12);
        }
      });
      var best = null;
      cands.forEach(function (x) {
        if (!free(x)) return;
        var cost = Math.min(Math.abs(x - want), Math.abs(x - want2)) + Math.abs(x - (want + want2) / 2) * 0.3 + crowd(x) * 400;
        if (!best || cost < best.cost) best = { x: x, cost: cost };
      });
      return best ? best.x : hi + 20;
    }

    edges.forEach(function (e) {
      vsegs.push({ x: e.p0[0], r1: nodeById[e.a].ri, r2: nodeById[e.a].ri });
      vsegs.push({ x: e.p3[0], r1: nodeById[e.b].ri, r2: nodeById[e.b].ri });
    });
    var hsegs = {};
    var short = {};
    function addH(k, e, x1, d1, x2, d2) {
      var s = { e: e, x1: x1, d1: d1, x2: x2, d2: d2, lo: Math.min(x1, x2), hi: Math.max(x1, x2) };
      (hsegs[k] = hsegs[k] || []).push(s);
      return s;
    }
    edges.forEach(function (e) {
      var A = nodeById[e.a];
      var B = nodeById[e.b];
      var p0 = e.p0;
      var p3 = e.p3;
      e.plan = null;
      if (e.sa === 'left' || e.sa === 'right') {
        var mx = e.sa === 'right' ? (A.x + A.w + B.x) / 2 : (B.x + B.w + A.x) / 2;
        e.plan = { fixed: [p0, [mx, p0[1]], [mx, p3[1]], p3] };
        return;
      }
      if (A.ri === B.ri) {
        var kk = e.sa === 'bottom' ? A.ri : A.ri - 1;
        var dir = e.sa === 'bottom' ? 'up' : 'down';
        e.plan = { segs: [addH(kk, e, p0[0], dir, p3[0], dir)] };
        return;
      }
      var down = A.ri < B.ri;
      var r1 = Math.min(A.ri, B.ri);
      var r2 = Math.max(A.ri, B.ri);
      var src = down ? 'up' : 'down';
      var dst = down ? 'down' : 'up';
      var k1 = down ? A.ri : A.ri - 1;
      var k2 = down ? B.ri - 1 : B.ri;
      if (r2 - r1 === 1) {
        e.plan = { segs: [addH(k1, e, p0[0], src, p3[0], dst)] };
        return;
      }
      var lane = pickLane(r1 + 1, r2 - 1, p0[0], p3[0]);
      vsegs.push({ x: lane, r1: r1, r2: r2 });
      e.plan = { lane: lane, segs: [addH(k1, e, p0[0], src, lane, dst), addH(k2, e, lane, src, p3[0], dst)] };
    });

    function crossCost(s, t) {
      var c = 0;
      [[t.x1, t.d1], [t.x2, t.d2]].forEach(function (v) {
        if (v[1] === 'up' && v[0] > s.lo && v[0] < s.hi) c++;
      });
      [[s.x1, s.d1], [s.x2, s.d2]].forEach(function (v) {
        if (v[1] === 'down' && v[0] > t.lo && v[0] < t.hi) c++;
        if (v[1] !== 'down') return;
        [[t.x1, t.d1], [t.x2, t.d2]].forEach(function (u) {
          if (u[1] === 'up' && Math.abs(u[0] - v[0]) < 8) c += 10;
        });
      });
      return c;
    }
    Object.keys(hsegs).forEach(function (k) {
      var list = hsegs[k];
      var order = [];
      list.forEach(function (s) {
        var best = 0;
        var bestCost = Infinity;
        for (var pos = 0; pos <= order.length; pos++) {
          var cost = 0;
          for (var i = 0; i < order.length; i++) {
            var t = order[i];
            if (t.hi < s.lo - 6 || t.lo > s.hi + 6) continue;
            cost += i < pos ? crossCost(t, s) : crossCost(s, t);
          }
          if (cost < bestCost) {
            bestCost = cost;
            best = pos;
          }
        }
        order.splice(best, 0, s);
      });
      var T = 0;
      order.forEach(function (s, i) {
        var t = 0;
        for (var j = 0; j < i; j++) {
          var o = order[j];
          if (!(o.hi < s.lo - 10 || o.lo > s.hi + 10)) t = Math.max(t, o.track + 1);
        }
        s.track = t;
        T = Math.max(T, t + 1);
      });
      var c = chan(+k);
      if (+k >= 0 && +k < R - 1) short[k] = (T - 1) * 22 + 52 - (c[1] - c[0]);
      var room = c[1] - c[0] - 28;
      var step = T > 1 ? Math.min(22, room / (T - 1)) : 0;
      var top = (c[0] + c[1]) / 2 - (step * (T - 1)) / 2;
      order.forEach(function (s) {
        s.y = top + s.track * step;
      });
    });

    edges.forEach(function (e) {
      var pts;
      if (e.plan.fixed) pts = e.plan.fixed;
      else if (e.plan.segs.length === 1) {
        var s = e.plan.segs[0];
        pts = Math.abs(e.p0[0] - e.p3[0]) < 4 && e.sa !== e.sb ? [e.p0, [e.p0[0], e.p3[1]]] : [e.p0, [e.p0[0], s.y], [e.p3[0], s.y], e.p3];
      } else {
        var s1 = e.plan.segs[0];
        var s2 = e.plan.segs[1];
        pts = [e.p0, [e.p0[0], s1.y], [e.plan.lane, s1.y], [e.plan.lane, s2.y], [e.p3[0], s2.y], e.p3];
      }
      e.pts = simplify(pts);
      delete e.plan;
    });

    var placed = [];
    if (boundary) {
      placed.push({ x: boundary.x - 4, y: boundary.y - 4, w: boundary.w + 8, h: HEAD + 4 });
      placed.push({ x: boundary.x - 4, y: boundary.y + boundary.h - 4, w: boundary.w + 8, h: 8 });
    }
    edges.forEach(function (e) {
      var text = e.label.length > 38 ? e.label.slice(0, 37) + '…' : e.label;
      if (e.change) text = '+ ' + text;
      var w = textW(text, 11) + 12;
      var segs = [];
      for (var i = 0; i < e.pts.length - 1; i++) {
        var p = e.pts[i];
        var q = e.pts[i + 1];
        segs.push({ p: p, q: q, len: Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]), vert: p[0] === q[0] });
      }
      var cands = [];
      segs.slice().sort(function (u, v) {
        return v.len - u.len;
      }).forEach(function (sg) {
        [0.5, 0.35, 0.65, 0.2, 0.8].forEach(function (t) {
          if (sg.len < 24) return;
          var x = sg.p[0] + (sg.q[0] - sg.p[0]) * t;
          var y = sg.p[1] + (sg.q[1] - sg.p[1]) * t;
          if (!sg.vert) cands.push([x, y - 2]);
          else cands.push([x, y + 6]);
        });
      });
      var chosen = null;
      for (var c = 0; c < cands.length && !chosen; c++) {
        var pt = cands[c];
        var r = { x: pt[0] - w / 2, y: pt[1] - 15, w: w, h: 17 };
        var bad = all.some(function (n) {
          return overlap(r, { x: n.x - 3, y: n.y - 3, w: n.w + 6, h: n.h + 6 });
        }) || placed.some(function (o) {
          return overlap(r, o);
        });
        if (!bad) chosen = { pt: pt, r: r };
      }
      if (!chosen) {
        var pt2 = cands[0] || e.pts[0];
        chosen = { pt: pt2, r: { x: pt2[0] - w / 2, y: pt2[1] - 15, w: w, h: 17 } };
      }
      placed.push(chosen.r);
      e.lx = chosen.pt[0];
      e.ly = chosen.pt[1];
      var bb = bboxOf(e.pts);
      e.xmin = Math.min(chosen.r.x, bb.xmin);
      e.xmax = Math.max(chosen.r.x + chosen.r.w, bb.xmax);
      e.ymax = Math.max(chosen.r.y + chosen.r.h, bb.ymax);
    });
    return short;
  }

  function simplify(pts) {
    var out = [];
    pts.forEach(function (p) {
      var l = out[out.length - 1];
      if (l && Math.abs(l[0] - p[0]) < 0.5 && Math.abs(l[1] - p[1]) < 0.5) return;
      out.push([p[0], p[1]]);
    });
    for (var i = 1; i < out.length - 1; i++) {
      var a = out[i - 1];
      var b = out[i];
      var c = out[i + 1];
      if ((Math.abs(a[0] - b[0]) < 0.5 && Math.abs(b[0] - c[0]) < 0.5) || (Math.abs(a[1] - b[1]) < 0.5 && Math.abs(b[1] - c[1]) < 0.5)) {
        out.splice(i, 1);
        i--;
      }
    }
    return out;
  }

  function bboxOf(p) {
    var b = { xmin: Infinity, xmax: -Infinity, ymax: -Infinity };
    p.forEach(function (q) {
      b.xmin = Math.min(b.xmin, q[0]);
      b.xmax = Math.max(b.xmax, q[0]);
      b.ymax = Math.max(b.ymax, q[1]);
    });
    return b;
  }
  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function pathD(p) {
    var d = 'M' + p[0][0].toFixed(1) + ' ' + p[0][1].toFixed(1);
    for (var i = 1; i < p.length; i++) {
      var b = p[i];
      if (i === p.length - 1) {
        d += ' L' + b[0].toFixed(1) + ' ' + b[1].toFixed(1);
        break;
      }
      var a = p[i - 1];
      var c = p[i + 1];
      var l1 = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
      var l2 = Math.abs(c[0] - b[0]) + Math.abs(c[1] - b[1]);
      var r = Math.min(10, l1 / 2, l2 / 2);
      var ux = Math.sign(b[0] - a[0]);
      var uy = Math.sign(b[1] - a[1]);
      var vx = Math.sign(c[0] - b[0]);
      var vy = Math.sign(c[1] - b[1]);
      d += ' L' + (b[0] - ux * r).toFixed(1) + ' ' + (b[1] - uy * r).toFixed(1);
      d += ' Q' + b[0].toFixed(1) + ' ' + b[1].toFixed(1) + ' ' + (b[0] + vx * r).toFixed(1) + ' ' + (b[1] + vy * r).toFixed(1);
    }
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
    var d = pathD(p);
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
