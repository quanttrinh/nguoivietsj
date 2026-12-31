output "turnstile_site_key" {
  description = "Site key for the registration Turnstile widget. Published to Doppler by the deploy workflow."
  value       = cloudflare_turnstile_widget.registration.sitekey
}

output "turnstile_secret" {
  description = "Secret key for the registration Turnstile widget. Published to Doppler by the deploy workflow."
  value       = cloudflare_turnstile_widget.registration.secret
  sensitive   = true
}

output "d1_database_ids" {
  description = "D1 database ID for each environment."
  value       = { for name, database in cloudflare_d1_database.main : name => database.uuid }
}

output "zone_name" {
  description = "Apex zone, which is the production hostname."
  value       = local.zone_name
}

output "staging_hostname" {
  description = "Staging hostname."
  value       = local.staging_hostname
}

output "dnssec_ds_record" {
  description = "DS record to publish at the registrar for DNSSEC validation."
  value       = cloudflare_zone_dnssec.this.ds
}
