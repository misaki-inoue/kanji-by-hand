# Pricing inputs for Plan 1 ("Amplify All the Way")

Date checked: 2026-12-13. Region: **ap-northeast-1 (Tokyo)**, as the plan uses. Scale: fewer than 50 users, a few sessions per day, about 3 h/day of Aurora awake time (the plan's own assumption). This file collects inputs only; it is not the cost analysis.

## 1. Running costs

| Item | Tier / plan | Unit price | Est. monthly cost at brief scale (no free tier) | Source URL | Date checked |
|---|---|---|---|---|---|
| Aurora PostgreSQL Serverless v2 compute | Standard config, min 0 / max 1 ACU, auto-pause 600 s, Tokyo | **$0.15 per ACU-hour** (Tokyo, after the Nov 2024 25% cut; the official page fetched didn't show a Tokyo rate, so this is from a secondary source; us-east-1 is $0.12) | 45 ACU-h x $0.15 = **$6.75** (worst case if never paused: 0.5 ACU x 730 h x $0.15 = about $55) | https://dev.classmethod.jp/articles/aurora-serverless-v2-25-percent-off-tokyo-osaka ; https://aws.amazon.com/rds/aurora/pricing/ | 2026-12-13 |
| Aurora storage + I/O | Aurora Standard | us-east-1 $0.10/GB-mo, $0.20 per 1M I/O. **Tokyo not verified**, so assume about $0.12/GB-mo and $0.20-0.25 per 1M I/O (unverified) | <1 GB and <1M I/O: about **$0.30** | https://aws.amazon.com/rds/aurora/pricing/ | 2026-12-13 |
| Aurora scale-to-zero (billing while paused) | Min 0 ACU, PostgreSQL 16.3+ | AWS docs say paused instances incur no capacity charge. Storage still billed. Exact wording on charges while paused not confirmed | included above | https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html | 2026-12-13 |
| RDS Data API | Included with Aurora | $0.35 per 1M requests (32 KB metering increments); 1M req/mo free for the first 12 months | <100k requests: **about $0.03** | https://aws.amazon.com/rds/aurora/pricing/ | 2026-12-13 |
| AWS Secrets Manager | 1 secret | $0.40/secret/mo + $0.05 per 10k API calls (Tokyo price not itemized on the page; assumed the same) | **$0.40** | https://aws.amazon.com/secrets-manager/pricing/ | 2026-12-13 |
| Amplify Hosting (pay-as-you-go, as the plan assumes) | Standard build instance | Build $0.01/min; storage $0.023/GB-mo; data served $0.15/GB. Legacy free tier (12 months): 1,000 build min, 5 GB storage, 15 GB served | 30 builds x 3 min = 90 min = $0.90; storage <0.1 GB about $0; serving <5 GB = up to $0.75. About **$0.50-1.50** | https://aws.amazon.com/amplify/amplifyhosting/ | 2026-12-13 |
| Amplify (new plans, relaunched Nov-Dec 2026), alternative | Basic (free): 5 vCPU-h build/compute, 100 GB transfer, 1M CDN requests, 2 backends, backend pauses after 7 days idle. Pro $20/mo, Pro Plus $45/mo | Basic $0; Pro $20; Pro Plus $45 | Not in the plan's costing. Basic would cover hosting for **$0**, with a hard stop (content pauses) at the limits. See notes | https://aws.amazon.com/amplify/pricing/ ; https://docs.aws.amazon.com/amplify/latest/userguide/pricing.md | 2026-12-13 |
| Amazon Cognito user pool | Lite feature plan, Google social federation | 10,000 MAU free per account (Lite and Essentials); Lite $0.0055/MAU after that. Note: the page says **Essentials is the default for new pools**, so set Lite explicitly | **$0** | https://aws.amazon.com/cognito/pricing/ | 2026-12-13 |
| API Gateway HTTP API | Pay per request | $1.00 per 1M requests (first 300M; the page gives no Tokyo-specific rate, and the plan's $1.29 Tokyo figure is unverified); 1M calls/mo free for 12 months | <10k req/mo: **about $0.01** | https://aws.amazon.com/api-gateway/pricing/ | 2026-12-13 |
| AWS Lambda | Node.js 22, arm64, 256 MB | $0.20 per 1M requests; always free 1M requests + 400,000 GB-s per month (arm64 Tokyo GB-s rate not itemized, not needed at this scale) | **$0** | https://aws.amazon.com/lambda/pricing/ | 2026-12-13 |
| Amazon CloudWatch | Logs (7-day retention) + 3 standard alarms | $0.10 per alarm metric/mo; logs $0.50/GB ingested (us-east-1; Tokyo not itemized, likely slightly higher); free 10 alarms + 5 GB logs per month | Within free tier, but allow **about $0.30** (Tokyo rates and Amplify access logs go here) | https://aws.amazon.com/cloudwatch/pricing/ | 2026-12-13 |
| AWS Budgets | 2 budgets (cost-monitoring) | Monitoring is free; only action-enabled budgets beyond the first 2 cost $0.10/day | **$0** | https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/ | 2026-12-13 |
| Google Cloud OAuth 2.0 client / consent screen | Free, basic scopes, "In production" | $0 (the plan says this; I did not re-fetch a Google page) | **$0** (unverified) | https://console.cloud.google.com/auth/overview | not fetched |
| Kana data (animCJK / KanjiVG) | Open data, CC BY-SA 3.0 | $0, attribution required (plan says "verify"; not checked by me) | **$0** (license unverified) | https://github.com/parsimonhi/animCJK | not fetched |
| npm packages (`aws-amplify`, CDK, SDK) | OSS | $0 | **$0** | n/a | n/a |

**Total estimated monthly running cost (Tokyo, no free tier, no custom domain): about $8.5 (range $8-10).**
The Amplify range is the main spread. With the legacy 12-month free tier it is about $7.5 (Amplify, Data API and API Gateway free). Optional extras are listed below and are not in this total.

## 2. Optional / adjacent paid items (not in the $8.5 total)

| Item | Tier | Unit price | Monthly | Source | Date checked |
|---|---|---|---|---|---|
| Route 53 hosted zone (only with custom domain) | Public hosted zone | $0.50/zone/mo; $0.40 per 1M queries | $0.50 | https://aws.amazon.com/route53/pricing/ | 2026-12-13 |
| .com domain registration | Route 53 domains | The pricing page doesn't list it. About $14-15/yr per the plan and the brief (**unverified**) | about $1.25 | https://aws.amazon.com/route53/pricing/ (links to TLD list) | 2026-12-13 |
| Claude Code (the developer's build tool; the plan assumes it) | Claude Pro | $20/mo billed monthly, or $17/mo annual ($200 up front); Max $100/mo | $20 (a development cost, not hosting) | https://claude.com/pricing | 2026-12-13 |
| Amplify Pro plan (if the new plan model is wanted) | Pro | $20/mo | $20 | https://aws.amazon.com/amplify/pricing/ | 2026-12-13 |

## 3. Staffing rates (opportunity-cost reference only; the developer is solo and builds it themself)

Region assumed: **Japan (Tokyo)**, since the brief names Tokyo/us-east-1 and the users are friends in Japan. JPY to USD at about 150 JPY/USD is **unverified**; check a current FX rate. Hourly figures from annual salary assume about 1,900 h/year (my arithmetic). The plan names one developer plus Claude Code, with skills to pick up in Amplify Gen 2, CDK/IaC and PostgreSQL, so I list the full-stack role and two skill-adjacent roles.

| Role | Rate | Source URL |
|---|---|---|
| Freelance engineer (market average, any stack; closest proxy for a contract full-stack developer) | About JPY 760,000-800,000/month (April 2026: 762k; Findy survey: about 800k), about JPY 4,800-5,300/hour (about $32-35/h) | https://koubo.jp/article/73591 ; https://koubo.jp/article/61481 |
| Full-stack engineer (employee, Japan) | Median about JPY 9.5M/yr, about JPY 5,000/h (about $33/h) | https://www.roberthalf.com/jp/en/insights/salary-guide/technology |
| Cloud / infrastructure engineer (CDK, API Gateway, Cognito) | Cloud median about JPY 8.3M/yr (75th pct 12.5M); infrastructure median about JPY 10.5M/yr, about JPY 4,400-5,500/h | https://www.roberthalf.com/jp/en/insights/salary-guide/technology |
| Database / PostgreSQL specialist (no separate DBA figure found) | **Unverified.** Best estimate: same as infrastructure engineer, about JPY 10M/yr, about JPY 5,300/h | (estimate; see infrastructure source above) |
| TypeScript freelance range (cross-check, editorial estimate) | JPY 700,000-1,300,000/month for 3+ years of experience | https://atsoho.com/blog/freelance-engineer-rate-2026 |

## 4. Notes

**Usage assumptions**
- Fewer than 50 users, about 3 h/day Aurora awake (about 45 ACU-h/month, from the plan), about 30 Amplify builds of 3 min each, <10k API requests/month, <1 GB DB, <5 GB served.
- The developer already uses a Claude subscription for coding. I list it separately and did not add it to hosting costs.

**Free tier / credits (checked on https://aws.amazon.com/free/)**
- Accounts created since 2025-07-15 get the **credit-based model**: $100 on sign-up plus up to $100 more from exploring services, so up to **$200 total**. The Free plan lasts up to 6 months or until credits run out, then the account closes unless upgraded to Paid. Credits must be used within 12 months (API Gateway and Secrets Manager pages say the same).
- The **Free plan only allows select services**, so Aurora and Amplify may need the **Paid plan** to work. Whether Aurora is allowed on the Free plan is **unverified**. Credits still apply on the Paid plan.
- The **legacy 12-month free tier** (1,000 Amplify build min, 15 GB served, 1M API Gateway calls, 1M Data API requests) applies only to accounts created before 2025-07-15. The brief doesn't say which kind the account is. **Aurora Serverless v2 and Secrets Manager were never in the legacy free tier**, so about $7 of the bill is billable either way, except that credits cover it for the first months on a new account. The plan's "$100-200 credits cover about 6 months" is plausible: $200 / $8.5 is about 23 months, though the Free plan's 6-month limit would cap it unless the account is upgraded.
- Always-free tiers apply on both plans: Lambda (1M requests + 400,000 GB-s), Cognito Lite/Essentials (10,000 MAU), CloudWatch (10 alarms, 5 GB logs).

**Findings that affect the plan**
- **Amplify was relaunched at re:Invent (Nov-Dec 2026)** as "Gen 3" with flat plans (Basic $0, Pro $20, Pro Plus $45) that bundle hosting, a managed Postgres, auth and a data API. Existing Amplify apps and Gen 2 backends reportedly keep running as before (reported by secondary sources; I found no AWS migration detail). The plan's Gen 2 + Aurora design therefore still works, but the new Basic plan could replace Aurora, Cognito and hosting for $0 (backend pauses after 7 days idle, 1 GB per-branch DB cap, hosting stops at 1M requests/100 GB). Not evaluated here.
- The Amplify Hosting page (https://aws.amazon.com/amplify/amplifyhosting/) still lists the pay-as-you-go rates I used ($0.01/min, $0.023/GB, $0.15/GB).
- **Cognito's default for new pools is Essentials**, not Lite. Both are free under 10k MAU, so this has no cost impact at this scale.
- Data API metering is in 32 KB increments, so snapshot payloads over 32 KB count as multiple requests, which is still negligible.

**Unverified items (best estimates)**
- Tokyo Aurora storage and I/O rates: assumed about $0.12/GB-mo and about $0.20-0.25 per 1M I/O.
- Tokyo API Gateway HTTP API rate: about $1.00-1.29 per 1M requests. Negligible either way.
- Tokyo CloudWatch and Secrets Manager rates: not itemized; assumed equal to US rates.
- Aurora Tokyo $0.15/ACU-hour comes from a Nov 2024 article. The official page excerpt I could fetch didn't show Tokyo rates. Confirm in the Pricing Calculator.
- .com domain price (about $14-15/yr), JPY/USD rate, DBA rate, Google OAuth terms and kana data license: not checked on official pages.
