# kanji-by-hand

A phone-first web app for practicing handwritten kanji by 漢検 (Kanji Kentei) level. It's a local-only mockup.

- Starts at the lowest level (10級, all 80 grade-1 kanji). Higher levels are shown locked.
- Each kanji shows a stroke-order diagram with colored, numbered strokes. The trace box then shows **one stroke at a time**: trace it and the next one appears. There's no handwriting recognition.
- Gamified with XP, confetti, a daily streak, an adjustable daily goal and a progress bar.
- Once the daily goal is met, the app moves to a two-part **memory test**. Each sample sentence has one of today's kanji blanked out. **Part 1 (Choose):** pick the right kanji from 3–5 options, including look-alikes such as 日/目/白. **Part 2 (Write):** write it from memory, tap **Check answer** to see the correct kanji faded behind your writing, then mark yourself **Correct** or **Wrong**.
- Kanji you miss in either part go to a **Review** stage, which you can also open from the home screen. Each missed kanji has three steps: ① **stroke practice**, tracing with the stroke guide, ② **choose** it from a few options, and ③ **write** it from memory. It's cleared from the list only when you get both ② and ③ right. The review list is saved, so it carries over to later days.
- JP/EN toggle: JP shows furigana, EN shows romaji and an English translation.
- Progress is saved in the browser (localStorage). There's no server and no account.

## Live demo

https://misaki-inoue.github.io/kanji-by-hand/ (open it on your phone). Every push to `main` redeploys it through GitHub Actions (`.github/workflows/deploy.yml`).

## Run locally

```bash
cd kanji-app
npm install
npm run dev        # copies stroke data to public/strokes, then starts Vite on all interfaces
```

Open http://localhost:5173 (use your browser's phone emulation), or open the "Network" URL that Vite prints on a phone on the same Wi-Fi.

## How this was planned

The app was scoped with the Claude Code skill in [`.claude/skills/mockup-brainstorm/`](.claude/skills/mockup-brainstorm/SKILL.md). It asks for a time limit and the must-show features, has Sonnet subagents propose several local-only mockup plans, and has an Opus subagent check them and compare them. The plan it produced is in [`mockup-brainstorm/kanji-practice-app/`](mockup-brainstorm/kanji-practice-app/mockup-plan.md). Because the skill lives in this repo, Claude Code picks it up automatically: run `/mockup-brainstorm` from the repo root.

## Data

Japanese stroke data comes from [`hanzi-writer-data-jp@0.0.1`](https://www.npmjs.com/package/hanzi-writer-data-jp), which is based on animCJK and Make Me A Hanzi (Arphic Public License / LGPL). It's pinned to 0.0.1 because 0.0.2 contains no character files. Sample sentences, readings and translations are hand-written in `kanji-app/src/data.js`.
