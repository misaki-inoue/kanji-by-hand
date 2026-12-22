(function () {
  'use strict';
  var R = window.C4Render;
  var model = JSON.parse(document.getElementById('c4-model').textContent);
  var layouts = JSON.parse(document.getElementById('c4-layout').textContent);
  var views = R.viewList(model);
  var viewById = {};
  views.forEach(function (v) {
    viewById[v.id] = v;
  });
  var cache = {};
  var stage = document.getElementById('stage');
  var crumbs = document.getElementById('crumbs');
  var panel = document.getElementById('panel');
  var changesEl = document.getElementById('changes');
  var onlyChanges = document.getElementById('only-changes');
  var backBtn = document.getElementById('back');
  var current = null;
  var svgEl = null;
  var busy = false;
  var pinned = null;
  var ix = R.index(model);

  function getView(id) {
    if (!cache[id]) cache[id] = R.buildView(model, id, layouts[id]);
    return cache[id];
  }

  function stageSize() {
    return { w: stage.clientWidth || 800, h: stage.clientHeight || 600 };
  }

  function fit(r) {
    var s = stageSize();
    var a = s.w / s.h;
    var w = r.w;
    var h = r.h;
    if (w / h < a) w = h * a;
    else h = w / a;
    return { x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, w: w, h: h };
  }

  function fitAll(view) {
    return fit({ x: 0, y: 0, w: view.width, h: view.height + (model.hasBase ? 44 : 0) });
  }

  function full(view) {
    var s = stageSize();
    var all = fitAll(view);
    if (view.width / all.w >= 0.7) return all;
    var w = view.width;
    var h = w * s.h / s.w;
    return { x: 0, y: 0, w: w, h: h };
  }

  var vb = null;

  function setVB(r) {
    vb = r;
    svgEl.setAttribute('viewBox', r.x.toFixed(1) + ' ' + r.y.toFixed(1) + ' ' + r.w.toFixed(1) + ' ' + r.h.toFixed(1));
  }

  function ease(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function tween(from, to, ms, done) {
    if (reduce) {
      setVB(to);
      done();
      return;
    }
    var t0 = null;
    function step(ts) {
      if (t0 === null) t0 = ts;
      var k = Math.min(1, (ts - t0) / ms);
      var e = ease(k);
      setVB({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e });
      if (k < 1) requestAnimationFrame(step);
      else done();
    }
    requestAnimationFrame(step);
  }

  function mount(view) {
    stage.innerHTML = R.svg(view, { legend: model.hasBase, hint: true });
    svgEl = stage.querySelector('svg');
    svgEl.removeAttribute('width');
    svgEl.removeAttribute('height');
    svgEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svgEl.classList.toggle('only-changes', onlyChanges.checked && model.hasBase);
    current = view;
    renderCrumbs();
    backBtn.disabled = !view.spec.parent;
    location.hash = '#/' + view.id;
  }

  function renderCrumbs() {
    var chain = [];
    var v = current.spec;
    while (v) {
      chain.unshift(v);
      v = v.parent ? viewById[v.parent] : null;
    }
    crumbs.innerHTML = '';
    chain.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'crumb' + (c.id === current.id ? ' here' : '');
      b.textContent = ['1 Context', '2 Containers', '3 Components'][c.level - 1] + (c.level === 3 ? ': ' + c.title.replace(' — components', '') : '');
      b.addEventListener('click', function () {
        if (c.id !== current.id) goTo(c.id);
      });
      crumbs.appendChild(b);
      if (i < chain.length - 1) crumbs.appendChild(document.createTextNode(' › '));
    });
  }

  function nodeRect(view, id) {
    var n = view.nodeById[id];
    return n ? { x: n.x - 24, y: n.y - 24, w: n.w + 48, h: n.h + 48 } : null;
  }

  function zoomIn(nodeEl, targetId) {
    if (busy) return;
    var from = current;
    var rect = nodeRect(from, nodeEl.getAttribute('data-id'));
    var target = getView(targetId);
    if (!rect || !target) return;
    busy = true;
    svgEl.classList.add('zooming');
    nodeEl.classList.add('focus');
    var start = vb || full(from);
    tween(start, fit(rect), 380, function () {
      mount(target);
      var b = target.boundary;
      var startRect = b ? fit({ x: b.x - 16, y: b.y - 16, w: b.w + 32, h: b.h + 32 }) : full(target);
      svgEl.classList.add('entering');
      setVB(startRect);
      requestAnimationFrame(function () {
        svgEl.classList.remove('entering');
        tween(startRect, full(target), 380, function () {
          busy = false;
        });
      });
    });
  }

  function zoomOut() {
    if (busy || !current.spec.parent) return;
    var childId = current.spec.via;
    var parent = getView(current.spec.parent);
    var rect = nodeRect(parent, childId);
    busy = true;
    mount(parent);
    var startRect = rect ? fit(rect) : full(parent);
    setVB(startRect);
    tween(startRect, full(parent), 380, function () {
      busy = false;
    });
  }

  function goTo(id, focusId) {
    if (busy || !viewById[id]) return;
    var target = getView(id);
    if (current && current.id === id) {
      flash(focusId);
      return;
    }
    mount(target);
    setVB(full(target));
    flash(focusId);
  }

  function flash(id) {
    if (!id || !svgEl) return;
    var el = svgEl.querySelector('.node[data-id="' + id + '"]');
    if (!el) return;
    el.classList.remove('pulse');
    void el.getBoundingClientRect();
    el.classList.add('pulse');
    showElement(id, true);
  }

  function esc(s) {
    return R.esc(s);
  }

  function chip(status) {
    var st = R.STATUS[status];
    return '<span class="chip" style="background:' + st.color + '">' + st.label + '</span>';
  }

  function showElement(id, pin) {
    var el = ix.byId[id];
    if (!el) return;
    if (pin) pinned = id;
    var html = '<h3>' + esc(el.name) + (el.change ? ' ' + chip(el.change) : '') + '</h3>';
    html += '<p class="muted">' + esc(R.KIND[el.type]) + (el.tech ? ' · ' + esc(el.tech) : '') + '</p>';
    if (el.desc) html += '<p>' + esc(el.desc) + '</p>';
    if (el.details && el.details.length) html += '<ul class="det">' + el.details.map(function (d) {
      return '<li>' + esc(d) + '</li>';
    }).join('') + '</ul>';
    var b = el.below;
    if (b && b.added + b.removed + b.changed + b.touched) {
      html += '<p class="muted">Inside: ' + ['added', 'changed', 'removed', 'touched'].filter(function (k) {
        return b[k];
      }).map(function (k) {
        return b[k] + ' ' + k;
      }).join(', ') + '</p>';
    }
    if (el.facts && el.facts.length) {
      html += '<details><summary>Defines (' + el.facts.length + ')</summary><p class="facts">' + el.facts.map(esc).join('<br>') + '</p></details>';
    }
    var rels = model.rels.filter(function (r) {
      return r.from === id || r.to === id;
    });
    if (rels.length) {
      html += '<details open><summary>Relationships (' + rels.length + ')</summary><ul class="rels">' + rels.map(function (r) {
        var other = ix.byId[r.from === id ? r.to : r.from];
        return '<li>' + (r.from === id ? '→ ' : '← ') + esc(other ? other.name : '?') + ' <span class="muted">' + esc(r.label) + '</span>' + (r.change ? ' ' + chip(r.change) : '') + '</li>';
      }).join('') + '</ul></details>';
    }
    if (el.meta && el.meta.file) html += '<p class="muted file">' + esc(el.meta.file) + (el.meta.lines ? ' · ' + el.meta.lines + ' lines' : '') + '</p>';
    panel.innerHTML = html;
  }

  function renderChanges() {
    var list = R.changeList(model);
    var order = { added: 0, removed: 1, changed: 2, touched: 3 };
    list.sort(function (a, b) {
      return order[a.status] - order[b.status];
    });
    if (!model.hasBase) {
      changesEl.innerHTML = '<p class="muted">No base to compare with. Run with a base ref to highlight changes.</p>';
      return;
    }
    if (!list.length) {
      changesEl.innerHTML = '<p class="ok">No architectural changes.</p>';
      return;
    }
    changesEl.innerHTML = list.map(function (c, i) {
      return '<button type="button" class="change" data-i="' + i + '">' + chip(c.status) + ' <b>' + esc(c.name) + '</b><br><span class="muted">' + esc(c.type) + (c.path ? ' · ' + esc(c.path) : '') + '</span>' +
        (c.details.length ? '<br><span class="muted">' + esc(c.details.slice(0, 3).join(' · ')) + '</span>' : '') + '</button>';
    }).join('');
    changesEl.onclick = function (ev) {
      var btn = ev.target.closest('.change');
      if (!btn) return;
      var c = list[Number(btn.getAttribute('data-i'))];
      goTo(R.whereShown(model, c), c.kind === 'el' ? c.id : c.from);
    };
  }

  stage.addEventListener('click', function (ev) {
    var node = ev.target.closest ? ev.target.closest('.node') : null;
    if (!node) return;
    var zoom = node.getAttribute('data-zoom');
    showElement(node.getAttribute('data-id'), true);
    if (zoom) zoomIn(node, zoom);
  });
  stage.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    var node = ev.target.closest ? ev.target.closest('.node') : null;
    if (node) {
      ev.preventDefault();
      node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
  });
  stage.addEventListener('mouseover', function (ev) {
    var node = ev.target.closest ? ev.target.closest('.node') : null;
    if (node && !busy) showElement(node.getAttribute('data-id'), false);
  });
  stage.addEventListener('mouseout', function (ev) {
    var node = ev.target.closest ? ev.target.closest('.node') : null;
    if (node && pinned && !busy) showElement(pinned, false);
  });
  backBtn.addEventListener('click', zoomOut);
  document.getElementById('fit').addEventListener('click', function () {
    if (current && !busy) tween(vb, fitAll(current), 250, function () {});
  });
  stage.addEventListener('wheel', function (ev) {
    if (!svgEl || busy) return;
    ev.preventDefault();
    var k = vb.w / stage.clientWidth;
    if (ev.ctrlKey || ev.metaKey) {
      var f = Math.exp(ev.deltaY * 0.01);
      var rect = stage.getBoundingClientRect();
      var px = vb.x + (ev.clientX - rect.left) * k;
      var py = vb.y + (ev.clientY - rect.top) * k;
      setVB({ x: px - (px - vb.x) * f, y: py - (py - vb.y) * f, w: vb.w * f, h: vb.h * f });
    } else {
      setVB({ x: vb.x + ev.deltaX * k, y: vb.y + ev.deltaY * k, w: vb.w, h: vb.h });
    }
  }, { passive: false });
  var drag = null;
  var moved = false;
  stage.addEventListener('pointerdown', function (ev) {
    if (busy || ev.button !== 0) return;
    drag = { x: ev.clientX, y: ev.clientY, vb: vb };
    moved = false;
  });
  window.addEventListener('pointermove', function (ev) {
    if (!drag) return;
    var dx = ev.clientX - drag.x;
    var dy = ev.clientY - drag.y;
    if (!moved && Math.abs(dx) + Math.abs(dy) < 5) return;
    moved = true;
    var k = drag.vb.w / stage.clientWidth;
    setVB({ x: drag.vb.x - dx * k, y: drag.vb.y - dy * k, w: drag.vb.w, h: drag.vb.h });
  });
  window.addEventListener('pointerup', function () {
    drag = null;
  });
  stage.addEventListener('click', function (ev) {
    if (moved) {
      ev.stopImmediatePropagation();
      moved = false;
    }
  }, true);
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' || ev.key === 'Backspace') {
      if (ev.target && /input|textarea/i.test(ev.target.tagName)) return;
      ev.preventDefault();
      zoomOut();
    }
  });
  onlyChanges.addEventListener('change', function () {
    if (svgEl) svgEl.classList.toggle('only-changes', onlyChanges.checked);
  });
  window.addEventListener('resize', function () {
    if (current && svgEl && !busy) setVB(full(current));
  });
  window.addEventListener('hashchange', function () {
    var id = decodeURIComponent((location.hash || '').replace(/^#\//, ''));
    if (id && viewById[id] && current && id !== current.id && !busy) goTo(id);
  });

  var counts = model.counts;
  var sumEl = document.getElementById('summary');
  if (model.hasBase) {
    sumEl.innerHTML = ['added', 'changed', 'removed', 'touched'].map(function (k) {
      return '<span class="count" style="border-color:' + R.STATUS[k].color + '"><b>' + counts[k] + '</b> ' + R.STATUS[k].word.toLowerCase() + '</span>';
    }).join('');
  } else {
    sumEl.textContent = 'No comparison base';
    onlyChanges.disabled = true;
  }
  renderChanges();
  var start = decodeURIComponent((location.hash || '').replace(/^#\//, ''));
  var first = viewById[start] ? start : 'context';
  mount(getView(first));
  setVB(full(current));
  var sys = model.elements.filter(function (e) {
    return e.type === 'system';
  })[0];
  if (sys) showElement(sys.id, true);
})();
