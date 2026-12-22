# Pricing inputs for Plan 2 ("One Box" on Graviton EC2, Tokyo)

Date checked: 2026-12-13. Region: ap-northeast-1 (Tokyo), as in the plan. All prices USD, Linux, on-demand, 730 h/month.
AWS regional rates come from the official AWS Price List API (`https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<Service>/current/ap-northeast-1/index.json`), because the public pricing pages render regional tables with JavaScript. They are the same data as the official pricing pages.

## Running-cost items

| Item | Tier / plan | Unit price | Est. monthly cost at brief's scale (<50 users, ~1 instance) | Source | Checked |
|---|---|---|---|---|---|
| EC2 | t4g.micro, Linux, on-demand (recommended start) | $0.0108/h | $7.88 | https://aws.amazon.com/ec2/pricing/on-demand/ (Price List: AmazonEC2, ap-northeast-1) | 2026-12-13 |
| EC2 (resize option) | t4g.small | $0.0216/h | $15.77 (adds +$7.88 over micro) | same | 2026-12-13 |
| Public IPv4 (Elastic IP, in use) | 1 address | $0.005/h (in-use and idle the same) | $3.65 | https://aws.amazon.com/vpc/pricing/ | 2026-12-13 |
| EBS gp3 | 20 GB root, baseline 3000 IOPS / 125 MB/s included | $0.096/GB-mo | $1.92 | Price List: AmazonEC2 (volumeApiName gp3, Tokyo) / https://aws.amazon.com/ebs/pricing/ | 2026-12-13 |
| EBS snapshots (DLM, daily, keep 7) | ~4 GB incremental stored | $0.05/GB-mo | $0.20 | Price List: AmazonEC2 (APN1-EBS:SnapshotUsage) | 2026-12-13 |
| S3 Standard | ~2 GB (artifacts + backups) + few hundred PUTs | $0.025/GB-mo first 50 TB; PUT $0.0000047/req | ~$0.06 | https://aws.amazon.com/s3/pricing/ (Price List: AmazonS3) | 2026-12-13 |
| S3 Standard-IA (backup lifecycle) | <2 GB, after 30 d | $0.0138/GB-mo (128 KB min object) | <$0.03 (included in line above) | same | 2026-12-13 |
| Route 53 hosted zone | 1 zone | $0.50/zone/mo | $0.50 | https://aws.amazon.com/route53/pricing/ | 2026-12-13 |
| Route 53 queries | Standard, a few thousand/mo | $0.40/million | ~$0.01 | same | 2026-12-13 |
| Route 53 health check (optional, not counted) | Basic, non-AWS/HTTPS endpoint | $0.50 (AWS endpoint) / $0.75 (non-AWS) per mo | $0 (omitted) | same | 2026-12-13 |
| Domain registration (.com) | 1 domain via Route 53 | ~$15-16/yr (AWS table; 2026-07 TLD revision reported .com at $16, one site still shows $15) | $1.25-1.33 (use $1.33) | https://dev.classmethod.jp/en/articles/route53-tld-pricing-change-2026/ , https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/com.html (exact current line unverified, see notes) | 2026-12-13 |
| CloudWatch custom metrics (agent) | ~4 metrics | $0.30/metric-mo (first 10 free, always-free tier) | $0 within free tier; $1.20 if free tier were not applied | Price List: AmazonCloudWatch, https://aws.amazon.com/cloudwatch/pricing/ | 2026-12-13 |
| CloudWatch Logs | <0.5 GB/mo ingest, 14-day retention | ingest $0.76/GB (Tokyo); storage $0.033/GB-mo; 5 GB/mo free | $0 within free tier; ~$0.38 without | same | 2026-12-13 |
| CloudWatch alarms | 3-5 standard alarms | $0.10/alarm-mo; first 10 free | $0 within free tier; ~$0.50 without | same | 2026-12-13 |
| SNS email | alarm emails | free up to 1,000 emails/mo | $0 | https://aws.amazon.com/sns/pricing/ (unverified this session, from plan + memory) | 2026-12-13 |
| Systems Manager (Session Manager, Run Command), Parameter Store standard, AWS Budgets (first 2 free) | as used | $0 | $0 | https://aws.amazon.com/systems-manager/pricing/ , https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/ (unverified this session) | 2026-12-13 |
| GitHub Actions | Free plan; public repo = free on standard runners; private repo = $12 included compute (~2,000 Linux min) | $0.006/min beyond | $0 | https://docs.github.com/en/billing/managing-billing-for-your-products/about-billing-for-github-actions | 2026-12-13 |
| Google Identity Services / OAuth client | External consent screen, openid/email/profile scopes | free | $0 | https://developers.google.com/identity/gsi/web (unverified this session) | 2026-12-13 |
| Let's Encrypt (via Caddy) | free ACME certs | free | $0 | https://letsencrypt.org/ (unverified this session) | 2026-12-13 |
| Terraform CLI, Ubuntu, PostgreSQL, Node, Fastify, Caddy, npm libs | open source | $0 | $0 | n/a | 2026-12-13 |
| Kana stroke data (animCJK / KanjiVG) | license attribution only | $0 | $0 | https://github.com/parsimonhi/animCJK (license unverified) | 2026-12-13 |
| Data transfer out | <5 GB/mo | first 100 GB/mo free, aggregated | $0 | https://aws.amazon.com/ec2/pricing/on-demand/ (data transfer section) , plan assumption (unverified this session) | 2026-12-13 |

### Monthly totals (steady state, after any credits)
- **t4g.micro, CloudWatch always-free allowance applied: about $15.6/month** (7.88 + 3.65 + 1.92 + 0.20 + 0.06 + 0.51 + 1.33).
- **t4g.micro, conservative (no CloudWatch free allowance, ~$2.1 extra): about $17.7/month.**
- **t4g.small: about $23.5/month** (CloudWatch free) to $25.6 (conservative).
- Not included: a possible Route 53 health check ($0.50-0.75), a future Savings Plan (about -25-35% on EC2 only).

## Free tier / credits

- **New credit-based Free Plan** (accounts created on or after 2025-07-15): $100 credits at sign-up plus up to $100 more for exploring services (max $200). The account closes after 6 months or when credits run out, whichever comes first, unless upgraded to a Paid plan (https://aws.amazon.com/free/). EC2 docs list t4g.micro and t4g.small among free-tier-eligible types for accounts created on or after 2025-07-15 (https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html; Tokyo availability reported in https://dev.classmethod.jp/en/articles/try-new-aws-free-tier-2025/). At ~$16-18/month, $100-200 of credits covers the first ~6 months, so the effective bill is about $0 during that window (the account must be upgraded before month 6 to keep running; some services are restricted on Free Plan accounts, unverified for Route 53 domain registration).
- **Legacy 12-month free tier** (accounts created before 2025-07-15): the aws.amazon.com/free page no longer mentions it. If the developer's account is that old and within 12 months, 750 h/mo of public IPv4 applies (about $3.65 saved) and EBS 30 GB / S3 5 GB; t4g.micro is not in the legacy 750 h EC2 allowance (t2/t3.micro only). I could not verify the legacy terms this session (unverified).
- **Always-free**: CloudWatch (10 metrics, 5 GB logs, 10 alarms), SNS 1,000 emails, Parameter Store standard, Budgets (2 free).
- Applicability to this brief: the developer does not know account age. The brief says "may be within 12-month or new credit plan". Treat steady-state cost (~$15.6-17.7) as the baseline and credits as a bonus for months 1-6.

## Staffing rates (opportunity-cost reference only; the developer is solo and unpaid)

Assumed region: Japan (Tokyo), freelance/contract monthly rates (単価), converted at an assumed 160 billable h/month and about 150 JPY/USD (exchange rate assumed, not looked up). Plan roles have no hired staff, so these are "if you had to buy the time" reference only.

| Role (from "Team & skills needed") | Rate | Source |
|---|---|---|
| Linux / EC2 / cloud infrastructure admin (AWS, systemd, SSM) | JPY 750,000-1,100,000/mo (3-8 yrs; cloud infra design 750k-1.1M), about JPY 4,700-6,900/h, about $31-46/h | https://atsoho.com/blog/devops-engineer-freelance |
| Terraform / IaC engineer | JPY 750,000-1,050,000/mo, about $31-44/h | https://atsoho.com/blog/devops-engineer-freelance |
| CI/CD (GitHub Actions) | JPY 700,000-1,000,000/mo, about $29-42/h | https://atsoho.com/blog/devops-engineer-freelance |
| Infrastructure engineer, all-freelance average | JPY 764,000/mo average (Feb 2024 - Feb 2026 postings), about $32/h | https://atmarkit.itmedia.co.jp/ait/articles/2603/27/news059.html |
| Freelance engineer, all roles average (Mar 2026) | JPY 780,000/mo, about $33/h | https://www.tv-tokyo.co.jp/plus/external-pr/entry/72623.html |
| Node/Fastify backend developer (TypeScript/JS) | JPY 700,000-1,300,000/mo, about $29-54/h (low-reliability personal-blog estimate) | https://atsoho.com/blog/freelance-engineer-rate-2026 |
| Full-stack contractor (Tokyo, temp posting) | JPY 3,001-3,667/h, about $20-24/h | https://www.michaelpage.co.jp/en/job-detail/fullstack-engineerdevops-experience%E3%80%90english-only-ok%E3%80%91/ref/jn-062026-7042244 |
| PostgreSQL DBA / database engineer | unverified; no Japanese source found. Best estimate JPY 750,000-1,000,000/mo (about $31-42/h), in line with infrastructure engineers | n/a (estimate) |
| OAuth/OIDC auth (security-minded backend) | unverified; best estimate same as backend, JPY 800,000-1,200,000/mo | n/a (estimate) |
| Caddy / TLS / DNS basics | unverified; falls under infra, JPY 700,000-900,000/mo | n/a (estimate) |
| Upwork Japan-based DevOps (hourly marketplace) | $50-80/h self-set | https://www.upwork.com/hire/devops-engineers/jp/ |
| Salary reference: DevOps engineer, permanent, Japan | JPY 9.0-12.5M/yr, median about JPY 10.5M | https://www.roberthalf.com/jp/en/job-details/devops-engineer/japan |

Opportunity-cost illustration only: the plan's ~90-110 h build at about $35-45/h would be about $3,000-5,000 of equivalent labor. Ongoing ops of 1-2 h/month would be about $35-90/month at those rates. No analysis done beyond that.

## Notes and assumptions

- Usage: <50 users, a few sessions/day, traffic far below 5 GB/month, DB under 1 GB, 20 GB root volume, ~4 GB snapshot delta, ~2 GB S3, 14-day log retention, one instance running 730 h/month, one EIP, no NAT gateway, no ALB, no CloudFront, no RDS.
- Plan figures I confirmed match the Price List: t4g.micro $0.0108/h, t4g.small $0.0216/h, gp3 $0.096, snapshots $0.05, IPv4 $0.005/h, CloudWatch logs ingestion $0.76/GB in Tokyo.
- Plan discrepancy: the plan counts about $1.50 for CloudWatch, but the always-free tier (10 metrics, 5 GB logs, 10 alarms) should make it $0 at this scale. The plan's total of $15-17 is therefore slightly pessimistic or right on the conservative case.
- Plan discrepancy: Route 53 .com is about $15-16/yr (the plan says $15; the 2026-07 revision may be $16).
- Not verified (marked "unverified"): SNS, SSM, Budgets, Google Identity Services, Let's Encrypt, animCJK license (Arphic PL / LGPL, as stated by the plan), and data-transfer free allowance (100 GB/mo, as stated by the plan). All are zero-cost in my knowledge and in the plan; the animCJK license needs checking for attribution/copyleft, not for cost.
- Not verified: exact .com price from AWS's official TLD PDF (sources disagree on $15 vs $16); legacy 12-month free tier terms; whether Route 53 domain registration is covered by Free Plan credits.
- Rate ranges for Japan come from third-party aggregator articles (atsoho, ITmedia, Robert Half, Michael Page), not official price lists. The exchange rate (JPY 150 per USD) is assumed.
