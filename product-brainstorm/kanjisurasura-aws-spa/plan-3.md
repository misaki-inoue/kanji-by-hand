# Plan 3 — "Local-first, sync-second": kanji-by-hand as an offline PWA with a tiny EC2 + Postgres sync box

**Pitch:** Keep the app fully client-side and installable (works on a subway with no signal), ship the kana stage in week 2 with zero backend, then add a three-endpoint sync service on a single ~$12/month EC2 instance running PostgreSQL that the developer builds and operates by hand.

---

## Approach summary

Treat the browser, not the server, as the source of truth. The app becomes an installable PWA (service worker precaches the shell and every stroke JSON). Progress lives on the device as an **append-only event log** in IndexedDB, plus a materialized `kbh:v1` snapshot in localStorage so the existing render code stays synchronous. The server stays deliberately dumb. It verifies Google ID tokens, issues a session cookie, and stores and returns opaque events per user in PostgreSQL (`POST /api/session`, `POST /api/sync`, `DELETE /api/me`). Because every device can rebuild state from events, conflict resolution is a deterministic client-side fold (CRDT-style: sum for XP, union for mastered and streak dates, last-writer-wins for settings and the review list). The server never interprets progress. Value reaches friends in order: **kana first (pure client, about 2 weeks)**, then the local event-log refactor, then login and sync. Since clients keep working when the server is down, a single unreplicated EC2 box is acceptable. That lets the developer learn EC2 and hands-on Postgres (install, roles, backups, `psql`) for about $12/month, without RDS or Lambda-plus-managed-DB costs.

---

## Architecture / key components

### Topology

```
 Phone / laptop browser (installed PWA)
   ├─ Vite SPA (vanilla JS, existing main.js)
   ├─ Service worker (vite-plugin-pwa / Workbox): precache shell + /strokes/*.json; never caches /api/*
   ├─ IndexedDB "kbh" (idb-keyval): events[] (full local log), outbox cursor, device_id
   └─ localStorage "kbh:v1": materialized state (existing shape, now a cache)
            │  HTTPS, same origin
            ▼
 CloudFront distribution  (app.<domain>, ACM cert in us-east-1)
   ├─ default behavior  → S3 bucket (private, Origin Access Control)  — static SPA
   └─ /api/* behavior   → EC2 origin  api-origin.<domain>:443
                           (CachingDisabled + AllViewerExceptHostHeader, secret X-Origin-Verify header)
            ▼
 EC2 t4g.micro, Ubuntu 24.04 LTS arm64, us-east-1, 10 GB gp3, 2 GB swapfile
   ├─ Caddy 2 (auto-HTTPS via Let's Encrypt) → 127.0.0.1:3000
   ├─ Node 22 + Fastify 5 + pg + google-auth-library   (systemd unit "kbh-api")
   ├─ PostgreSQL 16 (apt, listens on localhost only)
   ├─ cron: nightly pg_dump | gzip → S3 (instance role), 30-day lifecycle
   └─ access via SSM Session Manager (no port 22 open)
```

- **Same-origin API through CloudFront.** The session cookie can be `HttpOnly; Secure; SameSite=Lax` with no CORS. The SPA calls relative `/api/...`.
- **Region: us-east-1 (assumption, justified).** Offline-first means sync latency is invisible: sync runs in the background, and sign-in happens once every 180 days. us-east-1 is about 20–25% cheaper than Tokyo on every line item, and the CloudFront ACM cert must be issued there anyway. If the developer wants data in Japan, ap-northeast-1 adds about $2.50/month (still under $20).
- **Why EC2 rather than a Lambda function URL:** A Lambda function URL is nearly free, but it still needs a Postgres somewhere. RDS db.t4g.micro is about $13–16/month in compute plus storage and teaches little Postgres operations work. Aurora Serverless v2 at 0 ACU has cold starts of about 15 s. Neon or Supabase would be extra SaaS the user wants to avoid. One EC2 box holding both the API and Postgres is the cheapest way to get a real Postgres, and it is exactly the learning target. Offline-first removes the usual argument against a single box (downtime): users don't notice.
- **Why not Lightsail:** a $7 Lightsail 1 GB instance is cheaper and simpler. It is kept as the fallback, but it isn't EC2, and the developer explicitly wants EC2 experience (VPC, security groups, IAM instance roles, EBS, SSM).

### Server surface: 3 endpoints (+ health)

| Endpoint | Purpose |
|---|---|
| `POST /api/session` `{credential}` | Verifies the Google Identity Services ID token (`aud` = our client ID, `iss` = accounts.google.com, `email_verified`). Upserts the user, creates a session row, sets a 180-day cookie, and returns `{userId, email}`. `DELETE /api/session` = log out. |
| `POST /api/sync` `{deviceId, cursor, dbEpoch, events:[…≤500]}` | Inserts the pushed events with `ON CONFLICT DO NOTHING` (idempotent) and returns `{events: rows with server_seq > cursor, cursor: max_seq, dbEpoch}`. Push and pull happen in one round trip. The server never parses `payload`. |
| `DELETE /api/me` | Deletes the user and all their events and sessions (privacy; friends can leave). |
| `GET /api/health` | Returns `select 1`, for a CloudWatch Synthetics-free cron check or manual checks. |

The API is about 250 lines of Fastify code. Rate limiting uses `@fastify/rate-limit` (in-memory). Request bodies are capped at 256 KB.

### PostgreSQL schema sketch

```sql
CREATE TABLE users (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  google_sub    text UNIQUE NOT NULL,          -- stable Google account ID
  email         text,                           -- shown in UI only; nullable, minimal PII
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz
);

CREATE TABLE sessions (
  token_hash    bytea PRIMARY KEY,              -- sha256(random 32B cookie value)
  user_id       bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL
);

CREATE TABLE events (
  user_id       bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id      text   NOT NULL,                -- client-generated; deterministic for "once per fact" events
  server_seq    bigint GENERATED ALWAYS AS IDENTITY,
  device_id     uuid   NOT NULL,
  client_ts     timestamptz NOT NULL,
  type          text   NOT NULL,
  payload       jsonb  NOT NULL,
  received_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX events_user_seq ON events (user_id, server_seq);

CREATE TABLE meta (key text PRIMARY KEY, value text);   -- 'db_epoch' = random id set at creation/restore
```

Learning extras that don't touch the API: a `progress_v` SQL view that folds events (`sum((payload->>'xp')::int)`, `count(DISTINCT payload->>'char') FILTER (WHERE type='practice_done')`). It serves as an admin dashboard in `psql` and is the seed of a future leaderboard. Volume: a heavy user creates about 40 events/day, so 50 users × 365 days × 40 ≈ 730k rows/year, about 200 MB. That fits in 10 GB.

### Client event model and conflict resolution

Every state change becomes an event `{id, deviceId, ts, type, payload}`, applied locally at once and queued for sync. State = `fold(sortedEvents)`, where events are sorted by `(client_ts, device_id, id)` so every device computes the same result.

| Event | Payload | Merge rule |
|---|---|---|
| `practice_done` | `{char, date, epoch, xp:10}` | id = `done:{date}:{epoch}:{char}`, so practicing the same character offline on two devices counts once. Adds to `mastered` (grow-only set) and to `doneByDate[date]` (union). XP = sum. |
| `quota_met` | `{date, epoch, xp:20}` | id = `quota:{date}:{epoch}`, so the bonus is awarded once per day even if both devices finished offline. The date joins `streakDates` (grow-only set). |
| `quiz_answer` | `{char, date, part:'choice'\|'write', correct, xp}` | id = `quiz:{date}:{epoch}:{part}:{char}`. XP = sum. |
| `review_add` / `review_remove` | `{char}` | The review list is a per-character LWW register on `(client_ts, device_id)`. On an exact tie, add wins. |
| `setting` | `{key:'lang'\|'quota'\|'level', value}` | LWW per key. |
| `day_reset` | `{date, epoch}` | Increments the day epoch. Earlier-epoch `doneByDate` entries are hidden for that date; XP already earned is kept, matching current behavior. |
| `import_legacy` | snapshot of old `kbh:v1` | See migration below. |

- **Streak is derived, not stored:** it is the number of consecutive dates in `streakDates` ending today or yesterday. This removes the classic conflict where two devices each store their own `streak`.
- **Today's set (`day.set`, `day.quiz`) stays device-local** (not synced). Only *facts* sync: what was done and answered. A second device sees today's `done` via the union, and `fillSet()` tops up the rest. The quiz in progress is ephemeral UI state.
- **Clock skew:** LWW uses client time, so a phone with a wrong clock can win a settings or review conflict it shouldn't. This is accepted for a friends app. The server records `received_at`, so this can be audited later.
- **Server loss tolerance:** clients keep the *full* local log (about 0.3–1 MB/year per user) and the `dbEpoch` they last saw. If the server is restored from an older backup (`dbEpoch` changes), clients reset `cursor=0` and re-push everything. Idempotent IDs make this safe. Every phone is effectively an extra backup.
- Implemented as `src/sync.js` (about 250 lines: outbox, fold, merge) plus `src/events.js`. `main.js` mutations (`onKanjiDone`, `markWrong`, `gradeReview`, the settings handlers, reset) change from `state.x = …; save()` to `emit(event)`. There are about 12 call sites.

### Sync triggers

Sync runs on app start, on `visibilitychange` → visible, on `online`, about 5 s after any emit (debounced), and when a practice or quiz screen finishes. There is no Background Sync API dependency (iOS Safari doesn't support it). A small status pill shows "synced ✓ / offline ● / not signed in".

### Google sign-in

- **Google Identity Services** "Sign in with Google" button (`accounts.google.com/gsi/client`) with FedCM enabled. The client receives an ID token and POSTs it to `/api/session`. There is no Cognito and no OAuth code flow, which keeps the server surface minimal.
- Signing in is **optional**: anonymous use continues to work forever (local only). Signing in on a device uploads its local log.
- Sign-in requires network access, but everything else works offline. The 180-day cookie is renewed whenever a sync occurs.
- Google Cloud project: OAuth consent screen in "External / Testing" mode with friends added as test users (up to 100). Alternatively, publish with only the `openid email` scopes, which need no verification.

### How localStorage progress migrates

1. **Phase 1 (kana, no backend):** `kbh:v1` is untouched. New fields are added with defaults, as `load()` already does.
2. **Phase 2 (local event log):** on first run of the new version, if `kbh:v1` has progress and IndexedDB has no events, the client emits one `import_legacy` event with id `legacy:{deviceId}`, carrying `{xp, mastered, wrong, lang, quota, level, streak, lastComplete}`. The fold treats it as XP += xp, mastered ∪=, review_add for each wrong entry, settings at the import timestamp, and synthesizes `streakDates` = the `streak` days ending at `lastComplete`. `kbh:v1` is then rewritten as the fold output, so the old render code keeps working. A copy is kept at `kbh:v1:backup`.
3. **Phase 3 (sign-in):** on first sign-in, if the account already has events from another device, a dialog shows "This device has 140 XP / 18 characters. Merge into your account?" with the options **Merge** (upload the log; legacy imports from two devices add together, mastered sets union) or **Use account only** (discard the local log). Most users will just tap Merge, because the merge is semantic, not overwrite.
4. On sign-out: "Keep this device's copy?" If not, IndexedDB and `kbh:v1` are cleared. This protects shared devices.

### Kana stage: data source and fit into the existing flow

**Stroke data (primary): animCJK `graphicsJaKana.txt`** (github.com/parsimonhi/animCJK). It uses the same one-JSON-per-line `{character, strokes, medians}` format and 1024-unit coordinate space that `hanzi-writer-data-jp` uses (that package is derived from animCJK's Japanese set). Because of that, `diagramSVG`, `traceSVG`, `blankSVG` and `labelPos` work unchanged. The steps:
- Vendor the file at a pinned commit SHA into `kanji-app/vendor/animcjk/graphicsJaKana.txt` (about 150 KB).
- Extend `scripts/copy-strokes.mjs` to split it into `public/strokes/あ.json` … `ン.json` for every character in the kana levels, warning on any that are missing.
- **Assumption to verify on day 1:** that the kana license permits redistribution (animCJK publishes under the Arphic Public License and its own terms, depending on the set). Add an attribution line under the About/footer.

**Fallback: KanjiVG** (CC BY-SA 3.0). It provides centerline strokes on a 109-unit grid rather than filled outlines. A 60-line build script would use `svg-path-properties` to sample each path into `medians` (scaled ×9.4 and flipped), and the renderer would add a `kind:'centerline'` branch that draws `stroke` instead of `fill`. Cost is about 4–6 hours. Share-alike applies only to the data files plus attribution, which is fine for a non-commercial app.

**Data (`src/data.js`):**
- Add two entries at the **front** of `LEVELS`: `{id:'hira', jp:'ひらがな', en:'Hiragana', kanji:[…46]}` and `{id:'kata', jp:'カタカナ', en:'Katakana', kanji:[…46]}`. The existing level chips, `nextKanji`, `fillSet`, the daily quota, XP and `mastered` all work unchanged, because they only iterate `level().kanji`. A rename to `chars` is optional later.
- `INFO` entries for kana: `{kun:'か', romaji:'ka', en:'ka'}`. The tile subtitle shows the romaji.
- `SENTENCES`: about 92 short hand-written words, with a blank on the target kana. Examples: `[さ][か][な] (sakana — fish)` blanking か, and `[テ][レ][ビ]` blanking テ, where ビ appears as a visible non-target. Writing these with Claude takes about 5–6 hours, plus a native-speaker pass.
- `SIMILAR` kana look-alike groups for the multiple-choice part: `'あおめぬ'`, `'はほま'`, `'るろ'`, `'われね'`, `'さちき'`, `'いり'`, `'シツ'`, `'ソンリ'`, `'クタケ'`, `'ウワフ'`, `'コユヨ'`, `'ナメ'`, `'へヘ'`. The cross-script pair へ/ヘ only appears in a later "mixed" mode.
- New users default to `level:'hira'` if `mastered` is empty. Existing users stay on 10級.
- The memory test's multiple-choice prompt becomes romaji ("Which is *ka*?") when `level().id` is a kana level. The write-from-memory part is unchanged (word with blank + self-grading).
- Dakuten/handakuten (が, ぱ…, 25+25) and small kana are left for later.

### Frontend additions

- `vite-plugin-pwa` (generateSW). The precache covers the shell and all stroke JSONs: about 172 files × 2–5 KB ≈ under 1 MB. The `/api/` path uses NetworkOnly. A manifest with icons enables "Add to Home Screen" on iOS and Android. An update toast shows "New version — reload".
- `idb-keyval` (about 600 B) for IndexedDB.
- The production build switches `base` from the Pages subpath to `/`.

### CI/CD

GitHub Actions with OIDC → IAM role. The web job runs `npm ci && npm run build`, then `aws s3 sync dist s3://…`, then a CloudFront invalidation of `/index.html` and `/sw.js`. The api job rsyncs `server/` through an SSM `send-command` (or `git pull` on the box), then runs `systemctl restart kbh-api`. DB migrations are plain numbered `.sql` files run by a 30-line `migrate.js` (no ORM, to learn real SQL). GitHub Pages stays up until cutover, then redirects.

---

## Build phases & milestones

Assumption: about 10–12 focused hours per week, solo, with Claude Code. Total is about 75–95 hours over 7–8 weeks.

| Phase | Weeks | Hours | Deliverable |
|---|---|---|---|
| **M1: Kana + PWA, no backend** | 1–2 | 20–25 | animCJK kana vendored and split. Hiragana and katakana levels, kana INFO, SIMILAR and about 92 words. Romaji MC prompt. vite-plugin-pwa (installable, offline). S3 + CloudFront + ACM + Route 53 domain via GitHub Actions OIDC. **Friends can start using it on AWS at the end of week 2.** Cost so far about $1.75/month (domain + zone). |
| **M2: Local event log** | 3 | 10–14 | `events.js`/`sync.js` fold and emit. `main.js` call sites converted. `import_legacy` migration with backup. Unit tests for the fold (Vitest: two-device offline merge, double quota, reset epoch, LWW review list, streak derivation). Still no server, so this ships invisibly. |
| **M3: EC2 + Postgres + auth + sync** | 4–5 | 25–30 | VPC default, security group (443/80 in, nothing else), IAM instance role (S3 backup bucket + SSM), Ubuntu, Postgres 16 install and hardening (`listen_addresses=localhost`, app role without superuser, `scram-sha-256`), swapfile, Caddy, systemd, Fastify API, schema migrations. GIS button, session cookie, sync loop and status pill. CloudFront `/api/*` behavior. **Milestone: the same progress on phone and laptop.** |
| **M4: Hardening + beta** | 6 | 10–12 | Nightly `pg_dump` to S3 plus a weekly EBS snapshot (Data Lifecycle Manager). A **restore drill** onto a fresh instance (with a `dbEpoch` change verifying client re-push). Merge dialog. `DELETE /api/me`. AWS Budgets alert at $20. CloudWatch agent off (basic metrics only). Privacy note. Invite friends. |
| **v1 polish** | 7–8 | 8–12 | Bug fixes from friends, an "export my data" JSON button (client-side), unattended-upgrades on the box, a CloudWatch alarm on StatusCheckFailed → email (SNS free tier). |
| **Later** | — | — | Dakuten/handakuten and small kana. 9級 (stroke data already exists in hanzi-writer-data-jp). Snapshot compaction (client uploads a fold checkpoint, so new devices download one row instead of 20k). Opt-in leaderboard as a SQL view plus one more GET endpoint. Optional move of the API to a Lambda function URL if the box ever feels like a chore, keeping Postgres on EC2. |

---

## Team & skills needed

One developer plus Claude Code. Skills to acquire, in order:
- PWA and service-worker basics, including cache invalidation pitfalls (about 4 h).
- Event sourcing and simple CRDT merge rules (about 4 h of reading, kept simple by the table above).
- EC2 fundamentals: AMI, instance types, security groups, EBS, IAM instance profiles, SSM Session Manager (about 6 h).
- PostgreSQL administration: apt install, `pg_hba.conf`, roles, `psql`, indexes, `EXPLAIN`, `pg_dump`/`pg_restore` (about 8 h).
- CloudFront multi-origin behaviors and Caddy TLS (about 3 h).
- Google Identity Services ID-token verification (about 2 h).

A Japanese-speaking friend should spend about 1 h reviewing the kana word list.

---

## Key dependencies and third-party services

| Item | Product / tier | Rough monthly cost (us-east-1) |
|---|---|---|
| Compute + DB | **Amazon EC2 t4g.micro** (2 vCPU burst, 1 GB), On-Demand Linux, Ubuntu 24.04 arm64 | ~$6.13 ($0.0084/h) |
| Public IPv4 | EC2 public IPv4 address charge | ~$3.65 ($0.005/h) |
| Disk | **Amazon EBS gp3**, 10 GB | ~$0.80 |
| Snapshots | EBS snapshots via **Data Lifecycle Manager**, about 4 weekly kept (incremental) | ~$0.25 |
| Static hosting | **Amazon S3 Standard** (site about 2 MB + backups under 1 GB, 30-day lifecycle) | ~$0.05 |
| CDN / TLS | **Amazon CloudFront** pay-as-you-go, always-free tier (1 TB out, 10M requests) or the CloudFront flat-rate **Free plan**. **AWS Certificate Manager** public cert | $0 |
| DNS + domain | **Amazon Route 53** hosted zone ($0.50) + .com registration (~$15/yr) | ~$1.75 |
| Monitoring | **CloudWatch** basic metrics + 1 alarm, **SNS** email, **AWS Budgets** (2 free budgets) | $0 |
| Access | **AWS Systems Manager Session Manager** | $0 |
| CI/CD | **GitHub Actions** (free minutes for public/private personal repos) | $0 |
| Auth | **Google Identity Services** / Google Cloud OAuth client (free) | $0 |
| TLS on origin | **Caddy 2** + **Let's Encrypt** | $0 |
| Kana strokes | **animCJK** (graphicsJaKana) — fallback **KanjiVG** (CC BY-SA 3.0) | $0 |
| Libraries | vite-plugin-pwa, idb-keyval, Fastify 5, node-postgres (`pg`), google-auth-library, @fastify/rate-limit, @fastify/cookie, Vitest | $0 |
| **Total** | | **≈ $12.60/month** without free tier. Tokyo: ≈ $15.30 |

With free tier: on the post-July-2025 **AWS Free Tier credit plan** ($100 sign-up + up to $100 earned, 6 months), the first months are about $0. On a legacy 12-month free tier, t3.micro (x86) and 750 h of public IPv4 are free, which leaves about $2/month (domain, zone, snapshots). Cheaper variants: t4g.nano (512 MB, about $3.07, needs swap and careful `shared_buffers=64MB`) brings the total to about $9.50. Dropping the custom domain (CloudFront default domain, with an HTTP-only origin restricted by the CloudFront origin-facing managed prefix list) saves $1.75. A 1-year Savings Plan on t4g.micro would cut compute by about 30%.

---

## Main risks and unknowns

1. **Sync correctness bugs** (highest risk). Event sourcing is easy to get subtly wrong: double XP, resurrected review items, broken streaks. *Mitigation:* the fold is a pure function with Vitest property-style tests (shuffle event order and assert identical state). Deterministic IDs for once-per-fact events. A "rebuild from log" debug button.
2. **iOS Safari storage eviction.** Safari may purge IndexedDB and localStorage for sites not added to the Home Screen after about 7 days without use. *Mitigation:* prompt friends to install the PWA, call `navigator.storage.persist()`, and encourage sign-in so the server holds a copy. Before sign-in exists (M1–M2), this is the same risk the app has today.
3. **Service-worker update traps.** Users can get stuck on an old version, or an old client can emit events a new schema doesn't understand. *Mitigation:* a `prompt`-style update toast, an event `v` field, and a fold that ignores unknown types instead of crashing.
4. **Kana stroke-data license and quality** are unverified (assumption). animCJK's license for the kana set must be confirmed on day 1, with KanjiVG as the fallback (+4–6 h). Stroke order for a few kana (e.g. や, ふ, セ) should be spot-checked against a textbook.
5. **The single EC2 box is self-managed**: OS patches, disk full, Postgres upgrades. *Mitigation:* unattended-upgrades, a disk-usage alarm, a nightly dump, and a rehearsed restore. Offline-first means an outage only delays syncing.
6. **The 1 GB RAM box holds both Postgres and Node.** Fine for 50 users (expected peak under 1 req/s), but `npm install` on the box can OOM. *Mitigation:* a 2 GB swapfile and building in CI.
7. **Client-clock LWW** can make a stale device win a review-list or settings conflict. Accepted.
8. **Google OAuth "Testing" mode** caps at 100 test users and must list each friend. Publishing with basic scopes avoids that but shows the app name on the consent screen. Minor.
9. **Scope creep in M2.** Touching about 12 mutation sites in a 900-line `main.js` can break current features. *Mitigation:* do it behind the unchanged `state` shape, and refactor only the writes.

---

## What this plan deliberately trades away

- **No server-authoritative state.** A determined user can edit their own XP in DevTools and it will sync. This is fine without leaderboards and must be revisited if competition is added.
- **No high availability or managed database.** One EC2 instance, one Postgres, no Multi-AZ, no automated point-in-time recovery: only nightly dumps plus client re-push. RDS conveniences are exchanged for learning and about $10–15/month of savings.
- **Real-time cross-device consistency.** Devices converge within seconds when online, not instantly. A quiz in progress doesn't move between devices.
- **Simplicity of the client.** The client becomes the complex part (event log, fold, merge, service worker), while the server becomes trivial. This is the opposite of a typical CRUD API plan.
- **Login is optional and later.** Friends get kana in week 2 but no sync until about week 5. Anyone who clears their browser before then loses progress, as today.
- **Managed auth (Cognito/Amplify Auth) and the developer's familiar Amplify Hosting** are skipped in favor of GIS + S3/CloudFront, which is more setup but cheaper and has fewer moving parts.
- **Region latency**: the API is in us-east-1 for cost, which is acceptable only because nothing user-facing waits on it.
- **Exact stroke-shape quality checking** (handwriting recognition) stays out of scope, as before.
