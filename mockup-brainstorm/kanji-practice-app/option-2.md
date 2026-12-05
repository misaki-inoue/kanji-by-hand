# Option 2: Thin full stack

## Name & pitch
**Kakikata Express** - a tiny Express server holds the kanji, sentences and your progress in local JSON files, and serves the phone-first UI, so quota, XP and streak really save server-side and survive a refresh or a different device on the same Wi-Fi.

## What the viewer will see (demo script)
1. Open http://localhost:3000 on a phone (or desktop mobile emulation). Home shows the 10級 level chip, 8 kanji tiles, a daily-quota progress bar (0/5), XP and a streak flame.
2. Tap 一. The stroke guide animates (hanzi-writer), then a faint traceable outline appears. Trace with a finger on the canvas and tap "Done".
3. Done calls `POST /api/progress`. The bar fills, XP pops up, and confetti fires. Reload the page and the progress is still there, because the server saved it.
4. Change the daily quota from 5 to 3 with the stepper. The bar updates and persists. Finish the remaining kanji.
5. The quota is hit, so the app moves to the memorization stage. It lists sample sentences containing today's kanji.
6. Flip the JP/EN toggle. JP mode shows furigana (ruby) and Japanese instructions. EN mode shows romaji plus an English translation.

## Stack & backend
- Node + Express 4 (no native compile, so it works on macOS 12 with old Xcode).
- Storage: `data/kanji.json` (kanji by 漢検 level, readings, sentences with ruby/romaji/English) and `data/progress.json` (xp, streak, lastDay, doneToday[], quota, lang). Written with `fs.writeFileSync`. SQLite is skipped on purpose, since better-sqlite3 needs compiling.
- Routes:
  - `GET /api/levels`
  - `GET /api/kanji?level=10`
  - `GET /api/sentences?kanji=...`
  - `GET /api/progress`
  - `POST /api/progress` (mark kanji done, add XP, update streak)
  - `PUT /api/settings` (quota, lang)
- Front end: a single `public/index.html` with vanilla JS and CSS, no build step.
- Stroke guide: `hanzi-writer` (npm) with `hanzi-writer-data-jp` for Japanese stroke orders. Fallback is `hanzi-writer-data` (Chinese), which matches for most grade-1 kanji. The files are served locally from `node_modules` through `express.static`, with no CDN.
- Canvas: plain `<canvas>` with pointer events for finger tracing, laid over the hanzi-writer outline.
- Confetti: ~15 lines of hand-written canvas code, no library.

## Setup commands
```
mkdir -p ~/Projects/kanji-by-hand/app && cd ~/Projects/kanji-by-hand/app
npm init -y
npm i express@4 hanzi-writer hanzi-writer-data-jp
mkdir -p data public
ls node_modules/hanzi-writer-data-jp | head -3   # sanity check: stroke data exists
# fallback if that package is missing: npm i hanzi-writer-data
```

## Time plan (limit 30 min; planned 24 min = 80%)
| Slot | Task | Minutes |
|---|---|---|
| 0-3 | Setup: npm init and install, check the stroke data files exist for the 8 kanji (一二三人日月山大) | 3 |
| 3-6 | Write `kanji.json` (8 kanji, 2 sentences each with ruby, romaji and English) and seed `progress.json` | 3 |
| 6-10 | `server.js`: static serving, 6 routes, JSON read/write, streak/day-rollover logic | 4 |
| 10-14 | `index.html` and CSS: mobile layout, tile grid, progress bar, JP/EN strings object, level selector | 4 |
| 14-18 | Stroke guide and trace canvas: hanzi-writer animation and outline, pointer drawing, Done button | 4 |
| 18-21 | Wire to API: POST done, XP, streak, bar, confetti; quota stepper | 3 |
| 21-23 | Memorization stage: sentences with ruby (JP) or romaji and English (EN), toggle saved via API | 2 |
| 23-24 | Phone check over Wi-Fi, quick fixes | 1 |
| 24-30 | Spare for debugging (about 20%) | 6 |

Planned total: 24 min (spare: 6 min).

## What's faked
- Only the 8 hand-picked 10級 kanji have data. Other levels show in the selector, but only 10級 is populated, and the others show "coming soon".
- Sentences, furigana, romaji and English translations are hand-written, with no translation API.
- Completion is "tapped Done". There is no recognition, and the trace isn't scored.
- No login. There is a single hard-coded local user.
- The streak is seeded so it starts at 1 day. Day rollover uses the server's local date.

## How to run it locally
- Start: `cd ~/Projects/kanji-by-hand/app && node server.js`
- URL: http://localhost:3000
- On a phone on the same Wi-Fi, use http://<your-mac-LAN-IP>:3000 (the server listens on 0.0.0.0).

## Cut list (drop in this order)
1. Confetti, replaced by a simple "+10 XP" toast.
2. The level selector, kept as a static chip.
3. Streak day-rollover logic, with the streak hard-coded.
4. The trace outline overlay, keeping only the animated stroke guide.
5. Cut sentences to 1 per kanji and kanji to 5.
6. Last resort: drop the server-side settings route and keep quota/lang in localStorage.

## Biggest risk to finishing on time
The Japanese stroke data. If `hanzi-writer-data-jp` isn't available or its file format differs, wiring hanzi-writer's `charDataLoader` to the local files can eat several minutes. Mitigation: check it during setup (minute 3), then switch to `hanzi-writer-data` immediately. The stroke orders of the chosen grade-1 kanji are the same in Chinese and Japanese, so the demo is unaffected. Second risk is finger-drawing quirks on mobile (touch scrolling), fixed with `touch-action: none` on the canvas.
