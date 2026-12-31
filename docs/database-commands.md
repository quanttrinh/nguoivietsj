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
doppler run --config infra -- mise run db create-user user@example.com --role admin --target staging
```

`create-user` adds a staff or admin account, or changes its role. That person then signs in with an emailed code.

To add a command, write a function that takes the database and list it in `src/jobs/cli.ts`. Build SQL with Drizzle's `builder`, and pass it to `toSqlStatement`.
