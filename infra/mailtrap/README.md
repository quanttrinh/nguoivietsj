# Mailtrap infrastructure

OpenTofu root for the email template used by the Worker. It is separate from
the [Cloudflare root](../cloudflare/README.md) so each provider has its own
state.

## Template

All emails share one template, [`templates/message.html`](./templates/message.html)
with a plain-text copy beside it. Edit them here and apply, not in the Mailtrap UI.
Parts that aren't sent, such as the QR code, aren't shown.

The wording lives in the app, in every language:

- `src/features/events/server/emails/text.ts` for registrations and payments
- `src/platform/server/email/code-email.ts` for sign-in and status codes

The template UUID flows through the `mailtrap_templates` output into
`MAILTRAP_TEMPLATE` in the generated Wrangler config. Apply this root before
deploying a version that needs a changed template.

The first apply forgets the six older templates but leaves them in Mailtrap.
Delete them there once the new version is live.

## Credentials

The provider token and state backend settings are supplied at runtime from the
Doppler `infra` config; the Worker receives the stage sending token through the
deploy workflow. Sending-domain DNS records are managed by the Cloudflare root.
Nothing sensitive is stored in the repository.

## Commands

```sh
doppler run --config infra -- tofu -chdir=infra/mailtrap init -input=false
doppler run --config infra -- tofu -chdir=infra/mailtrap plan -input=false
doppler run --config infra -- tofu -chdir=infra/mailtrap apply -input=false
```

Never commit plan files, state, or generated configuration.
