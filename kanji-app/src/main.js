import './style.css';
import confetti from 'canvas-confetti';
import { LEVELS, INFO, SENTENCES, SIMILAR, T } from './data.js';

// ---------- state (localStorage) ----------
const KEY = 'kanjisurasura:v1';
const OLD_KEY = 'kbh:v1';
const COLORS = ['#e8433a', '#2f8fd8', '#f39a1e', '#2aa25a', '#8e4fc6', '#f0742a', '#34495e', '#16a5a5', '#d63384', '#8a5a44'];
const XP_KANJI = 10;
const XP_QUOTA_BONUS = 20;
const XP_CHOICE = 3;
const XP_SENTENCE = 5;
const XP_REVIEW = 10; // for clearing a missed kanji (trace + memory check)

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
  wrong: [], // kanji missed in the memory test, waiting for review
  day: null, // { date, set, done, memo }
});

let state = load();
function load() {
  try {
    const saved = localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY) || '{}';
    return { ...defaults(), ...JSON.parse(saved) };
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
    state.day = { date: todayStr(), set: [], done: [], tested: [], quiz: null };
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

// Empty writing box (memory test), optionally with the faded answer behind the ink.
function blankSVG(data) {
  const paths = data
    ? data.strokes.map((d, i) => `<path d="${d}" fill="${COLORS[i % COLORS.length]}" class="answer-path"/>`).join('')
    : '';
  return `<svg viewBox="-70 -70 1164 1164" class="trace-guide">${GRID}
    <g transform="translate(0,900) scale(1,-1)">${paths}</g></svg>`;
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

function tile(k, { done = false, action = 'practice', cls = '' } = {}) {
  const info = INFO[k];
  const sub = info ? (state.lang === 'jp' ? info.kun : info.en) : '';
  return `<button class="tile ${done ? 'done' : ''} ${cls}" data-action="${action}" data-k="${k}">
    <span class="tile-k">${k}</span><span class="tile-sub">${sub}</span>${done ? '<span class="check">✓</span>' : ''}</button>`;
}

function renderHome() {
  const s = t();
  const day = state.day;
  const levels = LEVELS.map(
    (l) => `<button class="chip ${l.id === state.level ? 'on' : ''}" ${l.locked ? 'disabled' : ''}>
      ${state.lang === 'jp' ? l.jp : l.en}${l.locked ? ` <small>🔒 ${s.locked}</small>` : ''}</button>`,
  ).join('');
  const tiles = day.set.map((k) => tile(k, { done: day.done.includes(k) })).join('');
  const quiz = day.quiz;
  const testDone = !untested().length && quiz && Array.isArray(quiz.kanji) && quiz.phase && quizFinished(quiz);
  app.innerHTML = `${header()}
  <main>
    <section class="card">
      <div class="label">${s.level}</div>
      <div class="chips">${levels}</div>
      ${s.levelNote ? `<p class="level-note">ℹ️ ${s.levelNote}</p>` : ''}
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
          ? `<button class="primary" data-action="memo">${testDone ? s.quizResults : s.goMemo} →</button>`
          : `<p class="hint">${s.tapToStart}</p>`
      }
    </section>
    ${
      state.wrong.length
        ? `<section class="card review-card">
            <div class="row"><div class="label">${s.reviewTitle} <b>${state.wrong.length}</b></div></div>
            <div class="tiles">${state.wrong.map((k) => tile(k, { action: 'review-practice', cls: 'wrong' })).join('')}</div>
          </section>`
        : ''
    }
    <button class="link" data-action="reset">${s.reset}</button>
  </main>`;
}

async function renderPractice(k, mode = 'daily') {
  const s = t();
  const info = INFO[k];
  const daily = mode === 'daily';
  app.innerHTML = `${header()}
  <main class="practice">
    <div class="row"><button class="link" data-action="${daily ? 'home' : 'review'}">${s.back}</button>
      <span class="label" id="count">${daily ? `${state.day.done.length} / ${state.quota}` : `${s.reviewTitle} · ${s.reviewStep1}`}</span></div>
    ${daily ? progressBar(state.day.done.length, state.quota) : ''}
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
      <button class="primary hidden" id="next-btn" data-action="${daily ? 'next' : 'review-test'}" data-k="${k}">${daily ? s.next : s.toReviewTest} →</button>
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
  setupTracing(data, () => (daily ? onKanjiDone(k) : onReviewDone()));
}

// Finger drawing on a canvas laid over the box. onStroke() fires for every deliberate stroke.
function makeInk(canvas, onStroke) {
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const size = canvas.parentElement.clientWidth;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  ctx.scale(dpr, dpr);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(6, size * 0.04);
  ctx.strokeStyle = '#1d1d1f';

  let inks = [];
  let live = null;
  let enabled = true;
  const redraw = () => {
    ctx.clearRect(0, 0, size, size);
    for (const pts of [...inks, ...(live ? [live] : [])]) {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.1, pts[0][1]);
      ctx.stroke();
    }
  };
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  canvas.onpointerdown = (e) => {
    if (!enabled) return;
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
    const counted = len > size * 0.05; // no recognition: any deliberate line counts, tiny taps are ignored
    if (counted) inks.push(live);
    live = null;
    redraw();
    if (counted) onStroke?.();
  };
  canvas.onpointerup = finish;
  canvas.onpointercancel = finish;
  return {
    clear() {
      inks = [];
      live = null;
      redraw();
    },
    count: () => inks.length,
    setEnabled(v) {
      enabled = v;
    },
  };
}

function setupTracing(data, onDone) {
  const s = t();
  const n = data.strokes.length;
  const guide = document.querySelector('#guide');
  const instr = document.querySelector('#instruction');
  let current = 0;

  const update = () => {
    guide.innerHTML = traceSVG(data, current);
    instr.textContent = current < n ? s.trace(current + 1, n) : s.traceDone;
    instr.classList.toggle('good', current >= n);
  };
  const ink = makeInk(document.querySelector('#ink'), () => {
    current++;
    if (navigator.vibrate) navigator.vibrate(15);
    if (current >= n) {
      ink.setEnabled(false);
      onDone();
    }
    update();
  });
  view.retry = () => {
    if (current >= n) return;
    current = 0;
    ink.clear();
    update();
  };
  update();
}

function refreshXP() {
  document.querySelector('.pill.xp').textContent = `⭐ ${state.xp} XP`;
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
  refreshXP();
  document.querySelector('#count').textContent = `${day.done.length} / ${state.quota}`;
  document.querySelector('.practice .bar .fill').style.width =
    `${Math.min(100, (day.done.length / state.quota) * 100)}%`;
  const btn = document.querySelector('#next-btn');
  btn.classList.remove('hidden');
  if (quotaDone()) {
    btn.textContent = `${t().goMemo} →`;
    // move on to the memory test automatically after the celebration
    if (quotaJustDone) setTimeout(() => view.name === 'practice' && view.k === k && go({ name: 'memo' }), 1800);
  }
}

// Review step 1 (tracing) done: unlock step 2, the memory check. The kanji only leaves
// the review list once the memory check is marked correct.
function onReviewDone() {
  document.querySelector('#next-btn').classList.remove('hidden');
}

function floatXP(text) {
  const el = document.createElement('div');
  el.className = 'float-xp';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1400);
}

// ---------- memory test ----------
const kanjiOf = (sentence) => sentence.seg.filter(Array.isArray).map(([k]) => k).join('');

// One question per sentence that uses one of the round's kanji (that kanji is blanked out).
// Kanji without a sentence get a reading/meaning prompt instead, if we have one.
function quizItems(set = ensureQuiz().kanji) {
  const items = [];
  SENTENCES.forEach((sen, i) => {
    const chars = [...kanjiOf(sen)];
    const k = set.find((c) => chars.includes(c));
    if (k) items.push({ i, k });
  });
  set.forEach((k) => {
    if (!items.some((it) => it.k === k) && INFO[k]) items.push({ i: null, k });
  });
  return items;
}

function sentenceHTML(sen, blank, revealed) {
  const jp = state.lang === 'jp';
  return sen.seg
    .map((part) => {
      if (!Array.isArray(part)) return part;
      const [k, r] = part;
      const body = [...k]
        .map((c) => (c === blank ? (revealed ? `<span class="hl">${c}</span>` : '<span class="blank"></span>') : c))
        .join('');
      return jp ? `<ruby>${body}<rt>${r}</rt></ruby>` : body;
    })
    .join('');
}

function promptHTML(item, revealed, mode = 'write') {
  const s = t();
  if (item.i == null) {
    const info = INFO[item.k];
    const reading = state.lang === 'jp' ? info.kun : `${info.romaji} — ${info.en}`;
    return `<div class="jp-line">${revealed ? `<span class="hl">${item.k}</span>` : '<span class="blank"></span>'}</div>
      <div class="romaji">${mode === 'choose' ? s.pickFor(reading) : s.writeFor(reading)}</div>`;
  }
  const sen = SENTENCES[item.i];
  return `<div class="jp-line">${sentenceHTML(sen, item.k, revealed)}</div>
    ${state.lang === 'en' ? `<div class="romaji">${sen.romaji}</div><div class="en">${sen.en}</div>` : ''}`;
}

// Practiced kanji that haven't been through a finished test round today.
const untested = () => state.day.done.filter((k) => !(state.day.tested || []).includes(k));

// A test round covers a fixed list of kanji and has two parts over the same questions:
// 'choose' (pick the kanji from 3-5 options) then 'write' (write it from memory).
// Raising the quota after a round is finished starts a new round with only the new kanji.
const newQuiz = (kanji) => ({ kanji, phase: 'choose', pos: 0, results: [] });
const quizFinished = (quiz) => quiz.phase === 'write' && quiz.pos >= quizItems(quiz.kanji).length;

function ensureQuiz() {
  const day = state.day;
  day.tested ||= [];
  const quiz = day.quiz;
  const valid = quiz && Array.isArray(quiz.kanji) && Array.isArray(quiz.results) && quiz.phase;
  if (!valid || (quizFinished(quiz) && untested().length)) {
    day.quiz = newQuiz(untested());
    // kanji with no sentence or reading can't be tested yet; count them as tested
    if (!quizItems(day.quiz.kanji).length) {
      day.tested = [...new Set([...day.tested, ...day.quiz.kanji])];
      day.quiz.phase = 'write';
    }
    save();
  }
  return day.quiz;
}

// ---------- multiple choice ----------
// Small seeded RNG so the same question always shows the same choices (survives re-renders).
function seeded(str) {
  let h = 1779033703;
  for (const c of str) h = Math.imul(h ^ c.codePointAt(0), 3432918353);
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rnd) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// 3-5 options: the answer, look-alikes first, then other kanji from the level.
function choicesFor(item, salt = '') {
  const rnd = seeded(`${state.day.date}|${item.k}|${item.i}|${salt}`);
  const count = 3 + Math.floor(rnd() * 3);
  const similar = shuffle([...new Set(SIMILAR.filter((g) => g.includes(item.k)).join(''))], rnd);
  const others = shuffle(level().kanji, rnd);
  const distractors = [...new Set([...similar, ...others])].filter((c) => c !== item.k).slice(0, count - 1);
  return shuffle([item.k, ...distractors], rnd);
}

function renderChoiceScreen({ item, title, hint, counter, barDone, barTotal, back, chosen, salt }) {
  const s = t();
  const answered = chosen != null;
  const right = chosen === item.k;
  const buttons = choicesFor(item, salt)
    .map((c) => {
      const cls = !answered ? '' : c === item.k ? 'right' : c === chosen ? 'picked-wrong' : 'dim';
      return `<button class="choice ${cls}" data-action="choose" data-c="${c}" ${answered ? 'disabled' : ''}>${c}</button>`;
    })
    .join('');
  app.innerHTML = `${header()}
  <main>
    <div class="row"><button class="link" data-action="${back}">${s.back}</button>
      <span class="label">${counter}</span></div>
    ${progressBar(barDone, barTotal, 'memo-bar')}
    <h2>${title}</h2>
    <p class="hint left">${hint}</p>
    <article class="card sentence">${promptHTML(item, answered, 'choose')}</article>
    <div class="choices">${buttons}</div>
    ${
      answered
        ? `<p class="instruction ${right ? 'good' : 'bad'}">${right ? s.choiceRight : s.choiceWrong(item.k)}</p>
           <button class="primary" data-action="choose-next">${s.next} →</button>`
        : ''
    }
  </main>`;
}

// ---------- handwriting ----------
// Shared write-from-memory screen: prompt, blank writing box, Check answer, then self-grade.
function renderTestScreen({ item, title, hint, counter, barDone, barTotal, back, checked, onChecked }) {
  const s = t();
  app.innerHTML = `${header()}
  <main>
    <div class="row"><button class="link" data-action="${back}">${s.back}</button>
      <span class="label">${counter}</span></div>
    ${progressBar(barDone, barTotal, 'memo-bar')}
    <h2>${title}</h2>
    <p class="hint left">${hint}</p>
    <article class="card sentence">${promptHTML(item, checked)}</article>
    <div class="trace-box" id="trace-box">
      <div id="guide">${blankSVG(null)}</div>
      <canvas id="ink"></canvas>
    </div>
    <div class="row center" id="quiz-buttons">
      <button class="secondary" data-action="clear">↺ ${s.clear}</button>
      <button class="primary" data-action="check" id="check-btn" disabled>${s.check}</button>
    </div>
    <div class="row center hidden" id="grade-buttons">
      <button class="grade ok" data-action="grade" data-ok="1">${s.correct}</button>
      <button class="grade ng" data-action="grade" data-ok="0">${s.wrong}</button>
    </div>
  </main>`;

  const checkBtn = document.querySelector('#check-btn');
  const ink = makeInk(document.querySelector('#ink'), () => (checkBtn.disabled = false));
  view.clear = () => {
    ink.clear();
    checkBtn.disabled = true;
  };
  view.check = async () => {
    onChecked();
    ink.setEnabled(false);
    document.querySelector('.sentence').innerHTML = promptHTML(item, true);
    document.querySelector('#quiz-buttons').classList.add('hidden');
    document.querySelector('#grade-buttons').classList.remove('hidden');
    try {
      const data = await loadStrokes(item.k);
      document.querySelector('#guide').innerHTML = blankSVG(data); // answer appears faded behind your writing
    } catch {
      /* answer text is still shown in the sentence */
    }
  };
  if (checked) view.check(); // re-render (e.g. language switch) after checking keeps the answer visible
}

// ---------- daily memory test ----------
function renderMemo() {
  const s = t();
  const quiz = ensureQuiz();
  const items = quizItems();
  if (quizFinished(quiz)) return renderResults(items);
  const n = items.length;
  const choosing = quiz.phase === 'choose';
  const common = {
    item: items[quiz.pos],
    title: s.quizTitle,
    counter: `${choosing ? s.partChoose : s.partWrite} · ${quiz.pos + 1} / ${n}`,
    barDone: (choosing ? 0 : n) + quiz.pos,
    barTotal: n * 2,
    back: 'home',
  };
  if (choosing) {
    const prev = quiz.results.find((r) => r.part === 'choose' && r.n === quiz.pos);
    renderChoiceScreen({ ...common, hint: s.chooseHint, chosen: prev ? prev.chosen : null });
  } else {
    renderTestScreen({
      ...common,
      hint: s.quizHint,
      checked: view.checked === quiz.pos,
      onChecked: () => (view.checked = quiz.pos),
    });
  }
}

function markWrong(k) {
  if (!state.wrong.includes(k)) state.wrong.push(k);
}

function chooseAnswer(c) {
  if (view.name === 'review-test') {
    view.chosen = c;
    view.chooseOk = c === view.item.k;
    return render();
  }
  const quiz = ensureQuiz();
  const item = quizItems()[quiz.pos];
  if (!item || quiz.phase !== 'choose' || quiz.results.some((r) => r.part === 'choose' && r.n === quiz.pos)) return;
  const ok = c === item.k;
  quiz.results.push({ part: 'choose', n: quiz.pos, k: item.k, i: item.i, chosen: c, ok });
  if (ok) {
    state.xp += XP_CHOICE;
    floatXP(`+${XP_CHOICE} XP`);
  } else {
    markWrong(item.k);
    if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
  }
  save();
  render();
}

function chooseNext() {
  if (view.name === 'review-test') {
    view.step = 'write';
    return render();
  }
  const quiz = ensureQuiz();
  quiz.pos++;
  if (quiz.pos >= quizItems().length) {
    quiz.phase = 'write';
    quiz.pos = 0;
    floatXP(t().partTwoStart);
  }
  save();
  render();
}

function gradeAnswer(ok) {
  const quiz = ensureQuiz();
  const items = quizItems();
  const item = items[quiz.pos];
  if (!item || quiz.phase !== 'write') return;
  quiz.results.push({ part: 'write', n: quiz.pos, k: item.k, i: item.i, ok });
  if (ok) {
    state.xp += XP_SENTENCE;
    floatXP(`+${XP_SENTENCE} XP`);
  } else {
    markWrong(item.k);
  }
  quiz.pos++;
  view.checked = null;
  const finished = quiz.pos >= items.length;
  if (finished) state.day.tested = [...new Set([...state.day.tested, ...quiz.kanji])];
  save();
  if (finished) {
    const allOk = quiz.results.every((r) => r.ok);
    confetti({ particleCount: allOk ? 180 : 80, spread: 100, origin: { y: 0.5 } });
  }
  render();
}

function renderResults(items) {
  const s = t();
  const quiz = ensureQuiz();
  const part = (name, label) => {
    const rs = quiz.results.filter((r) => r.part === name);
    const ok = rs.filter((r) => r.ok).length;
    return `<section class="card result-part">
      <div class="row"><div class="label">${label}</div><b>${s.score(ok, items.length)}</b></div>
      <div class="results">${rs
        .map((r) => `<span class="result ${r.ok ? 'ok' : 'ng'}">${r.k} ${r.ok ? '○' : '×'}</span>`)
        .join('')}</div></section>`;
  };
  const okCount = quiz.results.filter((r) => r.ok).length;
  const missed = quiz.results.some((r) => !r.ok);
  app.innerHTML = `${header()}
  <main>
    <div class="row"><button class="link" data-action="home">${s.back}</button>
      <span class="label">${items.length} / ${items.length}</span></div>
    ${progressBar(1, 1, 'memo-bar')}
    <h2>${s.resultTitle}</h2>
    <div class="card banner">
      <div class="score">${s.score(okCount, items.length * 2)}</div>
      <div>${missed ? s.missedSub : s.allDoneSub}</div>
    </div>
    ${part('choose', s.partChoose)}
    ${part('write', s.partWrite)}
    ${
      state.wrong.length
        ? `<button class="primary" data-action="review">${s.toReview} (${state.wrong.length}) →</button>`
        : `<div class="card banner"><b>${s.allDone}</b></div>`
    }
    <button class="link" data-action="retake">${s.retake}</button>
  </main>`;
}

// ---------- review memory check (② choose → ③ write) ----------
function renderReviewTest() {
  const s = t();
  const items = quizItems([view.k]);
  if (!items.length) return go({ name: 'review' });
  if (view.itemIdx == null) view.itemIdx = Math.floor(Math.random() * items.length);
  view.item = items[view.itemIdx % items.length];
  view.step ||= 'choose';
  const common = { item: view.item, title: s.reviewTestTitle, back: 'review', barTotal: 3 };
  if (view.step === 'choose') {
    renderChoiceScreen({
      ...common,
      hint: s.chooseHint,
      counter: `${s.reviewTitle} · ${s.reviewStep2}`,
      barDone: 1,
      chosen: view.chosen ?? null,
      salt: `review${view.itemIdx}`,
    });
  } else {
    renderTestScreen({
      ...common,
      hint: s.quizHint,
      counter: `${s.reviewTitle} · ${s.reviewStep3}`,
      barDone: 2,
      checked: view.checked === true,
      onChecked: () => (view.checked = true),
    });
  }
}

function gradeReview(ok) {
  const k = view.k;
  if (ok && view.chooseOk) {
    state.wrong = state.wrong.filter((x) => x !== k);
    state.xp += XP_REVIEW;
    floatXP(`+${XP_REVIEW} XP`);
    confetti({ particleCount: 60, spread: 60, origin: { y: 0.6 } });
  } else {
    // still not remembered: keep it, move it to the back of the list
    state.wrong = [...state.wrong.filter((x) => x !== k), k];
    floatXP(t().reviewKeepTrying);
  }
  save();
  go({ name: 'review' });
}

// ---------- review stage ----------
function renderReview() {
  const s = t();
  app.innerHTML = `${header()}
  <main>
    <div class="row"><button class="link" data-action="home">${s.back}</button>
      <span class="label">${state.wrong.length}</span></div>
    <h2>${s.reviewTitle}</h2>
    ${
      state.wrong.length
        ? `<p class="hint left">${s.reviewHint}</p>
           <section class="card"><div class="tiles">${state.wrong
             .map((k) => tile(k, { action: 'review-practice', cls: 'wrong' }))
             .join('')}</div></section>`
        : `<div class="card banner"><b>${s.reviewEmpty}</b><div>${s.allDoneSub}</div></div>
           <button class="primary" data-action="home">${s.backHome}</button>`
    }
  </main>`;
}

function render() {
  ensureDay();
  if (view.name === 'practice') renderPractice(view.k, view.mode);
  else if (view.name === 'memo') renderMemo();
  else if (view.name === 'review') renderReview();
  else if (view.name === 'review-test') renderReviewTest();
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
  if (!el || el.disabled) return;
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
  } else if (a === 'practice') go({ name: 'practice', k: el.dataset.k, mode: 'daily' });
  else if (a === 'review-practice') go({ name: 'practice', k: el.dataset.k, mode: 'review' });
  else if (a === 'home') go({ name: 'home' });
  else if (a === 'memo') go({ name: 'memo' });
  else if (a === 'review') go({ name: 'review' });
  else if (a === 'retry') view.retry?.();
  else if (a === 'clear') view.clear?.();
  else if (a === 'check') view.check?.();
  else if (a === 'choose') chooseAnswer(el.dataset.c);
  else if (a === 'choose-next') chooseNext();
  else if (a === 'grade') (view.name === 'review-test' ? gradeReview : gradeAnswer)(el.dataset.ok === '1');
  else if (a === 'review-test') go({ name: 'review-test', k: el.dataset.k });
  else if (a === 'retake') {
    state.day.quiz = newQuiz(ensureQuiz().kanji);
    save();
    go({ name: 'memo' });
  } else if (a === 'next') {
    if (quotaDone()) return go({ name: 'memo' });
    const k = state.day.set.find((x) => !state.day.done.includes(x));
    go(k ? { name: 'practice', k, mode: 'daily' } : { name: 'home' });
  } else if (a === 'reset') {
    const s = t();
    confirmDialog({
      title: s.resetTitle,
      body: s.resetBody,
      ok: s.resetOk,
      cancel: s.cancel,
      onOk: () => {
        // forget today's progress so the same kanji come back
        state.mastered = state.mastered.filter((k) => !state.day.done.includes(k));
        state.day = null;
        save();
        go({ name: 'home' });
      },
    });
  }
});

// Small confirmation modal. Cancel, tapping the backdrop or Esc closes it without doing anything.
function confirmDialog({ title, body, ok, cancel, onOk }) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="modal-title">
      <h3 id="modal-title">${title}</h3>
      <p>${body}</p>
      <div class="row">
        <button class="secondary" data-m="cancel">${cancel}</button>
        <button class="primary danger" data-m="ok">${ok}</button>
      </div>
    </div>`;
  const close = () => {
    wrap.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => e.key === 'Escape' && close();
  wrap.addEventListener('click', (e) => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (m === 'ok') {
      close();
      onOk();
    } else if (m === 'cancel' || e.target === wrap) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(wrap);
  wrap.querySelector('[data-m="cancel"]').focus();
}

document.documentElement.lang = state.lang === 'jp' ? 'ja' : 'en';
render();
