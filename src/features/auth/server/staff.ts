// @boundary server
import { and, count, desc, eq, ne, notExists, sql } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { alias } from "drizzle-orm/sqlite-core";

import type { UserRole } from "~/features/auth/roles";
import { staffCodes, staffSessions } from "~/features/auth/server/db/access";
import { user } from "~/platform/server/db/user";
import { newId } from "~/platform/utils/uuid";

export const STAFF_PAGE_SIZE = 25;

export type StaffAccount = typeof user.$inferSelect;

export interface StaffDetails {
  name: string;
  email: string;
  role: UserRole;
}

interface StaffFilters {
  page: number;
  query: string;
  field: "email" | "name";
  role: UserRole | undefined;
}

export async function listStaff(
  database: D1Database,
  { page, query, field, role }: StaffFilters,
): Promise<{ accounts: StaffAccount[]; total: number }> {
  const db = drizzle(database);
  const matches = and(
    query.length === 0 ? undefined : sql`instr(lower(${user[field]}), lower(${query})) > 0`,
    role === undefined ? undefined : eq(user.role, role),
  );
  const [accounts, [totals]] = await db.batch([
    db
      .select()
      .from(user)
      .where(matches)
      .orderBy(desc(user.createdAt), desc(user.id))
      .limit(STAFF_PAGE_SIZE)
      .offset((page - 1) * STAFF_PAGE_SIZE),
    db.select({ total: count() }).from(user).where(matches),
  ]);

  return { accounts, total: totals?.total ?? 0 };
}

/** Return null when another account uses the email. */
export async function createStaff(
  database: D1Database,
  details: StaffDetails,
): Promise<StaffAccount | null> {
  const [account] = await drizzle(database)
    .insert(user)
    .values({ id: newId(), ...details })
    .onConflictDoNothing({ target: user.email })
    .returning();

  return account ?? null;
}

export async function findStaff(database: D1Database, id: string): Promise<StaffAccount | null> {
  const [account] = await drizzle(database).select().from(user).where(eq(user.id, id));

  return account ?? null;
}

/** End every session and cancel unused codes. */
async function signOutEverywhere(db: DrizzleD1Database, id: string): Promise<void> {
  await db.batch([
    db.delete(staffSessions).where(eq(staffSessions.subjectId, id)),
    db.delete(staffCodes).where(eq(staffCodes.subjectId, id)),
  ]);
}

export async function signOutStaff(database: D1Database, id: string): Promise<void> {
  await signOutEverywhere(drizzle(database), id);
}

/** Save changes, and sign the person out when their email or role changed. */
export async function updateStaff(
  database: D1Database,
  current: StaffAccount,
  changes: Partial<StaffDetails>,
): Promise<"updated" | "email_taken"> {
  const db = drizzle(database);
  const next = { ...current, ...changes };
  const other = alias(user, "other");
  const taken = db
    .select({ id: other.id })
    .from(other)
    .where(and(eq(other.email, next.email), ne(other.id, current.id)));
  const updated = await db
    .update(user)
    .set({ name: next.name, email: next.email, role: next.role })
    .where(and(eq(user.id, current.id), notExists(taken)))
    .returning({ id: user.id });

  if (updated.length === 0) {
    return "email_taken";
  }

  if (next.email !== current.email || next.role !== current.role) {
    await signOutEverywhere(db, current.id);
  }

  return "updated";
}

/** Their sessions and codes are removed with the account. */
export async function removeStaff(database: D1Database, id: string): Promise<boolean> {
  const removed = await drizzle(database)
    .delete(user)
    .where(eq(user.id, id))
    .returning({ id: user.id });

  return removed.length > 0;
}
