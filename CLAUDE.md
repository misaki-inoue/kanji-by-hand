# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

- `kanji-app/`: the app. It's a phone-first Vite + vanilla JS SPA for practising handwritten kanji by 漢検 level. It runs locally only, with no server or accounts.
- `infra/`: Terraform for the AWS site hosting (S3, CloudFront, Route 53). The user runs `terraform apply`; agents only run the offline checks in `infra/README.md`.
- `mockup-brainstorm/`, `product-brainstorm/`: planning output from the repo's own skills. `product-brainstorm/kanjisurasura-aws-spa/report.md` is the current roadmap: move to AWS (S3 + CloudFront, then FastAPI + PostgreSQL on EC2), add Google sign-in, sync progress across devices, and add a hiragana/katakana stage. Read it before starting work in that direction.
- `.claude/`: project skills (`ship-feature`, `review-fix-loop`, `review-gate`, `mockup-brainstorm`, `product-brainstorm`), the `feature-implementer` subagent, and hooks. `ship-feature` and `product-brainstorm` read from and write to Linear.

## Project management (Linear)

Linear is where work is planned and tracked. GitHub holds code and PRs only; don't open GitHub issues.

- Team `MIS`, project `kanjisurasura`. The roadmap in `plan-5.md` is split into milestones M1–M6, and each issue belongs to one milestone.
- An issue has a `Done when` list (the Definition of Done) and a `Review` line naming the C4 element it touches and the e2e test that proves it. Read both before planning.
- Estimates are points on a 1/2/3/5/8 scale (XS/S/M/L/XL). They are relative sizes, not hours.
- Branches are named `feat/mis-<n>-<short-title>`, with no personal prefix. Linear's own `gitBranchName` includes part of the user's email, so don't use it.
- The PR body says `Closes MIS-<n>`. The issue moves to In Progress when work starts and to In Review when the PR is marked ready. Done is set by the merge or by the user, never by an agent.
- Work found along the way that is out of scope goes into Linear as a new issue in the same project, not into the PR.

## Commands

Run all of these from `kanji-app/`:

```bash
npm install
npm run dev       # predev copies stroke data, then runs Vite with --host on :5173
npm run build     # prebuild copies stroke data, then builds to dist/ with relative URLs, so it works under any path
npm run preview   # serves the production build at /
npm run strokes   # only copies stroke JSON into public/strokes/
```

The project has no test suite, linter or formatter. To check a change, run `npm run build` and try the app in the browser's phone emulation.

## Frontend language

The whole frontend will be TypeScript (`strict`). `main.js` and `data.js` are still JavaScript until MIS-43 converts them; don't convert them as part of other work. Write new frontend modules in TypeScript, such as the planned `auth.ts`, `sync.ts` and `merge.ts`. Vite strips types without checking them, so MIS-43 also adds `tsconfig.json` and a `typecheck` script (`tsc --noEmit`). CI already runs that script when it exists. The backend is Python.

## Main features

The app is a local-only mockup for now. The real app builds on this frontend code and adds hosting, accounts and sync along the lines of Plan 5 in `product-brainstorm/kanjisurasura-aws-spa/` (`plan-5.md`, `report.md`), but that plan may still change. An architecture section will be added here once that work is implemented.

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
