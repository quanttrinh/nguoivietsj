# Người Việt SJ

Community events and registration for the Vietnamese community in Saint John,
hosted on Cloudflare Workers. Supports multiple events, ticket types, custom
forms, manual payments, QR check-in, and staff tools.

## Quick start

You need a Doppler account with access to the `web` project, and [mise](https://mise.jdx.dev/), which installs every
other tool at the version in `mise.toml`.

```sh
mise trust && mise install
doppler login && doppler setup
mise run setup
mise run dev
```

Seeded local accounts: `admin@example.com`, `staff@example.com`. Sign in by
requesting a one-time code sent to your email. Event list:
`http://localhost:4321/en/events/`.

## Agent setup

Coding-agent skills and MCP servers are pinned with [APM](https://microsoft.github.io/apm/) in
`apm.yml` and `apm.lock.yaml`. `mise run setup` installs them.

- Skills are deployed to `.agents/skills/` (and `.claude/skills/` for Claude Code).
- MCP servers are declared once and written for Copilot, Claude Code, Codex and OpenCode
  (`opencode.json`, `.mcp.json`, `.codex/config.toml`). Remote servers use OAuth — sign in from
  your harness (`/mcps` in OpenCode).
- CI runs `apm audit --ci` to catch drift, and Renovate groups skill bumps with the corresponding
  library updates. See [AGENTS.md](./AGENTS.md) before changing agent config.

## Common commands

`mise tasks` lists them all.

| Command                                   | Purpose                                  |
| ----------------------------------------- | ---------------------------------------- |
| `mise run dev`                            | Local site                               |
| `mise run mail`                           | Local Mailtrap API mock and HTML inbox   |
| `mise run check`                          | Every check that isn't a test            |
| `mise run test`                           | Unit, integration and browser tests      |
| `mise run build`                          | Build, and check that it can be deployed |
| `mise run fmt`                            | Format every file                        |
| `mise run db migrate`, `mise run db seed` | Local database                           |
| `mise run db`                             | Every database command                   |

The Mailtrap email template is managed by the [Mailtrap OpenTofu root](./infra/mailtrap/README.md)
from `infra/mailtrap/templates/`; do not edit it in the Mailtrap UI.

## Documentation

- [Getting started](./docs/getting-started.md) — setup, environment variables, local URLs
- [Cloudflare infrastructure](./infra/cloudflare/README.md) — Cloudflare resources managed by OpenTofu
- [Mailtrap infrastructure](./infra/mailtrap/README.md) — email template managed by OpenTofu
- [Database commands](./docs/database-commands.md) — migrations, example data and staff accounts
- [Restoring the database](./docs/database-restore.md) — undoing a bad migration
- [Creating an event](./docs/event-creation.md) — event creation payload and validation rules
- [Writing for the blog](./docs/blog-guide.md) — guide for volunteers
- [Testing](./docs/testing.md) — test projects, security tests, CI

## License

GPL-3.0-only © 2026 Quan Trinh. See [LICENSE](./LICENSE).
