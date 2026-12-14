# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

- `kanji-app/`: the app. It's a phone-first Vite + vanilla JS SPA for practising handwritten kanji by 漢検 level. It runs locally only, with no server or accounts.
- `mockup-brainstorm/`, `product-brainstorm/`: planning output from the repo's own skills. `product-brainstorm/kanji-by-hand-aws-spa/report.md` is the current roadmap: move to AWS (S3 + CloudFront, then FastAPI + PostgreSQL on EC2), add Google sign-in, sync progress across devices, and add a hiragana/katakana stage. Read it before starting work in that direction.
- `.claude/`: project skills (`ship-feature`, `review-fix-loop`, `review-gate`, `mockup-brainstorm`, `product-brainstorm`), the `feature-implementer` subagent, and hooks.

## Commands

Run all of these from `kanji-app/`:

```bash
npm install
npm run dev       # predev copies stroke data, then runs Vite with --host on :5173
npm run build     # prebuild copies stroke data, then builds to dist/ with base /kanji-by-hand/
npm run preview   # serves the production build under /kanji-by-hand/
npm run strokes   # only copies stroke JSON into public/strokes/
```

The project has no test suite, linter or formatter. To check a change, run `npm run build` and try the app in the browser's phone emulation.

## Main features

The app is a mockup for now. Its architecture will be replaced by something like Plan 5 in `product-brainstorm/kanji-by-hand-aws-spa/` (`plan-5.md`, `report.md`), but that plan may still change. An architecture section will be added here once that work is implemented.

- **Levels:** 漢検 levels, starting at 10級 (all 80 grade-1 kanji). Higher levels are shown locked.
- **Stroke-order practice:** each kanji shows a diagram with colored, numbered strokes. The trace box then shows one stroke at a time, and the next one appears once you trace it. There's no handwriting recognition.
- **Gamification:** XP, confetti, a daily streak, an adjustable daily goal and a progress bar.
- **Memory test:** this starts once the daily goal is met. Each sample sentence has one of today's kanji blanked out.
  - Part 1 (Choose): pick the right kanji from 3–5 options, including look-alikes such as 日/目/白.
  - Part 2 (Write): write it from memory, check it against the correct kanji faded behind your writing, then mark yourself correct or wrong.
- **Review:** kanji you miss go to a review list, which is saved across days and can be opened from the home screen. Each kanji goes through stroke practice, then choose, then write. It's cleared only when both choose and write are correct.
- **JP/EN toggle:** JP shows furigana. EN shows romaji and an English translation.
- **Local progress:** progress is saved in `localStorage`. There's no server and no account.

## Deployment

Every push to `main` triggers `.github/workflows/deploy.yml`, which builds `kanji-app` on Node 24 (`npm ci && npm run build`) and deploys `kanji-app/dist` to GitHub Pages.

## House rules enforced by hooks

- **Don't add new code comments or docstrings.** `.claude/hooks/no-new-comments.py` checks every Write/Edit, every subagent stop, and every commit. Tool directives such as `eslint-disable-next-line` are allowed. Leave existing comments as they are. If the hook blocks an edit, remove the comment instead of rewording it.
- **Don't bypass git hooks.** `git commit --no-verify`/`-n`, changing `core.hooksPath` and editing `.git/hooks/` are denied, and `block-hook-bypass.py` catches workarounds. The pre-commit hook (`.claude/hooks/git-pre-commit.sh`) runs gitleaks, git-secrets, `leak-scan.sh` (credential files, the user's git email, home-directory paths) and the comment check. It fails closed when a tool is missing. Its header explains how to set it up on a new clone.
