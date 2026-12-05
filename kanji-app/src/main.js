import './style.css';
import confetti from 'canvas-confetti';
import { LEVELS, INFO, SENTENCES, T } from './data.js';

// ---------- state (localStorage) ----------
const KEY = 'kbh:v1';
const COLORS = ['#e8433a', '#2f8fd8', '#f39a1e', '#2aa25a', '#8e4fc6', '#f0742a', '#34495e', '#16a5a5', '#d63384', '#8a5a44'];
const XP_KANJI = 10;
const XP_QUOTA_BONUS = 20;
const XP_SENTENCE = 5;

const todayStr = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yesterdayStr = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return todayStr(d);
};

const defaults = () => ({
  lang: 'jp',
  quota: 3,
  level: '10',
  xp: 0,
  streak: 0,
  lastComplete: null,
  mastered: [],
  day: null, // { date, set, done, memo }
});

let state = load();
function load() {
  try {
    return { ...defaults(), ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return defaults();
  }
}
function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
}

const level = () => LEVELS.find((l) => l.id === state.level) || LEVELS[0];
const t = () => T[state.lang];

// Next kanji in level order that hasn't been practiced yet (cycles once everything is mastered).
function nextKanji(exclude) {
  const list = level().kanji;
  const fresh = list.filter((k) => !state.mastered.includes(k) && !exclude.includes(k));
  if (fresh.length) return fresh[0];
  return list.find((k) => !exclude.includes(k));
}

function fillSet() {
  const day = state.day;
  // keep everything already done; trim or top up the rest to match the quota
  const pending = day.set.filter((k) => !day.done.includes(k));
  day.set = [...day.done, ...pending];
  while (day.set.length > Math.max(state.quota, day.done.length)) day.set.pop();
  while (day.set.length < state.quota) {
    const k = nextKanji(day.set);
    if (!k) break;
    day.set.push(k);
  }
}

function ensureDay() {
  if (!state.day || state.day.date !== todayStr()) {
    state.day = { date: todayStr(), set: [], done: [], memo: [] };
  }
  fillSet();
  save();
}

const quotaDone = () => state.day.done.length >= state.quota;

// ---------- stroke data ----------
const strokeCache = new Map();
async function loadStrokes(ch) {
  if (!strokeCache.has(ch)) {
    const res = await fetch(`${import.meta.env.BASE_URL}strokes/${encodeURIComponent(ch)}.json`);
    if (!res.ok) throw new Error(`no stroke data for ${ch}`);
    strokeCache.set(ch, await res.json());
  }
  return strokeCache.get(ch);
}

// Data is in a 1024 box with y pointing up; flip into SVG space.
const flip = ([x, y]) => [x, 900 - y];

function labelPos(median) {
  const p0 = flip(median[0]);
  const p1 = flip(median[Math.min(1, median.length - 1)]);
  let dx = p1[0] - p0[0];
  let dy = p1[1] - p0[1];
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  // step back from the start, against the writing direction
  const x = Math.min(1040, Math.max(-16, p0[0] - dx * 80));
  const y = Math.min(1060, Math.max(20, p0[1] - dy * 80 + 30));
  return [x, y];
}

const GRID = `
  <rect x="-66" y="-66" width="1156" height="1156" rx="28" class="grid-border"/>
  <line x1="512" y1="-70" x2="512" y2="1094" class="grid-line"/>
  <line x1="-70" y1="512" x2="1094" y2="512" class="grid-line"/>`;

// Full diagram: every stroke in its own colour with its number.
function diagramSVG(data) {
  const paths = data.strokes
    .map((d, i) => `<path d="${d}" fill="${COLORS[i % COLORS.length]}" class="stroke-path"/>`)
    .join('');
  const labels = data.medians
    .map((m, i) => {
      const [x, y] = labelPos(m);
      return `<text x="${x}" y="${y}" fill="${COLORS[i % COLORS.length]}" class="stroke-num">${i + 1}</text>`;
    })
    .join('');
  return `<svg viewBox="-70 -70 1164 1164" class="diagram">${GRID}
    <g transform="translate(0,900) scale(1,-1)">${paths}</g>${labels}</svg>`;
}

// Trace guide: finished strokes grey, the current stroke faint with start dot, arrow and number; later strokes hidden.
function traceSVG(data, current) {
  const parts = [];
  data.strokes.forEach((d, i) => {
    if (i < current) parts.push(`<path d="${d}" class="trace-done"/>`);
    else if (i === current) parts.push(`<path d="${d}" fill="${COLORS[i % COLORS.length]}" class="trace-current"/>`);
  });
  let guide = '';
  if (current < data.strokes.length) {
    const color = COLORS[current % COLORS.length];
    const pts = data.medians[current].map(flip);
    const [sx, sy] = pts[0];
    const [lx, ly] = labelPos(data.medians[current]);
    guide = `
      <polyline points="${pts.map((p) => p.join(',')).join(' ')}" stroke="${color}" class="trace-arrow" marker-end="url(#arrow)"/>
      <circle cx="${sx}" cy="${sy}" r="34" fill="${color}" class="trace-start"/>
      <text x="${lx}" y="${ly}" fill="${color}" class="stroke-num">${current + 1}</text>`;
  }
  return `<svg viewBox="-70 -70 1164 1164" class="trace-guide">
    <defs><marker id="arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#555"/></marker></defs>
    ${GRID}<g transform="translate(0,900) scale(1,-1)">${parts.join('')}</g>${guide}</svg>`;
}

// ---------- rendering ----------
const app = document.querySelector('#app');
let view = { name: 'home' };

function header() {
  const s = t();
  return `
  <header class="top">
    <div class="brand">${s.title}</div>
    <div class="pills">
      <span class="pill xp">⭐ ${state.xp} XP</span>
      ${state.streak ? `<span class="pill streak" title="${s.streak(state.streak)}">🔥 ${state.streak}</span>` : ''}
      <div class="lang" role="group">
        <button data-action="lang" data-lang="jp" class="${state.lang === 'jp' ? 'on' : ''}">JP</button>
        <button data-action="lang" data-lang="en" class="${state.lang === 'en' ? 'on' : ''}">EN</button>
      </div>
    </div>
  </header>`;
}

function progressBar(done, total, cls = '') {
  const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return `<div class="bar ${cls}"><div class="fill" style="width:${pct}%"></div></div>`;
}

function renderHome() {
  const s = t();
  const day = state.day;
  const levels = LEVELS.map(
    (l) => `<button class="chip ${l.id === state.level ? 'on' : ''}" ${l.locked ? 'disabled' : ''}>
      ${state.lang === 'jp' ? l.jp : l.en}${l.locked ? ` <small>🔒 ${s.locked}</small>` : ''}</button>`,
  ).join('');
  const tiles = day.set
    .map((k) => {
      const done = day.done.includes(k);
      const info = INFO[k];
      const sub = info ? (state.lang === 'jp' ? info.kun : info.en) : '';
      return `<button class="tile ${done ? 'done' : ''}" data-action="practice" data-k="${k}">
        <span class="tile-k">${k}</span><span class="tile-sub">${sub}</span>${done ? '<span class="check">✓</span>' : ''}</button>`;
    })
    .join('');
  app.innerHTML = `${header()}
  <main>
    <section class="card">
      <div class="label">${s.level}</div>
      <div class="chips">${levels}</div>
    </section>
    <section class="card">
      <div class="row">
        <div class="label">${s.today} <b>${day.done.length} / ${state.quota}</b></div>
        <div class="stepper">
          <span class="label">${s.quota}</span>
          <button data-action="quota" data-d="-1" aria-label="-">−</button>
          <b>${state.quota}</b>
          <button data-action="quota" data-d="1" aria-label="+">＋</button>
        </div>
      </div>
      ${progressBar(day.done.length, state.quota)}
      <div class="tiles">${tiles}</div>
      ${
        quotaDone()
          ? `<button class="primary" data-action="memo">${s.goMemo} →</button>`
          : `<p class="hint">${s.tapToStart}</p>`
      }
    </section>
    <button class="link" data-action="reset">${s.reset}</button>
  </main>`;
}

async function renderPractice(k) {
  const s = t();
  const info = INFO[k];
  app.innerHTML = `${header()}
  <main class="practice">
    <div class="row"><button class="link" data-action="home">${s.back}</button>
      <span class="label" id="count">${state.day.done.length} / ${state.quota}</span></div>
    ${progressBar(state.day.done.length, state.quota)}
    <section class="card info-card">
      <div class="diagram-wrap" id="diagram"></div>
      <div class="info">
        <div class="big-k">${k}</div>
        ${
          info
            ? state.lang === 'jp'
              ? `<div><span class="tag">${s.on}</span>${info.on}</div><div><span class="tag">${s.kun}</span>${info.kun}</div>`
              : `<div class="meaning">${info.en}</div><div class="romaji">${info.romaji}</div>`
            : ''
        }
        <div class="muted" id="stroke-count"></div>
      </div>
    </section>
    <p class="instruction" id="instruction"></p>
    <div class="trace-box" id="trace-box">
      <div id="guide"></div>
      <canvas id="ink"></canvas>
    </div>
    <div class="row center">
      <button class="secondary" data-action="retry">↺ ${s.retry}</button>
      <button class="primary hidden" id="next-btn" data-action="next">${s.next} →</button>
    </div>
  </main>`;

  let data;
  try {
    data = await loadStrokes(k);
  } catch (e) {
    document.querySelector('#instruction').textContent = e.message;
    return;
  }
  if (view.name !== 'practice' || view.k !== k) return; // navigated away meanwhile
  document.querySelector('#diagram').innerHTML = diagramSVG(data);
  document.querySelector('#stroke-count').textContent = `${s.order} · ${s.strokes(data.strokes.length)}`;
  setupTracing(k, data);
}

function setupTracing(k, data) {
  const s = t();
  const n = data.strokes.length;
  const box = document.querySelector('#trace-box');
  const guide = document.querySelector('#guide');
  const instr = document.querySelector('#instruction');
  const canvas = document.querySelector('#ink');
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const size = box.clientWidth;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  ctx.scale(dpr, dpr);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(6, size * 0.04);
  ctx.strokeStyle = '#1d1d1f';

  let current = 0;
  let inks = []; // finished user strokes (arrays of points)
  let live = null;

  const redraw = () => {
    ctx.clearRect(0, 0, size, size);
    for (const pts of [...inks, ...(live ? [live] : [])]) {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.1, pts[0][1]);
      ctx.stroke();
    }
  };
  const update = () => {
    guide.innerHTML = traceSVG(data, current);
    instr.textContent = current < n ? s.trace(current + 1, n) : s.traceDone;
    instr.classList.toggle('good', current >= n);
  };
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  canvas.onpointerdown = (e) => {
    if (current >= n) return;
    canvas.setPointerCapture(e.pointerId);
    live = [pos(e)];
    redraw();
  };
  canvas.onpointermove = (e) => {
    if (!live) return;
    live.push(pos(e));
    redraw();
  };
  const finish = () => {
    if (!live) return;
    let len = 0;
    for (let i = 1; i < live.length; i++) len += Math.hypot(live[i][0] - live[i - 1][0], live[i][1] - live[i - 1][1]);
    // No recognition: any deliberate line counts. Tiny taps are ignored.
    if (len > size * 0.05) {
      inks.push(live);
      current++;
      if (navigator.vibrate) navigator.vibrate(15);
      if (current >= n) onKanjiDone(k);
    }
    live = null;
    redraw();
    update();
  };
  canvas.onpointerup = finish;
  canvas.onpointercancel = finish;

  view.retry = () => {
    if (current >= n) return;
    current = 0;
    inks = [];
    live = null;
    redraw();
    update();
  };
  update();
}

function onKanjiDone(k) {
  const day = state.day;
  const first = !day.done.includes(k);
  if (first) {
    day.done.push(k);
    if (!state.mastered.includes(k)) state.mastered.push(k);
    state.xp += XP_KANJI;
    floatXP(`+${XP_KANJI} XP`);
  }
  const quotaJustDone = first && day.done.length === state.quota;
  if (quotaJustDone) {
    state.xp += XP_QUOTA_BONUS;
    if (state.lastComplete !== todayStr()) {
      state.streak = state.lastComplete === yesterdayStr() ? state.streak + 1 : 1;
      state.lastComplete = todayStr();
    }
    setTimeout(() => floatXP(`+${XP_QUOTA_BONUS} XP 🎉`), 500);
    confetti({ particleCount: 140, spread: 80, origin: { y: 0.6 } });
  } else if (first) {
    confetti({ particleCount: 40, spread: 50, origin: { y: 0.7 }, scalar: 0.8 });
  }
  save();
  document.querySelector('.pill.xp').textContent = `⭐ ${state.xp} XP`;
  document.querySelector('#count').textContent = `${day.done.length} / ${state.quota}`;
  document.querySelector('.practice .bar .fill').style.width =
    `${Math.min(100, (day.done.length / state.quota) * 100)}%`;
  const btn = document.querySelector('#next-btn');
  btn.classList.remove('hidden');
  if (quotaDone()) {
    btn.textContent = `${t().goMemo} →`;
    // move on to memorization automatically after the celebration
    if (quotaJustDone) setTimeout(() => view.name === 'practice' && view.k === k && go({ name: 'memo' }), 1800);
  }
}

function floatXP(text) {
  const el = document.createElement('div');
  el.className = 'float-xp';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1400);
}

const kanjiOf = (sentence) => sentence.seg.filter(Array.isArray).map(([k]) => k).join('');

function sentenceHTML(sen, highlight) {
  const jp = state.lang === 'jp';
  return sen.seg
    .map((part) => {
      if (!Array.isArray(part)) return part;
      const [k, r] = part;
      const cls = [...k].some((c) => highlight.includes(c)) ? 'hl' : '';
      return jp ? `<ruby class="${cls}">${k}<rt>${r}</rt></ruby>` : `<span class="${cls}">${k}</span>`;
    })
    .join('');
}

function renderMemo() {
  const s = t();
  const day = state.day;
  const set = day.done;
  const list = SENTENCES.map((sen, i) => ({ sen, i })).filter(({ sen }) => [...kanjiOf(sen)].some((c) => set.includes(c)));
  const missing = set.filter((k) => !list.some(({ sen }) => kanjiOf(sen).includes(k)));
  const learned = list.filter(({ i }) => day.memo.includes(i)).length;
  const cards = list
    .map(({ sen, i }) => {
      const got = day.memo.includes(i);
      return `<article class="card sentence ${got ? 'got' : ''}">
        <div class="jp-line">${sentenceHTML(sen, set)}</div>
        ${state.lang === 'en' ? `<div class="romaji">${sen.romaji}</div><div class="en">${sen.en}</div>` : ''}
        <button class="${got ? 'secondary' : 'primary'} small" data-action="got" data-i="${i}" ${got ? 'disabled' : ''}>
          ${got ? '✓' : `${s.gotIt} +${XP_SENTENCE} XP`}</button>
      </article>`;
    })
    .join('');
  const allDone = list.length > 0 && learned === list.length;
  app.innerHTML = `${header()}
  <main>
    <div class="row"><button class="link" data-action="home">${s.back}</button>
      <span class="label">${learned} / ${list.length}</span></div>
    ${progressBar(learned, list.length, 'memo-bar')}
    <h2>${s.memoTitle}</h2>
    <p class="hint">${s.memoHint}: <b class="set">${set.join(' ')}</b></p>
    ${allDone ? `<div class="card banner"><b>${s.allDone}</b><div>${s.allDoneSub}</div></div>` : ''}
    ${cards}
    ${missing.length ? `<p class="muted">${missing.join(' ')} — ${s.noSentence}</p>` : ''}
  </main>`;
}

function render() {
  ensureDay();
  if (view.name === 'practice') renderPractice(view.k);
  else if (view.name === 'memo') renderMemo();
  else renderHome();
}

function go(v) {
  view = v;
  window.scrollTo(0, 0);
  render();
}

// ---------- events ----------
app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  if (a === 'lang') {
    state.lang = el.dataset.lang;
    document.documentElement.lang = state.lang === 'jp' ? 'ja' : 'en';
    save();
    render();
  } else if (a === 'quota') {
    state.quota = Math.min(10, Math.max(1, state.quota + Number(el.dataset.d)));
    fillSet();
    save();
    render();
  } else if (a === 'practice') go({ name: 'practice', k: el.dataset.k });
  else if (a === 'home') go({ name: 'home' });
  else if (a === 'memo') go({ name: 'memo' });
  else if (a === 'retry') view.retry?.();
  else if (a === 'next') {
    if (quotaDone()) return go({ name: 'memo' });
    const k = state.day.set.find((x) => !state.day.done.includes(x));
    go(k ? { name: 'practice', k } : { name: 'home' });
  } else if (a === 'got') {
    e.stopPropagation();
    const i = Number(el.dataset.i);
    if (!state.day.memo.includes(i)) {
      state.day.memo.push(i);
      state.xp += XP_SENTENCE;
      save();
      floatXP(`+${XP_SENTENCE} XP`);
      render();
      const total = document.querySelectorAll('.sentence').length;
      if (document.querySelectorAll('.sentence.got').length === total) {
        confetti({ particleCount: 160, spread: 100, origin: { y: 0.5 } });
      }
    }
  } else if (a === 'reset') {
    // demo helper: forget today's progress so the same kanji come back
    state.mastered = state.mastered.filter((k) => !state.day.done.includes(k));
    state.day = null;
    save();
    go({ name: 'home' });
  }
});

document.documentElement.lang = state.lang === 'jp' ? 'ja' : 'en';
render();
