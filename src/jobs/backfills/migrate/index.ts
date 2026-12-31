// @boundary server
import { openDatabase } from "#tooling/d1/d1";
import { defineBackfill } from "#tooling/manage/backfill";

export default defineBackfill({
  description: "Apply D1 migrations. With --dry-run, list the ones that would run.",
  usage: "node --import ./scripts/register-node.ts manage.ts migrate --target local",
  run: async (context) => {
    const database = await openDatabase(context);

    context.log(`Migrating ${database.target}.`);
    await database.migrate();
  },
});
