import { drizzle } from "drizzle-orm/d1";
import { expect, test } from "vitest";

import { staffCodes, staffSessions } from "~/features/auth/server/db/access";
import { user } from "~/features/auth/server/db/user";
import { runAuthMaintenance } from "~/features/auth/server/maintenance";
import { STAFF_SESSION_POLICY } from "~/features/auth/server/session";
import { CODE_POLICY, issueCode } from "~/platform/server/access/codes";
import { createSession } from "~/platform/server/access/sessions";

import { startDatabase } from "../helpers/d1";

function later(ms: number) {
  return new Date(Date.now() + ms);
}

test("removes sessions and codes only once they are too old to matter", async () => {
  const database = await startDatabase();
  const db = drizzle(database.db);

  try {
    await db.insert(user).values({ id: "staff-1", name: "Staff", email: "staff@example.com" });
    await createSession(db, staffSessions, STAFF_SESSION_POLICY, "staff-1");
    await issueCode(db, staffCodes, "test-secret", "staff-1");

    await runAuthMaintenance(database.db, new Date());
    expect(await db.$count(staffSessions)).toBe(1);
    expect(await db.$count(staffCodes)).toBe(1);

    await runAuthMaintenance(database.db, later(CODE_POLICY.dailyWindowMs + 1000));
    expect(await db.$count(staffSessions)).toBe(1);
    expect(await db.$count(staffCodes)).toBe(0);

    await runAuthMaintenance(database.db, later(STAFF_SESSION_POLICY.ttlMs + 1000));
    expect(await db.$count(staffSessions)).toBe(0);
  } finally {
    await database.dispose();
  }
});
