# Backfills

Operational commands live in `src/jobs/backfills/<name>/index.ts` and run through `manage.ts`:

```ts
// @boundary server
import { openDatabase } from "#tooling/d1/d1";
import { defineBackfill } from "#tooling/manage/backfill";

export default defineBackfill({
  description: "What this does.",
  run: async (context, args) => {
    const database = await openDatabase(context);
    await database.execute("PRAGMA optimize");
  },
});
```

`openDatabase` gives you `query`, `execute` and `migrate` for the chosen target. D1 takes plain SQL here, so build statements with Drizzle and serialize them with the helpers in `src/jobs/tooling/d1/sql.ts`.

## Usage

`aubr db:migrate`, `aubr db:seed` and `aubr db:check` are shortcuts. For the rest:

```sh
node --import ./scripts/register-node.ts manage.ts list
node --import ./scripts/register-node.ts manage.ts help create-user
node --import ./scripts/register-node.ts manage.ts optimize --target staging --dry-run
```

- `--target` is `local` (the default), `staging` or `production`.
- `--dry-run` shows what would run without changing anything.
- Arguments after `--` go to the backfill.

Remote targets need Cloudflare credentials from the `infra` Doppler config:

```sh
doppler run --config infra -- node --import ./scripts/register-node.ts manage.ts \
  create-user --target staging -- user@example.com --role admin
```

`create-user` creates a staff or admin account, or changes its role. That person then signs in with an emailed code.
