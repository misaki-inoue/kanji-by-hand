# Analysis: kanji-by-hand → AWS-hosted SPA (plans 1–5)

Evaluator: Opus. Date: 2026-12-13. Inputs: brief.md (with the updated Team and Target users sections), plan-1..5.md, pricing-1..5.md, the hanzi-writer-data-jp licence folder, and the animCJK README (read once, 2026-12-13).

> Saved by the main session from the evaluator's returned text. A harness rule stopped the evaluator writing report files itself ("Subagents should return findings as text, not write report files").

## Summary of ranking (Python variants scored)

1. **Plan 5 (4.01 / 5)** is the only plan built for the updated brief. It uses Python, teaches EC2 and Postgres, uses CloudFront for Tokyo + Europe and includes GDPR basics. Kana goes live on AWS around week 2 and the bill is about $16/month.
2. **Plan 3 (3.41)** and **Plan 1 (3.25)** come next. Plan 3 is the cheapest at $12.6/month but adds a risky event-sourced client. Plan 1 gets accounts working fastest, but with users in two time zones Aurora likely costs $12.5–20/month instead of $8.5, and it teaches neither EC2 nor Postgres operations.
3. **Plan 4 (3.13)** and **Plan 2 (2.93)** are last. Plan 4 has no EC2 learning, ships kana last and has no CDN. Plan 2 takes about 9 weeks to sync, has no CDN and puts Terraform on the critical path. The Node versions as written score 0.1–0.4 lower, which doesn't change the order. The unverified Amplify flat-plan claim would score about 3.40 if true, still below plan 5.

Notes beyond the brief:
- **animCJK licence:** its README says it does have the kana data (graphicsJaKana.txt, svgsJaKana/, 187 characters). The licence is the Arphic Public License, with LGPL as an option for the kana SVGs. Plan 1's assumption that the kana come from KanjiVG under CC BY-SA is wrong. The README doesn't state the file format, so a short spike is still needed.
- **Missing attribution:** the app already ships the Arphic/LGPL kanji stroke files with no licence file or credits line. That needs fixing whichever plan is chosen.
- **AWS account:** the developer likely has an older AWS account already, so the new-account Free plan credits probably don't apply. Full prices from day one are the base case.

## 0. Ground rules and shared assumptions

**Which variant is scored.** The matrix scores plans 1–4 with the backend swapped to Python:
- FastAPI on EC2 or Lightsail for plans 2–4.
- A Python Lambda with infrastructure written in CDK-Python for plan 1.

The Node versions as written are also costed. Their Node/TypeScript ramp-up counts as extra hours with no learning credit. Plan 5 is already Python.

**MVP and v1.**
- MVP means live on an AWS URL with Google sign-in, and progress syncing between phone and laptop.
- v1 means every success criterion in the brief is met: 92 kana, sync, migration from localStorage, privacy notice with data deletion, and basic ops.
- Pace is 12 h/week.

**Opportunity-cost rate.** The pricing files give about JPY 4,900–5,300/h for a freelance developer in Japan. At an unverified JPY 150/USD that is about $33/h, with a range of $29–46/h. This is a reference only; the developer is not paid.

**How the planners' hours were adjusted.**

| Adjustment | Applies to | Hours |
|---|---|---|
| Node ramp-up (planners assumed "JS already familiar" and budgeted about 4 h) | Plans 2–4 as written | +8–12 h |
| TypeScript + Amplify Gen 2 + CDK in TypeScript | Plan 1 as written | +10–16 h |
| GDPR basics | Plans 1–4 | +3–5 h |
| A CDN for European users | Plans 2 and 4 | +2–4 h |
| Contingency for a first time with Linux, EC2 and Postgres | Plans 2–5 | +10–15% |
| KanjiVG fallback for kana | All plans | 0–8 h |

**One-time cash.** About $16 for the first year of a domain (unverified, $15–16). Claude Pro at $20/month is a development tool the developer probably already pays for, so it is left out of the totals.

**AWS account status.** The developer already publishes with Amplify, so they very likely have an existing AWS account. It is probably not on the new credit-based Free plan. Base case: full prices from day one.

## 1. Per-plan analysis

### Plan 1: Amplify + Cognito + Lambda + Aurora Serverless v2

**Variant scored.** Amplify Hosting for the frontend only, Cognito Lite with Google as the login provider, a Python 3.12 Lambda using boto3 rds-data, an HTTP API with a JWT authorizer, Aurora Serverless v2 with a 0 ACU minimum, and CDK-Python for infrastructure.

**How much TypeScript is unavoidable with Amplify Gen 2.** All of the backend definition: backend.ts, auth/resource.ts, and the custom CDK constructs for the HTTP API and Aurora. That is about 150–250 lines of TS/CDK. A Python Lambda is possible through a raw CDK Function, but all the code around it stays TypeScript.

| Option | Assessment |
|---|---|
| CDK in Python | **Best fit.** The same constructs, written in Python. About 6–8 h to learn CDK concepts. The CDK CLI comes from npm, but that is only installing a tool. |
| SAM | Good for Lambda + HTTP API. Aurora Serverless v2, the Data API, Cognito and Google as login provider would be verbose raw CloudFormation. |
| Console setup | About 3–4 h faster, but not reproducible. Acceptable only with a written runbook. |
| Frontend | aws-amplify/auth v6 works without Gen 2 via a manual Amplify.configure. |

**Pros**
- Fastest route to accounts, about 4–5 weeks.
- No servers to run.
- Uses Amplify Hosting, which the developer already knows, and its CDN.
- Cognito handles refresh tokens and JWTs.
- Real SQL and schema design.
- Scales easily.

**Cons and risks** (★ = missed by the planner)
- ★ Running cost depends on usage, and is likely 1.5–2.5× the plan's estimate for users in Tokyo and Europe.
- ★ Learning value is low for the stated goals. No EC2 at all. Postgres is reached only through the Data API: no psql on the live database, no pg_hba, no backups.
- ★ The roughly 15 s cold resume lands on European evenings, which is Tokyo night when the database is paused. The 25 s retry window is close to the HTTP API's 30 s limit.
- ★ The Cognito Hosted UI runs in Tokyo, so sign-in from Europe adds a few redirects.
- ★ The plan assumes animCJK's kana come from KanjiVG under CC BY-SA. That is wrong (see §3.2).
- Whether Aurora is allowed on the Free plan is unverified.
- The fallback is not a small switch. Moving to RDS (about $21, unverified) means VPC networking plus pooling or a proxy (about $22+, unverified).

**How long Aurora stays awake.**
- Each session keeps the database awake for the session plus a 10-minute auto-pause timer, so L = 22 min.
- The database sits at the 0.5 ACU floor while awake. The Tokyo price of $0.15/ACU-h comes from a secondary source and is unverified.
- Sessions are modelled as a Poisson process. Awake fraction = 1 − e^(−λL).
- The active window is about 8 h/day with one time zone and about 16 h/day across Tokyo and Europe.

| Sessions/day | Awake h/day, one time zone | Awake h/day, Tokyo+Europe | ACU-h/month | Aurora compute $/month |
|---|---|---|---|---|
| 5 | 1.6 | 1.7 | 26 | $3.95 |
| 15 | 4.0 | 4.7 | 71 | $10.61 |
| 30 | 6.0 | 8.0 | 121 | $18.14 |
| 50 | 7.2 | 10.9 | 166 | $24.88 |
| Never pauses | — | 24 | 365 | about $55 |

The plan's 45 ACU-h fits about 10 sessions/day in one time zone. Splitting the same sessions across two time zones adds 17–33%.

**Monthly cost (pricing-1)**

| Line | Low | Likely | High |
|---|---|---|---|
| Aurora compute | $3.95 | $10.6–18.1 | $24.9 (about $55 if it never pauses) |
| Aurora storage and I/O (Tokyo, unverified) | $0.30 | $0.30 | $0.30 |
| Secrets Manager | $0.40 | $0.40 | $0.40 |
| Amplify Hosting | $0.50 | $1.00 | $1.50 |
| Everything else | about $0.35 | about $0.35 | about $0.35 |
| **Total** | **about $5.5** | **about $12.5–20** | **about $27.5 (about $58 if it never pauses)** |

- Optional domain: +$1.83/month.
- Ops time is about 0.5 h/month, roughly $16 opportunity cost.

**Effort**

| | As written (Node/TS) | Python variant |
|---|---|---|
| MVP (sign-in, sync, hiragana) | 60 h, about 5 weeks | 50 h (42–62), about 4–5 weeks |
| v1 | 105 h (85–130), about 9 weeks, about $3,500 | 92 h (75–115), about 8 weeks, about $3,000 ($2,200–5,300) |
| Confidence | Low–medium | Medium |

### Plan 2: One EC2 box with Postgres, Terraform, SPA served from the box

**Variant scored.** FastAPI instead of Fastify. Everything else as written.

**Pros**
- Full-depth learning of EC2, Postgres and Terraform.
- Flat bill of $15.6–17.7/month.
- Same-origin cookie.
- Kana ships on GitHub Pages in week 2 (not on AWS).
- Thorough ops design.

**Cons and risks**
- ★ No CDN. European users pay about 0.75 s to first byte, plus the asset waterfall. CloudFront in front would cost $0 and 2–4 h.
- ★ If the box is down, the app is down, because the box also serves the SPA.
- Sync arrives around week 9 at 12 h/week, which misses the brief's window.
- ★ Terraform is a third new tool on the critical path.
- Single point of failure, security is self-managed, and there is only 1 GiB of RAM.

**Monthly cost (pricing-2)**
- Low $15.6, likely $16.5, high $25.6 (t4g.small).
- CloudFront costs $0.
- Ops time is 1–2 h/month, about $33–66 opportunity cost — 2–4× the AWS bill.

**Effort**

| | As written (Node) | Python variant |
|---|---|---|
| MVP | 118 h, about 10 weeks | 107 h (92–128), about 9 weeks |
| v1 | 140 h, about 12 weeks | 128 h (110–152), about 11 weeks, about $4,200 |
| Confidence | | Medium |

### Plan 3: Local-first PWA with an event log, plus an EC2 sync box in us-east-1

**Variant scored.** A FastAPI server with three endpoints. Everything else as written.

**Pros**
- Cheapest predictable bill: $12.63/month in us-east-1, $14.60 in Tokyo.
- Kana on S3 + CloudFront by week 2.
- Offline-first, so server outages and latency are invisible.
- ★ us-east-1 sits between the two user groups: about 150 ms to Japan and about 80–100 ms to Europe (estimate, unverified). The data transfer to the US is covered by the EU–US Data Privacy Framework (DPF).
- EC2 and Postgres operations learning.
- The PWA is a real UX win.

**Cons and risks**
- ★ The complexity lands in browser JS, the developer's weakest area: event log, fold, last-write-wins merging, service worker and IndexedDB. Expect the refactor to take 18–25 h, not the planned 10–14 h, with a long tail of sync bugs.
- ★ Thin SQL learning, because the server stores opaque JSON events.
- The event log grows without bound, and compaction is deferred.
- Service-worker update traps and iOS storage eviction.
- The PWA and offline mode are scope the brief didn't ask for.
- Japanese users' data would sit in the US.

**Monthly cost (pricing-3)**
- Low $12.6, likely $12.6–14.6, high about $22.5 (t4g.small in Tokyo).
- Ops time is about 1 h/month.
- The us-east-1 rates for EBS, snapshots and S3 are unverified.

**Effort**

| | As written (Node) | Python variant |
|---|---|---|
| First value (kana on AWS) | 22 h, week 2 | 22 h, week 2 |
| MVP | 85 h, about 8 weeks | 76 h (65–95), about 7 weeks |
| v1 | 118 h | 108 h (90–135), about 9 weeks, about $3,600 |
| Confidence | | Low–medium |

### Plan 4: Lightsail $12 bundle with Docker Compose

**Variant scored.** A FastAPI container instead of Node. Everything else as written.

**Pros**
- 2 GB of RAM with IPv4 and 3 TB of transfer for $12 (verified).
- Flat total of $14.5–16/month.
- Hands-on Postgres.
- Sync arrives around week 5.

**Cons and risks**
- ★ No EC2 learning.
- ★ Kana is scheduled last (week 6–7) and relies on KanjiVG centerlines, which need a renderer change.
- ★ The plan's "3 months free" assumption is wrong per pricing-4.
- ★ No CDN. A Lightsail distribution costs $2.50/month; CloudFront would be $0.
- Allowing SSH only from your IP will cause lockouts when that IP changes.
- Docker is an extra layer to learn.
- Major Postgres upgrades inside a container are fiddly.

**Monthly cost (pricing-4)**
- Low $14.5, likely $16 ($18.5 with a CDN), high about $25 if switched to a managed database.

**Effort**

| | As written (Node) | Python variant |
|---|---|---|
| MVP (no kana) | 62 h, about 6 weeks | 55 h, about 5 weeks |
| v1 | 105 h | 95 h (82–115), about 8 weeks, about $3,100 |
| Confidence | | Medium |

### Plan 5: Python-first hybrid

**What it is.** Kana on S3 + CloudFront first. Then an EC2 t4g.micro with Postgres 17 and FastAPI, reached through CloudFront's /api/* route.

**Pros**
- Python-native. No Node or TypeScript, and infrastructure-as-code is deferred.
- Kana is live on AWS around week 2 (24 h).
- Full EC2 and Postgres learning.
- CloudFront PriceClass_200 terminates TLS at an edge near European users.
- A rule for when to change region and a maintenance window that suits both time zones.
- The only plan with a GDPR checklist: export, delete, and backups that age out within 35 days.
- Simple snapshot-plus-version sync, with progress history for repairs.
- If the box is down, the SPA still loads.

**Cons and risks**
- Accounts arrive around week 7 (plan 1 gets there around week 5).
- v1 lands around week 9 at 12 h/week.
- About $16/month, of which $3.65 is the public IPv4 charge.
- ★ Infrastructure built in the console drifts over time. The restore drill is the safeguard.
- ★ Backblaze B2 adds another vendor. Its real value is protection if the AWS account is lost; the alternative is a second S3 region.
- CloudFront /api/* setup pitfalls.
- ★ Whether CloudFront's flat-rate Free plan supports this kind of origin is unverified. Use pay-as-you-go instead; it also costs $0.
- A domain is required.
- The Route 53 health check price ($0.50 or $0.75) is unverified.

**Monthly cost (pricing-5; EC2 and EBS rates verified in the price list)**
- Low $15.05 (Frankfurt), likely $15.9–16.5 (Tokyo), high about $24.6 (t4g.small).
- Ops time is 1–2 h/month.

**Effort**
- Kana on AWS: 24 h (22–32), week 2–3.
- MVP: 78 h (68–95), about 7 weeks.
- v1: 106 h (92–128), about 9 weeks, about $3,500.
- Confidence: medium.

## 2. Comparison matrix

Scores run from 1 to 5; higher is better. Plans 1–4 are scored as their Python variants.

**Weights.**

| Criterion | Weight |
|---|---|
| Time to MVP | 20 |
| Running cost | 15 |
| Learning value for EC2/Postgres | 13 |
| Fit with team skills | 12 |
| Build cost | 10 |
| Risk | 10 |
| Fit with priorities | 8 |
| Fit for Tokyo + Europe users | 8 |
| Scalability | 4 |

| Criterion | Plan 1 | Plan 2 | Plan 3 | Plan 4 | Plan 5 |
|---|---|---|---|---|---|
| Time to MVP | 4: week 4–5 | 2: week 9 | 3: kana week 2, sync week 7 with bug risk | 3: sync week 5, kana week 8 | 4: kana week 2, sync week 7 |
| Build cost | 4: 92 h | 2: 128 h | 3: 108 h | 4: 95 h | 3: 106 h |
| Running cost | 3: $12.5–20, up to $58 | 4: $15.6–17.7 | 5: $12.6 | 4: $14.5–16 | 4: $15–16.5 |
| Scalability | 5: serverless | 3: scale up only | 3: single box, log growth | 2: fixed bundle | 3: scale up only |
| Risk | 3: cost variance and resume delay | 2: one box also serves the SPA; overrun | 2: sync correctness | 3: kana renderer at the end | 3: one box, but SPA on S3 |
| Fit with team skills | 3: CDK, Cognito and Aurora are new | 3: Linux, Postgres and Terraform at once | 3: hard part is browser JS | 3: Docker and Linux | 5: Python-native |
| Fit with priorities | 3: fast but weak learning | 3: learns but slow | 3: cheap but extra scope | 3: no EC2, kana late | 4: all three priorities met |
| Learning EC2/Postgres | 2: SQL only | 5: full | 4: thin SQL | 3: no EC2 | 5: full |
| Tokyo + Europe | 3: cold resume hits European evenings | 2: no CDN | 4: CDN, midpoint region | 2: no CDN | 4: CDN, GDPR covered |
| **Weighted total** | **3.25** | **2.93** | **3.41** | **3.13** | **4.01** |

**Node versions as written:** plan 1 scores 2.83, plan 2 2.81, plan 3 3.19 and plan 4 2.91. The order doesn't change.

## 3. Cross-cutting observations

### 3.1 Hybrids worth considering
- **Plan 5 plus plan 3's cheap parts.** Add a PWA that only precaches the app (about 4 h after v1). Skip plan 3's event log.
- **Plan 5 on a Lightsail $7 bundle.** Saves about $5/month, but loses the EC2 learning.
- **Plan 5's region.** Tokyo by default. Frankfurt saves $0.9/month and suits a European majority. us-east-1 gives the best worst-case latency for a split group.
- **Not recommended:** a Lambda calling Postgres on EC2.
- **Infrastructure as code.** Write it in CDK-Python or Terraform as a learning project in month 3.

### 3.2 Kana stroke data (risk shared by all plans)
- **The current package has no kana.** hanzi-writer-data-jp has 2,942 files and none are kana. It is derived from animCJK and licensed under the Arphic Public License plus LGPL.
- **The app has no attribution today.** It ships those stroke files without a licence file or credits line. Adding a Credits page and the licence files takes about 1 h and is needed for every plan.
- **animCJK does have kana.** The repo includes graphicsJaKana.txt and svgsJaKana/ with 187 characters. The "graphics" files and SVGs are under the Arphic Public License, and the kana SVGs can optionally be used under the LGPL because they are "not derived from Arphic fonts". So plan 1's assumption is wrong.
- **The format is unconfirmed.** The README doesn't state graphicsJaKana.txt's format, so every plan needs a 2-hour spike first.
- **KanjiVG fallback.** CC BY-SA, centerline strokes, a renderer branch, 6–8 h, and a visible style mismatch with the kanji.
- **Plan 4 carries the most risk here**, because it commits to KanjiVG and schedules kana last.
- **Content.** Writing about 92 example words takes 6–8 h, and a native-speaker check is worthwhile.

### 3.3 Latency and GDPR
- **Latency.** All plans keep progress locally first, so sync latency mostly goes unnoticed. European users notice two things:
  - A missing CDN (plans 2 and 4). Fixable with CloudFront for $0.
  - Aurora's cold resume (plan 1).
- **GDPR basics** (not legal advice):
  - The "household" exemption is interpreted narrowly, so assume GDPR applies.
  - Legal basis: performing the service the user signed up for, Art. 6(1)(b).
  - Collect only Google `sub` and email (openid and email scopes).
  - Publish a privacy notice in English and Japanese.
  - Offer data export and deletion, and state that backups age out within 35 days.
  - No analytics means no cookie banner is needed.
  - Storing data in Tokyo is covered by the EU–Japan adequacy decision. Storing it in the US relies on DPF and AWS's data processing agreement.
  - An EU representative (Art. 27) is probably not required.
  - About 3–5 h of work, and only plan 5 budgets it.

### 3.4 The AWS credit-based Free plan
- **Terms.** Up to $200 in credits. Credits expire after 12 months. The account closes after 6 months unless it is upgraded to the Paid plan.
- **Plan 1.** Aurora may require the Paid plan (unverified). While on the Free plan, the credits act as a hard spending cap, which would limit damage if Aurora never pauses.
- **Plans 2, 3 and 5.** t4g instances are eligible (unverified). $200 covers about 12 months; $100 covers about 6–8 months.
- **Plan 4.** Lightsail is covered by credits.
- **Effect on cost.** Steady-state cost doesn't change; credits save at most about $200 in year one.
- **A second account just for credits isn't worth it.** It adds overhead and the risk of the account being closed.

### 3.5 The unverified Amplify flat-plan claim
- **If true,** a Gen 3 version of plan 1 on the Basic tier would cost about $0–2/month and score about 3.40. It would beat plan 5 only if learning EC2/Postgres were dropped as a goal.
- **To verify:** the official pricing page and announcement; whether psql access to the database is available; whether it is allowed on Free-plan accounts; whether Python can be used; what happens to the app when the backend "pauses".

### 3.6 Other shared risks
- Google sign-in is blocked inside LINE and Instagram's in-app browsers.
- iOS can evict stored data for signed-out guests.
- Day boundaries are each device's local date, so travellers may hit edge cases.
- At 12 h/week, every self-managed plan takes 8–11 weeks to v1.
- Ops time (worth $33–66/month) is more than the AWS bill.

### 3.7 What would change the ranking
- **Learning dropped as a goal:** plan 1, or the Gen 3 variant if confirmed, goes to the top.
- **Speed weighted 35 or more:** plan 1 passes plan 5.
- **Aurora measured at 3 h/day or less:** plan 1 rises to about 3.40.
- **Offline use valued:** plan 3 catches up.
- **Most users in Europe:** plan 5 moves to Frankfurt; the order stays the same.
- **Budget of about $10/month:** plan 3 on a t4g.nano, or plan 5 on a Lightsail $7 bundle.

## 4. Recommended ranking
1. **Plan 5 (4.01).** The best fit for the updated brief. Do the animCJK spike and fix the attribution first. Accept roughly 7 weeks to sync and 9 weeks to v1.
2. **Plan 3, Python (3.41).** The cheapest, but the event-sourced client is risky and wasn't asked for.
3. **Plan 1, CDK-Python (3.25).** The fastest to accounts, but Aurora costs more with users in two time zones and there is no EC2 or Postgres-ops learning. Avoid the TypeScript (Gen 2) route.
4. **Plan 4, Python (3.13).** No EC2, kana last, no CDN.
5. **Plan 2, Python (2.93).** Slowest to sync, no CDN, and Terraform on the critical path. Plan 5 gives most of its value without these drawbacks.
