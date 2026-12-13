# Pricing inputs for Plan 3 (offline PWA + single EC2/Postgres sync box)

Date checked: 2026-12-13. Scale assumed: under 50 users, a few sessions per day, about 730k event rows per year (about 200 MB), SPA about 2 MB plus under 1 GB of backups.

Verification note: AWS pricing pages are JavaScript-rendered, so the fetch tool often could not read the regional rate tables. Where the official page was readable I mark the figure "verified". Otherwise I used third-party price trackers that quote the AWS price list and mark it "unverified (3rd party)".

## Paid items

| Item | Tier / plan | Unit price | Est. monthly cost at brief scale | Source URL | Date checked |
|---|---|---|---|---|---|
| EC2 t4g.micro, us-east-1 | On-Demand Linux, 730 h | $0.0084/h (3rd-party trackers; AWS page headline "starts at $0.0084/h"; unverified for region) | $6.13 | https://aws.amazon.com/ec2/instance-types/t4g/ , https://calculator.holori.com/aws/ec2/t4g.micro/us-east-1 | 2026-12-13 |
| EC2 t4g.micro, Tokyo | On-Demand Linux, 730 h | about $0.0108/h (unverified, 3rd party) | $7.88 | https://ec2db.pages.dev/instances/t4g.micro | 2026-12-13 |
| Public IPv4 (1 address) | In-use or idle, both regions | $0.005/h (verified) | $3.65 | https://aws.amazon.com/vpc/pricing/ | 2026-12-13 |
| EBS gp3 10 GB, us-east-1 | gp3 (3,000 IOPS and 125 MB/s included) | $0.08/GB-month (AWS example rate; region not named, likely us-east-1) | $0.80 | https://aws.amazon.com/ebs/pricing/ | 2026-12-13 |
| EBS gp3 10 GB, Tokyo | gp3 | $0.096/GB-month (3rd-party quote of AWS Japan page) | $0.96 | https://aws.amazon.com/jp/ebs/pricing/ | 2026-12-13 |
| EBS snapshots (about 4 weekly, incremental, 10 GB volume) | Standard tier | $0.05/GB-month (AWS example rate, region unnamed) us-east-1; about $0.057 Tokyo (unverified) | $0.25 (us-east-1), about $0.30 (Tokyo). Unverified, assumes about 5 GB stored | https://aws.amazon.com/ebs/pricing/ | 2026-12-13 |
| S3 Standard (site plus under 1 GB backups) | Standard | about $0.023/GB-month us-east-1, about $0.025 Tokyo (unverified, not readable on page); GET $0.0004 per 1k (verified, us-east-1) | $0.05 (us-east-1), about $0.06 (Tokyo) | https://aws.amazon.com/s3/pricing/ | 2026-12-13 |
| CloudFront | Pay-as-you-go always-free tier (1 TB out and 10M requests per month, unverified on page this time) or flat-rate Free plan ($0, 1M requests, 100 GB, 5 GB S3 credit, no logging; verified) | $0 | $0 (traffic is well under 1M requests per month) | https://aws.amazon.com/cloudfront/pricing/ | 2026-12-13 |
| ACM public certificate | Public cert | free (known, not re-fetched) | $0 | https://aws.amazon.com/certificate-manager/pricing/ | not re-checked |
| Route 53 hosted zone | Standard | $0.50/zone-month (verified); queries $0.40 per million (verified), negligible | $0.50 | https://aws.amazon.com/route53/pricing/ | 2026-12-13 |
| Domain (.com via Route 53) | Registration | about $15/yr (tldes.com tracker updated 2026-07-20; AWS raised .com by $1-2 on 2026-07-01; older sources say $12). Unverified | $1.25 | https://tldes.com/registrars/amazon , https://dev.classmethod.jp/en/articles/route53-tld-pricing-change-2026/ | 2026-12-13 |
| CloudWatch basic metrics + 1 alarm, SNS email, AWS Budgets (2 free), SSM Session Manager | Free tiers | $0 (not re-fetched; standard always-free allowances) | $0 | https://aws.amazon.com/cloudwatch/pricing/ | not re-checked |
| GitHub Actions | Free plan | $0 within free minutes (not re-fetched) | $0 | https://github.com/pricing | not re-checked |
| Google Identity Services / OAuth client | Free | $0 | $0 | https://developers.google.com/identity/gsi/web | not re-checked |
| Caddy, Let's Encrypt, PostgreSQL, Fastify and other libraries, animCJK / KanjiVG | Open source | $0 | $0 (KanjiVG is CC BY-SA 3.0, attribution required. animCJK kana license unverified.) | n/a | n/a |
| Cheaper variant: t4g.nano | On-Demand Linux | about $0.0042/h us-east-1 (unverified, plan quotes $3.07/mo) | $3.07 | https://aws.amazon.com/ec2/instance-types/t4g/ | 2026-12-13 |

### Monthly running cost totals (without free tier or credits)

| Line | us-east-1 | Tokyo (ap-northeast-1) |
|---|---|---|
| EC2 t4g.micro | 6.13 | 7.88 |
| Public IPv4 | 3.65 | 3.65 |
| EBS gp3 10 GB | 0.80 | 0.96 |
| EBS snapshots | 0.25 | 0.30 |
| S3 | 0.05 | 0.06 |
| CloudFront / ACM / monitoring / CI / auth | 0.00 | 0.00 |
| Route 53 zone | 0.50 | 0.50 |
| Domain (about $15/yr) | 1.25 | 1.25 |
| **Total** | **about $12.63** | **about $14.60** |

Tokyo comes out slightly below the plan's quoted $15.30 because the plan rounds up. One-time cost: none. Optional: a 1-year Savings Plan would cut compute by about 30% (not verified).

## Free tier and credits

- Source: https://aws.amazon.com/free/ (verified 2026-12-13). New accounts get a **Free plan**: $100 in credits immediately, plus up to $100 more by exploring key services. The account closes 6 months after opening, or when credits run out, whichever comes first, unless the user upgrades to the **Paid plan**. The Paid plan is pay-as-you-go, and new Paid-plan customers can get up to $200 in credits. The Free plan limits access to select services, and workloads cannot scale beyond the credits. The page lists EC2, S3, RDS and others as available, but it gives no instance-type list. Whether t4g.micro and public IPv4 are covered is unverified.
- Applies only if the account was created in or after mid-2025. Accounts opened before that stay on the legacy 12-month free tier (750 h of t2/t3.micro and 750 h of public IPv4 per month, unverified here). The brief says it is unknown which applies.
- Practical effect on this plan: with the credit plan, the first months cost about $0 out of pocket, but the account must be upgraded to Paid within 6 months to keep the box running. After that, the full $12.63 (us-east-1) or $14.60 (Tokyo) applies. The domain is bought separately and is unlikely to be credit-covered (unverified).
- Always-free services (about 30, per the AWS page) cover CloudWatch basics, SNS and similar. The page does not name them, so the CloudFront 1 TB figure is unverified from this fetch. The flat-rate CloudFront Free plan ($0) is verified.

## Staffing rates (opportunity-cost reference only)

The developer is solo and builds this themself, so there are no staffing costs. Region assumed: **Japan (Tokyo)**, since the app is Japanese-language, with a US reference for comparison. Rates are market rates, not budget items.

| Role (from "Team & skills needed") | Rate | Source URL |
|---|---|---|
| Full-stack / frontend developer (PWA, service worker, vanilla JS), Japan freelance | about 5,300 yen/h average (Findy Freelance survey; 5,138 yen rising to 5,319 yen). Monthly average project price 780,000 yen (en-japan, March 2026), median 670,000 yen. At about 160 h/month that is about 4,900 yen/h. Lemon.io: mid-level $44/h and senior $54/h in Japan | https://atmarkit.itmedia.co.jp/ait/articles/2604/13/news037.html , https://www.tv-tokyo.co.jp/plus/external-pr/entry/72623.html , https://prtimes.jp/main/html/rd/p/000000316.000031819.html , https://lemon.io/rate-calculator/japan/ |
| Backend developer (Node/Fastify, Google ID-token auth, event-sync design), Japan | Same band as above. Roughly 5,000-6,500 yen/h (the source notes Go and TypeScript skills earn higher rates). Estimate, unverified | same sources as above |
| AWS / DevOps engineer (EC2, CloudFront, IAM, SSM, CI/CD), Japan | Not found separately. Estimate 6,000-8,000 yen/h (about $40-55/h). Unverified | n/a (estimate anchored to the Lemon.io senior band) |
| PostgreSQL administrator (installation, roles, backup/restore), Japan | Not found separately. Estimate 6,000-8,000 yen/h. Unverified | n/a |
| Japanese-speaking reviewer for the kana word list (about 1 h) | Not found. Estimate 2,000-3,000 yen/h as a casual or friend rate. Unverified | n/a |
| US reference: full-stack freelance developer | $85-135/h mid-level ($67-104 junior, $110-171 senior) | https://www.secondtalent.com/cost-to-hire/full-stack-developer/ , https://www.secondtalent.com/cost-to-hire/united-states/ |

Order-of-magnitude opportunity cost: 75-95 hours at about 5,300 yen/h is about 400,000-500,000 yen (roughly $2.5-3.2k at about 155 yen/USD, an unverified exchange rate). Priced as a mid-level US contractor, 75-95 hours at $85-135/h is about $6.4k-12.8k.

## Notes

- **Usage assumptions:** one t4g.micro running 24/7 (730 h). One public IPv4. A 10 GB gp3 volume. Roughly 5 GB of incremental snapshot data. Under 1M CloudFront requests and under 100 GB of transfer per month. Negligible request charges everywhere. A .com domain at about $15/yr.
- **No LLM APIs, app-store fees, payment fees or paid SaaS** are used in Plan 3. There is no Cognito, RDS, Lambda or Amplify cost. The only paid items are the AWS lines and the domain.
- **Unverified items and best estimates:**
  - The Tokyo t4g.micro rate ($0.0108/h) comes from third-party trackers.
  - The us-east-1 t4g.micro rate ($0.0084/h) is corroborated by the AWS page headline, but the region table was not readable.
  - The EBS gp3 us-east-1 price ($0.08), the snapshot prices ($0.05 and about $0.057) and the S3 storage prices ($0.023 and about $0.025) could not be read from the regional tables.
  - The .com price ($12-15/yr, changed 2026-07-01).
  - The t4g.nano price.
  - The free-plan eligibility of specific instance types.
  - All staffing rates except the general Japan developer band and the US full-stack band.
  - The plan's exact USD figures should be confirmed in the AWS Pricing Calculator before commitment.
- **Plan cross-check:** the plan's $12.60 total for us-east-1 matches the above ($12.63). Its Tokyo total of $15.30 is about $0.70 higher than the $14.60 computed here, and the plan's "+$2.50" Tokyo delta compares with about +$2.0 here.
