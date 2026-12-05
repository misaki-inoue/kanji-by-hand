# Option 3: "One-File Kanji" (Shortcut)

**Pitch:** The whole app is one `index.html` with inline CSS/JS and 6 kanji of KanjiVG stroke paths pasted in as a JS object. There is no build step, no npm and no backend.

## What the viewer will see (demo script)
1. Phone-width home screen. It shows the level chip "10級", a level selector (only 10級 is filled in, the others are greyed out), a grid of 6 kanji tiles (一 二 三 日 山 人), a daily-quota stepper (1-6, default 3), a progress bar "0/3", and a streak and XP counter.
2. Tap 山. The stroke guide screen opens. Tapping "Show order" animates the strokes one by one with numbered badges (SVG `stroke-dashoffset`). A faint grey outline stays visible under the canvas.
3. Trace with a finger or mouse on the `<canvas>` over the outline, using pointer events. Tap "Done". Confetti (canvas particles), +10 XP, the progress bar advances to 1/3, and the tile gets a check mark.
4. Finish 3 kanji. The bar fills and a "Quota complete!" celebration shows. The app switches to the memorization stage: sample sentences using the day's kanji, with the kanji highlighted.
5. Tap the JP/EN toggle. EN mode shows romaji and an English translation. JP mode shows `<ruby>` furigana, and the UI labels switch to Japanese.
6. Change the quota stepper. The bar and the stage update live. Reload the page and the state is still there (localStorage).

## Stack & backend
- A single `index.html` with vanilla JS, inline CSS and inline SVG. Optional fonts: system fonts only.
- Stroke data: KanjiVG SVG files (CC BY-SA 3.0) downloaded once with curl. A short Python script extracts each `<path d>` and the stroke start points for the number badges, and pastes them into a `const STROKES = {...}` block.
- Backend: none. Progress, quota, language and streak go in `localStorage`.
- Static serving: `python3 -m http.server` (Python 3 is already on macOS), or just open the file.

## Setup commands
```bash
mkdir -p ~/Projects/kanji-by-hand/mockup/oneFile && cd ~/Projects/kanji-by-hand/mockup/oneFile
mkdir -p /tmp/kvg && cd /tmp/kvg
# 一 二 三 日 山 人 (one-time data download, bundled into the HTML afterwards)
for c in 4e00 4e8c 4e09 65e5 5c71 4eba; do
  curl -sfLO "https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/0$c.svg"
done
ls /tmp/kvg
# extract path data into a JS snippet (script kept outside the data dir, run with -I)
mkdir -p ~/Projects/kanji-by-hand/mockup/tools
cat > ~/Projects/kanji-by-hand/mockup/tools/extract.py <<'PY'
import re, sys, json, pathlib
out = {}
for f in sorted(pathlib.Path(sys.argv[1]).glob("*.svg")):
    ch = chr(int(f.stem.lstrip("0") or "0", 16))
    out[ch] = re.findall(r'<path[^>]*\sd="([^"]+)"', f.read_text())
print("const STROKES = " + json.dumps(out, ensure_ascii=False) + ";")
PY
python3 -I ~/Projects/kanji-by-hand/mockup/tools/extract.py /tmp/kvg > ~/Projects/kanji-by-hand/mockup/oneFile/strokes.js.txt
```
(If curl is blocked, fallback is a hand-written simple stroke set for 一 二 三 and 日 as line paths. This is a cut-list item.)

## Time plan (limit 30 min, planned 24 min, 6 min spare)
| Slot | Task | Minutes |
|---|---|---|
| 0:00 | Create folder, curl 6 KanjiVG SVGs, run extract script, check output | 3 |
| 0:03 | HTML/CSS skeleton: mobile layout, tile grid, level chip, quota stepper, progress bar, JP/EN strings object | 5 |
| 0:08 | Practice screen: inline SVG outline, stroke-order animation with number badges, canvas tracing with pointer events, Done button | 7 |
| 0:15 | Gamification and state: XP, streak, confetti, quota counter, localStorage save/load | 4 |
| 0:19 | Memorization stage: 6 hard-coded sentences with ruby, romaji and English, JP/EN toggle wiring | 4 |
| 0:23 | Phone check in devtools mobile emulation and quick demo run-through | 1 |
| **Total planned** | | **24** |
| 0:24-0:30 | Spare for debugging (20%) | 6 |

## What's faked
- Stroke guide uses real KanjiVG data for only 6 kanji. The other 74 grade-1 kanji tiles are not shown.
- Level selector lists the other 漢検 levels but only 10級 works (the others show "coming soon").
- "Done" is trusted. There is no check that the drawing matches.
- Sentences, furigana, romaji and English translations are hand-written and hard-coded (about 6 sentences). There is no translation API.
- Streak is just a date string in localStorage. There is no login and no server.
- Confetti is plain canvas particles. There is no sound.

## How to run locally
```bash
cd ~/Projects/kanji-by-hand/mockup/oneFile && python3 -m http.server 8000
```
Open http://localhost:8000/index.html (or double-click `index.html`). For a phone on the same Wi-Fi, use `http://<mac-lan-ip>:8000/`. Use devtools mobile emulation otherwise.

## Cut list (drop in this order)
1. Number badges on strokes (keep the animation only).
2. Streak counter and level selector UI (keep XP only).
3. Confetti (replace with a simple "Great!" flash).
4. Stroke-order animation (keep the static outline with the canvas).
5. Reduce to 4 kanji (一 二 三 日) and 4 sentences.
6. Skip localStorage persistence of quota and language.

## Biggest risk
Getting KanjiVG paths to render correctly. The extraction regex may miss paths, and the 109x109 viewBox, canvas coordinate scaling and DPR must line up. The animation also needs `pathLength` normalization. If the download or extraction takes more than 3 minutes, switch to the hand-drawn line-path fallback for 一 二 三 日 山 人, which takes about 5 minutes to write but is rougher.
