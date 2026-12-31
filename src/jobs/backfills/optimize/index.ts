import { openDatabase } from "#tooling/d1/d1";
import { defineBackfill } from "#tooling/manage/backfill";

export default defineBackfill({
  description: "Run PRAGMA optimize on the database.",
  usage: "mise run db optimize --target local",
  run: async (context) => {
    const database = await openDatabase(context);

    context.log(`Optimizing ${database.target}.`);
    await database.execute("PRAGMA optimize");
  },
});
