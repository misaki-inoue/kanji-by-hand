mock_provider "aws" {
  mock_data "aws_acm_certificate" {
    defaults = {
      arn = "arn:aws:acm:us-east-1:123456789012:certificate/example"
    }
  }

  mock_resource "aws_cloudfront_distribution" {
    defaults = {
      arn = "arn:aws:cloudfront::123456789012:distribution/EXAMPLE"
    }
  }
}

run "site_is_private_and_served_over_https" {
  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.site.block_public_acls,
      aws_s3_bucket_public_access_block.site.block_public_policy,
      aws_s3_bucket_public_access_block.site.ignore_public_acls,
      aws_s3_bucket_public_access_block.site.restrict_public_buckets,
    ])
    error_message = "The site bucket must block all public access."
  }

  assert {
    condition = alltrue([
      length(jsondecode(aws_s3_bucket_policy.site.policy).Statement) == 1,
      jsonencode(jsondecode(aws_s3_bucket_policy.site.policy).Statement[0].Principal) == jsonencode({ Service = "cloudfront.amazonaws.com" }),
      jsonencode(jsondecode(aws_s3_bucket_policy.site.policy).Statement[0].Action) == jsonencode("s3:GetObject"),
      jsondecode(aws_s3_bucket_policy.site.policy).Statement[0].Condition.StringEquals["AWS:SourceArn"] == aws_cloudfront_distribution.site.arn,
    ])
    error_message = "Only this CloudFront distribution may read the site bucket."
  }

  assert {
    condition     = one(aws_cloudfront_distribution.site.origin).origin_access_control_id == aws_cloudfront_origin_access_control.site.id
    error_message = "CloudFront must reach the bucket through Origin Access Control."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.price_class == "PriceClass_200"
    error_message = "The distribution must use PriceClass_200."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.default_cache_behavior[0].viewer_protocol_policy == "redirect-to-https"
    error_message = "HTTP requests must be redirected to HTTPS."
  }

  assert {
    condition     = aws_route53_record.site.name == "kanjisurasura.com" && one(aws_route53_record.site.alias).name == aws_cloudfront_distribution.site.domain_name
    error_message = "kanjisurasura.com must point at the distribution."
  }
}
