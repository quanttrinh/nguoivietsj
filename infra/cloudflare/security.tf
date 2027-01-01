# Free-plan bot and AI traffic controls.
resource "cloudflare_bot_management" "this" {
  zone_id = local.zone_id

  # Off because our content policy blocks the script Cloudflare adds to pages.
  fight_mode = false
  enable_js  = false

  # AI Labyrinth: trap crawlers that ignore robots.txt.
  crawler_protection = "enabled"

  # AI Crawl Control.
  ai_training = "disallow"
  ai_user     = "block"
  aisearch    = "disabled"

  # The managed robots.txt only works when training is "disallow".
  bot_preference_sync_enabled = true
  is_robots_txt_managed       = true
  cf_robots_variant           = "policy_only"
}

# Password-only leaked-credential detection is free; paid plans add pair checks.
resource "cloudflare_leaked_credential_check" "this" {
  zone_id = local.zone_id
  enabled = true
}

# Enables zone signing. Add the output DS record at the registrar to complete
# validation.
resource "cloudflare_zone_dnssec" "this" {
  zone_id = local.zone_id
  status  = "active"
}
