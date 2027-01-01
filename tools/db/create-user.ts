import { type } from "arktype";
import { sql } from "drizzle-orm";

import { PERMISSIONS } from "~/features/auth/permissions";
import { user } from "~/features/auth/server/db/user";
import { emailSchema } from "~/platform/server/email/schema";
import { newId } from "~/platform/utils/uuid";

import { builder, type D1Target, toSqlStatement } from "./database";

/** Give someone every permission. They can add everyone else in the staff area. */
export async function createUser(database: D1Target, address: string): Promise<void> {
  const email = emailSchema(address);

  if (email instanceof type.errors) {
    throw new TypeError("Enter a valid email address");
  }

  const now = new Date();
  const query = builder
    .insert(user)
    .values({
      id: newId(),
      name: email,
      email,
      createdAt: now,
      updatedAt: now,
      permissions: [...PERMISSIONS],
    })
    .onConflictDoUpdate({
      target: user.email,
      set: { permissions: sql`excluded.permissions`, updatedAt: sql`excluded.updated_at` },
    });

  console.log(`Giving ${email} every permission in ${database.target}.`);
  await database.execute(toSqlStatement(query));
}
