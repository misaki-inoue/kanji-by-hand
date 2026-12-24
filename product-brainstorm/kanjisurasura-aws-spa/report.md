# kanjisurasura on AWS: Product Brainstorm Report

> **Renamed 2026-12-23:** the product was called kanji-by-hand when this was written. This report, plan-5.md and pricing-5.md use the new name. The other documents in this folder keep the old names (kanji-by-hand, kbh) as a record of the options considered.

## Executive summary

**Goal:** Turn the local-only kanjisurasura mockup into a live AWS-hosted SPA with Google sign-in, PostgreSQL progress sync across devices and a new hiragana/katakana stage. The budget is $30/month or less ($50 hard cap). Users are fewer than 50, split between Tokyo and Europe. The developer works solo, knows Python and has never used Node.js, EC2 or Postgres.

**Options:** Five plans were compared: serverless Amplify with Aurora (Plan 1), a single EC2 box (Plan 2), an offline-first PWA with a sync box (Plan 3), a Lightsail Docker bundle (Plan 4) and a Python-first hybrid (Plan 5).

**Recommendation:** Plan 5 (score 4.01 of 5; next best is 3.41). Ship kana on S3 + CloudFront around week 2. Then add FastAPI and Postgres on one EC2 box. Expect about $16/month, sync around week 7 and the full v1 around week 9 at 12 h/week.

## Goal & constraints

- **Product:** a phone-first Vite + vanilla JS app for practising handwritten kanji. Progress currently lives in `localStorage` and is lost when the user switches device.
- **Must have:**
  - Google Login.
  - PostgreSQL progress sync.
  - A kana stage (46 hiragana and 46 katakana at minimum) using the existing trace, memory test and review loop.
  - Live on an AWS URL in about 1–2 months.
- **Budget:** at most $30/month, hard cap $50. The developer will trade build time for lower running cost.
- **Priorities:** speed to launch first, low cost second, learning EC2 and Postgres third. Scale beyond about 50 users is not a concern.
- **Team:**
  - Solo, with Claude Code.
  - Python is familiar, Node is not.
  - Has used Amplify for SPAs.
  - Wants to learn EC2 and Postgres.
- **Users:** split between Tokyo and Europe, so CDN latency and GDPR both matter.
- **Data:** the current stroke package has no kana, so kana stroke data must come from elsewhere.
- **Risk tolerance:** moderate. Occasional downtime is acceptable.

## Options considered

Plans 1–4 were originally written with Node backends. The comparison scores them with a Python backend swapped in, which fits the developer better. Plan 5 was already Python.

### Plan 1: Amplify + Cognito + Lambda + Aurora Serverless v2
- **Pitch:** a fully managed stack with no servers. Amplify Hosting, Cognito for Google login, a Lambda behind an HTTP API, and Aurora Postgres that pauses when idle.
- **Scored as:** a Python Lambda with CDK-Python.
- **Strength:** fastest route to working accounts, about 4–5 weeks.
- **Key trade-off:** cost depends on usage. With users in two time zones the database stays awake longer, so the bill is likely $12.5–20/month, not the planned $8.5. It teaches no EC2 and no real Postgres operations, because access is only through the Data API. A cold resume of about 15 s lands on European evenings.

### Plan 2: One EC2 box with Postgres, Terraform, SPA served from the box
- **Pitch:** one Graviton EC2 instance runs Caddy, the API and Postgres, and also serves the SPA.
- **Scored as:** FastAPI instead of Fastify.
- **Strength:** the deepest EC2, Postgres and Terraform learning. The bill is flat, $15.6–17.7/month.
- **Key trade-off:** it is the slowest, with sync around week 9. It has no CDN, so European users pay about 0.75 s to first byte. If the box is down, the whole app is down. Terraform is a third new tool on the critical path.

### Plan 3: Local-first PWA with an event log and a small EC2 sync box
- **Pitch:** an offline-capable app. Kana ships in week 2 with no backend. A three-endpoint sync service on one us-east-1 EC2 box follows.
- **Scored as:** FastAPI.
- **Strength:** the cheapest and most predictable bill, $12.63/month. Offline use hides server latency.
- **Key trade-off:** the hard work lands in browser JavaScript, the developer's weakest area (event log, merge logic, service worker, IndexedDB). The refactor will probably take 18–25 h, not the planned 10–14 h. Offline mode wasn't asked for, and Japanese users' data would sit in the US.

### Plan 4: Lightsail $12 bundle with Docker Compose
- **Pitch:** a fixed-price Lightsail box in Tokyo runs Caddy, the SPA, an API and Postgres in Docker Compose.
- **Scored as:** a FastAPI container.
- **Strength:** a flat $14.5–16/month and sync around week 5.
- **Key trade-off:** it teaches no EC2. Kana is scheduled last (week 6–7) and depends on KanjiVG, the riskiest data choice. It has no CDN. The plan's "3 months free" assumption is wrong according to the pricing research.

### Plan 5: Python-first hybrid
- **Pitch:** kana ships first as a client-only feature on S3 + CloudFront. Then one EC2 t4g.micro runs Postgres 17 and FastAPI behind Caddy. CloudFront routes `/api/*` to it.
- **Strength:** Python-native, full EC2 and Postgres learning, a CDN for both user groups, and a GDPR checklist (export, delete, backups that age out within 35 days). If the box is down, the SPA still loads.
- **Key trade-off:** accounts arrive around week 7, later than Plan 1. The setup is built by hand in the console, so it can drift. It adds an off-AWS backup vendor. About $16/month, of which $3.65 is the public IPv4 charge.

## Comparison

Scores run from 1 to 5; higher is better. Plans 1–4 are the Python variants. Build cost is the estimated hours to v1.

| Plan | Time to MVP | Build cost (v1) | Monthly cost | Risk | Weighted score |
|---|---|---|---|---|---|
| **5. Python hybrid** | Kana week 2, sync week 7 (4) | 106 h, about $3,500 (3) | $15–16.5 (4) | Medium (3) | **4.01** |
| 3. Local-first PWA | Kana week 2, sync week 7 with bug risk (3) | 108 h, about $3,600 (3) | $12.6–14.6 (5) | High: sync correctness (2) | 3.41 |
| 1. Amplify + Aurora | Week 4–5 (4) | 92 h, about $3,000 (4) | $12.5–20, up to about $58 if it never pauses (3) | Medium: cost variance and resume delay (3) | 3.25 |
| 4. Lightsail | Sync week 5, kana week 8 (3) | 95 h, about $3,100 (4) | $14.5–16 (4) | Medium: kana renderer at the end (3) | 3.13 |
| 2. Single EC2 + Terraform | Week 9 (2) | 128 h, about $4,200 (2) | $15.6–17.7 (4) | High: one box serves everything, overrun (2) | 2.93 |

The weights were: time to MVP 20, running cost 15, EC2/Postgres learning 13, team-skill fit 12, build cost 10, risk 10, priority fit 8, Tokyo + Europe fit 8, scalability 4. The Node versions as written score 0.1–0.4 lower (plan 1 at 2.83, plan 2 at 2.81, plan 3 at 3.19, plan 4 at 2.91), so the order is the same.

## Cost & timeline estimates

**Monthly AWS cost**

| Plan | Low | Likely | High |
|---|---|---|---|
| 1 | about $5.5 | about $12.5–20 | about $27.5 (about $58 if the database never pauses) |
| 2 | $15.6 | $16.5 | $25.6 (t4g.small) |
| 3 | $12.6 | $12.6–14.6 | about $22.5 (t4g.small, Tokyo) |
| 4 | $14.5 | $16 ($18.5 with a CDN) | about $25 (managed database) |
| 5 | $15.05 (Frankfurt) | $15.9–16.5 (Tokyo) | about $24.6 (t4g.small) |

**Build effort for the recommended Plan 5**
- Kana on AWS: 24 h (22–32), week 2–3.
- MVP (sign-in, sync, hiragana): 78 h (68–95), about 7 weeks.
- v1 (all brief criteria met): 106 h (92–128), about 9 weeks, about $3,500 of opportunity cost.
- Confidence: medium.

**Key assumptions**
- Pace is 12 h/week, solo.
- Full AWS prices apply from day one. The developer likely has an older AWS account, so the new-account free-plan credits probably don't apply. The credits would save at most about $200 in year one, and steady-state cost doesn't change.
- Opportunity cost is about $33/h (range $29–46/h). It uses an unverified JPY 150/USD rate and is only a reference, since the developer isn't paid.
- Hours were adjusted from the planners' figures:
  - +8–12 h for Node ramp-up (Plans 2–4 as written).
  - +10–16 h for TypeScript, Amplify Gen 2 and CDK (Plan 1 as written).
  - +3–5 h for GDPR basics.
  - +2–4 h for a CDN where it was missing.
  - +10–15% contingency for a first time with Linux, EC2 and Postgres.
  - 0–8 h for the kana fallback.
- A domain adds about $16 in the first year (unverified, $15–16).
- Ops time is 1–2 h/month for Plan 5. Valued at $33–66/month, that is more than the AWS bill itself.
- Unverified inputs:
  - Aurora's Tokyo price.
  - us-east-1 EBS, snapshot and S3 rates (Plan 3).
  - The Route 53 health-check price.
  - Whether CloudFront's flat-rate plan supports this kind of origin. Use pay-as-you-go instead, which also costs $0.
  - The Amplify flat-plan claim.

## Recommendation

**Choose Plan 5, with a small optional addition (see below).** It scores 4.01 against 3.41 for the next plan. I agree with the analysis and have no disagreement with its ranking.

**Why it fits this brief**
- **Speed:** kana goes live on AWS around week 2, so the visible new feature ships early. Sync follows around week 7. That is slower than Plan 1, but Plan 1 only passes Plan 5 if speed is weighted at 35 or more.
- **Cost:** about $16/month in Tokyo (or $15.05 in Frankfurt) sits well under the $30 target. Plan 1 could cost more than that once the two time zones are counted.
- **Skills:** Python on the server, no Node or TypeScript there. (The frontend uses TypeScript; see the TypeScript addendum.) Infrastructure-as-code is deferred, so the learning load stays on EC2 and Postgres.
- **Learning:** real EC2 and Postgres administration, the stated secondary goal.
- **Users in two regions:** CloudFront terminates TLS near European users. Plan 5 is the only plan with a GDPR checklist.
- **Resilience:** the SPA lives on S3, so a box outage doesn't take down the app.

**Optional addition from Plan 3:** after v1, add a PWA that only precaches the app (about 4 h). Skip Plan 3's event log.

**Region:** Tokyo by default. Frankfurt saves $0.9/month and suits a European majority. us-east-1 gives the best worst-case latency for an even split. The analysis recommends settling this on the actual user split.

**When I would change the recommendation**
- If learning EC2/Postgres is dropped as a goal, Plan 1 moves to the top.
- If the official Amplify flat-plan claim proves true, a Gen 3 version of Plan 1 would score about 3.40 and still sit below Plan 5.
- If the budget fell to about $10/month, Plan 3 on a t4g.nano or Plan 5 on a Lightsail $7 bundle would be the fallback.

## Addendum: Plan 5 reordered (infrastructure first)

The developer chose to build EC2, PostgreSQL and accounts first, and to add the kana stage last. `plan-5.md` now runs in this order:

| Phase | Weeks |
|---|---|
| AWS foundations and S3 + CloudFront hosting of the existing app | 1 |
| EC2 server | 2–3 |
| Accounts and sync | 4–5 |
| Ops and GDPR, then accounts open to friends | 6–7 |
| Kana stage | 7–8 |
| Buffer | 9 |

Total hours are unchanged at about 94–104.

What changes:
- **Nothing new ships early.** Friends see nothing new until about week 6–7, and kana moves from about week 2 to about week 8. If the schedule slips, the kana stage is what lands after two months.
- **The score drops slightly.** "Time to MVP" falls from 4 to about 3, so Plan 5 scores about 3.81. It still ranks first, ahead of Plan 3 at 3.41.
- **Kana still syncs.** Kana progress goes into the same snapshot, so the kana stage needs no backend change.
- **Earlier timings are out of date.** The "kana week 2" figures elsewhere in this report and in `analysis.md` describe the original order.

## Addendum: development machine (macOS 12, Intel)

Added after the evaluation. The developer's MacBook runs macOS 12.7.6 Monterey on Intel and can't be upgraded. Every plan's servers run Linux on AWS, so this only affects local tooling. **The ranking doesn't change.**

| Plan | Impact | Why |
|---|---|---|
| 5 (recommended) | Low | The EC2 and Postgres work can all happen in the browser (Console, CloudShell, SSM). Locally you only need a current Python (uv or python.org) and somewhere to run a development Postgres: Homebrew, or a database on the EC2 box. |
| 4 | High | It's built around Docker, and Docker Desktop doesn't support macOS 12. Colima is untested here. Alternatively, build images in GitHub Actions. |
| 2 | Medium | Terraform may stop running on macOS 12 in future releases (unconfirmed). Run it in CloudShell or CI. |
| 1, 3 | Low | Node 24 already works. AWS CLI and CDK deploys can run in CloudShell or CI. |

Mitigations that apply to every plan:
- Use AWS CloudShell instead of a local AWS CLI.
- Deploy through GitHub Actions with OIDC, so there are no stored keys.
- Keep no long-lived AWS access keys on this Mac, which no longer gets security updates.
- Turn on MFA for your AWS account.
- Test Google sign-in on a phone, not on the Mac's older browsers.

## Addendum: TypeScript for the frontend

Decided on 2026-12-24, after the evaluation. The whole frontend will be TypeScript, and the backend stays Python. The existing `main.js` and `data.js` carry over into the real app, so they're converted first (MIS-43). The new modules (`auth.ts`, `sync.ts`, `merge.ts`) are then written in TypeScript.

- **Why:** the progress snapshot, version conflicts and merge rules are where type checking helps most.
- **Checking:** Vite strips types without checking them, so CI runs `tsc --noEmit` through a `typecheck` script.
- **Cost:** the conversion (4 points in Linear) plus some extra learning in the accounts and sync phase. The hour estimates and plan scores haven't been recalculated.

## Risks & mitigations

| Risk | Mitigation |
|---|---|
| **Kana stroke data is uncertain.** The current package has no kana. animCJK has 187 kana characters (graphicsJaKana.txt, svgsJaKana/), but its file format is undocumented. The KanjiVG fallback is CC BY-SA, centerline strokes, needs a renderer branch (6–8 h) and looks different from the kanji. | Run a 2-hour spike on animCJK first. Keep KanjiVG as the fallback (0–8 h). Have a native speaker check the roughly 92 example words (6–8 h to write). |
| **No attribution today.** The app ships Arphic/LGPL kanji stroke files with no licence file or credits line. | Add a Credits page and the licence files (about 1 h) before launch. |
| **Single box.** One EC2 instance is a single point of failure, and security is self-managed. | The SPA stays on S3, so only sync is affected. Take EBS snapshots and keep an off-AWS backup. Run a restore drill. Add a maintenance window that suits both time zones. |
| **Console drift.** Hand-built infrastructure diverges over time. | The restore drill is the safeguard. Write the setup as CDK-Python or Terraform as a learning project in month 3. |
| **CloudFront `/api/*` setup pitfalls.** | Test the route early, using pay-as-you-go pricing (unverified whether the flat plan supports this origin). |
| **GDPR.** EU users' Google ID and email are stored. | Collect only Google `sub` and email. Publish a privacy notice in English and Japanese. Offer export and deletion, and state that backups age out within 35 days. Budget 3–5 h. This is not legal advice. |
| **Schedule slip.** At 12 h/week, v1 takes about 9 weeks. A first time with Linux, EC2 and Postgres tends to overrun. | The 10–15% contingency is already in the estimates. Kana ships first, so there is something live early. |
| **Cost surprises.** | Set an AWS Budgets alert. The high case (t4g.small) is about $24.6/month, still under $30. |
| **Sign-in blocked in some in-app browsers** (LINE, Instagram), and iOS can evict stored data for signed-out guests. | Tell users to open the app in a normal browser. Prompt guests to sign in. |
| **Day boundaries use each device's local date**, so travellers may hit edge cases. | Note it as a known limitation, and revisit after launch. |

## Next steps

1. **Developer, 2 h:** run the animCJK kana spike to confirm the file format. Decide between animCJK and the KanjiVG fallback.
2. **Developer, 1 h:** add the Credits page and licence files for the existing kanji strokes.
3. **Developer with Claude Code, about 24 h (weeks 1–3):** build the kana stage as a client-only feature and deploy it on S3 + CloudFront with a domain. Write the 92 practice words with a native-speaker check.
4. **Developer, weeks 3–7:** set up the EC2 t4g.micro with Postgres 17, FastAPI and Caddy, behind CloudFront `/api/*`. Add Google sign-in, snapshot sync and the localStorage migration.
5. **Developer, in parallel:** configure backups plus a restore drill, an AWS Budgets alert, the privacy notice with export and deletion, and a runbook of the console steps.

## Open questions

- Where are most users: Tokyo, Europe, or an even split? This decides Tokyo, Frankfurt or us-east-1.
- Is the AWS account an older one, or on the new credit-based Free plan? This changes year-one cost by up to about $200.
- Is a custom domain acceptable? Plan 5 requires one (about $16 for the first year).
- Which off-AWS backup target should be used (Backblaze B2, Cloudflare R2 or a second S3 region)? The price comparison is not settled.
- Is 9 weeks to v1 acceptable, with sync around week 7, or is faster accounts worth Plan 1's cost variance?
- Is a native-speaker review of the kana example words available?
- Is the roughly 12 h/week pace realistic?
- Should the optional PWA precache be included in v1 or deferred?

## Sources

All pricing pages were checked on 2026-12-13. The animCJK README was read once on the same date.

- AWS pricing pages: EC2 on-demand (https://aws.amazon.com/ec2/pricing/on-demand/), EBS (https://aws.amazon.com/ebs/pricing/), S3 (https://aws.amazon.com/s3/pricing/), CloudFront pay-as-you-go (https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/), Route 53 (https://aws.amazon.com/route53/pricing/), VPC (https://aws.amazon.com/vpc/pricing/), CloudWatch (https://aws.amazon.com/cloudwatch/pricing/), SNS (https://aws.amazon.com/sns/pricing/), Systems Manager (https://aws.amazon.com/systems-manager/pricing/), Certificate Manager (https://aws.amazon.com/certificate-manager/pricing/), AWS Budgets (https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/), Free plan (https://aws.amazon.com/free/).
- Alternatives (Plans 1, 3, 4): Aurora (https://aws.amazon.com/rds/aurora/pricing/), Aurora auto-pause docs, Amplify (https://aws.amazon.com/amplify/pricing/), Cognito, Lambda, API Gateway, Secrets Manager, Lightsail (https://aws.amazon.com/lightsail/pricing/) and its billing FAQ.
- Other: Google sign-in (https://developers.google.com/identity/gsi/web), animCJK (https://github.com/parsimonhi/animCJK), KanjiVG (https://kanjivg.tagaini.net/), Cloudflare R2 (https://developers.cloudflare.com/r2/pricing/), GitHub Actions billing docs, and freelance-rate references (atsoho.com, lemon.io, Robert Half Japan).
- Not confirmed against official pages: the Aurora Tokyo rate ($0.15/ACU-h, from a secondary source at dev.classmethod.jp), us-east-1 EBS, snapshot and S3 rates, the Route 53 health-check price, and the JPY 150/USD rate.
