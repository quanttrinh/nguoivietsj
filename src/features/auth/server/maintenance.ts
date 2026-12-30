// @boundary server
import { lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { staffCodes, staffSessions } from "~/features/auth/server/db/access";
import { CODE_POLICY } from "~/platform/server/access/codes";

/** Remove expired sessions, and codes too old to count towards the daily limit. */
export async function runAuthMaintenance(database: D1Database, now: Date): Promise<void> {
  const db = drizzle(database);
  const codeCutoff = new Date(now.getTime() - CODE_POLICY.dailyWindowMs);

  await db.batch([
    db.delete(staffSessions).where(lte(staffSessions.expiresAt, now)),
    db.delete(staffCodes).where(lte(staffCodes.createdAt, codeCutoff)),
  ]);
}
