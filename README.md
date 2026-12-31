# Người Việt SJ

Community events and registration for the Vietnamese community in Saint John,
hosted on Cloudflare Workers. Supports multiple events, ticket types, custom
forms, manual payments, QR check-in, and staff tools.

## Quick start

Requirements: Node.js 26, aube and the Doppler CLI. They and OpenTofu are pinned with [aqua](https://aquaproj.github.io/) in
`aqua/aqua.yaml` and used by CI and the devcontainer.

```sh
doppler login
doppler setup
doppler run -- aube install
aubr db:migrate
aubr db:seed
aubr dev
```

Seeded local accounts: `admin@example.com`, `staff@example.com`. Sign in by
requesting a one-time code sent to your email. Event list:
`http://localhost:4321/en/events/`.

`aube install` generates Panda CSS, Worker types, and the i18n modules from
`plugins/i18n.ts`; `doppler run -- aube install` also supplies the GitHub Packages
token for the private Qui packages.

## Agent setup

Coding-agent skills and MCP servers are pinned with [APM](https://microsoft.github.io/apm/) in
`apm.yml` and `apm.lock.yaml`. The devcontainer installs them automatically; for a local checkout,
install the aqua tools and then run `apm install --frozen`.

- Skills are deployed to `.agents/skills/` (and `.claude/skills/` for Claude Code).
- MCP servers are declared once and written for Copilot, Claude Code, Codex and OpenCode
  (`opencode.json`, `.mcp.json`, `.codex/config.toml`). Remote servers use OAuth — sign in from
  your harness (`/mcps` in OpenCode).
- CI runs `apm audit --ci` to catch drift, and Renovate groups skill bumps with the corresponding
  library updates. See [AGENTS.md](./AGENTS.md) before changing agent config.

## Common commands

| Command                                                   | Purpose                              |
| --------------------------------------------------------- | ------------------------------------ |
| `aubr dev`                                                | Local dev server (Astro via Doppler) |
| `aubr check`                                              | Astro/TypeScript diagnostics         |
| `aubr lint` / `aubr fmt:check`                            | Lint / format check                  |
| `aubr test`                                               | Unit, integration, and browser tests |
| `aubr db:migrate` / `aubr db:seed`                        | Local database setup                 |
| `node --import ./scripts/register-node.ts manage.ts list` | Operational backfills                |

The Mailtrap email template is managed by the [Mailtrap OpenTofu root](./infra/mailtrap/README.md)
from `infra/mailtrap/templates/`; do not edit it in the Mailtrap UI.

## Documentation

- [Getting started](./docs/getting-started.md) — setup, environment variables, local URLs
- [Cloudflare infrastructure](./infra/cloudflare/README.md) — Cloudflare resources managed by OpenTofu
- [Mailtrap infrastructure](./infra/mailtrap/README.md) — email template managed by OpenTofu
- [Backfills](./docs/backfills.md) — manage CLI
- [Restoring the database](./docs/database-restore.md) — undoing a bad migration
- [Creating an event](./docs/event-creation.md) — event creation payload and validation rules
- [Testing](./docs/testing.md) — test projects, coverage, CI

## License

GPL-3.0-only © 2026 Quan Trinh. See [LICENSE](./LICENSE).
