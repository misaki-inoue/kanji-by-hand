# Kanji-by-hand practice app: Mockup Options (30 minutes)

**Build assumption used for every time estimate: built with an AI coding assistant** (the assistant writes the code, you prompt, review, run and debug). By hand, the brief's scope (stroke guide + tracing canvas, gamification, quota/progress, memorization stage with furigana/romaji/EN, JP/EN toggle, level selector) is roughly a 2-3 hour job for any of these options, so none of them fits 30 minutes by hand. Even with AI help all three are tight, and each has already been trimmed below to fit.

**Stroke data facts checked in review (apply to Options 1 and 2):**
- `hanzi-writer` (3.7.3) exists. Its default loader fetches **Chinese** data from the jsDelivr CDN at runtime. You must pass your own `charDataLoader`, or it breaks the local-only rule and shows Chinese stroke order.
- `hanzi-writer-data-jp` exists, but **the latest version (0.0.2) contains no character files**. Version **0.0.1** has about 2,940 characters, including all 80 grade-1 (10級) kanji. Install it pinned: `hanzi-writer-data-jp@0.0.1`.
- `hanzi-writer-data` (Chinese, 2.0.1) is **not** a safe fallback. Its stroke order differs from Japanese for 10級 kanji such as 右 王 玉 耳 出 生 青 男 町 田, and it has no Japanese-only forms like 気. The fallback has been removed from both options.
- KanjiVG (Option 3) uses Japanese stroke order. The raw GitHub URL pattern `kanji/0XXXX.svg` is correct (viewBox 109x109, one `<path d>` per stroke). It is downloaded once during setup, not at runtime.
- `canvas-confetti` (1.9.4) and `express` (4.22.x on the `latest-4` tag) exist.

## At a glance

| Option | What it shows | Backend | Realistic time | Fit | Best if… |
|---|---|---|---|---|---|
| 1. Tezuka Tap (Vite + JP stroke data) | Numbered, colored stroke diagram, trace box revealing one stroke at a time, XP, quota bar, confetti, memo stage, JP/EN, quota stepper | None (localStorage) | ~24 min + 6 spare (after cuts) | ⚠️ tight | You want the most polished stroke guide for the least custom code |
| 2. Kakikata Express (Express + JSON files) | Same flow, but progress is saved by a local server and shared across devices on your Wi-Fi | Local Express + JSON files | ~26 min + 4 spare (after cuts) | ⚠️ tight (most likely to overrun) | You want to show real save-and-reload from a server, or plan to grow it into a full stack app |
| 3. One-File Kanji (single HTML + KanjiVG) | Own SVG stroke animation from KanjiVG paths, trace canvas, XP, quota bar, memo stage, JP/EN | None (localStorage) | ~25 min + 5 spare (after cuts) | ⚠️ tight | You want no npm or build step and the canonical Japanese stroke data |

## Recommendation

Choose **Option 1**. The pinned `hanzi-writer-data-jp@0.0.1` gives correct Japanese stroke paths and stroke start points for all 80 10級 kanji, which is enough to draw the numbered, colored diagram and the one-stroke-at-a-time trace box without a drawing library. localStorage is all the brief needs, so most of the 30 minutes goes to the must-show flow. Choose Option 3 if you want zero dependencies and are happy to debug a little SVG and canvas scaling. Choose Option 2 only if saving progress on a server, or opening the same progress from two devices, really matters for the demo.

---

## Option 1: Tezuka Tap (Vite vanilla JS + JP stroke data), revised after your feedback

**Pitch:** A phone-first Vite single-page app with 5 hard-coded 10級 kanji. Each one gets a static stroke-order diagram with colored, numbered strokes, then a trace box that reveals **one stroke at a time**. It also has XP, a quota bar with confetti and a sentence memorization stage. There is no server and no stroke animation.

**Demo script**
1. On a phone-width screen you see the 10級 chip, the XP header and 5 tiles (一 二 三 山 人). The bar shows "0 / 3 today".
2. Tap 山. The top half shows the **stroke diagram**: every stroke drawn in its own color, with its number at the start point (like the 語 example). The kanji sits on a dashed cross grid.
3. Below it is the **trace box**. It shows only **stroke 1** as a faint colored guide, with a start dot and a number. You trace it with a finger. When you lift your finger, that stroke turns solid and **stroke 2** appears. This repeats until the last stroke. There is no recognition: any stroke longer than a few pixels counts and moves you on. An "Undo/Retry" button clears the canvas.
4. After the last stroke you get +10 XP, the bar fills and the tile is ticked. At 3/3 confetti plays and the app slides to the memorization stage.
5. Sentences show `<ruby>` furigana in JP. Toggle to EN: the instructions are in English and each sentence shows romaji + English.
6. Change the quota stepper from 3 to 5 and the bar updates. Reload the page and XP, quota and language are still there.

**Stack:** Vite (vanilla template), plain JS/CSS/SVG, `hanzi-writer-data-jp@0.0.1` (**stroke data only**: the `hanzi-writer` library isn't needed because nothing is animated), `canvas-confetti`. localStorage key `kbh:v1`. Nothing needs native compilation.

**Setup and run**
```bash
cd /Users/hiyumi2001/Projects/kanji-by-hand
npm create vite@latest kanji-app -- --template vanilla   # answer "No" if asked to install/start now
cd kanji-app
npm install
npm install hanzi-writer-data-jp@0.0.1 canvas-confetti
ls node_modules/hanzi-writer-data-jp/山.json             # must exist (0.0.2 would be empty)
npm run dev -- --host
```
Open http://localhost:5173 in desktop mobile emulation, or open the "Network" URL Vite prints on a phone on the same Wi-Fi (allow the macOS firewall prompt if one appears).

**Rendering the strokes (the core of the build)**
Each JSON file has `strokes` (an SVG path per stroke, outline shape) and `medians` (a list of points per stroke, along its centre line). Both are in a 1024-unit box with **y flipped**.
```js
import d山 from 'hanzi-writer-data-jp/山.json'; // ...one import per kanji
const COLORS = ['#e6194b','#3cb4e6','#f58231','#2ca02c','#911eb4','#ff7f0e','#333','#17becf','#d62728','#8c564b'];
// <svg viewBox="0 0 1024 1024"><g transform="translate(0,900) scale(1,-1)"> ...paths... </g> + number labels
// Diagram: every stroke path filled with COLORS[i % n]; label i+1 placed near medians[i][0]
//   (convert y: 900 - y, nudge the label ~40 units away from the start so it doesn't cover the stroke).
// Trace box: the same SVG under a same-size <canvas>. Paths 0..k-1 solid, path k at ~25% opacity
//   with a start dot at medians[k][0], paths after k hidden. On pointerup with path length > ~20px: k++.
```

**Time plan (corrected)**
| Slot | Task | Min |
|---|---|---|
| 0-4 | Setup commands, pin and check the JP data, dev server up | 4 |
| 4-7 | `data.js`: 5 kanji, 5 sentences (ruby HTML, romaji, EN); i18n strings; localStorage state. Proofread the AI's Japanese and romaji | 3 |
| 7-12 | Numbered, colored stroke diagram (SVG from `strokes` + `medians`, y-flip, label placement, cross grid) | 5 |
| 12-17 | Trace box: SVG guide + `<canvas>` overlay (DPR scaling, `touch-action: none`), reveal one stroke per pointerup, Undo | 5 |
| 17-20 | XP, quota bar, confetti, switch to the memo stage when the quota is reached | 3 |
| 20-22 | Memo stage (ruby / romaji + EN), JP/EN toggle, quota stepper | 2 |
| 22-24 | Mobile check in emulation and on the phone | 2 |
| 24-30 | **Spare** for debugging (most likely needed for label positions and lining up the canvas) | 6 |

**What's faked:** only 5 kanji and 5 sentences, all hand-written. The level selector is a static 10級 chip. Tracing isn't checked: any stroke moves you on. No login. No translation API.

**Cut list (drop in this order)**
1. *(already cut)* Streak counter and working level selector (keep a static 10級 chip).
2. Confetti: replace it with a CSS pulse.
3. Label nudging: put numbers exactly at `medians[i][0]` with a white text outline (`paint-order: stroke`).
4. Separate diagram: show the numbers inside the trace box itself (all strokes faint and numbered, current stroke highlighted) and drop the top diagram.
5. Quota stepper: hard-code 3.
6. Go down to 3 kanji and 3 sentences.

**Changes made in review**
- Pinned `hanzi-writer-data-jp@0.0.1`, because 0.0.2 on npm has no character files. The data is imported locally, so nothing is fetched at runtime.
- Removed the `hanzi-writer-data` (Chinese) fallback, since its stroke order is wrong for several 10級 kanji.
- Cut to 5 kanji and 5 sentences.
- **After your feedback:** removed the `hanzi-writer` library and the stroke-order animation, and replaced them with a static numbered, colored diagram and a trace box that reveals one stroke at a time (no recognition).

---

## Option 2: Kakikata Express (thin local full stack)

**Pitch:** A tiny Express server serves the page and stores your progress in a local JSON file, so XP and quota survive a reload and show up on your phone too.

**Demo script**
1. Open http://localhost:3000 (or the Mac's LAN IP on a phone). You see the 10級 chip, 5 tiles (一 二 三 人 大), a quota bar (0/3) and XP.
2. Tap 一. The stroke guide animates, then you trace on the canvas and tap Done. The page calls `PUT /api/progress`, the bar fills and a "+10 XP" toast shows.
3. Reload the page, or open it on the phone: the progress is still there because the server saved it.
4. Change the quota stepper to 2 and finish the kanji. The app moves to the memo stage.
5. Toggle JP/EN: JP shows furigana and Japanese instructions; EN shows romaji + English.

**Stack:** Node + `express@4`, `data/kanji.json` (read-only content) and `data/progress.json` (written with `fs.writeFileSync`). A single `public/index.html` with vanilla JS and no build step. `hanzi-writer` and `hanzi-writer-data-jp@0.0.1` are served from `node_modules` with `express.static`.

**Setup and run**
```bash
mkdir -p ~/Projects/kanji-by-hand/app && cd ~/Projects/kanji-by-hand/app
npm init -y
npm i express@4 hanzi-writer hanzi-writer-data-jp@0.0.1
mkdir -p data public
ls node_modules/hanzi-writer-data-jp/山.json   # must exist
node server.js                                  # listen on 0.0.0.0:3000
```
In `server.js`: `app.use('/vendor', express.static('node_modules/hanzi-writer/dist'))` and `app.use('/strokes', express.static('node_modules/hanzi-writer-data-jp'))`. In the page: `<script src="/vendor/hanzi-writer.min.js">` and `charDataLoader: (c, ok, err) => fetch('/strokes/' + c + '.json').then(r => r.json()).then(ok, err)`.

**Time plan (corrected)**
| Slot | Task | Min |
|---|---|---|
| 0-3 | npm init, install, check the JP data | 3 |
| 3-5 | `kanji.json` (5 kanji, 1 sentence each) and seed `progress.json` | 2 |
| 5-8 | `server.js`: static routes plus 3 API routes (`GET /api/data`, `GET /api/progress`, `PUT /api/progress` that saves the whole state object) | 3 |
| 8-11 | `index.html` and CSS: mobile layout, tiles, bar, JP/EN strings | 3 |
| 11-18 | Stroke guide (script tag + `charDataLoader`), overlay canvas, Done button | 7 |
| 18-21 | Wire fetch calls: load state, save on Done and on quota/language change; XP toast | 3 |
| 21-24 | Memo stage (ruby / romaji + EN), toggle | 3 |
| 24-26 | Phone check over Wi-Fi | 2 |
| 26-30 | **Spare** for debugging | 4 |

**What's faked:** one hard-coded local user, 5 kanji and 5 sentences hand-written, a static level chip, "Done" is a tap. XP and quota logic run in the browser; the server only stores the state object.

**Cut list (drop in this order)**
1. *(already cut)* Confetti: a "+10 XP" toast instead.
2. *(already cut)* Streak and server-side day rollover.
3. *(already cut)* Working level selector and separate `/api/levels`, `/api/sentences`, `/api/settings` routes.
4. If the overlay canvas fights you: use hanzi-writer's `writer.quiz({ onComplete })` instead.
5. Quota stepper: hard-code 3.
6. Last resort: drop the API and save to localStorage (this turns it into Option 1 without Vite).

**Changes made in review**
- Pinned `hanzi-writer-data-jp@0.0.1` (0.0.2 is empty), made the local `charDataLoader` explicit, and removed the Chinese-data fallback (wrong stroke order for 右 出 生 田 and others).
- Cut 6 routes down to 3, with the client computing XP and the server just saving state. The original 4-minute server slot with streak/day-rollover logic and the 4-minute stroke/canvas slot were underestimated.
- Moved confetti, streak and the working level selector to the cut list, and cut to 5 kanji with 1 sentence each.
- Even after cuts this has the least spare time (4 min), so it is the most likely to overrun.

---

## Option 3: One-File Kanji (single HTML + KanjiVG)

**Pitch:** The whole app is one `index.html` plus a generated `strokes.js`, with KanjiVG stroke paths (Japanese stroke order). No npm, no build step, no backend.

**Demo script**
1. On a phone-width home screen you see the 10級 chip, 6 tiles (一 二 三 日 山 人), a quota stepper (default 3), a bar "0/3" and XP.
2. Tap 山. "Show order" draws each stroke in turn (SVG `stroke-dashoffset`), and a grey outline stays under the canvas.
3. Trace and tap Done. Confetti plays, you get +10 XP and the bar moves to 1/3.
4. At 3/3 a "Quota complete!" message shows and the memo stage opens with the day's kanji highlighted in each sentence.
5. Toggle JP/EN (ruby furigana vs. romaji + English, and the UI labels change). Change the quota and reload the page: the state persists.

**Stack:** vanilla HTML/CSS/JS with inline SVG and `<canvas>`, localStorage. Python 3 (3.8 is on this Mac) is used once to extract the paths. Stroke data: KanjiVG SVGs (CC BY-SA 3.0), downloaded once.

**Setup and run**
```bash
mkdir -p ~/Projects/kanji-by-hand/mockup/oneFile ~/Projects/kanji-by-hand/mockup/tools /tmp/kvg
cd /tmp/kvg
for c in 4e00 4e8c 4e09 65e5 5c71 4eba; do   # 一 二 三 日 山 人
  curl -sfLO "https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/0$c.svg"
done
ls /tmp/kvg   # expect 6 files
# write tools/extract.py exactly as in option-3.md, then:
python3 -I ~/Projects/kanji-by-hand/mockup/tools/extract.py /tmp/kvg > ~/Projects/kanji-by-hand/mockup/oneFile/strokes.js
cd ~/Projects/kanji-by-hand/mockup/oneFile && python3 -m http.server 8000
```
Load the data with `<script src="strokes.js"></script>` (this also works when you double-click the file). Open http://localhost:8000/ or `http://<mac-lan-ip>:8000/` on a phone.

**Time plan (corrected)**
| Slot | Task | Min |
|---|---|---|
| 0-4 | Folders, curl 6 SVGs, extract to `strokes.js`, check that 山 has 3 paths | 4 |
| 4-8 | HTML/CSS skeleton: mobile layout, tiles, chip, stepper, bar, JP/EN strings | 4 |
| 8-16 | Practice screen: SVG `viewBox="0 0 109 109"` outline, stroke animation (`pathLength="1"` + dashoffset, one stroke after another), canvas sized to the SVG with DPR scaling, pointer events, Done | 8 |
| 16-19 | XP, quota counter, hand-written confetti, localStorage | 3 |
| 19-22 | Memo stage (6 sentences: ruby / romaji + EN), toggle wiring | 3 |
| 22-25 | Emulation and phone check, fix scaling | 3 |
| 25-30 | **Spare** for debugging | 5 |

**What's faked:** only 6 kanji have stroke data, the 6 sentences are hand-written, the level selector is a static chip, "Done" is trusted, and there's no server.

**Cut list (drop in this order)**
1. *(already cut)* Numbered stroke badges.
2. *(already cut)* Streak counter and working level selector.
3. Confetti: a "Great!" flash instead.
4. Stroke-order animation: keep the static outline with the canvas.
5. Go down to 4 kanji (一 二 三 日) and 4 sentences.
6. Skip saving quota and language to localStorage.

**Changes made in review**
- Generate `strokes.js` and load it with a `<script>` tag instead of pasting `strokes.js.txt` into the HTML by hand (saves time and avoids paste errors).
- Moved the number badges, streak and working level selector to "already cut".
- The practice screen is now 8 minutes instead of 7, and setup 4 instead of 3, because you write the stroke animation and the 109-unit to canvas scaling yourself.
- Confirmed that the KanjiVG URL pattern and the path regex work (山 gives 3 paths), and that the data is Japanese stroke order. The one-time curl at setup is fine: there are no runtime fetches.
