# Getting started

## Requirements

- A Doppler account with access to the `web` project
- [mise](https://mise.jdx.dev/), which installs Node.js, aube, Doppler, OpenTofu and the rest at the versions in `mise.toml`
- On a Mac with an Intel processor, [Rust](https://rustup.rs/) too, because aube has no build for it and mise compiles it

## Local setup

```sh
mise trust && mise install
doppler login
doppler setup
mise run setup
mise run dev
```

- `mise run setup` installs the packages, agent skills and test browser, then creates the local database. Doppler supplies `NODE_AUTH_TOKEN` for GitHub Packages.
- `mise run db seed` recreates the example events and the `admin@example.com` and `staff@example.com` accounts.
- Local data is in `.cloudflare/state`. Delete that folder, then run `mise run db migrate` and `mise run db seed` to start over.
- mise puts the project's own commands, such as `cf` and `vitest`, on your path.

Useful pages:

- Events: `http://localhost:4321/en/events/`
- Registration: `http://localhost:4321/en/events/registration?slug=summer-picnic-2027`
- Staff: `http://localhost:4321/en/admin/events`
- Local email inbox (with `mise run mail`): `http://127.0.0.1:3550/inbox`

To test emails offline without a Mailtrap Cloud Sandbox, run `mise run mail` (powered by the declarative Mockoon config in `tools/mailtrap/mockoon.json`), add `MAILTRAP_API_TOKEN=local-dev` to `.dev.vars`, and start the dev server with:

```sh
MAILTRAP_API_URL=http://127.0.0.1:3550/api/send mise run dev
```

You can also put `MAILTRAP_API_URL = "http://127.0.0.1:3550/api/send"` under `[env]` in your gitignored `mise.local.toml`.

## Configuration

- `cloudflare.config.ts` defines the Worker: bindings, public variables, logs and the scheduled jobs.
- `infra/environments.json` holds the Worker, hostname and database names, shared with OpenTofu.
- `astro build --mode staging` or `--mode production` picks the environment. Every other mode uses the local database.

Doppler supplies the rest: `dev_personal` locally, `stg` for staging and `prd` for production.

| Variable             | Purpose                                                       |
| -------------------- | ------------------------------------------------------------- |
| `NODE_AUTH_TOKEN`    | Installs packages from GitHub Packages                        |
| `TURNSTILE_SITE_KEY` | Public Turnstile key, created by OpenTofu                     |
| `TURNSTILE_SECRET`   | Worker secret, created by OpenTofu                            |
| `AUTH_SECRET`        | Worker secret that protects sign-in codes and sessions        |
| `MAILTRAP_API_TOKEN` | Worker secret for sending email                               |
| `MAILTRAP_TEMPLATE`  | Email template ID. The deploy workflow reads it from OpenTofu |
| `D1_DATABASE_ID`     | Database ID. The deploy workflow reads it from OpenTofu       |

## Deploying

Run the **Deploy** workflow and choose the environment. A push to `main` that only changes blog posts deploys to production by itself, so `main` must always be ready to release. It builds, checks the build, records a database restore point, migrates, then deploys. Production only accepts a commit on `main` that passed CI.

To undo a bad migration, see [Restoring the database](./database-restore.md).
