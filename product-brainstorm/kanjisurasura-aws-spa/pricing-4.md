# Pricing inputs for Plan 4 (Lightsail + Docker Compose), checked 2026-12-13

Region: ap-northeast-1 (Tokyo), as in the plan. Scale: under 50 users, a few sessions per day, DB well under 50 MB.

## Paid items and prices

| Item | Tier / plan | Unit price | Est. monthly cost at brief's scale | Source | Checked |
|---|---|---|---|---|---|
| Lightsail Linux instance (IPv4) | General purpose $12 bundle: 2 GB RAM, 2 vCPU (burstable), 60 GB SSD, 3 TB transfer, public IPv4 included | $12/mo (billed hourly, capped at monthly) | $12.00 | https://aws.amazon.com/lightsail/pricing/ | 2026-12-13 |
| Lightsail instance, cheaper alternative (not in plan) | IPv6-only $10 bundle (same specs) | $10/mo; no static IPv4 can be attached | $10.00 (not recommended: IPv4-only clients and GitHub/SSH/Google access over IPv6 only) | https://aws.amazon.com/lightsail/pricing/ | 2026-12-13 |
| Lightsail static IPv4 | Attached to the instance | $0 while attached; $0.005/h if unattached over 1 h | $0.00 | https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-frequently-asked-questions-faq-billing-and-account-management.html | 2026-12-13 |
| Lightsail snapshots (auto daily, 7 kept) | Incremental | $0.05/GB-mo | about $1.50 (assume ~20 GB first snapshot plus ~1 GB/day changes, ~27 GB billed, about $1.35) | same FAQ page, and pricing page | 2026-12-13 |
| Lightsail Object Storage (pg_dump backups) | $1 bucket plan: 5 GB storage, 25 GB transfer | $1/mo | $1.00 (dumps are a few MB each) | https://aws.amazon.com/lightsail/pricing/ | 2026-12-13 |
| Lightsail DNS zone | Included | Free, up to 6 zones, 3M queries/mo, then $0.40 per 1M | $0.00 | FAQ page above | 2026-12-13 |
| Lightsail TLS certificates | Not used (Caddy + Let's Encrypt) | free | $0.00 | FAQ page above | 2026-12-13 |
| Domain (optional) | Route 53 registration, .com | about $15/yr (unverified; the price PDF could not be parsed) | about $1.25 | https://d32ze2gidvkk54.cloudfront.net/Amazon_Route_53_Domain_Registration_Pricing_20140731.pdf | 2026-12-13 |
| Route 53 hosted zone (only if not using Lightsail DNS) | Public hosted zone | $0.50/zone/mo; $0.40 per 1M queries | $0.00 (plan uses Lightsail DNS); $0.50 if Route 53 | https://aws.amazon.com/route53/pricing/ | 2026-12-13 |
| Google Identity Services / OAuth client | Free; basic openid/email scopes | $0 | $0.00 | not re-verified on a Google page; unverified, but long-standing free | 2026-12-13 |
| GitHub Actions | Public repo: free standard runners. Private repo on GitHub Free: $12/mo of included compute (about 2,000 Linux min, estimated) | $0.006/min Linux beyond that | $0.00 (a ~2 min deploy per push is far below the cap) | https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions | 2026-12-13 |
| GitHub Container Registry | Free tier assumed (plan says public images or within 500 MB private) | $0 | $0.00 | not re-verified (unverified) | 2026-12-13 |
| Let's Encrypt, Caddy, Postgres, Node, npm packages, Docker | Open source / free | $0 | $0.00 | n/a | n/a |
| KanjiVG kana SVGs | CC BY-SA 3.0 | $0 (attribution plus share-alike) | $0.00 | n/a | n/a |
| Compared, not chosen: Lightsail managed DB (PostgreSQL) | Standard, 1 GB RAM, 1 core, 40 GB, 100 GB transfer (no encryption at rest on this size) | $15/mo (HA is $30) | +$15 if switched (the $12 instance could drop to the $7 bundle, 1 GB) | https://aws.amazon.com/lightsail/pricing/ | 2026-12-13 |
| Compared, not chosen: Lightsail container service | Nano $7 / Micro $10 | per month, 500 GB transfer included | n/a | https://aws.amazon.com/lightsail/pricing/ | 2026-12-13 |
| Compared, not chosen: Lightsail CDN distribution | 50 GB plan | $2.50/mo | n/a | https://aws.amazon.com/lightsail/pricing/ | 2026-12-13 |
| LLM APIs, app-store fees, payment fees, paid SaaS | None used in the plan | n/a | $0.00 | n/a | n/a |

Public IPv4: Lightsail bundle prices already include it (the $12 plan is "with public IPv4"). No separate IPv4 charge applies, unlike EC2.

### Total estimated monthly running cost
- Without any credits: about $14.50 to $15 per month ($12 instance + about $1.50 snapshots + $1 bucket), about $16 with a domain.
- Plan's own range of $14 to $17 holds.
- Free-tier credits (below) would cover the first months, but see the correction.

## Staffing rates (opportunity-cost reference only; the developer is solo and unpaid)

Region assumed: Japan (Tokyo), since the plan targets Tokyo and friends in Japan. The brief names no region for staffing. Exchange rate assumed at about 155 JPY/USD (unverified).

| Role (from "Team & skills needed") | Rate | Source |
|---|---|---|
| Full-stack developer (Vite/JS, Node API, OAuth, cookie sessions) | Freelance engineer average of about 787,000 JPY/month in May 2026 (about $5,000/mo). At about 160 h/month, about 4,900 JPY/h (about $32/h). No full-stack-specific freelance figure found, so this uses the general freelance average (estimate). Backend freelance average: 769,000 JPY/month. | https://aeo.washinmura.jp/ai/corp-en-japan-com/en/news/2026-06-08-2026%E5%B9%B45%E6%9C%88%E5%BA%A6-%E3%83%95%E3%83%AA%E3%83%BC%E3%83%A9%E3%83%B3%E3%82%B9%E3%82%A8%E3%83%B3%E3%82%B8%E3%83%8B%E3%82%A2%E6%9C%88%E9%A1%8D%E5%B9%B3%E5%9D%87%E5%8D%98%E4%BE%A178-7%E4%B8%87%E5%86%86-%E8%81%B7%E7%A8%AE%E5%88%A5%E3%81%A7%E3%81%AF-%E3%82%A8 ; backend: https://aeo.washinmura.jp/ai/instantroom-co-jp/en/news/2026-05-18-backend-engineer-jobs-reach-9-23-million |
| Server / DevOps / Postgres admin skills (same person) | Unverified; assume the same band, about 780,000 to 850,000 JPY/month (about $5,000 to $5,500/mo, about $32 to $35/h) | no direct source found |
| Salary reference for a full-stack employee | Payscale 2026 average of about 5.9M JPY/year (not comparable to freelance rates) | https://payscale.com/research/JP/Job=Full_Stack_Software_Developer/Salary |
| QA testers (friends with iPhone and Android, about 1 h each) | Unpaid; assume $0 (unverified, no rate sourced) | n/a |
| Content writer for kana words (done by developer with Claude Code, 6 to 8 h) | Use the developer rate | n/a |

## Notes

- Usage assumptions: fewer than 50 users, a few sessions per day, API traffic of kilobytes per sync, database under 50 MB, SPA plus stroke JSON static files served from the instance (a few MB per user at most, far below the 3 TB transfer allowance). Snapshots about 27 GB billed, bucket under 5 GB.
- Tokyo pricing: the pricing page lists the $12 bundle without a regional variation. Only Mumbai, Sydney, Jakarta, Malaysia, Hong Kong and Sao Paulo get half the transfer allowance, so Tokyo gets the full 3 TB. Object-storage overage rates vary by region, but are irrelevant here.
- Free tier correction to the plan: the plan assumed 3 months free on the $5/$7/$12 bundles. The Lightsail billing FAQ says Lightsail's short-term free trials "have been replaced by the AWS Free Tier" and are "no longer available to new Lightsail customers". The AWS web-apps free page still shows a 90-day free trial, but only for the $3.50 Linux plan (IPv6-only, 512 MB) and only on the Paid plan, which would not fit this plan's 2 GB instance. Treat the "$0 for months 1 to 3" assumption as unverified and likely wrong.
- What does apply (new AWS accounts): the AWS Free Tier gives up to $200 in credits ($100 at signup plus up to $100 for exploring services). The Free plan account closes after 6 months or when the credits run out. The Paid plan has pay-as-you-go billing beyond the credits. The free page does not say which services Lightsail is included under. The Lightsail FAQ says Lightsail is covered by "$200 in free AWS credits", so $100 to $200 of credits could offset about 7 to 13 months of the ~$15 bill if the account is new. Free plan accounts may be limited to select services, so check that Lightsail is allowed (unverified). Sources: https://aws.amazon.com/free/ and the Lightsail billing FAQ above.
- The 12-month EC2/RDS free tier no longer applies to accounts created after mid-2025 (replaced by the credit model above). Older accounts may differ. This is not verified in detail.
- Unverified: .com registration price (estimate $15/yr); GHCR free allowance; Google OAuth being free (long-standing, not re-checked); JPY/USD rate; DevOps/DBA rates; QA tester rates.
- No LLM, payment, app-store or per-seat SaaS fees apply to this plan.
