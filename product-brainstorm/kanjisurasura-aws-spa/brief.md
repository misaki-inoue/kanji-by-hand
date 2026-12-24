# Brief: kanji-by-hand → AWS-hosted SPA with accounts

## Problem
`kanji-by-hand` (repo: /Users/hiyumi2001/Projects/kanji-by-hand) is a phone-first web app mockup for practicing handwritten kanji by 漢検 level. Today it is a local-only Vite + vanilla JS SPA (~900 lines in `kanji-app/src/main.js`, data in `src/data.js`), deployed as static files to GitHub Pages. All progress (XP, streak, daily quota, mastered kanji, the "wrong"/review list, today's set) lives in browser `localStorage` under the key `kbh:v1`, so it is lost when switching devices or clearing the browser, and there are no accounts.

Current features: stroke-order diagrams and one-stroke-at-a-time tracing (stroke data from `hanzi-writer-data-jp@0.0.1`, copied to `public/strokes/*.json` at build time), XP/confetti/streak/daily goal, a two-part memory test (multiple-choice, then write-from-memory with self-grading), a persistent review list for missed kanji, and a JP/EN toggle. Only 10級 (80 grade-1 kanji) is unlocked.

## Goal & success metrics
Turn the mockup into a real SPA web application published on AWS, with:
1. **Google Login** (sign in with Google account).
2. **PostgreSQL** as the database for user progress (XP, streak, mastered list, review list, daily state, settings), so progress syncs across devices.
3. A new **hiragana / katakana stage**: practice kana with the same stroke-trace → memory-test → review loop, positioned before (or alongside) 10級.

Success:
- Live on an AWS-hosted URL (custom domain optional) within ~1–2 months.
- A user can sign in with Google on phone and laptop and see the same progress.
- Kana stage playable end to end (all 46 basic hiragana + 46 basic katakana at minimum).
- Monthly AWS bill ≤ $30 (hard ceiling $50).

## Target users
The developer plus friends: **fewer than 50 users** in the first year. Low, bursty traffic (a few sessions per day). Phone-first browsers. **Users are split between Tokyo and Europe** (added after the first evaluation), so latency from Europe and EU privacy rules (GDPR: storing EU residents' Google ID/email outside the EU, privacy notice, data deletion on request) both apply.

## Constraints
- **Required tech:** Google Login and PostgreSQL. The user said these are "the only tech stacks I want to use" — interpret as: these two are mandatory; avoid piling on extra paid SaaS. Frontend stays the existing Vite SPA (vanilla JS) unless a plan has a strong reason.
- **Hosting:** AWS.
- **Development machine** (added after the report): an Intel MacBook on **macOS 12.7.6 Monterey**, which can't be upgraded. Apple stopped security updates for it in July 2024. Installed: Node 24, Homebrew 7.0.19, Xcode command-line tools 14.2, and only Apple's built-in Python 3.8.9. Not installed: Docker, AWS CLI, `psql`, Terraform.
  - **Docker Desktop** doesn't support macOS 12. Alternatives:
    - **Rancher Desktop**, pinned to a version that runs on macOS 12: 1.22 per Homebrew, or 1.17 per one third-party report.
    - Colima.
    - Building images in GitHub Actions.
  - **Plan 5 doesn't need Docker at all.** It deploys straight to systemd services on EC2, and Rancher Desktop is only an option for a local development Postgres.
  - **AWS CLI v2** supports only the newest macOS and the four before it, so macOS 12 has probably been dropped. AWS CloudShell avoids the problem.
  - **Homebrew** no longer tests on macOS 12 or on Intel Macs. Packages may build slowly from source or fail.
  - **Python:** a current version (3.12 or newer) needs installing, through `uv` or the python.org installer.
  - **Security:** long-lived AWS access keys shouldn't be stored on this Mac. Use CloudShell or short-lived IAM Identity Center logins, plus MFA.
  - **Preferred approach:** do AWS work in the browser (Console, CloudShell, SSM Session Manager) and builds and deploys in GitHub Actions. Keep the Mac for the frontend and Python code.
- **Budget:** ≤ $30/month preferred, ≤ $50/month hard cap. The user will **trade extra build time for lower running cost**.
- **Timeline:** ~1–2 months to launch.
- **Team:** solo developer (working with Claude Code). **Familiar with Python backends; has never worked with Node.js** (added after the first evaluation). Node can be learned, but learning it is a lower priority than learning EC2 and PostgreSQL. So a Python backend (e.g. FastAPI, or Python Lambda) is preferred, and Node (Fastify, Amplify Gen 2 TypeScript) is acceptable but counts as extra learning time rather than a learning goal. Has AWS experience publishing SPAs with **AWS Amplify**. **No experience with EC2 or PostgreSQL, and wants to learn both** — plans that involve EC2 and hands-on PostgreSQL are a plus for learning value, but the cost/ops burden should be weighed honestly.
- **Data/licensing:** current stroke data package (`hanzi-writer-data-jp@0.0.1`) contains **no kana files** (verified: 0 hiragana/katakana JSON files among ~2,945). Kana stroke data must come from somewhere else (e.g. KanjiVG, which covers kana, CC BY-SA 3.0; or animCJK kana sets) — plans must address this.
- Privacy: storing Google account ID/email for friends; keep personal data minimal.

## Scope / non-goals
In scope: AWS hosting of the SPA, Google sign-in, Postgres-backed progress sync (with a migration path from existing localStorage progress), the kana stage, basic CI/CD (currently GitHub Actions → Pages).
Out of scope: native mobile apps, handwriting recognition, payments/monetization, unlocking all higher 漢検 levels (optional later), social features/leaderboards (optional later), large-scale growth.

## Priorities
1. **Speed to launch** (user's stated top priority) — but
2. **Low running cost** is close behind: user explicitly prefers spending more time to save money (target ≤ $30/mo).
3. Learning value (EC2, PostgreSQL) is a meaningful secondary goal.
4. Scalability beyond ~50 users is not a priority now.
Risk tolerance: moderate — it's a personal/friends project; occasional downtime is acceptable.

## Mode
**Lite** — personal/friends project, small budget, no investors or team commitment. Evaluation by Opus.

## Open assumptions
- "Only tech stacks I want to use are Google Login and PostgreSQL" = these are required; other AWS services (S3, CloudFront, Lambda, API Gateway, Cognito, Amplify, RDS, EC2, etc.) are allowed as plumbing. Cognito may be used only as a broker for Google sign-in if a plan justifies it.
- AWS account may still be within the 12-month free tier or have the newer credit-based free plan; plans should state costs both with and without free tier.
- Region: assume ap-northeast-1 (Tokyo) or us-east-1; planners should state which and why. Staffing cost is the developer's own time (no hired staff); express effort in hours/weeks.
- Kana stage reuses the existing trace → memory test → review flow; sample words/sentences for kana memory tests will be hand-written like `data.js`.
- Custom domain optional (~$15/yr if used).
