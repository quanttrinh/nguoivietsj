import { sql } from "drizzle-orm";

import { USER_ROLE } from "~/features/auth/roles";
import { user } from "~/platform/server/db/user";
import { emailSchema, normalizeEmail } from "~/platform/utils/email";
import { newId } from "~/platform/utils/uuid";

import { builder, type D1Target, toSqlStatement } from "./database";

const ROLES = [USER_ROLE.event_staff, USER_ROLE.admin] as const;

/** Create a staff account, or change its role. They sign in with an emailed code. */
export async function createUser(
  database: D1Target,
  input: { email: string; role: string },
): Promise<void> {
  const email = normalizeEmail(input.email);
  const role = ROLES.find((name) => name === input.role);

  if (!emailSchema.allows(email) || role === undefined) {
    throw new Error(`Enter a valid email address, and one of these roles: ${ROLES.join(", ")}`);
  }

  const now = new Date();
  const query = builder
    .insert(user)
    .values({ id: newId(), name: email, email, createdAt: now, updatedAt: now, role })
    .onConflictDoUpdate({
      target: user.email,
      set: { role: sql`excluded.role`, updatedAt: sql`excluded.updated_at` },
    });

  console.log(`Adding ${email} to ${database.target} as ${role}.`);
  await database.execute(toSqlStatement(query));
}
