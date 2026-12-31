# Wrangler variable name -> template UUID, merged into the Worker's vars by render-config.
output "mailtrap_templates" {
  description = "Mailtrap template UUID keyed by its Wrangler var name."
  value = {
    MAILTRAP_TEMPLATE = mailtrap_email_template.message.uuid
  }
}
