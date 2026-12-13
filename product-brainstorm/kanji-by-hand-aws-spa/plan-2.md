# Plan 2: "One Box" — own the whole stack on a Graviton EC2 instance

**Pitch:** One small Graviton EC2 instance in Tokyo runs Caddy, a Fastify API and PostgreSQL that you install yourself. It serves the SPA, handles Google sign-in and stores everyone's progress for about $15–23 a month. You learn EC2 and Postgres properly by running them.

---

## Approach summary

Everything runs on one `t4g.micro` instance (Ubuntu 24.04 LTS arm64, 1 GiB RAM, 2 GiB swap) in `ap-northeast-1`. You can resize it to `t4g.small` in about 5 minutes if memory gets tight. **Caddy** listens on 80/443, gets and renews Let's Encrypt certificates automatically, serves the built Vite SPA from `/srv/kbh/web`, and reverse-proxies `/api/*` to a **Fastify 5 / Node 24 LTS** process on `127.0.0.1:3000` (managed by systemd). **PostgreSQL 18** (from the PGDG apt repo) listens only on localhost. Because the SPA and API share one origin, there is no CORS, and the session cookie is a plain first-party `HttpOnly; Secure; SameSite=Lax` cookie. That matters for Safari on iPhones.

Sign-in works like this. The **Google Identity Services** button returns an ID token. The API verifies it with `google-auth-library`, upserts the user and creates a session row in Postgres. No Cognito and no extra SaaS. The infrastructure is defined in **Terraform**: VPC, security group, EIP, IAM, S3, DLM snapshots, alarms and budgets. The box is configured by an idempotent `cloud-init` + `bootstrap.sh`.

Operations:
- Nightly `pg_dump` to S3, plus daily EBS snapshots
- `unattended-upgrades` for patching
- CloudWatch agent and alarms with automatic instance recovery
- Admin access through SSM Session Manager only (port 22 stays closed)

To grow later, the API reads one `DATABASE_URL`, so moving to RDS means a dump/restore plus a config change.

**Region choice:** Tokyo. The assumed users are in Japan, phone-first, so a round trip of about 10–30 ms beats about 150 ms from us-east-1. Tokyo costs about $2–4/month more, which fits the budget.

---

## Architecture / key components

### Components

```
Phone / laptop browser
   │  HTTPS (kbh.example.com)
   ▼
[Elastic IP] ── EC2 t4g.micro (Ubuntu 24.04 arm64, 20 GB gp3, public subnet, SG: 80/443 only)
                 ├─ Caddy 2.x  :80/:443  (Let's Encrypt, gzip/zstd, static SPA, /api → :3000)
                 ├─ kbh-api (Node 24 + Fastify 5, systemd, 127.0.0.1:3000)
                 │     ├─ google-auth-library (ID-token verify)
                 │     ├─ pg (node-postgres) pool, max 5
                 │     └─ node-pg-migrate (schema migrations)
                 ├─ PostgreSQL 18 (127.0.0.1:5432, shared_buffers=128MB)
                 ├─ systemd timer: pg_dump → S3 (nightly) 
                 ├─ amazon-ssm-agent (shell access, deploy commands)
                 └─ amazon-cloudwatch-agent (mem/disk metrics, journald → Logs)
AWS side: S3 (backups + deploy artifacts), EBS snapshots via Data Lifecycle Manager,
          CloudWatch alarms → SNS email, AWS Budgets, Route 53 (DNS)
GitHub Actions ──(OIDC role)──► S3 artifact ──► `aws ssm send-command` runs deploy.sh on the box
```

| Layer | Choice | Why (for this angle) |
|---|---|---|
| OS | Ubuntu 24.04 LTS arm64 | PGDG apt repo, plenty of tutorials, `unattended-upgrades` built in |
| Web/TLS | Caddy 2 | Automatic HTTPS with almost no config. Nginx + certbot is the alternative for "learn more Nginx" |
| API | Node 24 LTS + Fastify 5, plain JS (ESM) | Same language as the SPA, schema validation built in, small memory footprint (~60–90 MB RSS) |
| DB | PostgreSQL 18, self-installed | The main learning goal: `psql`, roles, `pg_hba.conf`, tuning, backups, upgrades |
| DB access | `pg` + handwritten SQL, `node-pg-migrate` | You learn SQL rather than an ORM. Migrations are plain `.sql` files |
| Auth | Google Identity Services (button, popup/callback mode) + server-side `verifyIdToken` + DB sessions | No Cognito and no Auth0. Fully understandable |
| IaC | Terraform 1.10+ (S3 backend with native `use_lockfile`) | Skills carry over beyond AWS. One `infra/` folder of about 300 lines |
| Config mgmt | cloud-init + `infra/bootstrap.sh` (idempotent) | Ansible would be overkill for one box. Rebuilding a box = `terraform apply` + restore |
| CI/CD | GitHub Actions (already used for Pages) | Extends the existing workflow |

**Decision: serve the SPA from the box, not S3 + CloudFront, for MVP.** Same-origin cookies avoid CORS and third-party-cookie problems, and there are fewer moving parts. The SPA is about 200 KB of JS/CSS plus about 1 MB of stroke JSON in total, and Caddy serves it with `Cache-Control: immutable` for hashed assets. CloudFront can be put in front later (v1+, optional) with both `/` and `/api/*` going to the EC2 origin, so the origin stays the same.

**No NAT gateway, no ALB.** Either one alone costs about $16–45/month and would break the budget. The instance sits in a public subnet with an EIP, and the security group allows only 80/443 inbound.

### Memory budget on t4g.micro (1 GiB) — assumption, verify with `free -m` in Phase 2
Postgres ~150 MB (shared_buffers 128 MB, `max_connections=20`), Node ~90 MB, Caddy ~30 MB, SSM agent ~40 MB, CloudWatch agent ~50 MB, OS ~150 MB → about 510 MB, plus a 2 GiB swap file and `vm.swappiness=10`. If the `mem_used_percent` alarm stays above 85% or there are OOM kills, stop the instance, change the type to `t4g.small` and start it again (the EIP stays attached).

### Auth flow (Google Identity Services, no broker)
1. In Google Cloud Console, create an OAuth 2.0 Client ID (Web). Authorized JS origins: `https://kbh.example.com`, `http://localhost:5173`. Consent screen: External, scopes `openid email profile` only. These are non-sensitive scopes, so publishing to "In production" needs no Google verification. **Assumption:** no logo is uploaded, because that triggers brand verification.
2. The SPA loads `https://accounts.google.com/gsi/client` and renders the Sign in with Google button (`ux_mode: 'popup'`, callback). One Tap is optional, and Chrome runs it through FedCM.
3. The callback receives `credential` (a JWT ID token) and calls `POST /api/auth/google {credential}` with the header `X-Requested-With: kbh`.
4. The API calls `OAuth2Client.verifyIdToken({idToken, audience: GOOGLE_CLIENT_ID})`, which checks the signature against Google's JWKS (cached), `iss`, `aud` and `exp`. It also requires `email_verified`.
5. It upserts `users` by `google_sub`, inserts a `sessions` row (random 32-byte id, stored as a SHA-256 hash) and sets `Set-Cookie: sid=…; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`. The session lasts 30 days and slides forward on use.
6. CSRF protection: SameSite=Lax, plus a required custom header and an `Origin` check on every non-GET request.
7. `POST /api/auth/logout` deletes the session. A daily cron deletes expired sessions.
8. Guest mode stays: you can play without signing in and progress stays in localStorage, as it does today.

Personal data kept: Google `sub`, email and display name. No profile photo is stored. `DELETE /api/me` deletes the account, and `ON DELETE CASCADE` removes everything that belongs to it.

### Postgres schema sketch

```sql
CREATE TABLE users (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  google_sub   text NOT NULL UNIQUE,
  email        text NOT NULL,
  display_name text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz
);

CREATE TABLE sessions (
  id_hash     bytea PRIMARY KEY,               -- sha256(cookie value)
  user_id     bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  user_agent  text
);
CREATE INDEX ON sessions (expires_at);

-- One row per user: scalar progress + settings (mirrors kbh:v1 top-level fields)
CREATE TABLE progress (
  user_id        bigint PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  xp             integer NOT NULL DEFAULT 0 CHECK (xp >= 0),
  streak         integer NOT NULL DEFAULT 0,
  last_complete  date,
  quota          smallint NOT NULL DEFAULT 3 CHECK (quota BETWEEN 1 AND 20),
  level          text NOT NULL DEFAULT 'hira',   -- 'hira' | 'kata' | '10' | '9' ...
  lang           text NOT NULL DEFAULT 'jp' CHECK (lang IN ('jp','en')),
  version        integer NOT NULL DEFAULT 0,     -- optimistic concurrency
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- Characters (kana or kanji) the user has mastered
CREATE TABLE mastered (
  user_id     bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  ch          text   NOT NULL,                   -- single code point
  stage       text   NOT NULL,                   -- 'hira' | 'kata' | '10' ...
  mastered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, ch)
);

-- Review ("wrong") list; soft-delete keeps merge semantics simple
CREATE TABLE review_items (
  user_id     bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  ch          text   NOT NULL,
  added_at    timestamptz NOT NULL DEFAULT now(),
  cleared_at  timestamptz,                       -- NULL = still on the review list
  PRIMARY KEY (user_id, ch)
);

-- Today's set / done / tested / quiz (shape changes often → jsonb)
CREATE TABLE day_state (
  user_id   bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  day       date   NOT NULL,                     -- client-local date string, as today
  state     jsonb  NOT NULL,                     -- {set, done, tested, quiz, memo}
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

-- Append-only XP ledger (learning: aggregates/window functions; enables later stats/leaderboard)
CREATE TABLE xp_events (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id   bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  at        timestamptz NOT NULL DEFAULT now(),
  kind      text NOT NULL,                       -- 'char','quota_bonus','choice','sentence','review'
  ch        text,
  amount    smallint NOT NULL
);
CREATE INDEX ON xp_events (user_id, at);
```

The app connects as the role `kbh_app`, which has DML only on these tables. `kbh_migrate` owns the schema. `postgres` peer authentication is for local use only, and `pg_hba.conf` allows only `127.0.0.1/32` with `scram-sha-256`.

### API surface (about 8 endpoints)
`POST /api/auth/google`, `POST /api/auth/logout`, `GET /api/me`, `DELETE /api/me`, `GET /api/progress` (full snapshot in the same shape as `kbh:v1`), `PUT /api/progress` (snapshot + `baseVersion`), `POST /api/progress/import` (first-login migration), `GET /api/healthz` (checks the DB with `SELECT 1`). Fastify JSON schemas validate every body. `@fastify/rate-limit` allows 60 requests/minute per IP on auth.

### Sync model (keeps `main.js` changes small)
- `main.js` keeps its in-memory `state` and its `save()` function. `save()` still writes localStorage and also schedules a **debounced (2 s) `PUT /api/progress`** when the user is signed in. There is also a `visibilitychange`/`pagehide` flush using `fetch(..., {keepalive:true})`.
- The server runs the write in one transaction. It updates `progress` (`WHERE version = $base`), upserts `mastered`/`review_items`/`day_state` and returns the new version.
- On a version conflict (two devices), the server returns `409` with its current snapshot, and the client merges deterministically:
  - `xp = max`
  - `mastered` = union
  - `review_items` = per-item latest of `added_at`/`cleared_at`
  - `streak`/`lastComplete` from whichever has the later `lastComplete`
  - `day_state` from whichever has more `done` for the same date

  The client then retries. For a single user switching between phone and laptop, that is good enough.
- When the app opens while signed in, it calls `GET /api/progress`, and the server is the source of truth.
- XP is still computed client-side in MVP, so it can be cheated, which is fine for friends. The `xp_events` ledger allows server-side validation later.

### localStorage migration
1. When the user first signs in on a device, the client reads `kbh:v1`.
2. If the server has **no progress row**, it calls `POST /api/progress/import` with the local snapshot. The server creates the rows and backfills `mastered.stage='10'` for existing kanji.
3. If the server **has** progress and the local data is non-trivial (xp > 0 or mastered is not empty) and has not been imported for this user, the client shows a dialog: "Merge this device's progress (⭐ 120, 14 kanji) into your account?" → Merge (same rules as conflict merge) / Discard local.
4. Then it sets `kbh:v1:owner = <user id>` so the dialog never shows again. Later, localStorage is only a cache of server state. Signing out clears the cache, so a shared device does not leak progress.
5. The key `kbh:v1` stays as it is, and new fields are added in the same backwards-compatible way `load()` already merges defaults.

### Kana stage: stroke data sourcing and fit into the existing flow
- **Primary source: animCJK** (`parsimonhi/animCJK`, file `graphicsJaKana.txt`). It is in the **Make Me a Hanzi format** (`{character, strokes:[svg path outlines], medians:[[x,y]...]}`, 1024 box, y-up). That is the same format `hanzi-writer-data-jp` uses and the format `main.js` already expects (`flip = 900 - y`), so the existing `diagramSVG`/`traceSVG`/`blankSVG` should work with no renderer changes. **Assumption to verify on day 1:** coordinate box and y-offset match. Also check the license terms; animCJK is distributed under the Arphic Public License / LGPL. Record attribution in a credits page.
- **Fallback / cross-check: KanjiVG** (CC BY-SA 3.0, `kanji/03042.svg` etc. for each kana). Its strokes are centerline paths in a 109×109 box. A build script (`scripts/kanjivg-to-hw.mjs`, about 80 lines) would scale ×9.4, flip y, sample medians along each path (`svg-path-properties`) and draw outlines as stroked paths rather than filled outlines. That needs a small renderer branch (`stroke` instead of `fill`). Use KanjiVG only if animCJK fails the check. If used, the derived JSON files are CC BY-SA, and attribution goes on the credits page.
- **Build integration:** extend `scripts/copy-strokes.mjs` so it reads characters from every `LEVELS` entry and looks first in `node_modules/hanzi-writer-data-jp`, then in `vendor/animcjk/kana/*.json`. Commit the 92 extracted kana JSONs (about 1–2 KB each) under `vendor/` so builds don't depend on the network. Fail the build if any character in an unlocked level is missing.
- **Data (`data.js`):**
  - Add `{id:'hira', jp:'ひらがな', en:'Hiragana', kanji:[…46]}` and `{id:'kata', jp:'カタカナ', en:'Katakana', kanji:[…46]}` **at the front of `LEVELS`**, as the default level for new users. Keep the `kanji` field name in MVP to avoid churn, and rename it to `chars` in v1.
  - `INFO` entries for kana: `{romaji:'a', en:'a (as in father)', kun:'あ'}`.
  - `SIMILAR` look-alike groups for multiple choice: `'あお' 'ぬめ' 'われね' 'はほ' 'さち' 'るろ' 'いり' 'シツ' 'ソン' 'クタ' 'ユコ' 'ウワラ' 'ヌス' 'マム' 'ノメ'`.
  - About 92 short hand-written example words for `SENTENCES` (e.g. `[あ]め`, `[ね]こ`), where the blanked segment is the kana. This works the same way the kanji sentence blanks work now.
- **Flow:** no new screens. trace → daily quota → multiple-choice test → write-from-memory self-grade → review list all treat a kana character exactly like a kanji, because they work on single code points. Kana and kanji keys never collide (カ U+30AB ≠ 力 U+529B, ロ ≠ 口, ニ ≠ 二, エ ≠ 工). The level chip row gains two chips. EN mode shows romaji.

---

## Build phases & milestones

Rough effort assumes **about 12–15 h/week** solo with Claude Code. Total to launch is about **90–110 h over 7–8 weeks**, inside the 1–2 month window, but closer to 2 months than 1.

| Phase | Weeks | Hours | Deliverables |
|---|---|---|---|
| **0. Groundwork** | wk 1 | ~8 | AWS account: MFA, an IAM Identity Center user, an AWS Budgets alert at $20/$30/$45. Domain bought and Route 53 hosted zone created. Google OAuth client and consent screen. **Learning spike:** launch a throwaway t4g.micro in the console, SSH/SSM in, `apt install postgresql`, create a DB, then terminate it. |
| **1. Kana stage (frontend only)** | wk 1–2 | ~14 | animCJK kana extracted and verified, `copy-strokes` extended, LEVELS/INFO/SIMILAR/SENTENCES for 92 kana, credits page. **Shipped to the existing GitHub Pages site right away**, separate from the infra work, so users get value early. |
| **2. Infra as code** | wk 2–3 | ~16 | `infra/` Terraform: VPC (1 public subnet, IPv4+IPv6), SG, EC2 + EIP, IAM instance profile (SSM, S3 put/get on 2 prefixes), S3 buckets (backups with lifecycle, artifacts), DLM daily snapshot (keep 7), Route 53 A/AAAA, SNS topic, alarms. `bootstrap.sh`: PGDG Postgres 18, Node 24 (NodeSource), Caddy (official apt repo), swap, `unattended-upgrades`, CloudWatch agent, systemd units. Caddy serving a "hello" page on HTTPS. |
| **3. API + DB + auth** | wk 3–5 | ~28 | Fastify app in `api/` (same repo), migrations 001–003, Google sign-in end to end, sessions, `/api/progress` GET/PUT/import, merge function with unit tests (`node --test`), local dev with Postgres in Docker or Homebrew. |
| **4. Client sync + migration** | wk 5–6 | ~14 | Sign-in button/header, debounced sync, conflict merge, first-login import dialog, sign-out cache clear, offline tolerance (queue the last snapshot and retry). |
| **5. Ops hardening + CI/CD → MVP launch** | wk 6–7 | ~14 | GitHub Actions: build → upload to S3 → `ssm send-command deploy.sh` (fetch, `npm ci --omit=dev`, migrate, `systemctl restart`). Nightly `pg_dump -Fc` → S3. **Restore drill** onto a second throwaway instance (documented in `infra/RUNBOOK.md`). Alarms tested. Phone + laptop acceptance test with 2–3 friends. Pages site redirects to the new domain. **MVP live: end of week 7.** |
| **v1** | wk 8–11 | ~20 | Rename `kanji` → `chars`. Dakuten/handakuten + small kana (ゃゅょっ) if wanted. Server-side XP validation using `xp_events`. Simple stats page (SQL window functions: streak history, XP per week). **pgBackRest** or `archive_command` WAL to S3 for point-in-time recovery (learning). Buy a 1-yr Compute Savings Plan or Reserved Instance once the instance size is settled. Postgres tuning with `pg_stat_statements`. |
| **Later** | 3+ months | — | Unlock 9級+ (data only). Optional CloudFront in front of EC2 for edge caching. Optional IPv6-only origin behind CloudFront to drop the IPv4 charge. **Move DB to RDS** (`db.t4g.micro`, about +$15–20/mo) when uptime matters more than cost: `pg_dump` → `pg_restore` → change `DATABASE_URL`. Postgres major upgrade practice (`pg_upgradecluster`). Leaderboards. |

---

## Team & skills needed

- **Team:** 1 developer (the owner) + Claude Code. No hires.
- **Skills, ranked by how new they are (estimated ramp-up time included in the phase hours above):**
  - EC2 basics: AMIs, instance types, EBS, EIP, security groups, instance profiles, SSM Session Manager (~6 h)
  - Linux admin on Ubuntu: systemd units/timers, journald, apt, swap, users/permissions, `unattended-upgrades` (~8 h)
  - PostgreSQL: `psql`, roles/grants, `pg_hba.conf`, schema design, transactions, `jsonb`, `pg_dump`/`pg_restore`, `EXPLAIN`, basic tuning (~10 h, with more in v1)
  - Terraform: providers, state in S3, modules not needed (~6 h)
  - Node/Fastify server development: routing, schemas, cookies, `pg` pool (~4 h, since JS is already familiar)
  - OAuth/OIDC basics: ID tokens, audience checks, cookie security, CSRF (~3 h)
  - Caddy config and TLS/DNS basics (~2 h)
- **Ongoing ops time after launch:** about **1–2 h/month**. That covers reading alarm emails, a monthly `apt` reboot window, checking that backups landed, and a quarterly restore drill.

---

## Key dependencies & third-party services (for cost lookup)

Region **ap-northeast-1 (Tokyo)**. Prices are from memory and need to be checked by the pricing step.

| Service | Tier / configuration | Rough monthly cost (no free tier) |
|---|---|---|
| **Amazon EC2** | `t4g.micro` Linux on-demand, 730 h (≈ $0.0108/h) | ~$7.90 |
| ↳ upgrade option | `t4g.small` on-demand (≈ $0.0216/h) | ~$15.80 |
| ↳ later | 1-yr no-upfront Compute Savings Plan / RI on t4g | about −25–35% |
| **Public IPv4 address charge** (VPC public IPv4, Elastic IP attached to running instance) | 1 address × 730 h × $0.005/h | **$3.65** |
| **Amazon EBS** | gp3 root volume 20 GB (≈ $0.096/GB-mo Tokyo), baseline 3000 IOPS/125 MB/s included | ~$1.92 |
| **EBS Snapshots** (Data Lifecycle Manager, daily, keep 7) | about 3–5 GB incremental stored (≈ $0.05/GB-mo) | ~$0.25 |
| **Amazon S3** | Standard bucket for deploy artifacts + backups. Lifecycle: backups → Standard-IA after 30 d, expire after 90 d. Under 2 GB | ~$0.10 |
| **Data transfer out** | Under 5 GB/mo (100 GB/mo free to internet, aggregated across services) | $0 |
| **Amazon Route 53** | 1 hosted zone ($0.50) + queries (~$0.01). Optional 1 HTTPS health check (~$0.50–0.75) | ~$0.50–1.25 |
| **Domain registration** | `.com` via Route 53 (~$15/yr), or Cloudflare Registrar at cost (~$10.5/yr) with DNS kept in Route 53 | ~$0.90–1.25 |
| **Amazon CloudWatch** | Basic EC2 metrics (free). Agent custom metrics: ~4 (mem, swap, disk, Postgres up) × $0.30. Logs: under 0.5 GB ingested × $0.76 (Tokyo), 14-day retention. 3–5 alarms (10 free) | ~$1.50 |
| **Amazon SNS** | Email notifications for alarms (free tier: 1,000 emails) | $0 |
| **AWS Systems Manager** | Session Manager + Run Command (no charge for EC2) | $0 |
| **AWS Budgets** | 2 budgets (first 2 free) | $0 |
| **Terraform** | Terraform CLI (BSL, free). State in an S3 bucket (included above) | $0 |
| **Google Identity Services / Google Cloud OAuth client** | Free. Consent screen "External", basic scopes, no verification | $0 |
| **Let's Encrypt** (via Caddy) | Free | $0 |
| **GitHub** | Free plan, Actions minutes for a public/private repo well under 2,000 min/mo | $0 |
| **Open-source on the box** | Ubuntu 24.04 LTS, PostgreSQL 18 (PGDG), Node.js 24 LTS, Fastify 5, Caddy 2, `pg`, `node-pg-migrate`, `google-auth-library`, `@fastify/cookie`, `@fastify/rate-limit` | $0 |
| **Stroke data** | animCJK kana (Arphic PL / LGPL, to verify), KanjiVG fallback (CC BY-SA 3.0) | $0 (attribution) |

**Estimated total:**
- **t4g.micro: about $15–17/month.** Recommended start.
- **t4g.small: about $23–25/month.** Both are under the $30 target with headroom under the $50 cap.
- In us-east-1 the same setup would be about $13 (micro) / $20 (small).

**Free tier (assumptions):**
- *Legacy 12-month free tier* (account created before 15 Jul 2025 and still within 12 months): 750 h/mo t4g.micro is not included (the legacy tier covers t2/t3.micro), but 750 h of public IPv4, 30 GB EBS and 5 GB S3 are. That would save about $5.50/month.
- *New credit-based Free Plan* (accounts created after 15 Jul 2025): $100–200 of credits for 6 months, and t4g.micro/t4g.small are eligible instance types. The first ~6 months would effectively cost $0. Note that a free-plan account must be upgraded to a paid plan before the credits/6 months run out, or the resources are shut down.
- The old "t4g.small free trial until 31 Dec 2025" has ended and is **not** assumed.

**Cost traps to avoid (listed so the evaluator can check them):** a NAT gateway (~$45/mo in Tokyo), an ALB (~$20/mo), extra unattached EIPs ($3.65 each), CloudWatch Logs with no retention limit, and detailed monitoring (1-minute metrics).

---

## Main risks & unknowns

1. **Single point of failure.** One AZ, one instance, one disk. If the instance fails, the app is down. Mitigations:
   - A CloudWatch `StatusCheckFailed_System` alarm with the **EC2 auto-recover action**, plus `StatusCheckFailed_Instance` → reboot
   - Daily EBS snapshots (RPO ≤ 24 h, or ≤ 1 h if `pg_dump` runs hourly, which is cheap at this size)
   - A rehearsed rebuild in about 30–45 min using `terraform apply` + `bootstrap.sh` + `pg_restore`

   This is acceptable under the brief's "moderate" risk tolerance.
2. **Security is fully your responsibility.** Mitigations:
   - SG allows only 80/443, there is no SSH, admin access is through SSM, and Postgres is bound to localhost
   - `unattended-upgrades` for security updates, plus a monthly manual reboot for kernel updates (or `Automatic-Reboot "true"` at 04:00 JST)
   - IMDSv2 required, secrets (Google client ID, DB password, session pepper) in **SSM Parameter Store SecureString** (standard tier, free)
   - Caddy security headers

   Remaining risk: a misconfiguration made while learning. A Phase 5 checklist review with Claude Code helps.
3. **1 GiB RAM may be too small.** Mitigated by swap, Postgres settings sized for it, the memory alarm and a 5-minute resize to t4g.small (+$8/mo).
4. **Kana stroke data fit (unknown).** It is unconfirmed that animCJK's kana use exactly the same box/offset as hanzi-writer-data-jp, and the license needs checking. The KanjiVG fallback adds about 6–8 h (conversion script + stroked-path rendering). This is the first thing to check in Phase 1.
5. **Sync/merge bugs.** Two devices used offline on the same day could double-count `done` or the streak. Mitigated by deterministic merge rules with unit tests and by the server being authoritative once online. Worst case is a small XP inaccuracy, which is low stakes.
6. **Day boundaries and time zones.** The client decides "today" (as it does now). A friend travelling could see streak edge cases. Accepted for MVP.
7. **Google sign-in edge cases.**
   - Users of in-app browsers (LINE, Instagram webviews) may be blocked by Google ("disallowed_useragent"). The fix is a message telling them to open the page in Safari/Chrome.
   - FedCM/One Tap behaviour changes. Using the explicit button rather than relying on One Tap avoids most of this.
8. **Schedule risk.** About 100 h is roughly double a managed/serverless plan's build time, because of the learning curve (Linux, Postgres, Terraform all new). The "speed to launch" priority is partly sacrificed. It is mitigated by **shipping the kana stage to GitHub Pages in week 2**, before any infrastructure exists.
9. **Let's Encrypt/Caddy problems.** DNS must point to the EIP before the first start, and the rate limit of 5 duplicate certificates/week can be hit during repeated rebuilds. Use the LE staging CA while iterating on Terraform.
10. **Postgres major upgrades** (18 → 19 in about late 2027) are manual (`pg_upgradecluster`). That is a learning exercise, and it needs a dump beforehand.

---

## What this plan deliberately trades away

- **High availability and managed durability.** No Multi-AZ, no managed backups, and no point-in-time recovery until v1's WAL archiving. Downtime during patch reboots (~1 min/month) and recovery from failures is accepted.
- **Zero-ops.** You are signing up for patching, disk/memory monitoring, backup checks and restore drills, about 1–2 h/month for as long as the app runs. Amplify/Lambda/Aurora-style plans avoid this.
- **Fastest time to launch.** About 7–8 weeks instead of about 3–4, because time goes into learning EC2, Linux, Postgres and Terraform. This trade is deliberate and matches the developer's learning goal and their preference for lower cost over speed.
- **Global edge performance and CDN caching.** Assets are served from one Tokyo box (fine for friends in Japan, slower abroad) until CloudFront is added.
- **Elastic scaling and cost that tracks usage.** The bill is a flat ~$16–24 even with zero users. In exchange, there are no surprises from traffic spikes, and it scales vertically to t4g.medium/large or splits out to RDS when needed.
- **A managed identity product.** No Cognito/Auth0, so there is no email/password login, no MFA management, no account-linking UI and no other social providers. Only Google, implemented by hand, which is exactly what the brief requires.
- **Tamper-proof progress.** XP is client-computed in MVP. Server-side validation is deferred to v1.
