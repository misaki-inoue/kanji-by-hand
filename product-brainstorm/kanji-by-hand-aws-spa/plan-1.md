# Plan 1 — "Amplify All the Way": Lean, Managed, Friends-in-3-Weeks

**One-line pitch:** Move the existing Vite SPA onto AWS Amplify Hosting, add "Sign in with Google" through an Amplify Gen 2–managed Cognito user pool, and sync progress to an Aurora Serverless v2 PostgreSQL database that scales to zero. The API is one small Lambda behind an API Gateway HTTP API. Friends are signed in and syncing by the end of week 3, and the bill stays around **$8–12/month**.

---

## 1. Approach summary

This plan picks the shortest path from the developer's current setup. The developer already ships SPAs with Amplify, so Amplify stays the backbone. **Amplify Hosting** replaces GitHub Pages, and **Amplify Gen 2** (`amplify/` folder, TypeScript, CDK underneath) defines everything else as code in a single repo: a Cognito user pool with Google as the only identity provider, one Node.js Lambda, an API Gateway HTTP API with a built-in JWT authorizer, and an **Aurora Serverless v2 PostgreSQL** cluster (minimum capacity 0 ACU, auto-pause) reached through the **RDS Data API**. Using the Data API means no VPC wiring for Lambda, no NAT gateway, no connection pooling and no RDS Proxy. The client stays the same vanilla JS app. `localStorage` becomes a per-user cache, and a small `sync.js` module pushes and pulls a progress snapshot. Because the UI already runs entirely from local state, the ~15 s cold resume of a paused Aurora database happens in the background and the user doesn't see it. The kana stage is a data-only addition: two new `LEVELS` entries (ひらがな and カタカナ), kana stroke JSON converted into the same hanzi-writer format the app already loads, plus hand-written look-alike groups and practice words. Every choice favors "managed and already familiar" over "cheapest possible" or "most educational", as long as it stays well under $30/month.

---

## 2. Architecture / key components

### 2.1 Overview

```
 Phone / laptop browser
   │  Vite SPA (vanilla JS) + aws-amplify/auth (Cognito Hosted UI → Google)
   │  localStorage cache  kbh:v2:<userId>   (guest mode keeps kbh:v1)
   ▼
 Amplify Hosting (CloudFront CDN, HTTPS, branch deploys from GitHub main)
   │
   │  fetch https://api.<id>.execute-api.ap-northeast-1.amazonaws.com
   │  Authorization: Bearer <Cognito ID/access token>
   ▼
 API Gateway HTTP API  ── JWT authorizer (issuer = Cognito user pool, audience = app client)
   ▼
 Lambda "progress-api" (Node.js 22, arm64, 256 MB, outside any VPC)
   │  @aws-sdk/client-rds-data  (ExecuteStatement / BatchExecuteStatement)
   ▼
 Aurora PostgreSQL 16 Serverless v2  (min 0 ACU / max 1 ACU, auto-pause after 10 min)
   + Secrets Manager secret (DB master credentials used by the Data API)
```

**Region:** `ap-northeast-1` (Tokyo). *Assumption:* most friends are in Japan, so this gives the lowest API latency. Tokyo is about 20–25% more expensive than us-east-1, which costs about $1–2/month at this scale. The SPA itself goes out through Amplify's global CDN, so region choice only affects the API round-trip.

### 2.2 Tech stack

| Layer | Choice | Why (lean angle) |
|---|---|---|
| Frontend | Existing Vite 8 + vanilla JS; add `aws-amplify` v6 (only `aws-amplify/auth` is imported, so tree-shaking keeps it at ~40–60 KB gz) | No framework change, and Amplify's auth library already handles the token refresh and storage work |
| Hosting/CI | **Amplify Hosting** connected to the GitHub repo, monorepo app root `kanji-app` | One git push deploys both frontend and backend, and the developer already knows the console |
| Backend IaC | **Amplify Gen 2** (`npx ampx sandbox` for per-developer cloud sandboxes) with custom CDK in `amplify/backend.ts` for the HTTP API and Aurora | A single tool, and no separate Terraform or SAM to learn |
| Auth | **Amazon Cognito user pool (Lite feature plan)** + Google social IdP, managed login (Hosted UI) | Gives 30-day refresh tokens, which Google Identity Services alone doesn't, so phones stay signed in. Also provides a stable `sub` and a ready JWT issuer for API Gateway |
| API | **API Gateway HTTP API** + 1 Lambda (single handler, ~4 routes) | About $1/million requests, and the JWT check happens at the gateway at no extra cost |
| DB | **Aurora PostgreSQL-Compatible 16.x Serverless v2**, scale-to-zero, **Data API** enabled | See the comparison below |
| Migrations | Plain numbered `.sql` files in `db/migrations/`, applied by `npm run db:migrate` (a ~40-line Node script that calls the Data API and records versions in a `schema_migrations` table) | No extra tooling, and a good way to learn plain SQL |

### 2.3 Database choice: compared and decided

Rough on-demand prices for Tokyo, December 2026. *Assumption:* these come from memory and should be checked against the pricing pages.

| Option | Always-on cost | Expected cost for <50 bursty users | Ops / speed impact |
|---|---|---|---|
| **RDS for PostgreSQL db.t4g.micro, single-AZ, 20 GB gp3** | ~$0.025/h ≈ $18.3 + storage ~$2.8 = **~$21/mo** (us-east-1 ≈ $14). Free for 12 months *only* on a legacy free-tier account (750 h/mo) | ~$21 | Lambda must join the VPC (or the DB must be public). Each Lambda container opens its own connection, so RDS Proxy is effectively needed, and it costs extra (~$22+/mo). No Data API on RDS. Always warm. |
| **Aurora Serverless v2, min 0 ACU (auto-pause), max 1 ACU, Data API** | If never paused at 0.5 ACU: ~$0.15/ACU-h × 0.5 × 730 ≈ **$55/mo** (worst case) | ~3 h/day awake × 0.5 ACU × 30 d ≈ 45 ACU-h ≈ **$6–7/mo** + storage/I/O < $0.50 | No VPC work for Lambda, no connection pooling. Cold resume of ~15 s after a pause. |
| Aurora Serverless v2, min 0.5 ACU (no pause) | ~$55/mo | ~$55 | Over the hard cap, so rejected. |

**Decision: Aurora Serverless v2 with scale-to-zero and the Data API.** At friends-scale it costs about a third of RDS, and it removes the two most time-consuming parts of a Lambda + Postgres setup (VPC networking and connection management). Both fit the "fastest to value" angle. The cold-resume latency is hidden by the local-first client. Guardrails against the $55 worst case:
- `ServerlessV2ScalingConfiguration: MinCapacity 0, MaxCapacity 1, SecondsUntilAutoPause 600`.
- Nothing polls the DB. There's no health-check cron, and the Data API doesn't hold connections open.
- **AWS Budgets** alerts at $15 (actual), $25 (forecast) and $40 (actual).
- A CloudWatch alarm on `ServerlessDatabaseCapacity > 0` for more than 12 hours in any 24.
- *Fallback:* if auto-pause turns out unreliable or the resume UX hurts, switch to RDS db.t4g.micro. Only the Lambda's DB adapter changes (Data API → `pg` inside a VPC), at a cost of about +$12/mo.

### 2.4 Postgres schema sketch

```sql
-- 001_init.sql
create extension if not exists pgcrypto;

create table app_user (
  id            uuid primary key default gen_random_uuid(),
  cognito_sub   text unique not null,          -- from JWT 'sub'; the only identity key we trust
  email         text,                          -- from JWT; kept for "who is this friend", nothing else
  display_name  text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);

-- One row per user: the scalar part of today's kbh:v1 blob
create table progress (
  user_id        uuid primary key references app_user(id) on delete cascade,
  xp             integer  not null default 0 check (xp >= 0),
  streak         integer  not null default 0,
  last_complete  date,                          -- client-local date string, like today
  lang           text     not null default 'jp' check (lang in ('jp','en')),
  quota          smallint not null default 3 check (quota between 1 and 20),
  level          text     not null default '10', -- '10' | 'hira' | 'kata' | later '9'...
  rev            bigint   not null default 0,    -- optimistic concurrency counter
  updated_at     timestamptz not null default now()
);

-- Mastered and review ("wrong") lists, one row per character
create table item_status (
  user_id     uuid not null references app_user(id) on delete cascade,
  ch          text not null,                     -- '山', 'あ', 'ア' (distinct code points, no collisions)
  track       text not null,                     -- 'kanji10' | 'hiragana' | 'katakana'
  mastered    boolean not null default false,
  in_review   boolean not null default false,    -- = present in state.wrong
  times_missed integer not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (user_id, ch)
);
create index on item_status (user_id) where in_review;

-- Today's set/done/tested/quiz: shape still changing, so keep it jsonb
create table daily_state (
  user_id  uuid not null references app_user(id) on delete cascade,
  day      date not null,
  state    jsonb not null,                        -- {set:[], done:[], tested:[], quiz:{...}}
  primary key (user_id, day)
);

-- Raw copy of whatever localStorage blob was imported (debugging / undo)
create table import_log (
  id          bigserial primary key,
  user_id     uuid not null references app_user(id) on delete cascade,
  source      text not null default 'kbh:v1',
  payload     jsonb not null,
  imported_at timestamptz not null default now()
);
```

Personal data is kept to a minimum: Cognito `sub`, email, and display name. A `DELETE /me` route cascades through every table, and the developer then deletes the Cognito user from the admin console or via the `AdminDeleteUser` API call.

### 2.5 API (one Lambda, 4 routes)

| Route | Purpose |
|---|---|
| `GET /me` | Upserts `app_user` from JWT claims and returns `{progress, items, today}` as one snapshot in the same shape as the `kbh:v1` state |
| `PUT /me/progress` | Body: full snapshot + `baseRev`. The server merges inside a transaction (Data API `BeginTransaction`), bumps `rev`, and returns the merged snapshot |
| `POST /me/import` | One-time localStorage import (see 2.7), idempotent per user |
| `DELETE /me` | Deletes the account's data |

**Merge rules** (simple and predictable, no CRDTs): `xp = max`, `streak`/`last_complete` taken from whichever has the later `last_complete`, `mastered = union`, `in_review = union minus anything mastered more recently`, `daily_state` for the same date = union of `done`/`tested` with the `set` kept from the newer `rev`, settings (`lang`, `quota`, `level`) = last write wins.

**Client sync (`src/sync.js`, ~150 lines):** `save()` keeps writing localStorage right away, then a debounced (2 s) `PUT` runs, plus a `fetch(..., {keepalive:true})` on `visibilitychange → hidden`. On app start the UI renders from cache immediately, then calls `GET /me` and quietly re-renders if the server's `rev` is newer. If the DB is resuming, the Lambda retries `DatabaseResumingException` with backoff for up to 25 s (HTTP API timeout limit is 30 s), and the client shows a small "syncing…" dot instead of blocking.

### 2.6 Auth flow

1. **Google Cloud Console:** create an OAuth 2.0 Web client. Authorized redirect URI: `https://<domain>.auth.ap-northeast-1.amazoncognito.com/oauth2/idpresponse`. Scopes: `openid email profile`, all non-sensitive, so the consent screen can be moved to **"In production"** without Google verification. That matters because "Testing" mode caps you at 100 named test users.
2. **Amplify Gen 2 `defineAuth`:** `loginWith: { externalProviders: { google: { clientId, clientSecret (secret()) , scopes: ['email','profile','openid'] }, callbackUrls: [prod, localhost:5173], logoutUrls } }`. Set the user pool feature plan to **Lite**.
3. **Client:** a "Sign in with Google" button calls `signInWithRedirect({ provider: 'Google' })`. `fetchAuthSession()` returns tokens, which are refreshed automatically for 30 days.
4. **Guest mode remains:** the app works signed-out exactly as today (`kbh:v1`). Signing in only adds sync.

### 2.7 localStorage → Postgres migration

- On the first successful sign-in on a device, `sync.js` checks for `localStorage['kbh:v1']`.
  - **Server has no progress (`rev = 0`)** → `POST /me/import` with the blob. The server writes `import_log`, maps `xp/streak/lastComplete/lang/quota/level` → `progress`, `mastered[]`/`wrong[]` → `item_status` (track inferred from the character's `LEVELS` membership), `day` → `daily_state`.
  - **Server already has progress** (second device) → show a confirm dialog that reuses the existing `confirmDialog()`: "Merge this device's progress into your account?" Yes runs the same merge rules as `PUT`. No discards the local copy.
- After success, copy the blob to `kbh:v1:imported-<date>` (a local backup), delete `kbh:v1`, and from then on cache under `kbh:v2:<cognitoSub>`, so two friends sharing one browser don't mix progress.
- Signing out clears `kbh:v2:*` and falls back to an empty guest state.

### 2.8 Kana stage: stroke data and how it fits the existing flow

**Sourcing.** `hanzi-writer-data-jp` has no kana, and the app's renderer expects the hanzi-writer / Make Me a Hanzi format (`strokes`: outline paths, `medians`: point lists, 1024 box, y-up, flipped with `900 - y`).

- **Primary: animCJK** (github.com/parsimonhi/animCJK). Its `graphicsJaKana.txt` is a line-per-character file in the same `{character, strokes, medians}` format as Make Me a Hanzi, covering hiragana and katakana. A new `scripts/build-kana.mjs` splits it into `public/strokes/あ.json` etc., which `loadStrokes()` already fetches by filename, so the stroke code needs no changes. *Assumption to verify in week 1:* the exact file name, coordinate system, and license of the Japanese kana set. animCJK's Japanese data is derived from KanjiVG, so expect **CC BY-SA 3.0**. Add an attribution line in the About/footer and a `public/strokes/LICENSE-kana.txt`.
- **Fallback: KanjiVG** (`kanjivg-20230110-main.zip` or later, CC BY-SA 3.0). Its SVG paths are stroke *centerlines* in a 109×109 box. The script scales them ×(1024/109), flips the y-axis, samples each path into ~8–12 points to make `medians`, and outputs the same JSON. For `strokes` it either expands centerlines into outlines or (simpler) adds a `centerline: true` flag so `diagramSVG()`/`traceSVG()` draw with `stroke-width` instead of `fill`. Estimate +6–8 h if the fallback is needed.
- Wire `build-kana.mjs` into the existing `prestrokes` / `prebuild` hooks next to `copy-strokes.mjs`, and commit nothing generated.

**Fitting into the flow (data.js changes only, plus a few small guards in main.js):**
- `LEVELS` gains `{ id:'hira', jp:'ひらがな', en:'Hiragana', kanji:[…46] }` and `{ id:'kata', jp:'カタカナ', en:'Katakana', kanji:[…46] }`, placed **before** 10級 in the chip row. The field name `kanji` stays, for zero refactor.
- `SIMILAR` gains kana look-alike groups for the multiple-choice distractors: `'ぬめ'`, `'われね'`, `'はほま'`, `'さきち'`, `'るろ'`, `'あお'`, `'いりこ'`, `'シツ'`, `'ソンリ'`, `'クケタ'`, `'ウワフ'`, `'コユロ'`, `'チテ'`, `'ノメ'`.
- `INFO` gains romaji (and an English mnemonic) per kana. `SENTENCES` gains ~30 short hand-written words per script (e.g. `['さ','くら']`, `['ねこ']`, `['テ','レビ']`), using the existing segment format with the target kana blanked. The write-from-memory prompt shows the romaji instead of furigana when `level` is `hira`/`kata` (a ~10-line branch in `promptHTML()`).
- The trace → memory test → review loop, XP, streak and daily quota work unchanged. `mastered`/`wrong` simply hold kana characters too. The `track` column in Postgres is derived from `LEVELS`.

### 2.9 CI/CD

- Amplify Hosting app connected to `main` with app root `kanji-app` and an `amplify.yml` that runs `npx ampx pipeline-deploy` for the backend and then `npm ci && npm run build` for the frontend. Set Vite `base` back to `/` (it's currently the Pages sub-path).
- Optional PR previews (Amplify "previews" with separate sandbox backends) are off at first to save build minutes.
- Remove `.github/workflows/deploy.yml` once Amplify is live, and leave a redirect `index.html` on Pages for old links for a month.

---

## 3. Build phases and milestones

*Assumption:* about 12–15 hours/week of developer time with Claude Code. Total is ~70–90 h over ~6 weeks, inside the 1–2 month window.

| Phase | Weeks | Hours | Deliverables / exit criteria |
|---|---|---|---|
| **0. Spike and setup** | Week 1 | ~10 h | Amplify Hosting serves the current app at `https://main.<id>.amplifyapp.com`. Google OAuth client created. AWS Budgets alarms set. **Kana data spike:** `build-kana.mjs` produces あ/ア JSON that renders correctly in the existing tracer, and the license is confirmed. `npx ampx sandbox` runs. |
| **1. MVP: "sign in and sync"** | Weeks 2–3 | ~30 h | Cognito + Google sign-in working on iPhone Safari, Android Chrome and desktop. Aurora cluster + `001_init.sql`. Lambda `GET /me`, `PUT /me/progress`, `POST /me/import`. `sync.js` with the debounced push, pull on start, and localStorage import. **Hiragana stage playable** (46 chars, trace + multiple choice + ~15 words). **Milestone: 3–5 friends invited at the end of week 3.** |
| **2. v1: "complete and safe"** | Weeks 4–6 | ~30 h | Katakana stage (46) + full word lists for both scripts. Second-device merge dialog. Sign-out / account-switch handling. `DELETE /me` + a privacy note. Resume-latency UX ("syncing…" indicator, retry). CloudWatch alarms (Lambda errors, ACU hours). Optional custom domain via Route 53 + Amplify managed certificate. Retire GitHub Pages. **Milestone: all brief success criteria met by about week 6.** |
| **3. Later** (optional, after launch) | Month 3+ | 10–40 h | Dakuten/handakuten and yōon kana (が, きゃ…). 9級 unlock. A `practice_event` table for stats and history graphs. PWA/offline queue. Friends leaderboard (opt-in). A learning side quest: run a pg_dump of the Aurora data into a local Postgres in Docker to practice psql and EXPLAIN without touching prod. |

---

## 4. Team and skills needed

- **Team:** one developer (the user) + Claude Code. No hires.
- **Skills already in hand:** Amplify Hosting, the Vite/vanilla JS app, GitHub.
- **Skills to pick up (and roughly how long):**
  - Amplify Gen 2 `defineAuth`, plus adding custom CDK constructs in `backend.ts`: ~4–6 h.
  - Basic CDK constructs for `HttpApi`, `HttpJwtAuthorizer`, and `rds.DatabaseCluster` with `serverlessV2MinCapacity: 0`: ~4 h.
  - PostgreSQL basics (DDL, upsert `INSERT … ON CONFLICT`, transactions, jsonb): ~6–8 h. This counts toward the user's "learn PostgreSQL" goal, though through the Data API rather than `psql` on a server.
  - Google Cloud OAuth consent screen and client setup: ~1 h.
- **Not needed:** EC2, Linux admin, VPC/NAT design, connection pooling, Docker in production.

---

## 5. Key dependencies and third-party services

| Service | Tier / plan to use | Expected monthly cost (Tokyo, <50 users) | Notes for cost lookup |
|---|---|---|---|
| **AWS Amplify Hosting** | Pay-as-you-go (build $0.01/min, storage $0.023/GB-mo, data out $0.15/GB) | ~$0.50–1.00 (≈30 builds × 3 min, <1 GB served) | Covered by legacy free tier (1,000 build min, 15 GB served) if the account is <12 months old |
| **Amazon Cognito** user pool | **Lite** feature plan, Google social federation | $0 (10,000 MAU free) | Make sure Amplify doesn't default the pool to Essentials/Plus. Even Essentials is free under 10k MAU |
| **Amazon API Gateway** | HTTP API (not REST) | ~$0.01 (<10k requests/mo; ~$1.29/million in Tokyo) | Free tier: 1M calls/mo for 12 months |
| **AWS Lambda** | Node.js 22, arm64, 256 MB | $0 (well within the 1M requests / 400k GB-s always-free tier) | |
| **Amazon Aurora PostgreSQL-Compatible** | **Serverless v2**, engine 16.x, min 0 / max 1 ACU, auto-pause 600 s, Aurora Standard storage config | ~$6–8 (≈45 ACU-h) + storage ~$0.10/GB + I/O ~$0.20/M | Worst case if never paused: ~$55. Guarded by alarms |
| **RDS Data API** | Included with Aurora | ~$0 (priced per million requests; negligible at this scale) | |
| **AWS Secrets Manager** | 1 secret (DB credentials, required by the Data API) | $0.40 | |
| **Amazon CloudWatch** | Logs (7-day retention) + 3 alarms | ~$0.30–0.60 | |
| **AWS Budgets** | 2 budgets | $0 (first 2 free) | |
| **Amazon Route 53** (optional) | 1 hosted zone + `.com` domain | $0.50/mo + ~$15/yr | Only with a custom domain |
| **Google Cloud – Google Auth Platform (OAuth 2.0)** | Free, consent screen "External / In production", basic scopes | $0 | |
| **animCJK** kana data (fallback **KanjiVG**) | Open data, CC BY-SA 3.0 (*verify*) | $0 | Attribution required |
| npm: `aws-amplify` v6, `@aws-amplify/backend` / `backend-cli`, `aws-cdk-lib`, `@aws-sdk/client-rds-data` | OSS | $0 | |

**Estimated total:** **~$8–12/month** steady state without free tier, **~$7–10/month** with free tier (Aurora has no legacy free tier, but the newer credit-based free plan's $100–200 in credits would cover the first ~6 months entirely, *assumption*). **Worst case** (Aurora never pauses): ~$58, which the budget alarm at $15 actual / $25 forecast catches within days, before the $50 cap.

---

## 6. Main risks and unknowns

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| **Aurora never auto-pauses** (something keeps a session open), so the bill drifts toward $55 | Medium / high | Data API only (no persistent `pg` connections), no cron health checks, ACU-hours alarm, Budgets alerts. Fallback is RDS t4g.micro (~$21) |
| **Cold resume (~15 s)** makes first sync of the day slow, or a `PUT` times out | High / low | Local-first UI. Lambda retries for up to 25 s. Client re-queues failed pushes. A "syncing…" dot |
| **Kana data format/license differs from assumption** (animCJK file layout, coordinate box, license terms) | Medium / medium | Week 1 spike. KanjiVG fallback with centerline rendering (+6–8 h) |
| **Amplify Gen 2 + custom CDK friction** (Aurora/HTTP API aren't first-class Gen 2 categories, and CDK escape hatches have rough edges) | Medium / medium | Keep custom resources in one `backend.ts` stack. If it fights back, move the API + DB to a small standalone CDK app and keep only hosting + auth in Amplify (~+1 day) |
| **Cognito Hosted UI redirect quirks on iOS Safari / in-app browsers** (e.g. LINE's in-app browser blocks Google OAuth with `disallowed_useragent`) | Medium / medium | Tell friends to open in Safari/Chrome. Detect in-app user agents and show an "Open in browser" hint |
| **Merge rules produce surprising results** (e.g. streak or today's set on two devices) | Medium / low | Keep `import_log` and the prior snapshot. Rules are deterministic and unit-tested with ~15 fixture cases |
| Lock-in to Amplify Gen 2 / Cognito / Data API | Low concern at this scale | Schema is plain Postgres. Only `db.js` (Data API adapter, ~60 lines) and auth token retrieval would change |
| **Unknown:** whether the AWS account is on the legacy 12-month free tier or the newer credit plan | — | Doesn't change the decision. Only affects year-1 cost |

---

## 7. What this plan deliberately trades away

- **EC2 learning:** none. There's no server to SSH into, patch, or run Postgres on. The user's "learn EC2" goal is deferred to an optional side quest.
- **Hands-on Postgres operations:** the user learns SQL, schema design and transactions, but not `postgresql.conf`, `pg_hba`, backups, vacuum tuning, or `psql` against a live server. The Data API also hides some Postgres features (no `LISTEN/NOTIFY`, no session-level settings, 1 MB result limit).
- **Lowest possible cost:** a self-managed Postgres on a t4g.nano EC2 instance could run ~$4–5/mo, and a SQLite/D1-style store could be cheaper still. This plan pays ~$8–12 for zero DB ops.
- **Instant first request:** the first sync after ~10 idle minutes waits ~15 s for Aurora to resume. That's acceptable only because the UI is local-first.
- **Portability and minimal dependencies:** the plan uses Cognito as a broker instead of plain Google Identity Services, and adds the `aws-amplify` SDK to a dependency-light vanilla app. In return it gets refresh tokens and less auth code.
- **Rich data model / analytics on day one:** progress is synced as a snapshot with merge rules, not an event log. History charts and per-attempt stats come later.
- **Real-time multi-device consistency:** last-sync-wins with union merges, no live sync or conflict UI beyond the one-time import dialog.
