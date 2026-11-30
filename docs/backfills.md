# Backfills

Every manage CLI task is a backfill under `src/backfills/<name>/index.ts`:

```ts
import { createD1Context } from "#tooling/d1/d1";
import { defineBackfill } from "#tooling/manage/backfill";

export default defineBackfill({
  description: "What this does.",
  usage: "bun manage.ts backfill example -- <args>",
  run: async (context, args) => {
    const db = await createD1Context(context.target, context.dryRun, context.log);
    await db.database.execute("EVENT_ENGINE_DB", "SELECT 1");
  },
});
```

The manager core only passes `target`, `dryRun`, and `log` — it does not import D1
or Wrangler. Database-backed backfills opt in via `createD1Context()`, which reads
the Wrangler config and discovers the physical database names for the target.
Backfills address databases by Worker binding (`APP_DB`, `EVENT_ENGINE_DB`); the
CLI accepts any discovered binding or `all`. Since Wrangler's D1 CLI cannot bind
positional parameters, SQL is serialized with Drizzle's `inlineParams()`. Dry-run
prints that SQL instead of executing it.

## Usage

```sh
bun manage.ts list
bun manage.ts help registration-stats
bun manage.ts backfill registration-stats --target staging --dry-run
bun manage.ts backfill registration-stats --target staging
bun manage.ts backfill create-user --target production -- admin@example.com --role admin
bun manage.ts backfill create-user --target staging -- admin@example.com --role admin
```

Global options (`--target`, `--dry-run`, `--help`) go before `--`; arguments
after `--` belong to the backfill. Targets: `local`, `production`, and every
environment defined in `wrangler.json` (currently `staging`). Databases: any
discovered binding (`APP_DB`, `EVENT_ENGINE_DB`) or `all`.

`create-user` creates or updates a staff/admin account for passwordless email OTP
sign-in. It sets the user's role and marks the email verified; the user then signs
in with a one-time code sent to that address.

Cloudflare credentials for remote targets come from the `infra` Doppler config;
app secrets come from the target's config (`stg` / `prd`). For example:

```sh
acc=$(doppler secrets get CLOUDFLARE_ACCOUNT_ID --config infra --plain)
tok=$(doppler secrets get CLOUDFLARE_API_TOKEN --config infra --plain)
CLOUDFLARE_ACCOUNT_ID="$acc" CLOUDFLARE_API_TOKEN="$tok" \
  doppler run --config stg -- \
  node --import ./scripts/register-node.ts manage.ts create-user --target staging -- user@example.com --role admin
```

`seed`, `migrate`, `check`, `optimize`, and `create-user` are backfills too;
`bun manage.ts seed` is shorthand for `bun manage.ts backfill seed`. These
commands default to `--target local`.
