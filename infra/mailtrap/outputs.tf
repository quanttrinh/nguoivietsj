output "mailtrap_template" {
  description = "UUID of the shared email template. The deploy workflow passes it to the Worker."
  value       = mailtrap_email_template.message.uuid
}
