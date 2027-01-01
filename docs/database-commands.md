# Database commands

```sh
mise run db                                  # every command
mise run db migrate                          # apply new migrations to the local database
mise run db seed                             # recreate the example data, local only
mise run db optimize --target staging
```

- `--target` is `local` (the default), `staging` or `production`.
- `--dry-run` shows what would run without changing anything.

Remote databases need Cloudflare credentials from the `infra` Doppler config:

```sh
doppler run --config infra -- mise run db create-user user@example.com --target staging
```

`create-user` gives someone every permission. They sign in with an emailed code, and can add everyone else in the staff area.

To add a command, write a function that takes the database and list it in `tools/db/cli.ts`. Build SQL with Drizzle's `builder`, and pass it to `toSqlStatement`.
