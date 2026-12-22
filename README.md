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

## Architecture model (C4)

A GitHub workflow turns the code into a C4 model so a pull request can be reviewed as a diagram instead of file by file. The generator is plain Node.js with nothing to install (`architecture/`), so it runs in under a second and needs no browser or Java, on macOS 12 or in CI. Diagrams are laid out with dagre, the layout engine Mermaid uses, which is vendored as one file in `architecture/vendor/`. Each view is tried top to bottom and left to right, and the one with fewer crossings and bends that fits the screen better is kept.

- **Highlights:** every pull request is compared with its base. New, changed, removed and "edited inside" components and relationships are colored and badged, and the PR gets a sticky comment with a change table and a Mermaid diagram of what moved.
- **Static viewer per layer:** `context`, `containers` and one `components-<container>` page each, as HTML and SVG, linked to each other.
- **One interactive page (`c4.html`):** click a box marked ▸ and the view zooms into it (context → containers → components). Esc zooms out, the sidebar lists every change and jumps to it, and "Dim unchanged" hides the noise. Hovering over a box highlights the arrows leaving it, here and on the static pages.
- **Where to find it:** the `C4 architecture model` workflow run. Download the `c4.html` artifact and open it, or unzip `c4-static-layers`.

Run it locally:

```bash
node architecture/build.mjs --base main    # open architecture/out/c4.html
node --test architecture/test/*.test.mjs
```

What the model contains comes from the code, frontend and backend:

- **Frontend:** sections of `main.js` (the `// ---------- name ----------` markers), the other `src/` files, `localStorage`, `fetch` calls and the Google sign-in script.
- **Backend:** any folder with FastAPI code becomes the API container, with one component per Python module (its routes and functions) and the imports between them. psycopg or Alembic adds a PostgreSQL database whose tables and columns are read from the migrations, so a schema change shows as a highlighted change. Frontend calls to `/api/...` are linked to the module that serves that route.
- **Delivery:** npm scripts, workflows, `aws s3 sync` (S3 bucket), CloudFront, a `Caddyfile` (reverse proxy), `.sh` scripts such as `bootstrap.sh` and `deploy.sh`, and SSM deploys.

Parts that aren't in the code yet don't appear. Names, people and descriptions you want to control live in `architecture/c4.config.json`.

## How this was planned

The app was scoped with the Claude Code skill in [`.claude/skills/mockup-brainstorm/`](.claude/skills/mockup-brainstorm/SKILL.md). It asks for a time limit and the must-show features, has Sonnet subagents propose several local-only mockup plans, and has an Opus subagent check them and compare them. The plan it produced is in [`mockup-brainstorm/kanji-practice-app/`](mockup-brainstorm/kanji-practice-app/mockup-plan.md). Because the skill lives in this repo, Claude Code picks it up automatically: run `/mockup-brainstorm` from the repo root.

## Data

Japanese stroke data comes from [`hanzi-writer-data-jp@0.0.1`](https://www.npmjs.com/package/hanzi-writer-data-jp), which is based on animCJK and Make Me A Hanzi (Arphic Public License / LGPL). It's pinned to 0.0.1 because 0.0.2 contains no character files. Sample sentences, readings and translations are hand-written in `kanji-app/src/data.js`.
