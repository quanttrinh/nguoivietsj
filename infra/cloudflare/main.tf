locals {
  environments     = jsondecode(file("${path.module}/../environments.json")).environments
  zone_name        = local.environments.production.hostname
  staging_hostname = local.environments.staging.hostname

  # Keep in step with the routes in `src/app.ts`.
  rate_limited_paths = [
    "/api/events/*/registrations",
    "/api/events/status/*",
    "/api/auth/sign-in",
    "/api/auth/code",
  ]

  # `security_header` is separate because its value is an object.
  zone_settings = {
    always_use_https         = "on"
    automatic_https_rewrites = "on"
    browser_check            = "on"
    brotli                   = "on"
    # Its script is blocked by our content policy, so addresses in blog posts would stay hidden.
    email_obfuscation  = "off"
    hotlink_protection = "on"
    min_tls_version    = "1.2"
    ssl                = "strict"
    tls_1_3            = "on"
  }
}

# Zone and account IDs come from the production hostname.
data "cloudflare_zones" "this" {
  name = local.zone_name
}

locals {
  zone_id    = try(data.cloudflare_zones.this.result[0].id, null)
  account_id = try(data.cloudflare_zones.this.result[0].account.id, null)
}

resource "terraform_data" "zone_exists" {
  input = local.zone_name

  lifecycle {
    precondition {
      condition     = length(data.cloudflare_zones.this.result) == 1
      error_message = "Expected exactly one Cloudflare zone named \"${local.zone_name}\"; found ${length(data.cloudflare_zones.this.result)} for this token."
    }
  }
}

resource "cloudflare_zone_setting" "this" {
  for_each = local.zone_settings

  zone_id    = local.zone_id
  setting_id = each.key
  value      = each.value
}

# prevent_destroy stops a removed environment or destroy plan from deleting data.
resource "cloudflare_d1_database" "main" {
  for_each = local.environments

  account_id            = local.account_id
  name                  = each.value.database
  primary_location_hint = "enam"

  lifecycle {
    prevent_destroy = true
  }
}

# Forget the old databases, stores and queues without deleting them. Delete them
# by hand once the new version is live and nobody needs their data.
removed {
  from = cloudflare_d1_database.this

  lifecycle {
    destroy = false
  }
}

removed {
  from = cloudflare_workers_kv_namespace.this

  lifecycle {
    destroy = false
  }
}

removed {
  from = cloudflare_queue.this

  lifecycle {
    destroy = false
  }
}

resource "cloudflare_zone_setting" "security_header" {
  zone_id    = local.zone_id
  setting_id = "security_header"
  value = {
    strict_transport_security = {
      enabled = true
      # Turn this on only once every subdomain serves HTTPS.
      include_subdomains = false
      max_age            = 31536000
      nosniff            = true
      preload            = false
    }
  }
}

resource "cloudflare_turnstile_widget" "registration" {
  account_id = local.account_id
  name       = "Event registration"
  # Sorted, because the provider reports a change otherwise.
  domains         = sort([local.zone_name, local.staging_hostname])
  mode            = "managed"
  clearance_level = "managed"
  bot_fight_mode  = false
}

resource "cloudflare_dns_record" "additional" {
  for_each = var.dns_records

  zone_id  = local.zone_id
  name     = each.value.name
  type     = each.value.type
  content  = each.value.content
  ttl      = each.value.ttl
  proxied  = each.value.proxied
  priority = each.value.priority
  comment  = each.value.comment
}

resource "cloudflare_ruleset" "challenge" {
  # Before the Worker has the Turnstile keys, the form would get an HTML challenge.
  count = var.turnstile_preclearance_confirmed ? 1 : 0

  zone_id     = local.zone_id
  name        = "Path challenge"
  description = "Managed Challenge for registrations."
  kind        = "zone"
  phase       = "http_request_firewall_custom"

  rules = [{
    ref         = "challenge_matched_paths"
    description = "Challenge unverified registrations"
    expression  = "http.request.method eq \"POST\" and http.request.uri.path wildcard \"/api/events/*/registrations\""
    action      = "managed_challenge"
  }]

  depends_on = [cloudflare_turnstile_widget.registration]
}

resource "cloudflare_ruleset" "rate_limit" {
  zone_id     = local.zone_id
  name        = "Path rate limit"
  description = "Burst protection for registrations and codes."
  kind        = "zone"
  phase       = "http_ratelimit"

  # The free plan allows one rule, matching on paths only and counting over 10 seconds.
  rules = [{
    ref         = "rate_limit_matched_paths"
    description = "Block bursts above 10 requests per 10 seconds per IP"
    expression = join(" or ", [
      for path in local.rate_limited_paths : "(http.request.uri.path wildcard ${jsonencode(path)})"
    ])
    action = "block"

    ratelimit = {
      characteristics     = ["cf.colo.id", "ip.src"]
      period              = 10
      requests_per_period = 10
      mitigation_timeout  = 10
    }
  }]
}

resource "cloudflare_zero_trust_access_application" "staging" {
  account_id = local.account_id
  name       = "${local.environments.production.worker} staging"
  domain     = local.staging_hostname
  type       = "self_hosted"

  session_duration           = "8h"
  auto_redirect_to_identity  = false
  app_launcher_visible       = false
  enable_binding_cookie      = true
  http_only_cookie_attribute = true
  same_site_cookie_attribute = "lax"

  policies = [{
    name       = "Allow staging team"
    decision   = "allow"
    precedence = 1
    include = [
      for email in var.staging_allowed_emails : {
        email = {
          email = email
        }
      }
    ]
  }]
}

resource "cloudflare_zero_trust_access_identity_provider" "onetime_pin" {
  account_id = local.account_id
  name       = "One-time PIN login"
  type       = "onetimepin"
  config     = {}
}
