# Pricing inputs for Plan 5 ("Python-first learning hybrid": S3 + CloudFront static, one Graviton EC2 box with Postgres and FastAPI)

Date checked: 2026-12-13. All prices are USD, Linux, on-demand, 730 h/month. Scale: under 50 users, a few sessions per day, DB under 1 GB, 20 GB root volume, about 2 GB of incremental EBS snapshots, under 1M CloudFront requests and under 100 GB transfer per month.

How I checked. EC2, EBS, snapshot and public IPv4 rates for ap-northeast-1 and eu-central-1 come straight from the official AWS Price List API files (`https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/<region>/index.json`, downloaded and parsed today). The regional tables on the public pricing pages are JavaScript-rendered, and the Price List API is the same data. CloudFront, Backblaze and the AWS Free plan terms were read from the official pages today. Other items reuse pricing-2.md and pricing-3.md, and I cite the original sources they used.

## Running-cost items

| Item | Tier / plan | Unit price | Est. monthly cost at brief scale | Source URL | Checked |
|---|---|---|---|---|---|
| EC2 t4g.micro, **Tokyo** | Linux on-demand, credit spec standard | $0.0108/h (verified, Price List) | $7.88 | https://aws.amazon.com/ec2/pricing/on-demand/ (Price List AmazonEC2 ap-northeast-1, `APN1-BoxUsage:t4g.micro`) | 2026-12-13 |
| EC2 t4g.micro, **Frankfurt** | same | $0.0096/h (verified, Price List) | $7.01 | same (eu-central-1, `EUC1-BoxUsage:t4g.micro`) | 2026-12-13 |
| EC2 t4g.small (resize option), Tokyo / Frankfurt | same | $0.0216/h / $0.0192/h (verified) | $15.77 / $14.02 | same | 2026-12-13 |
| EBS gp3 20 GB, Tokyo | 3,000 IOPS and 125 MB/s included | $0.096/GB-mo (verified) | $1.92 | https://aws.amazon.com/ebs/pricing/ (Price List `APN1-EBS:VolumeUsage.gp3`) | 2026-12-13 |
| EBS gp3 20 GB, Frankfurt | same | $0.0952/GB-mo (verified) | $1.90 | same (`EUC1-EBS:VolumeUsage.gp3`) | 2026-12-13 |
| EBS snapshots (DLM daily, keep 7, ~2 GB billed), Tokyo | standard tier | $0.050/GB-mo (verified) | $0.10 | https://aws.amazon.com/ebs/pricing/ (`APN1-EBS:SnapshotUsage`) | 2026-12-13 |
| EBS snapshots, Frankfurt | standard tier | $0.054/GB-mo (verified) | $0.11 | same (`EUC1-EBS:SnapshotUsage`) | 2026-12-13 |
| Public IPv4 (Elastic IP, attached), both regions | 1 address | $0.005/h, in-use and idle the same (verified on the AWS VPC pricing page via pricing-2/3; the Price List usagetype query returned no separate row in EC2 offer files, so I rely on the VPC page) | $3.65 | https://aws.amazon.com/vpc/pricing/ | 2026-12-13 |
| S3 Standard (`kanjisurasura-site` about 5 MB plus `kanjisurasura-backups` under 1 GB, 35-day expiry) | Standard | Tokyo $0.025/GB-mo; Frankfurt about $0.0245/GB-mo (unverified, estimate) | about $0.05 either region | https://aws.amazon.com/s3/pricing/ (Tokyo figure from pricing-2.md Price List query) | 2026-12-13 |
| CloudFront, **pay-as-you-go** | PriceClass_200 (Japan, Europe, US, Asia, Middle East, Africa, India edges; excludes South America and Australia/NZ) | Always-free: 1 TB out and 10M HTTP(S) requests per month. Beyond that: Europe $0.085/GB, Japan $0.114/GB, HTTPS $0.012 per 10,000 requests in both. Origin fetch from AWS origins (S3, EC2) is free | $0 (traffic far below 1 TB and 10M requests) | https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/ | 2026-12-13 |
| CloudFront, **flat-rate Free plan** (alternative) | $0 per distribution, no overage charges | 1M requests, 100 GB transfer, 5 GB S3 storage credit, 5 WAF rules. No logging, bot management or uptime SLA | $0, and it fits the scale. The pages don't say how it interacts with price classes or a custom EC2 `/api/*` origin (unverified). The Free plan may also limit custom headers or origin settings. Test before relying on it | https://aws.amazon.com/cloudfront/pricing/ | 2026-12-13 |
| ACM public certificate (us-east-1) | public cert | $0 | $0 | https://aws.amazon.com/certificate-manager/pricing/ (not re-fetched, per pricing-3.md) | 2026-12-13 |
| Route 53 hosted zone | 1 zone | $0.50/zone-mo | $0.50 | https://aws.amazon.com/route53/pricing/ | 2026-12-13 |
| Route 53 health check | Basic, on `/api/health` (AWS endpoint $0.50, non-AWS or HTTPS $0.75). Plan counts $0.50 | $0.50 (plan figure; the $0.75 variant is likelier if the check hits `api-origin.` over HTTPS, unverified) | $0.50 (up to $0.75) | https://aws.amazon.com/route53/pricing/ (from pricing-2.md) | 2026-12-13 |
| Domain (.com, Route 53) | registration | about $15-16/yr (sources disagree after the 2026-07 AWS TLD revision) | $1.33 (use $16/yr) | https://dev.classmethod.jp/en/articles/route53-tld-pricing-change-2026/ , https://tldes.com/registrars/amazon (unverified exact) | 2026-12-13 |
| CloudWatch (4-6 alarms, 2 agent custom metrics, logs under 5 GB) | always-free: 10 metrics, 10 alarms, 5 GB logs | metrics $0.30 each, alarms $0.10 each, logs ingest $0.76/GB (Tokyo) | $0 with the free allowance; about $0.60 if not applied (plan's figure) | https://aws.amazon.com/cloudwatch/pricing/ (from pricing-2.md) | 2026-12-13 |
| SSM (Session Manager, Run Command, Parameter Store standard), AWS Budgets (first 2 free), SNS email (1,000 free), Cost Anomaly Detection, IAM / Identity Center | free tiers | $0 | $0 | https://aws.amazon.com/systems-manager/pricing/ , https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/ , https://aws.amazon.com/sns/pricing/ (unverified this session, standard free allowances) | 2026-12-13 |
| Data transfer out of EC2 | under 5 GB/mo, first 100 GB/mo free; EC2 to CloudFront transfer is free | $0 | $0 | https://aws.amazon.com/ec2/pricing/on-demand/ (unverified this session) | 2026-12-13 |
| **Backblaze B2** (off-AWS backup copy; age-encrypted pg_dump, 35-day lifecycle, under 1 GB) | Pay-as-you-go | $6.95/TB-mo (about $0.00695/GB). First 10 GB always free. Egress free up to 3x stored data, then $0.01/GB. Class A/B/C calls free, Class D $0.004 per 10,000 with 2,500/day free. No minimum object size or duration | $0 (under 10 GB free) | https://www.backblaze.com/cloud-storage/pricing | 2026-12-13 |
| Backblaze EU Central (Amsterdam) region | same account type | Backblaze said at launch (2019) that EU Central and US West pricing is identical, and a 2026 third-party article says all regions are uniform. The current pricing page does not mention Amsterdam, so the current EU rate is unverified | $0 (under 10 GB) | https://www.backblaze.com/blog/announcing-our-first-european-data-center/ , https://www.backblaze.com/docs/cloud-storage-data-regions | 2026-12-13 |
| Cloudflare R2 (alternative to B2, not in the cost) | free 10 GB | $0 under 10 GB (from the plan, unverified) | $0 | https://developers.cloudflare.com/r2/pricing/ | not checked |
| GitHub Actions | Free plan, public repo unlimited minutes, private 2,000 min/mo | $0.006/min beyond | $0 | https://docs.github.com/en/billing/managing-billing-for-your-products/about-billing-for-github-actions | 2026-12-13 |
| Google Identity Services / OAuth client (`openid email`) | External consent screen | free | $0 | https://developers.google.com/identity/gsi/web (unverified, standard) | 2026-12-13 |
| Let's Encrypt, Caddy, PostgreSQL 17, FastAPI, uvicorn, psycopg, Alembic, uv, pytest, age, rclone, Ubuntu 24.04 | open source | $0 | $0 | n/a | 2026-12-13 |
| animCJK / KanjiVG kana data | licence only (animCJK kana licence unverified, assumed Arphic PL or LGPL-style. KanjiVG is CC BY-SA 3.0, attribution required) | $0 | $0 | https://github.com/parsimonhi/animCJK , https://kanjivg.tagaini.net/ | 2026-12-13 |

### Monthly totals (steady state, no credits, 20 GB gp3, t4g.micro, domain included)

| Line | Tokyo (ap-northeast-1) | Frankfurt (eu-central-1) |
|---|---|---|
| EC2 t4g.micro | 7.88 | 7.01 |
| EBS gp3 20 GB | 1.92 | 1.90 |
| EBS snapshots | 0.10 | 0.11 |
| Public IPv4 | 3.65 | 3.65 |
| S3 | 0.05 | 0.05 |
| Route 53 zone + health check | 1.00 | 1.00 |
| Domain (.com at $16/yr) | 1.33 | 1.33 |
| CloudFront, ACM, SSM, Budgets, B2, CI, Google | 0.00 | 0.00 |
| **Total, CloudWatch free allowance applied** | **about $15.93** | **about $15.05** |
| Total, conservative (+$0.60 CloudWatch) | about $16.53 | about $15.65 |
| Same, with t4g.small | about $24 | about $22.3 |

Frankfurt saves about $0.9/month, almost all from the cheaper instance. The plan's "about $16 (t4g.micro) or about $24 (t4g.small)" for Tokyo is confirmed. Not included: a future Savings Plan (about 25-35% off EC2 only), and a Route 53 health check at $0.75 instead of $0.50 (+$0.25).

## Free tier and credits

- **AWS Free plan** (https://aws.amazon.com/free/, read 2026-12-13): up to $200 in credits ($100 at sign-up plus up to $100 for exploring services), used over 6 months. The account **closes after 6 months or when credits run out, whichever comes first**, unless converted to the **Paid plan**. Access is limited to select services. Free-plan accounts can't scale beyond the credits and aren't eligible for promotional credits. Paid-plan customers can get up to $200 in new credits. 30+ services are always free within monthly limits on both plans. EC2 is listed as available on both plans, but the page doesn't mention t4g instance types. pricing-2.md cites the EC2 docs (https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html) listing t4g.micro and t4g.small as free-tier eligible for accounts created on or after 2025-07-15. I didn't re-verify that.
- **Applies to this plan only if the account was created on or after 2025-07-15.** At about $16/month, $100-200 of credits cover roughly the first 6 months, so the out-of-pocket cost is about $0 in that window. The plan's own calendar item (upgrade to Paid before inviting friends) is consistent with these terms. Domain registration is unlikely to be credit-covered (unverified).
- **Legacy 12-month free tier** (accounts created before 2025-07-15): the current /free page no longer mentions it. From memory, it gives 750 h/month of t2/t3.micro (not t4g) and 750 h/month of public IPv4, which would save $3.65. Unverified.
- **CloudFront:** the pay-as-you-go always-free allowance (1 TB, 10M requests) applies to every account and the plan's traffic is far below it. The flat-rate Free plan ($0, 1M requests, 100 GB) also fits, but its interaction with price classes and a custom API origin is unverified.
- **Backblaze:** first 10 GB free, forever. The backup is far below that.

## Staffing rates (opportunity-cost reference only; the developer is solo and builds it themself)

Assumed region: **Japan (Tokyo)**, freelance monthly rates at about 160 billable h/month and an assumed JPY 150 per USD (the exchange rate was not looked up). Reused from pricing-2.md and pricing-3.md with their original sources. I did not re-fetch them.

| Role (from "Team & skills needed") | Rate | Source URL |
|---|---|---|
| Python / FastAPI backend developer | No Python-specific figure found. Use the Japan freelance engineer average of JPY 780,000/mo (about JPY 4,900/h, about $33/h), median JPY 670,000/mo. Findy survey average about JPY 5,300/h. Lemon.io Japan mid-level $44/h, senior $54/h | https://www.tv-tokyo.co.jp/plus/external-pr/entry/72623.html , https://atmarkit.itmedia.co.jp/ait/articles/2604/13/news037.html , https://lemon.io/rate-calculator/japan/ |
| Vanilla JS / frontend (SPA, sync client) | Same band as above: about JPY 4,900-5,300/h, $33-54/h | same as above |
| Linux admin / EC2 / cloud infrastructure (systemd, apt, SSM, CloudFront, S3, Route 53) | JPY 750,000-1,100,000/mo, about JPY 4,700-6,900/h, about $31-46/h. Infrastructure engineer freelance average JPY 764,000/mo | https://atsoho.com/blog/devops-engineer-freelance , https://atmarkit.itmedia.co.jp/ait/articles/2603/27/news059.html |
| CI/CD (GitHub Actions, OIDC, SSM deploys) | JPY 700,000-1,000,000/mo, about $29-42/h | https://atsoho.com/blog/devops-engineer-freelance |
| Terraform / CDK (later, optional) | JPY 750,000-1,050,000/mo, about $31-44/h | https://atsoho.com/blog/devops-engineer-freelance |
| PostgreSQL DBA (install, roles, pg_dump/restore) | **Unverified.** No dedicated source. Best estimate JPY 750,000-1,000,000/mo (about $31-42/h) | n/a (estimate, in line with infrastructure engineers) |
| OAuth/OIDC and cookie security | **Unverified.** Best estimate JPY 800,000-1,200,000/mo (about $33-50/h) | n/a (estimate) |
| GDPR basics / privacy notice review | **Unverified.** No Japan figure found. Best estimate for a privacy lawyer is JPY 20,000-40,000/h (about $130-270/h). The plan only budgets about 2 h of reading by the developer | n/a (estimate) |
| Japanese reviewer for the kana word list | **Unverified.** Casual or friend rate, JPY 2,000-3,000/h | n/a (estimate) |
| Upwork Japan-based DevOps (marketplace) | $50-80/h | https://www.upwork.com/hire/devops-engineers/jp/ |
| Permanent DevOps salary, Japan (reference) | JPY 9.0-12.5M/yr, median about JPY 10.5M | https://www.roberthalf.com/jp/en/job-details/devops-engineer/japan |

Rate figures are from third-party aggregators, not official price lists. Not analysed further, as requested.

## Notes

- **Usage assumptions:** one t4g.micro running 730 h/month, one attached Elastic IP, no NAT gateway, ALB or RDS. A 20 GB gp3 volume. About 2 GB of billed snapshot delta (the plan's own figure). Under 1 GB of S3. CloudWatch under its always-free allowance. A .com domain at about $16/yr.
- **Region comparison:** Frankfurt is cheaper for EC2 (-11%) and EBS (-1%), but dearer for snapshots (+8%). Public IPv4 is identical. The S3 Frankfurt rate is an estimate.
- **Plan discrepancies:**
  - The plan's EBS ($1.9), EC2 ($7.9) and IPv4 ($3.65) figures match the Price List.
  - The plan counts $0.60 for CloudWatch, which is probably $0 under the always-free allowance.
  - The plan's CloudFront line says $0 and is correct: the CloudFront-to-EC2 origin fetch is free for AWS origins, and the always-free 1 TB and 10M requests cover the traffic.
  - The domain may be $16/yr, not $15.
- **Unverified (best estimates given above):**
  - public IPv4 re-check on the Price List (taken from the AWS VPC pricing page via pricing-2/3).
  - Frankfurt S3 rate.
  - Route 53 health check price ($0.50 vs $0.75).
  - exact .com price.
  - Backblaze EU Central (Amsterdam) current pricing and availability.
  - t4g free-plan eligibility.
  - the legacy free-tier terms.
  - CloudFront Free plan behaviour with a price class and custom origin.
  - SNS, SSM, Budgets, Google Identity Services and animCJK licence terms.
  - all staffing rows marked unverified.
- Prices were all read on 2026-12-13. Confirm in the AWS Pricing Calculator before committing.
