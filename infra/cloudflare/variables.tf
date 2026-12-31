variable "staging_allowed_emails" {
  description = "Email addresses that can open staging. The free plan allows 50."
  type        = list(string)
}

variable "turnstile_preclearance_confirmed" {
  description = "Set to true once the Worker is deployed with the Turnstile keys. Turns on the challenge for registrations."
  type        = bool
  default     = false
}

variable "dns_records" {
  description = "DNS records the Worker doesn't own, keyed by a stable name."
  type = map(object({
    name     = string
    type     = string
    content  = string
    ttl      = optional(number, 1)
    proxied  = optional(bool, false)
    priority = optional(number)
    comment  = optional(string)
  }))
  default = {}
}
