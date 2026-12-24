# Plan 5: "Python-first learning hybrid": one EC2 box you own, then the kana stage

**One-line pitch:** Move the existing Vite SPA to S3 + CloudFront in week 1, then build the account/sync backend the way a Python developer would want to learn it: one Graviton EC2 instance running PostgreSQL you install yourself and a FastAPI app, behind Caddy, reached through CloudFront `/api/*`. The hiragana/katakana stage comes last, once accounts and sync work. Expected bill: about **$16/month** (t4g.micro) or **$24/month** (t4g.small).

> **Revised 2026-12-14** (after the evaluation):
> - Added a section on deploying without Docker and on developing from a macOS 12 Intel MacBook (see "Deployment and development machine").
> - Moved the AWS Paid-plan upgrade to Phase 1.
> - **Reordered the phases (at the developer's request): EC2, Postgres and accounts come first, and the kana stage moves to the end.** The kana-first timing in `analysis.md` and `report.md` no longer applies.
> - Marked the Backblaze B2 off-site copy as able to slip past v1.
>
> Costs and the overall hour totals are unchanged.

---

## Names

Decided 2026-12-23 and 2026-12-24 (MIS-40), when the product was renamed from kanji-by-hand to kanjisurasura.

| What | Old name | Final name |
|---|---|---|
| Site address | `kbh.<domain>` | `kanjisurasura.com` (no subdomain) |
| Site bucket | `kbh-site` | `kanjisurasura-site` |
| Backup bucket | `kbh-backups` | `kanjisurasura-backups` |
| Guest progress in localStorage | `kbh:v1` | `kanjisurasura:v1` (old progress is not copied: only local test data existed) |
| Signed-in cache in localStorage | `kbh:v2:<uid>` | `kanjisurasura:v2:<uid>` |
| Database roles | `kbh_owner`, `kbh_app` | `kanjisurasura_owner`, `kanjisurasura_app` |
| Server folder and service | `/opt/kbh`, `kbh-api` | `/opt/kanjisurasura`, `kanjisurasura-api` |

---

## Approach summary

The plan starts with the part the developer most wants to learn. **Week 1** moves the existing app from GitHub Pages to **S3 + CloudFront** (price class 200, so both Tokyo and European edges serve the static files) and sets up the AWS account properly. **Weeks 2–7** build the backend. One **t4g.micro EC2 instance in ap-northeast-1** runs **self-installed PostgreSQL 17** and a **Python 3.12 FastAPI** app (uvicorn, psycopg 3, Alembic). **Caddy** with Let's Encrypt sits in front. CloudFront forwards `/api/*` to the box so the session cookie stays same-origin. Sign-in uses **Google Identity Services**: the ID token is verified server-side with the `google-auth` library, and sessions are stored in Postgres. Sync is deliberately simple: one JSON **snapshot per user with an integer version** (optimistic concurrency, merge on conflict). There is no event log. **Weeks 7–8** add the hiragana/katakana stage: a 2-hour spike checks whether animCJK's Japanese kana data drops straight into the existing tracer (KanjiVG is the fallback), then the 92 kana become two new `LEVELS` entries, and their progress syncs through the same snapshot with no backend change. Infrastructure starts in the console with a `bootstrap.sh` kept in git. Terraform or CDK-in-Python is a later learning task, not a launch blocker. Ops is basic but real: `pg_dump` to S3 plus an encrypted off-AWS copy, unattended security upgrades, SSM Session Manager instead of SSH, CloudWatch alarms, AWS Budgets, and a short GDPR checklist. The developer never has to learn Node beyond running `npm run build`.

---

## Architecture / key components

### Topology

```
 Phone / laptop (Tokyo, Europe)
   │  Vite SPA (TypeScript) + GIS button (accounts.google.com/gsi/client)
   │  localStorage: kanjisurasura:v1 (guest) / kanjisurasura:v2:<uid> (signed-in cache)
   ▼
 CloudFront distribution  kanjisurasura.com   (PriceClass_200: includes Japan + Europe edges)
   ├── default  /*      → S3 bucket kanjisurasura-site (private, Origin Access Control) [cached]
   └── /api/*           → origin api-origin.kanjisurasura.com:443                       [CachingDisabled,
                           + custom header X-Origin-Verify: <secret>                     AllViewerExceptHostHeader]
                                   ▼
 EC2 t4g.micro (arm64, Ubuntu 24.04 LTS), ap-northeast-1, 1 AZ, Elastic IP, 20 GB gp3
   ├── Caddy 2 (:80/:443, Let's Encrypt cert, rejects requests without X-Origin-Verify)
   ├── uvicorn + FastAPI (127.0.0.1:8000, 1 worker, systemd unit, --proxy-headers)
   ├── PostgreSQL 17 (PGDG apt repo, listen 127.0.0.1 only, max_connections=20)
   ├── amazon-ssm-agent (Session Manager, Run Command for deploys), CloudWatch agent (mem + disk)
   └── cron/systemd timers: nightly pg_dump → S3 → Backblaze B2; session cleanup
```

**Why the API goes through CloudFront and not a separate `api.` host:** the cookie is set on `kanjisurasura.com`, the same origin as the SPA. That avoids CORS and avoids third-party-cookie problems in Safari/ITP. Users in Europe also terminate TLS at a nearby edge (Frankfurt/Paris/Amsterdam), and CloudFront keeps warm connections to the Tokyo origin over the AWS backbone.

### Region choice for the box: **ap-northeast-1 (Tokyo)**, with eu-central-1 as the documented alternative

| Criterion | ap-northeast-1 Tokyo | eu-central-1 Frankfurt / eu-west-1 Ireland |
|---|---|---|
| RTT Tokyo user → origin | ~5–15 ms | ~220–260 ms |
| RTT Europe user → origin (via nearby CF edge) | ~220–260 ms | ~10–30 ms |
| What the user feels | Sync is background (UI runs from local state); sign-in is one ~0.3–0.5 s round trip for the far group either way | same, mirrored |
| GDPR: storing EU residents' data | Japan has an **EU adequacy decision (2019, reaffirmed 2023)**, so storing EU users' data in Tokyo is a lawful transfer with no SCCs needed | data stays in the EU, simplest story |
| Japanese users (APPI) | domestic | transfer abroad, EU is APPI-whitelisted, also fine |
| Price (t4g.micro on-demand, *verify*) | ~$0.0108/h ≈ $7.9/mo | ~$0.0096/h ≈ $7.0/mo |
| Developer operations | same time zone as developer (*assumption: developer is in Japan*) | maintenance windows less convenient |

**Decision:** Tokyo. Sync is a few small requests per session that happen in the background, so a quarter-second of latency for one group is invisible. The legal difference is small because of the Japan–EU adequacy decision. Being near the developer and the (*assumed*) Tokyo majority settles it. **Decision rule:** if more than ~60% of active users turn out to be in Europe after 2 months, move the box to eu-central-1. That takes about 2 h with `bootstrap.sh` + `pg_restore` + a DNS change, and is a nice ops drill. Note that Google itself is a US processor regardless of region (EU–US Data Privacy Framework).

**Maintenance window** chosen for both populations: **21:00–21:30 UTC** (06:00 JST, 22:00 CET). Reboots for kernel patches happen then.

### Tech stack

- **Frontend:** existing Vite 8 SPA, no UI framework. **The whole frontend is TypeScript** (`strict`): the existing `main.js` and `data.js` are converted to `main.ts` and `data.ts` (MIS-43) before sign-in and sync are built. New modules: `src/auth.ts` (GIS button, `/api/me`), `src/sync.ts` (pull/push/merge), `src/merge.ts` (pure functions, unit-tested with Vitest *or* with a tiny Python port; *assumption:* Vitest is acceptable as "running JS tests", not learning Node). Vite strips types without checking them, so a `typecheck` script (`tsc --noEmit`) runs in CI. `vite.config.js` builds with a relative `base` (`./`), and the AWS deploy passes `--base=/`.
- **Backend (Python):** Python 3.12, **FastAPI**, **uvicorn**, **psycopg 3** + `psycopg_pool` (raw SQL; the schema is tiny and writing SQL is the Postgres learning goal), **Alembic** (migrations as `op.execute("""SQL""")`, SQLAlchemy only as Alembic's engine), **pydantic v2** (request validation, 64 KB snapshot cap), **google-auth** (`google.oauth2.id_token.verify_oauth2_token`), **uv** for dependency/venv management, **pytest** + `httpx` test client against a real Postgres (GitHub Actions `services: postgres:17`).
- **Edge/proxy:** Caddy 2 from the official apt repo. ~15-line `Caddyfile`: `reverse_proxy 127.0.0.1:8000`, header-matcher on `X-Origin-Verify`, security headers, access log rotated at 14 days.
- **Database:** PostgreSQL 17 from the PGDG apt repo. `shared_buffers=128MB`, `work_mem=4MB`, `max_connections=20`, `listen_addresses='localhost'`, `scram-sha-256`. App role `kanjisurasura_app` (DML only), migration role `kanjisurasura_owner`.
- **CI/CD:** GitHub Actions with **OIDC → IAM role** (no long-lived keys). The site job runs `npm ci && npm run build` → `aws s3 sync dist/ s3://kanjisurasura-site --delete` (hashed assets `Cache-Control: max-age=31536000, immutable`, `index.html` `no-cache`) → `cloudfront create-invalidation /index.html`. The API job runs pytest → `aws ssm send-command` → `/opt/kanjisurasura/deploy.sh <git-sha>` (git fetch, `uv sync --frozen`, `alembic upgrade head`, `systemctl restart kanjisurasura-api`, curl `/api/health`).

### Postgres schema sketch

```sql
-- 0001_initial (Alembic, raw SQL)
CREATE TABLE users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  google_sub    text        NOT NULL UNIQUE,          -- stable Google account id
  email         text        NOT NULL,                 -- only for contact / deletion requests
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz
);                                                     -- no name, no photo, no locale

CREATE TABLE sessions (
  id_hash       bytea       PRIMARY KEY,              -- sha256(random 32-byte cookie value)
  user_id       bigint      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,                 -- 30 days, sliding
  ua_hint       text                                  -- e.g. "iPhone Safari", truncated, for "your devices"
);
CREATE INDEX sessions_user_idx    ON sessions(user_id);
CREATE INDEX sessions_expires_idx ON sessions(expires_at);

CREATE TABLE progress (
  user_id         bigint      PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version         integer     NOT NULL DEFAULT 1,     -- optimistic concurrency token
  schema_version  smallint    NOT NULL DEFAULT 2,     -- shape of `data` (kanjisurasura:v1 → 2 adds kana levels)
  data            jsonb       NOT NULL,               -- {lang, quota, level, xp, streak, lastComplete,
                                                      --  mastered[], wrong[], day{date,set,done,memo}}
  updated_at      timestamptz NOT NULL DEFAULT now(),
  device_hint     text,
  CONSTRAINT data_size CHECK (pg_column_size(data) < 65536)
);

-- Safety net, not event sourcing: last 20 snapshots per user, so a bad merge can be undone by hand.
CREATE TABLE progress_history (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    bigint      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version    integer     NOT NULL,
  data       jsonb       NOT NULL,
  saved_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX progress_history_user_idx ON progress_history(user_id, version DESC);
-- trigger AFTER UPDATE ON progress inserts OLD row; nightly job keeps newest 20 per user.
```

Later Postgres learning tasks (v1+, optional): a `kanjisurasura_stats` view using `jsonb_array_length(data->'mastered')`, `pg_stat_statements`, a practice `pg_upgradecluster` drill, and normalising `mastered` into a table if per-kanji history is ever wanted.

### API surface (8 endpoints)

| Method & path | Purpose |
|---|---|
| `POST /api/auth/google` `{credential}` | verify ID token, upsert user, create session, `Set-Cookie` |
| `POST /api/auth/logout` | delete session row, clear cookie |
| `GET /api/me` | `{email, created_at}` or 401 |
| `GET /api/progress` | `{version, schema_version, data}` or 404 if none |
| `PUT /api/progress` `{base_version, data}` | if `base_version` = current: write, `version+1`, return 200. Otherwise 409 + server copy |
| `GET /api/me/export` | JSON download of everything held (GDPR Art. 15/20) |
| `DELETE /api/me` | delete user (cascade), clear cookie, write one line to the server log *without* email |
| `GET /api/health` | `SELECT 1`, used by the Route 53 health check and deploys |

All non-GET requests require `X-Requested-With: kanjisurasura` and an `Origin` matching `https://kanjisurasura.com` (CSRF). Rate limit: Caddy `rate_limit` is a plugin, so instead use a simple in-process token bucket on `/api/auth/*` (10/min/IP).

### Google sign-in (GIS + server-side verification)

1. Google Cloud Console: an OAuth 2.0 Web Client ID with JS origins `https://kanjisurasura.com` and `http://localhost:5173`. Consent screen External, scopes `openid email` only, no logo (avoids brand verification), published to "In production".
2. The SPA renders the **Sign in with Google button** (`ux_mode: 'popup'`). One Tap is optional and not relied on (FedCM changes).
3. The callback POSTs the `credential` JWT to `/api/auth/google`. FastAPI calls `id_token.verify_oauth2_token(token, google.auth.transport.requests.Request(), CLIENT_ID)` (checks signature against Google certs, `aud`, `iss`, `exp`) and requires `email_verified`.
4. Upsert `users` by `sub`, insert `sessions` row, set `__Host-sid=<random>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`.
5. Every request looks up `sha256(cookie)` in `sessions`. That is one indexed query, so there is no Redis or JWT handling.
6. Guest mode stays exactly as today. Signing in is optional.

### Sync model (snapshot + version, no event sourcing)

- `localStorage` is the working copy, and the UI never waits for the network.
- **Pull** on sign-in, app start and `visibilitychange → visible`. If server `version` > local `baseVersion`, merge server into local.
- **Push** debounced 3 s after `save()`, and on `pagehide` via `fetch(..., {keepalive:true})`. Sends `{base_version, data}`.
- **409 conflict:** client runs `merge(local, server)` and retries once with the server's version:
  - `xp` = max
  - `mastered` = union
  - `wrong` = union minus mastered
  - `streak`/`lastComplete` from whichever has the later `lastComplete`
  - `day` = the one with the later `date`; same date → union of `done`
  - settings (`lang`, `quota`, `level`) = local wins
- Worst case is a small XP undercount when two devices are used offline on the same day. That is accepted, and `progress_history` allows manual repair.
- Day boundaries use the **device's local date** (as today), so a Europe user's "today" is their own. No server-side time-zone logic.

### How localStorage progress migrates

1. On the first successful sign-in, the client does `GET /api/progress`.
2. **404 (new account) and local `kanjisurasura:v1` has progress:** `PUT` with `base_version: 0`, so the server inserts it. A toast says "Your progress on this device is now saved to your account."
3. **Server has data and local has data that differs:** a one-time dialog offers *Merge (recommended) / Use account progress / Use this device's progress*. Merge uses the same `merge()` as conflict handling.
4. After success, write the cache to `kanjisurasura:v2:<userId>`, and copy the original to `kanjisurasura:v1:backup:<date>` (removed after 30 days) so a bad migration is reversible. Then mark `kanjisurasura:v1` as migrated so it isn't offered again.
5. Sign-out clears `kanjisurasura:v2:*` and the user returns to a fresh guest state. That matters on shared devices.
6. Schema upgrade v1 → v2 is a pure function `upgrade(data)` on both sides (TypeScript client, and Python in Alembic data migration if ever needed). For kana the shape doesn't change: kana code points just appear in `mastered`/`wrong` (カ U+30AB ≠ 力 U+529B, ロ ≠ 口, ニ ≠ 二, so there are no collisions).

### Kana stage: data approach

**2-hour spike (start of Phase 5, or earlier as a side task), with a time box and a decision rule:**
1. (20 min) Clone `parsimonhi/animCJK`. Look at `graphicsJaKana.txt` (expected: one JSON object per line, `{character, strokes:[outline paths], medians:[[[x,y]…]]}` in the Make Me a Hanzi 1024-box, y-up format that `hanzi-writer-data-jp` also uses).
2. (40 min) Write `scripts/extract_kana.py` (**Python**, run with `python -I`). It reads the file and writes `public/strokes/あ.json` etc. for the 92 basic kana. Then add a temporary dev level with あ, ぬ, カ, ン and load it in the existing tracer.
3. (30 min) Visual check against the renderer's `900 - y` flip: outlines align, medians run in the correct stroke direction, stroke counts match textbook order (e.g. あ=3, を=3, ふ=4, ヲ=3, ン=2).
4. (30 min) **License check:** read animCJK's licence files for the Japanese kana set (*assumption to verify:* Arphic Public License or LGPL-style terms because the shapes derive from Arphic fonts). Confirm redistribution of derived JSON in a public site is allowed, and write a `CREDITS` entry + an in-app "Credits" link.
- **Pass:** commit the 92 JSONs under `kanji-app/vendor/kana/` and extend `copy-strokes.mjs` by about 10 lines to also copy that folder. The build fails if any character in an unlocked level has no stroke file.
- **Fail (format or licence):** use **KanjiVG** (CC BY-SA 3.0, `kanji/03042.svg`…). These are centreline paths in a 109×109 box. The Python script (`svgpathtools`) scales ×9.4, flips y, samples medians, and stores the path as a *stroke* outline. This needs a ~20-line renderer branch to draw `stroke` instead of `fill`. Cost: **+6–8 h**. Derived files are CC BY-SA and credited.

**Content (`data.ts`):**
- Two new `LEVELS` entries at the front: `{id:'hira', jp:'ひらがな', en:'Hiragana', kanji:[…46]}` and `{id:'kata', jp:'カタカナ', en:'Katakana', kanji:[…46]}`. New users default to `hira`.
- `INFO` entries with romaji instead of on/kun.
- `SIMILAR` look-alike groups for multiple choice (あお, ぬめ, われね, はほ, さち, るろ, いり, シツ, ソン, クタ, ユコ, ウワラ, ヌス, マム).
- ~92 hand-written example words for the "write from memory" step (`[ね]こ`, `[テ]レビ`).

No new screens. Trace, quota, multiple-choice, write-from-memory and review all work on single code points already.

---

## Build phases & milestones

Assumes **~12 h/week**, with Claude Code pairing. Hours include learning time for EC2/Postgres/Caddy.

| Phase | Calendar | Hours | Work | Milestone |
|---|---|---|---|---|
| **1. AWS foundations + static hosting** | Week 1 | 10 | AWS account hardening (root MFA, IAM Identity Center user, Budgets at $15/$25/$40, **upgrade to the Paid plan** so the Free-plan 6-month closure can never apply). Domain + Route 53 zone, ACM cert in **us-east-1**, S3 bucket + OAC, CloudFront PriceClass_200. GitHub Actions OIDC deploy of the **existing kanji app** | Current app live at `https://kanjisurasura.com`. GitHub Pages switched to a redirect |
| **2. The box** | Weeks 2–3 | 22 | Launch t4g.micro Ubuntu 24.04 arm64 in the console. IAM instance profile (SSM core, CloudWatch agent, S3 put to backup prefix), IMDSv2 only, SG 80/443 only, no SSH key. `bootstrap.sh`: swap 2 GB, PGDG Postgres 17, Caddy, uv, Python 3.12, systemd units, `unattended-upgrades`. Elastic IP, `api-origin` A record, Caddy cert, CloudFront `/api/*` behaviour + origin header. FastAPI hello + `/api/health` via CloudFront. Alembic `0001_initial`. `deploy.sh` with release folders | `curl https://kanjisurasura.com/api/health` → `{"db":"ok"}` from Tokyo and from a European VPN exit |
| **3. Accounts + sync** | Weeks 4–5 | 24 | GIS client setup, `/api/auth/*`, sessions, `/api/progress` GET/PUT with versioning, pytest suite (~25 tests incl. conflict cases). TypeScript setup and conversion of `main.js` and `data.js` first (MIS-43, not included in these hours). Client `auth.ts`, `sync.ts`, `merge.ts`, migration dialog, sign-out. GitHub Actions API deploy via SSM Run Command | **Beta:** developer signs in on phone + laptop and sees identical progress. Two friends (one Tokyo, one Europe) invited |
| **4. Ops + GDPR** | Weeks 6–7 | 14 | Backup timers + **restore drill** onto a scratch instance. B2 off-site copy (can slip to after v1 if time is tight, since the Phase 1 Paid-plan upgrade removes the account-closure risk it mainly guards against). CloudWatch alarms + auto-recover. Route 53 health check. DLM snapshots. Privacy notice (EN/JP), `/api/me/export`, `DELETE /api/me` + UI. Security checklist pass (SG, headers, cookie flags, `pg_hba`) | **Accounts launch:** open to all friends (<50) with sync, kanji only |
| **5. Kana stage** | Weeks 7–8 | 16 (+6–8 if KanjiVG) | 2-hour animCJK spike first (see "Kana stage: data approach"). `extract_kana.py`, `data.ts` kana levels/INFO/SIMILAR/92 words (~8 h, the biggest chunk), level chips + romaji in EN mode, Credits page. Kana progress syncs with no backend change, because it is just more characters in the same snapshot. Phone tests on iOS Safari + Android Chrome | **v1 (end of week 8):** every success criterion in the brief met |
| **6. Buffer / polish** | Week 9 | 8–10 | Bugs from beta, in-app-browser warning (LINE/Instagram), docs (`RUNBOOK.md`: restore, resize, rotate secrets) | Done |
| **Later (optional learning)** | Months 3–4 | 15–30 | Import resources into **Terraform** or **CDK in Python** (`aws-cdk-lib`), Postgres stats views / `pg_stat_statements`, 1-yr Compute Savings Plan or reserved instance, IPv6-only origin to drop the public IPv4 charge (*verify CloudFront IPv6-origin and SSM IPv6 endpoint support first*), unlock 9級, optional eu-central-1 move if usage shifts | none required |

**Totals:** v1 ≈ 94–104 h (≈ 8–9 weeks at 12 h/week), about the same as before the reorder. Infrastructure first means friends see nothing new until the accounts launch (≈ week 6–7), and kana arrive last. The 2-hour kana spike can be done any time earlier as a side task; doing it in week 1 removes the plan's biggest data unknown before it can threaten v1. Phase 6 is the slack, and v1 lands at the edge of the brief's "1–2 months".

---

## Team & skills needed

Solo developer + Claude Code.

| Skill | Status | Where it's learned in this plan |
|---|---|---|
| Python, FastAPI-style web APIs, pytest | **existing** | Phase 3. This is the comfortable part |
| Framework-free browser code in the existing SPA | existing (the app was built with Claude Code) | Phases 3, 5 |
| TypeScript (converting the existing SPA, types for the progress snapshot, API responses and merge rules) | new, frontend only | Phase 3 |
| Node.js | **not needed** beyond `npm ci && npm run build` and the existing `copy-strokes.mjs` (+10 lines) | n/a |
| Linux admin (systemd, apt, swap, journald, ufw-free SG thinking) | new | Phase 2, ~6 h learning |
| EC2 (AMI, instance profile, SG, EIP, IMDSv2, status checks, resize) | **new, learning goal** | Phase 2 |
| PostgreSQL (install, roles, `pg_hba.conf`, tuning for 1 GB, jsonb, Alembic, `pg_dump`/`pg_restore`) | **new, learning goal** | Phases 2–4 |
| CloudFront/S3/ACM/Route 53 | partly known via Amplify (which wraps them) | Phase 1 |
| OAuth/OIDC basics, cookie security | new-ish | Phase 3, with the GIS docs |
| GDPR basics | new | Phase 4, ~2 h reading. *Not legal advice*; friends-only use may fall partly under the household exemption, but the plan does the basics regardless |

---

## Deployment and development machine

### Deploying without Docker
No containers are built or shipped. Everything runs directly on the box and is managed by systemd.

| Piece | Installed by `bootstrap.sh` | Runs as |
|---|---|---|
| PostgreSQL 17 | PGDG apt package | `postgresql.service` |
| FastAPI | `uv` + Python 3.12, app in `/opt/kanjisurasura/releases/<git-sha>/` | `kanjisurasura-api.service` (uvicorn on 127.0.0.1:8000) |
| Caddy | official apt package | `caddy.service` (TLS, reverse proxy to uvicorn) |

**Site deploy** (GitHub Actions on push to `main`): `npm ci && npm run build`, then `aws s3 sync`, then a CloudFront invalidation. It authenticates with OIDC, so no AWS keys are stored anywhere.

**API deploy** (GitHub Actions, after pytest passes):
1. Authenticate with OIDC, then run `aws ssm send-command` to call `/opt/kanjisurasura/deploy.sh <git-sha>`.
2. `deploy.sh` fetches that commit into a new `releases/<git-sha>/` folder and runs `uv sync --frozen` there. Packages install on the box itself, so the arm64 (Graviton) versus Intel-Mac difference never comes up.
3. It runs `alembic upgrade head`.
4. It switches the `/opt/kanjisurasura/current` symlink to the new release and runs `systemctl restart kanjisurasura-api`.
5. It checks `curl /api/health`. If that fails, it switches the symlink back and restarts again.
6. It keeps the last 5 releases.

**Rollback** = rerun `deploy.sh` with the previous SHA, or switch the symlink by hand in a Session Manager shell. Migrations stay additive (no destructive column drops in the same release), so rolling back the code never needs a schema rollback.

pytest in CI uses GitHub Actions' `services: postgres:17` container on the runner. That is Docker on GitHub's machine, not on the developer's.

### Development machine: Intel MacBook on macOS 12.7.6 (can't be upgraded)
- **Frontend:** unchanged. Node 24 + Vite already work.
- **Python:** don't use the built-in 3.8.9. Install Python 3.12 per project with `uv` (`uv python install 3.12`); the python.org installer is the fallback. Run the API locally with `uv run uvicorn app.main:app --reload`, and set Google's localhost JavaScript origin to `http://localhost:5173`.
- **Local Postgres 17** for development and tests. Pick one:
  1. **Rancher Desktop** (container `postgres:17`). Recommended. Pin a version that runs on macOS 12: the Homebrew cask for 1.22 says macOS 12+, while a third-party report says 1.18+ needs macOS 13, so fall back to **1.17** if 1.22 fails. Intel needs VT-x. An old pinned version gets no security fixes, so keep it to local development use.
  2. Homebrew `postgresql@17`. Homebrew no longer tests on macOS 12 or Intel, so it may compile from source or fail.
  3. Postgres.app, if its current release still supports macOS 12 (unverified).
  - Never point local development at the production database.
- **AWS access:** don't rely on a local AWS CLI, which probably no longer supports macOS 12. Use the **AWS Console**, **CloudShell** (which has the CLI built in) and **Session Manager in the browser** for shell access to the box.
  - Don't store long-lived access keys on this Mac, since it no longer gets security updates.
  - If a local CLI is ever needed, use short-lived IAM Identity Center logins (`aws sso login`).
- **Testing `bootstrap.sh`:** run it on a throwaway t4g.micro (cents per hour), not on the Mac. A local VM would be Intel/x86, unlike the arm64 box.
- **Browsers:** Safari and Chrome on macOS 12 are older versions. Test Google sign-in on the phones (iOS Safari, Android Chrome), which is the primary target anyway.

---

## Key dependencies and third-party services

Region **ap-northeast-1** unless stated. Prices are **assumptions to verify** with the pricing agent (on-demand, Dec 2026).

| Product | Tier / plan / config | Region | Rough monthly |
|---|---|---|---|
| **Amazon EC2** | t4g.micro (2 vCPU burst, 1 GiB), Linux, on-demand, credit spec **standard** (no surplus-credit charges) | ap-northeast-1 | ~$7.9 (t4g.small ~$15.8) |
| **Amazon EBS** | gp3 20 GB root (3,000 IOPS / 125 MB/s baseline included) | ap-northeast-1 | ~$1.9 |
| **Public IPv4 address** (Elastic IP, attached) | $0.005/h per public IPv4, charged even when in use | ap-northeast-1 | **~$3.65** |
| **EBS snapshots** via Data Lifecycle Manager | daily, keep 7, incremental (~1–2 GB billed) | ap-northeast-1 | ~$0.10 |
| **Amazon S3** | Standard: `kanjisurasura-site` (~5 MB) + `kanjisurasura-backups` (lifecycle: 35-day expiry) | ap-northeast-1 | <$0.05 |
| **Amazon CloudFront** | pay-as-you-go **always-free tier** (1 TB out, 10 M requests/month), PriceClass_200 (*or the $0 flat-rate Free plan if available on the account; verify its limits*) | global | $0 |
| **AWS Certificate Manager** | public cert for CloudFront | **us-east-1** (required) | $0 |
| **Amazon Route 53** | 1 hosted zone + 1 health check on an AWS endpoint + domain registration (.com) | global | $0.50 + $0.50 + ~$1.25 ($15/yr) |
| **Amazon CloudWatch** | 4–6 alarms (10 free), 2 custom metrics from CloudWatch agent (`mem_used_percent`, `disk_used_percent`), logs <5 GB | ap-northeast-1 | ~$0.60 |
| **AWS Systems Manager** | Session Manager, Run Command, Parameter Store **standard** SecureStrings (Google client ID, origin-verify secret, DB password, session pepper) | ap-northeast-1 | $0 |
| **AWS Budgets** | 2 budgets (actual $20, forecast $30) + email alerts | global | $0 (first 2 free) |
| **AWS IAM / IAM Identity Center** | GitHub OIDC role, instance profile | global | $0 |
| **Google Identity Services / Google Cloud OAuth client** | free, External consent screen, scopes `openid email` | global | $0 |
| **Let's Encrypt** (via Caddy) | free DV certs, 90-day auto-renew | n/a | $0 |
| **Backblaze B2** (off-AWS backup copy) | pay-as-you-go, first 10 GB free; age-encrypted dumps; *alternative: Cloudflare R2 free 10 GB* | EU Central (Amsterdam) or US West | $0 |
| **GitHub** (repo + Actions) | Free; public repo = unlimited minutes, private = 2,000 min/month | n/a | $0 |
| **animCJK** / **KanjiVG** | open data (licence check in spike) | n/a | $0 |

**Estimated total:** ~**$16/month** on t4g.micro, ~**$24/month** on t4g.small. Both are within the $30 target. Without the domain it's about $1.25 less, but a domain is **required** here because Let's Encrypt won't issue for `*.compute.amazonaws.com` names and the CloudFront origin needs a real hostname. A 1-year no-upfront Savings Plan later cuts EC2 by ~25–35%.

**AWS Free plan (accounts created after 15 Jul 2025):** $100 sign-up credit (+ up to $100 more for onboarding tasks) covers roughly the first 6 months at this burn rate. **Risk:** a Free-plan account is **closed automatically after 6 months or when credits run out** unless upgraded to the Paid plan, and resources are then at risk of deletion. Upgrade in Phase 1, before any friend data exists; upgrading keeps the remaining credits. Legacy 12-month free tier accounts get 750 h/month of t2/t3.micro (x86), **not** t4g. The separate t4g.small free trial ends **31 Dec 2026**, so it is ignored here.

---

## GDPR / privacy (short)

- **Data held:** Google `sub`, email, session hashes, progress JSON, Caddy access logs (IP, path, UA; 14-day retention). No name, photo, analytics, ads or tracking cookies. The only cookie is `__Host-sid`, which is strictly necessary, so **no cookie banner** is needed under ePrivacy.
- **Where it lives:** EC2 + EBS + S3 backups in **Tokyo** (Japan has an EU adequacy decision). The encrypted off-site copy is in **Backblaze B2 EU Central (Amsterdam)**, which keeps EU users' backups inside the EU. Google (US, DPF-certified) handles sign-in. AWS's DPA is part of the AWS Service Terms automatically. Backblaze offers a DPA to accept.
- **Lawful basis:** performance of the service the user signed up for (Art. 6(1)(b)).
- **Privacy notice** (EN + JP, linked from the sign-in button and footer, ~1 page): who runs it, what is stored and why, where, retention, processors (AWS, Google, Backblaze), and how to export or delete, plus a contact email.
- **Rights:** `GET /api/me/export` (access/portability) and `DELETE /api/me` (erasure, immediate in the live DB). The notice states that backups age out within **35 days** (S3 lifecycle + B2 lifecycle + 7-day snapshots), so deleted data is fully gone by then.
- **Minimisation:** scopes `openid email` only. Inactive accounts are deleted after 24 months, and the notice says so.
- *Assumption:* with <50 friends and no special-category data, no DPO and no Art. 27 EU representative are needed (occasional, low-risk processing). Revisit if the app opens to the public.

---

## Ops essentials

- **Access:** SSM Session Manager only (no port 22, no key pair). Session logs go to CloudWatch Logs (7-day retention).
- **Patching:** `unattended-upgrades` (security pocket) with `Automatic-Reboot "true"` at 21:00 UTC. Monthly 15-minute manual check: `apt list --upgradable`, Caddy and Postgres minor versions, `uv lock --upgrade` for FastAPI/google-auth (Dependabot on the repo helps).
- **Backups:**
  1. systemd timer 03:00 JST runs `pg_dump -Fc` (≈ KB-sized) to `s3://kanjisurasura-backups/daily/`, 35-day lifecycle
  2. the same file `age`-encrypted and uploaded to B2 with `rclone`, 35-day lifecycle
  3. DLM daily EBS snapshots, keep 7
  4. **Restore drill** in Phase 4 and then quarterly: new instance + `bootstrap.sh` + `pg_restore`, target < 45 min
- **Alarms (CloudWatch → SNS email):**
  - `StatusCheckFailed_System` → EC2 **recover** action
  - `StatusCheckFailed_Instance` → reboot
  - `CPUCreditBalance < 20`
  - `mem_used_percent > 85%` for 15 min
  - `disk_used_percent > 80%`
  - Route 53 health check on `/api/health` failing
  - backup freshness: the dump script `PutMetricData`s a heartbeat, alarm if missing for 26 h
- **Cost guards:** AWS Budgets at $20 actual and $30 forecast, Cost Anomaly Detection (free), and CPU credit spec `standard`.

---

## Main risks and unknowns

1. **Learning curve blows the schedule.** Linux, EC2, Postgres, Caddy, CloudFront origins and cookies are all new at once (~40 h of Phases 2–4 are partly learning). *Mitigation:* Phase 6 is slack. Because infrastructure comes first, nothing new is visible to friends until week 6–7; if the schedule slips, the kana stage (Phase 5) is what moves past two months. Terraform/CDK is explicitly deferred.
2. **CloudFront `/api/*` plumbing gotchas.** Cookies are dropped if the wrong origin-request policy is chosen. `Host` header mismatch breaks Caddy's cert (use `AllViewerExceptHostHeader`). 4xx/5xx error caching (set error-caching TTL 0 for `/api/*`). Default 30 s origin timeout. *Mitigation:* test in Phase 2 before any auth code exists.
3. **Origin exposure.** The EIP is public and ports 80/443 are open to the world so Let's Encrypt HTTP-01/TLS-ALPN-01 works. *Mitigation:* Caddy returns 403 without the `X-Origin-Verify` secret header. Later, restrict the SG to the CloudFront managed prefix list `com.amazonaws.global.cloudfront.origin-facing` and switch Caddy to DNS-01 via the Route 53 plugin (custom `xcaddy` build).
4. **Single box, single AZ.** Instance or AZ failure means downtime. Acceptable under "moderate" risk tolerance: the app keeps working offline from localStorage and syncs later. RPO ≤ 24 h, RTO ~45 min (rehearsed).
5. **Self-managed security.** Misconfigured `pg_hba.conf`, leaked secrets, unpatched packages. *Mitigation:* Postgres bound to localhost, secrets in Parameter Store, IMDSv2, Phase 4 checklist review with Claude Code, Dependabot.
6. **1 GiB RAM.** Estimate: Postgres ~150 MB + uvicorn/FastAPI ~90 MB + Caddy ~30 MB + SSM ~40 MB + CW agent ~50 MB + OS ~150 MB ≈ 510 MB, plus 2 GB swap. *Unknown until measured.* A resize to t4g.small takes 5 minutes (+$8/mo).
7. **animCJK licence/format.** Not yet verified. The fallback costs +6–8 h and forces CC BY-SA on derived files.
8. **Sync edge cases.** Two devices used offline on the same day, and Europe/Tokyo users near midnight. Low stakes (XP/streak), with unit-tested merge and `progress_history` for manual repair.
9. **Google sign-in in in-app browsers** (LINE, Instagram, Messenger) is blocked (`disallowed_useragent`). Show an "Open in Safari/Chrome" hint.
10. **AWS Free-plan auto-closure** after 6 months / credit exhaustion. This is a calendar item: upgrade to Paid before v1.
11. **Region guess wrong.** If Europe dominates, the move costs ~2 h (see the decision rule).
12. **GDPR interpretation.** The developer is not a lawyer. The basics above cover what friends would reasonably expect.
13. **Postgres major upgrade** (17 → 18/19) and Ubuntu 24.04 → 26.04 are manual, about once every 1–2 years. These are treated as learning drills with a fresh dump first.

---

## What this plan deliberately trades away

- **Managed database guarantees:** no RDS automated point-in-time recovery, Multi-AZ or managed minor upgrades. You trade them for learning Postgres hands-on and saving ~$15–25/month vs RDS/Aurora.
- **High availability:** one instance, one AZ. Hours-long outages are possible, for example during a weekend while the developer is away.
- **Lowest possible running cost:** a Lambda + API Gateway + scale-to-zero design could run for ~$1–5/month. This plan pays ~$16 for an always-on box (incl. $3.65 for the IPv4 address) because owning the box is the point.
- **Fastest path to accounts:** an Amplify/Cognito plan could have sign-in working in ~3 weeks. Here accounts arrive in week 6–7 and the kana stage comes last (week 8). Nothing new ships early.
- **Infrastructure as code from day one:** the console + `bootstrap.sh` is quicker to learn but drifts. A rebuild relies on the runbook until Terraform/CDK lands (optional, later).
- **Fine-grained sync:** no event log, CRDTs or per-field timestamps. Whole-snapshot merges can lose a few XP in rare offline races.
- **Offline-first PWA polish:** no service worker or install prompt in this plan. The app already works offline-ish from localStorage once loaded.
- **Low latency for everyone:** Europe users pay ~250 ms on API calls, hidden by background sync. Multi-region is not considered.
- **Node/TypeScript on the server** (the frontend does use TypeScript)**:** Amplify Gen 2, Fastify and the AWS JS SDK on the backend are skipped in favour of the developer's Python strength.
