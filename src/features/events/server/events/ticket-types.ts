import { and, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION } from "~/features/events/domain/constants";
import type { TicketTypeInput, TicketTypeRecord } from "~/features/events/domain/types";
import { auditEntry } from "~/features/events/server/db/audit";
import { ticketTypes } from "~/features/events/server/db/events";

export function toTicketType({ sold, ...row }: typeof ticketTypes.$inferSelect): TicketTypeRecord {
  return {
    ...row,
    ticketsSold: sold,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function byKey(eventId: string, key: string) {
  return and(eq(ticketTypes.eventId, eventId), eq(ticketTypes.key, key));
}

export async function findTicketType(
  db: DrizzleD1Database,
  eventId: string,
  key: string,
): Promise<TicketTypeRecord | null> {
  const [row] = await db.select().from(ticketTypes).where(byKey(eventId, key));

  return row === undefined ? null : toTicketType(row);
}

export async function createTicketType(
  db: DrizzleD1Database,
  eventId: string,
  input: TicketTypeInput,
  actorId: string,
): Promise<TicketTypeRecord | null> {
  const [[row]] = await db.batch([
    db
      .insert(ticketTypes)
      .values({ ...input, eventId })
      .returning(),
    auditEntry(db, {
      eventId,
      actorId,
      action: AUDIT_ACTION.ticketCreate,
      details: { key: input.key },
    }),
  ]);

  return row === undefined ? null : toTicketType(row);
}

export async function updateTicketType(
  db: DrizzleD1Database,
  { eventId, key }: { eventId: string; key: string },
  changes: Partial<Omit<TicketTypeInput, "key">>,
  actorId: string,
): Promise<TicketTypeRecord | null> {
  const [[row]] = await db.batch([
    db
      .update(ticketTypes)
      .set({ ...changes, updatedAt: new Date() })
      .where(byKey(eventId, key))
      .returning(),
    auditEntry(db, { eventId, actorId, action: AUDIT_ACTION.ticketUpdate, details: { key } }),
  ]);

  return row === undefined ? null : toTicketType(row);
}
