// @boundary server
import { openDatabase } from "#tooling/d1/d1";
import { defineBackfill } from "#tooling/manage/backfill";
import {
  COLUMNS_SQL,
  compareColumns,
  expectedColumns,
  parseColumns,
} from "~/platform/server/db/schema-parity";

import { TABLES } from "./schema-tables";

export default defineBackfill({
  description: "Verify that tables and columns match the Drizzle schema.",
  usage: "node --import ./scripts/register-node.ts manage.ts check --target local",
  run: async (context) => {
    const database = await openDatabase(context);
    const problems = compareColumns(
      expectedColumns(TABLES),
      parseColumns(await database.query(COLUMNS_SQL)),
    );

    if (problems.length > 0) {
      throw new Error(`The ${database.target} schema does not match:\n  ${problems.join("\n  ")}`);
    }

    context.log(`The ${database.target} schema is up to date.`);
  },
});
