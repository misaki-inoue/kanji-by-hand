# Plan 4: Flat-price bundle on Amazon Lightsail + Docker Compose

**Pitch:** One fixed-price Lightsail box in Tokyo runs the whole app (Caddy + the Vite SPA + a small Node API + PostgreSQL) in Docker Compose. The bill is about $14–17/month no matter what, and you learn Linux and Postgres ops in a small, contained setup.

---

## Approach summary

Instead of putting together many pay-per-request AWS services, this plan rents **one Amazon Lightsail Linux instance** (2 GB RAM, $12/mo bundle with 3 TB transfer included) and runs everything on it with **Docker Compose**: **Caddy** (automatic HTTPS, serves the built SPA, reverse-proxies `/api`), a **Node 22 + Fastify API**, and **PostgreSQL 17** in a container with a named volume. **Google sign-in is handled directly**. The SPA uses the Google Identity Services (GIS) button to get an ID token. The API checks it with `google-auth-library`, upserts the user, and issues a Lucia-style opaque session cookie stored in Postgres. No Cognito, no Amplify, no extra SaaS. The SPA and API share one origin, so there's no CORS and cookies are first-party. The monthly cost stays flat because Lightsail bundles the compute, disk, static IP, DNS and transfer allowance into one price. Running Postgres yourself (backups, upgrades, `psql`) is the learning goal, and the plan includes a written upgrade path: move the DB to a Lightsail managed database or RDS, then move the containers to EC2, without rewriting the app.

---

## Architecture / key components

### Topology

```
Phone/laptop browser
   │  HTTPS (Let's Encrypt via Caddy)
   ▼
Lightsail instance "kbh-1"  (ap-northeast-1 Tokyo, Ubuntu 24.04 LTS, $12 bundle: 2 vCPU burst, 2 GB RAM, 60 GB SSD)
 └─ docker compose
     ├─ caddy      :80/:443  → serves /srv/www (Vite build), proxies /api/* → api:3000
     ├─ api        Node 22 + Fastify, google-auth-library, pg (node-postgres)
     ├─ db         postgres:17-alpine, volume pgdata, listens only on the compose network
     └─ backup     cron container: nightly pg_dump → Lightsail Object Storage bucket
Lightsail static IP (free while attached) + Lightsail DNS zone (free) or Route 53
Lightsail automatic daily snapshots (7 kept)
```

**Region:** ap-northeast-1 (Tokyo). *Assumption:* the developer and friends are mostly in Japan, and Tokyo gives about 10–30 ms RTT on phones. Lightsail bundle prices are the same in Tokyo as in us-east-1 for this tier (*verify at signup*).

### Postgres: in a container on the instance vs. Lightsail managed database

| | **A. Postgres container on the same instance** (chosen) | B. Lightsail managed DB (Standard, Micro: 1 GB RAM, 40 GB) |
|---|---|---|
| Monthly cost | $0 extra (instance $12) → **~$14–17 total** | $15 DB + $7 instance (1 GB) → **~$23–25 total** |
| Learning value | High: you install, tune, back up, restore and upgrade Postgres yourself | Medium: you write SQL and migrations, but AWS handles backups and patching |
| Backups | Your nightly `pg_dump` + daily instance snapshots (you must test restores) | Automatic 7-day point-in-time restore |
| Failure blast radius | One box: if the instance dies, restore from snapshot (about 15–30 min RPO/RTO is fine here) | DB survives instance loss |
| Fits ≤ $30 | Yes, with room to spare | Yes, but uses ~80% of the budget |

**Pick A.** It costs about half as much, it fits the "trade build time for running cost" priority, and it delivers the learning goal. Moving to B later only means changing `DATABASE_URL` plus a `pg_dump | pg_restore` (see Phase "Later"). A **Lightsail container service** (Nano $7 / Micro $10 per month) was also looked at for the API. It was rejected because it hides the Linux layer the developer wants to learn, and it still needs a $15 managed DB for Postgres (≥ $22–25/mo total).

### Tech stack

- **Frontend:** the existing Vite 8 + vanilla JS SPA (`kanji-app/`). New pieces: `src/api.js` (fetch wrapper + sync), `src/auth.js` (GIS button), and kana entries in `src/data.js`. Built with `vite build`. Caddy serves the output.
- **API:** Node 22 LTS, **Fastify 5**, `@fastify/cookie`, `@fastify/rate-limit`, `google-auth-library` (`OAuth2Client.verifyIdToken`), `pg` (node-postgres) with plain SQL, and **node-pg-migrate** for migrations. Writing raw SQL is deliberate, so the developer actually learns Postgres. About 400–600 lines total.
- **Auth flow (no Cognito, no Auth.js):**
  1. The SPA loads `https://accounts.google.com/gsi/client` and renders the "Sign in with Google" button (One Tap is optional).
  2. GIS returns a credential (a Google ID token JWT) to the callback, and the SPA sends `POST /api/auth/google {credential}`.
  3. The API calls `verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID })` and checks `email_verified`. It then upserts `users` on `google_sub`, creates a random 32-byte session token, stores `sha256(token)` in `sessions`, and sets the cookie `kbh_session` with `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=30d`.
  4. Each request looks up the session hash and slides the expiry when less than 15 days remain. `POST /api/auth/logout` deletes the row.
  5. CSRF: the API is same-origin with a SameSite=Lax cookie, and state-changing routes also require an `X-KBH: 1` header, which cross-site forms can't send.

  This is the "Lucia-style" pattern (Lucia v3 was deprecated as a library in 2025. Its docs now describe this exact roll-your-own session design, which takes about 80 lines).
- **Reverse proxy/TLS:** **Caddy 2** with automatic Let's Encrypt. Caddyfile about 15 lines. Adds gzip/zstd and immutable cache headers for `/assets/*` and `/strokes/*`.
- **CI/CD:** GitHub Actions. On push to `main`: run `npm ci && npm run build` for the SPA, build the `api` image, and push it to **GitHub Container Registry (GHCR)**. Then SSH to the instance (key in GitHub Secrets) and run `docker compose pull && docker compose up -d && docker compose run --rm api npm run migrate`. SPA static files are copied into a Caddy volume with `rsync`. Deploy takes about 2 minutes, with roughly 2 seconds of API downtime (acceptable).
- **Ops basics:** UFW (allow 22/80/443 only, and SSH is limited to your IP in the Lightsail firewall too), `unattended-upgrades`, a 1 GB swapfile, Docker log rotation (`max-size: 10m`), and Lightsail metric alarms (CPU burst capacity, status check failed) emailed to you, which are free.

### Postgres schema sketch

```sql
CREATE TABLE users (
  id           bigserial PRIMARY KEY,
  google_sub   text UNIQUE NOT NULL,          -- stable Google account ID
  email        text NOT NULL,                 -- shown in settings only; no name/photo stored
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz
);

CREATE TABLE sessions (
  id_hash    bytea PRIMARY KEY,               -- sha256(token); raw token only in cookie
  user_id    bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  user_agent text
);
CREATE INDEX ON sessions (user_id);

-- scalar progress + settings (one row per user), mirrors kbh:v1 top-level fields
CREATE TABLE progress (
  user_id       bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp            integer NOT NULL DEFAULT 0,
  streak        integer NOT NULL DEFAULT 0,
  last_complete date,
  quota         smallint NOT NULL DEFAULT 3 CHECK (quota BETWEEN 1 AND 20),
  level         text NOT NULL DEFAULT '10',    -- '10', 'hira', 'kata', ...
  lang          text NOT NULL DEFAULT 'jp' CHECK (lang IN ('jp','en')),
  rev           integer NOT NULL DEFAULT 0,    -- optimistic-concurrency counter
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- per-character state: replaces the mastered[] and wrong[] arrays
CREATE TABLE user_chars (
  user_id     bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ch          text   NOT NULL,                 -- '山', 'あ', 'ア'
  script      text   NOT NULL CHECK (script IN ('kanji','hiragana','katakana')),
  mastered_at timestamptz,                     -- NULL = not mastered
  in_review   boolean NOT NULL DEFAULT false,  -- = in old wrong[] list
  miss_count  integer NOT NULL DEFAULT 0,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ch)
);
CREATE INDEX ON user_chars (user_id) WHERE in_review;

-- today's set / quiz; small JSON blob, one row per user per day
CREATE TABLE daily_state (
  user_id  bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day      date   NOT NULL,                    -- client local date (string from todayStr())
  set_chars text[] NOT NULL DEFAULT '{}',
  done      text[] NOT NULL DEFAULT '{}',
  tested    text[] NOT NULL DEFAULT '{}',
  quiz      jsonb,
  PRIMARY KEY (user_id, day)
);
```

At under 50 users the database stays well under 50 MB for years. Old `daily_state` rows are pruned after 90 days by a nightly `DELETE`.

**API surface (about 8 routes):** `POST /api/auth/google`, `POST /api/auth/logout`, `GET /api/me`, `GET /api/state` (returns the whole state in the existing `kbh:v1` shape plus `rev`), `PUT /api/state` (whole-state write with an `If-Match: rev` check, so the reducer stays on the client), `POST /api/state/import` (localStorage migration), `DELETE /api/me` (account deletion, for privacy), and `GET /api/health`.

**Sync model:** the client keeps working from `localStorage` exactly as today (offline-tolerant and instant). After `save()`, a debounced (2 s) `PUT /api/state` sends the snapshot with `rev`. The server maps it onto the tables inside one transaction. On `409` (another device wrote first), the client fetches the server state, **merges** it (max XP, union of mastered, union of review minus mastered, later `lastComplete`/streak, and today's `done` unioned if the dates match), then retries. Last-writer-wins on settings is fine.

### Kana stroke data: source and pipeline

- **Source:** **KanjiVG** (r20220427 release, CC BY-SA 3.0). It contains all 46+46 basic kana (plus dakuten and small kana) as SVG files named by codepoint (`03042.svg` = あ), with one `<path>` per stroke in stroke order.
- **Format gap:** hanzi-writer data (what `diagramSVG`/`traceSVG` use) has *filled outline* `strokes` plus `medians` in a 1024 box with y pointing up. KanjiVG has *centerline* paths in a 109×109 box with y pointing down.
- **Build script `scripts/build-kana.mjs`** (runs in `prebuild` next to `copy-strokes.mjs`):
  1. Read the 92 KanjiVG SVGs from a vendored `vendor/kanjivg-kana/` folder (about 400 KB, committed so the build stays reproducible).
  2. For each stroke path, sample about 12–20 points along it with `svg-path-properties` to get `medians`, scaled by ×(1024/109) and y-flipped to match the hanzi-writer coordinates (`y' = 900 - y*scale` to match the existing `flip`).
  3. Write `public/strokes/あ.json` as `{ "format": "centerline", "strokes": [<scaled path d>], "medians": [[...]] , "source": "KanjiVG CC BY-SA 3.0" }`.
- **Renderer change (about 40 lines in `main.js`):** when `data.format === 'centerline'`, draw strokes as `<path fill="none" stroke-width="64" stroke-linecap="round">` instead of filled outlines. Tracing and medians-based stroke checking work unchanged because they already use `medians`.
- **Fallback (only if the centerline look is poor on phones):** animCJK `svgsJaKana` has outline + median data in a similar format. *Its license must be checked before use (assumption: it is Arphic PL/LGPL-style and redistributable with attribution).*
- **Attribution:** add a "Credits" footer link: "Kana stroke data © Ulrich Apel, KanjiVG, CC BY-SA 3.0". The generated JSON files are a derivative and are published under the same license (a `LICENSE-kana.txt` next to them).

### How the kana stage fits the existing flow

- In `data.js`, `LEVELS` gets two entries *before* 10級: `{ id: 'hira', jp: 'ひらがな', en: 'Hiragana', kanji: [...46], script: 'hiragana' }` and `{ id: 'kata', jp: 'カタカナ', en: 'Katakana', ... }`. The existing level chips, `nextKanji`, `fillSet`, daily quota, XP and streak all work as-is, because they only iterate `level().kanji`. Renaming `kanji` → `chars` is optional cleanup.
- `INFO` gains kana entries `{ romaji: 'a', en: 'a' }`. The info card hides on/kun when `script !== 'kanji'`.
- `SIMILAR` gains look-alike groups for multiple choice: `'さちきち'`, `'ぬめ'`, `'はほま'`, `'るろ'`, `'われね'`, `'シツ'`, `'ソン'`, `'クケタ'`, `'ウワフ'`, `'ユコ'`, and so on.
- `SENTENCES` gains about 60–90 hand-written short words in the existing `[char, furigana]` segment style, e.g. `['あ', 'a']` inside `あめ` → the prompt shows romaji and the user writes the kana. This takes about 6–8 hours of content writing with Claude Code drafting and you checking.
- Memory test: part 1 is multiple choice ("which kana is *ki*?"), part 2 is writing from memory with self-grading. The review list is shared across scripts, because `user_chars.script` keeps them apart for stats.
- Unlocking: hiragana is open by default. Katakana and 10級 stay open as well (no gating at MVP).

### localStorage → Postgres migration

1. On first successful sign-in, `GET /api/state` returns `{ empty: true }` for a new user.
2. If `localStorage['kbh:v1']` has any progress (xp > 0 or mastered non-empty), the SPA shows a dialog: "Upload this device's progress to your account?" (it reuses the existing `confirmDialog`).
3. `POST /api/state/import` with the raw `kbh:v1` JSON. The server validates it with a JSON schema (caps array lengths, keeps only characters that exist in `LEVELS`, clamps xp to 0–1,000,000) and inserts rows.
4. If the server already has progress (the user's second device), the client runs the same **merge** function used for 409 conflicts, so nothing is lost.
5. After the upload, the client writes `kbh:v2 = { ...state, rev, userId }` and keeps `kbh:v1` for 30 days as a rollback copy. Signed-out play still works local-only, as it does today.

---

## Build phases & milestones

Assumes about 10–12 focused hours/week as a solo developer working with Claude Code.

| Phase | Duration | Deliverables |
|---|---|---|
| **0. Server bootcamp** | Week 1 (≈10 h) | Lightsail $12 instance in Tokyo, static IP, SSH keys, UFW, Docker Engine + compose plugin, swapfile. `docker compose` with Caddy serving the *current* SPA over HTTPS on a `nip.io`/sslip.io hostname or your domain. Learn: `systemctl`, `journalctl`, `docker logs`, `df -h`. |
| **1. Postgres + API skeleton** | Week 2 (≈12 h) | `db` + `api` containers, node-pg-migrate schema v1, `/api/health`, `psql` habits (`\dt`, `EXPLAIN`). Nightly `pg_dump` to Lightsail Object Storage, plus **one rehearsed restore** onto a scratch DB. |
| **2. Google sign-in** | Week 3 (≈10 h) | Google Cloud OAuth client (Web), GIS button, `/api/auth/google`, sessions, logout, `GET /api/me`. Tested on iOS Safari + Android Chrome (ITP is not a problem since cookies are first-party). |
| **3. Sync + migration → MVP launch** | Weeks 4–5 (≈20 h) | `GET/PUT /api/state`, rev/409 merge, import dialog, signed-out fallback, GitHub Actions deploy via GHCR + SSH. **MVP: kanji app with Google login and cross-device sync live on AWS (end of week 5).** |
| **4. Kana stage → v1** | Weeks 6–7 (≈20 h) | `build-kana.mjs`, centerline renderer, hiragana + katakana levels, INFO/SIMILAR/SENTENCES content, credits page. **v1: 92 kana playable end to end (end of week 7, about 1.75 months).** |
| **5. Hardening** | Week 8 (≈8 h) | Rate limits on auth, account deletion, Lightsail alarms, a written `RUNBOOK.md` (restore, rotate secrets, upgrade Postgres minor version), a load sanity check with `autocannon` (target: 50 rps p95 < 100 ms, which is far above real need). |
| **Later (optional)** | as wanted | Dakuten/small kana, 9級+ unlocks. **Upgrade path:** (1) DB → Lightsail managed DB ($15) or RDS `db.t4g.micro` by changing `DATABASE_URL` + dump/restore (≈2 h); (2) compose → EC2 `t4g.small` with the same images and an EBS volume, or ECS later; (3) Lightsail → VPC peering lets an EC2/RDS move happen in stages. |

Total about 100 hours over about 8 weeks. MVP (sync) at about 5 weeks and kana at about 7 weeks, which is inside the 1–2 month target.

---

## Team & skills needed

- **One developer (you) + Claude Code.** Skills you'll pick up: Ubuntu server basics, SSH/UFW, Docker Compose, Caddy, PostgreSQL (DDL, transactions, `pg_dump`/`pg_restore`, upsert with `ON CONFLICT`), OAuth/OIDC ID-token verification, and cookie sessions.
- Existing skills reused: Vite/vanilla JS, GitHub Actions, and general AWS console use (from Amplify).
- No other people needed. Optionally, a friend with an iPhone and one with Android for the sign-in QA pass (about 1 hour).

---

## Key dependencies and third-party services

| Service / product | Tier / plan | Expected monthly cost |
|---|---|---|
| **Amazon Lightsail Linux/Unix instance**, ap-northeast-1 | **$12/mo bundle** (2 GB RAM, 2 vCPU, 60 GB SSD, 3 TB transfer, public IPv4 included) | $12.00 (*assumption:* new accounts get the first 3 months free on the $5/$7/$12 bundles under the Lightsail free tier, so $0 for months 1–3) |
| Lightsail static IP | attached to instance | $0 |
| Lightsail automatic snapshots | 7 daily snapshots kept, $0.05/GB-mo | ~$1–3 (incremental; ~10–20 GB used) |
| **Lightsail Object Storage** (pg_dump backups) | 5 GB bucket plan, $1/mo | $1.00 |
| Lightsail DNS zone | free (up to 6 zones) | $0 |
| *Compared, not chosen:* Lightsail managed database, PostgreSQL | Standard plan $15/mo (1 GB RAM, 40 GB SSD) | ($15 if switched) |
| *Compared, not chosen:* Lightsail container service | Nano $7 / Micro $10 per month | — |
| Domain (optional) | Route 53 `.com` registration ~$15/yr (hosted zone $0.50/mo if Route 53 DNS is used instead of Lightsail DNS) | ~$1.25 |
| **Google Identity Services / Google Cloud OAuth 2.0 client** | free (External, "In production"; only basic `openid email` scopes, so no verification review) | $0 |
| GitHub Actions | free minutes for public repo / 2,000 min private | $0 |
| GitHub Container Registry | free (public images or within 500 MB private) | $0 |
| Let's Encrypt (via Caddy) | free | $0 |
| Docker images: `caddy:2`, `node:22-alpine`, `postgres:17-alpine` | open source | $0 |
| npm: `fastify`, `@fastify/cookie`, `@fastify/rate-limit`, `google-auth-library`, `pg`, `node-pg-migrate`, `svg-path-properties` | open source | $0 |
| **KanjiVG** kana SVGs | CC BY-SA 3.0 (attribution + share-alike on derived stroke JSON) | $0 |

**Total: about $14–17/mo** (≈$15–18 with a domain). With the assumed free months, about $2–4/mo for months 1–3. The worst case, if you upgrade to managed DB, is about $23–25/mo, still under $30. There is no usage-based compute or request billing, and data transfer overage only starts beyond 3 TB/mo. The only variable items are snapshot GBs and the $1 bucket.

---

## Main risks and unknowns

1. **Single point of failure / you are the DBA.** A bad `apt upgrade`, a full disk, or a corrupted volume takes everything down. *Mitigation:* daily snapshots, nightly off-box `pg_dump`, a rehearsed restore in Phase 1, and Docker log rotation. The brief accepts occasional downtime.
2. **Kana rendering quality from centerline data.** Stroked centerlines look more "marker-like" than the outline-based kanji, and the stroke-width may need tuning per character. *Mitigation:* prototype 5 kana in week 1 as a spike (about 2 h), with animCJK as a fallback after a license check.
3. **CC BY-SA share-alike** applies to the generated kana JSON. That is fine for a free app, but the files must stay openly licensed and attributed.
4. **Burstable CPU.** Lightsail bundles accumulate CPU credits. Sustained `docker build` on the box could drain them. *Mitigation:* build images in GitHub Actions, never on the instance.
5. **Security surface is yours.** Open SSH, an unpatched Postgres, or a leaked session secret. *Mitigation:* key-only SSH limited to your IP in the Lightsail firewall, Postgres never published on a host port, `unattended-upgrades`, and secrets in a `.env` with 600 permissions (not in git).
6. **Pricing/free-tier assumptions.** The Lightsail 3-month free offer and the per-region bundle prices must be checked on the pricing page at signup. Since Feb 2024, public IPv4 is bundled into Lightsail plan prices (not billed separately as on EC2).
7. **Sync edge cases:** midnight rollovers across time zones (`day` is the client-local date), two devices editing the same day's quiz. The merge function needs unit tests (about 3 h budgeted in Phase 3).
8. **GIS on in-app browsers** (LINE/Instagram webviews) can block Google sign-in ("disallowed_useragent"). *Mitigation:* detect these and show "open in Safari/Chrome".

---

## What this plan deliberately trades away

- **High availability and managed durability.** One instance, one disk, and backups you run yourself, instead of the multi-AZ/managed guarantees of RDS, Aurora or DynamoDB.
- **Scale-to-zero cost.** You pay $12 even in a month with zero users, while a serverless plan could be about $0–3 at this traffic. The trade buys *predictability* plus learning.
- **Global edge caching.** No CloudFront/Lightsail distribution at launch, because one Tokyo origin is fast enough for Japan-based friends. Users abroad get about 150–250 ms latency. A Lightsail distribution can be added later (free for 12 months, $2.50/mo after).
- **Managed auth features.** No Cognito/Auth.js: no built-in MFA, account linking, or other providers. Only Google, done by hand in about 150 lines.
- **Zero-ops convenience of Amplify.** You give up Amplify's git-push hosting and accept SSH, OS patching and Docker upkeep (about 1 h/month) in exchange for learning Linux and Postgres.
- **Exact EC2/RDS skills.** Lightsail is a simplified wrapper. You learn the Linux/Docker/Postgres skills that carry over, but not VPCs, security groups, IAM instance roles or RDS parameter groups. Those come with the documented later migration.
