# Every email uses this template. The Worker sends the text in the reader's
# language (`EmailContent` in src/platform/server/email), so wording changes
# need only a deploy.
resource "mailtrap_email_template" "message" {
  name      = "Message"
  category  = "Messages"
  subject   = "{{{subject}}}"
  body_html = file("${path.module}/templates/message.html")
  body_text = file("${path.module}/templates/message.txt")

  lifecycle {
    prevent_destroy = true
  }
}

# Forget the old one-per-email templates without deleting them, because the
# deployed version uses them until this one is live.
removed {
  from = mailtrap_email_template.this

  lifecycle {
    destroy = false
  }
}
