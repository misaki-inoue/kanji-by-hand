# Option 1: Front-end only, "Tezuka Tap" (Vite vanilla JS + hanzi-writer)

**Pitch:** A single-page, phone-first Vite app with 8 hard-coded 10級 kanji, animated stroke guides, a finger-tracing canvas, a quota progress bar with confetti and XP, then a sentence memorization stage. All state lives in localStorage. No server.

## What the viewer will see (demo script)
1. Open on a phone-width screen. The 10級 level chip, the XP/streak header, and a grid of 8 kanji tiles (一 二 三 日 月 山 川 人) appear. The quota bar reads "0 / 3 today".
2. Tap 山. The stroke order animates (hanzi-writer), then fades to a faint traceable outline on a canvas. Trace with a finger or mouse and tap "Done". XP pops up, the progress bar fills, and the tile gets a check mark.
3. Finish the other two kanji. The bar hits 3/3 and confetti plays (canvas-confetti). The app slides into the memorization stage.
4. Memorization stage: cards of sample sentences that use today's kanji. Switch the toggle to JP and the UI turns Japanese. Each sentence shows furigana as `<ruby>` tags.
5. Switch to EN: the instructions are in English, and each sentence shows romaji plus an English translation.
6. Open settings and change the daily quota with a stepper (for example 3 to 5). The bar updates immediately. Reload the page to show that streak, XP, quota and language persist.

## Stack & backend
- Vite (`vanilla` template), plain JS, plain CSS. No backend.
- `hanzi-writer` (npm) for stroke animation and the outline. Stroke data comes from the `hanzi-writer-data-jp` npm package (Japanese stroke order). If it is missing or wrong, fall back to `hanzi-writer-data`. The JSON is imported from `node_modules` and bundled, so there are no CDN fetches.
- `canvas-confetti` (npm) for the celebration.
- Own `<canvas>` with pointer events for the finger tracing, layered over the hanzi-writer outline.
- localStorage key `kbh:v1` holds `{lang, quota, xp, streak, doneToday, date}`.
- No native compilation anywhere, so it works on macOS 12.

## Setup commands
```bash
cd /Users/hiyumi2001/Projects/kanji-by-hand
npm create vite@latest kanji-app -- --template vanilla
cd kanji-app
npm install
npm install hanzi-writer hanzi-writer-data-jp canvas-confetti
npm run dev -- --host
```

## Time plan (limit 30 min; planned 24 min = 80%)
| Slot (min) | Task | Minutes |
|---|---|---|
| 0-4 | Run the setup commands, check that the dev server starts, and confirm the stroke data JSON exists for the 8 kanji | 4 |
| 4-8 | `data.js` with 8 kanji and 6 sentences (kanji, JP text, ruby HTML, romaji, EN). `i18n` dictionary. localStorage helper and state | 4 |
| 8-14 | Practice screen: kanji grid, tap opens the hanzi-writer animation, then a trace canvas with pointer events, a Done button, and an XP/progress update | 6 |
| 14-18 | Quota bar, XP and streak header, confetti, and the quota-reached switch to the memorization stage | 4 |
| 18-21 | Memorization view with ruby (JP) and romaji + English (EN). JP/EN toggle and quota stepper | 3 |
| 21-24 | Mobile CSS (max-width 420px, big tap targets, `touch-action: none` on the canvas), then a quick run-through in device emulation | 3 |
| 24-30 | Spare for debugging (about 20%) | 6 |
| **Total planned** | | **24** |

## What's faked
- 8 kanji only, with data, readings and sentences hand-written in `data.js`. The level selector is shown, but only 10級 works.
- Sentences, romaji and English translations are canned (no translation API).
- "Done" is a tap. There is no recognition or stroke scoring.
- No login. The streak is a simple date comparison in localStorage.

## How to run it locally
`cd /Users/hiyumi2001/Projects/kanji-by-hand/kanji-app && npm run dev -- --host`
Open http://localhost:5173 and use the browser's mobile emulation. For a real phone, open the "Network" URL that Vite prints (http://<mac-lan-ip>:5173) on the same Wi-Fi.

## Cut list (drop in this order)
1. Confetti, and use a simple CSS pulse instead.
2. Streak counter.
3. Quota stepper (hard-code 3, then add it back if time allows).
4. Level selector chip (decoration only).
5. Cut sentences from 6 down to 3, and kanji from 8 down to 5.
6. Last resort: drop the outline fade and show only the animation.

## Biggest risk to finishing on time
The stroke data. `hanzi-writer-data-jp` might not cover all 8 kanji, or its package name or export format might differ from what I expect. That could cost several minutes before the trace screen works. Mitigation: in minutes 0-4, check the files in `node_modules`, and use `hanzi-writer-data` (Chinese) for any missing character. The stroke order of these simple kanji is nearly identical. A second risk is that canvas tracing alignment on touch needs `touch-action: none` and a fixed square size.
