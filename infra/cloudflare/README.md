# Cloudflare infrastructure

OpenTofu manages what the Worker deploy doesn't: the zone's TLS, firewall and bot
settings, DNSSEC, extra DNS records, Turnstile, staging Access and the D1 databases.
The email template is in the separate [Mailtrap root](../mailtrap/README.md).

`cf` deploys the Worker, its assets, routes, bindings and secrets from
`cloudflare.config.ts`. Both read names and hostnames from `infra/environments.json`.

Stored data uses `prevent_destroy`, so a plan can't delete it.

## Configuration

Zone policy, such as TLS, rate limits and bot settings, is in the code. For the few
values that belong to the account, copy `terraform.tfvars.example` to `terraform.tfvars`, which git ignores, and fill it
in. In CI the same values come from Doppler, with the credentials and state settings.

## Planning and applying

The **Infrastructure** workflow has two steps, so you can review a plan first:

1. Run it with `plan`. The readable plan is saved to the private R2 bucket as
   `logs/<root>-plan-<run ID>-<attempt>.log`.
2. Read it, then run the workflow from `main` with `apply` and that run's ID. It applies
   exactly that plan, and refuses if `main` has changed since.

The deploy workflow only reads outputs. It never changes infrastructure.

To plan locally:

```sh
doppler run --config infra -- tofu -chdir=infra/cloudflare init -input=false
doppler run --config infra -- tofu -chdir=infra/cloudflare plan -input=false
```

## Turnstile gating

Apply first with the WAF challenge disabled, deploy the Worker, verify a real
registration, then enable the challenge with the setting documented in
`terraform.tfvars.example`.

## Keep out of git

Never commit `terraform.tfvars`, plan files, state or logs.
