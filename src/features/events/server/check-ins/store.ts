import { and, desc, eq, gte, isNotNull, isNull, sum } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION } from "~/features/events/domain/constants";
import type { RegistrationRecord } from "~/features/events/domain/types";
import { auditRegistrationWhen } from "~/features/events/server/db/audit";
import { ticketTypes } from "~/features/events/server/db/events";
import { registrations, registrationTickets } from "~/features/events/server/db/registrations";
import {
  inEvent,
  toRegistration,
  withTickets,
  type RegistrationPage,
  type RegistrationRow,
} from "~/features/events/server/registrations/store";

interface CheckInInput {
  eventId: string;
  registrationId: string;
  actorId: string;
}

export interface CheckInResult {
  created: boolean;
  found: { row: RegistrationRow; registration: RegistrationRecord } | null;
}

/** Check in a paid registration once and read its updated row in one round trip. */
export async function checkIn(
  db: DrizzleD1Database,
  { actorId, eventId, registrationId }: CheckInInput,
  now: Date,
): Promise<CheckInResult> {
  const allowed = and(
    inEvent(eventId, registrationId),
    isNull(registrations.checkedInAt),
    isNull(registrations.cancelledAt),
    gte(registrations.paidMinor, registrations.amountDueMinor),
  );
  const [, changed, rows, tickets] = await db.batch([
    auditRegistrationWhen(db, { actorId, action: AUDIT_ACTION.checkIn }, allowed),
    db
      .update(registrations)
      .set({ checkedInAt: now, checkedInBy: actorId })
      .where(allowed)
      .returning({ id: registrations.id }),
    db.select().from(registrations).where(inEvent(eventId, registrationId)),
    db
      .select()
      .from(registrationTickets)
      .where(eq(registrationTickets.registrationId, registrationId)),
  ]);
  const [row] = rows;

  return {
    created: changed.length === 1,
    found: row === undefined ? null : { row, registration: toRegistration(row, tickets) },
  };
}

export async function undoCheckIn(
  db: DrizzleD1Database,
  { actorId, eventId, registrationId }: CheckInInput,
): Promise<boolean> {
  const checkedIn = and(inEvent(eventId, registrationId), isNotNull(registrations.checkedInAt));
  const [, changed] = await db.batch([
    auditRegistrationWhen(db, { actorId, action: AUDIT_ACTION.checkInUndo }, checkedIn),
    db
      .update(registrations)
      .set({ checkedInAt: null, checkedInBy: null })
      .where(checkedIn)
      .returning({ id: registrations.id }),
  ]);

  return changed.length === 1;
}

function checkedInTo(eventId: string) {
  return and(eq(registrations.eventId, eventId), isNotNull(registrations.checkedInAt));
}

/** The last people checked in, newest first. */
export async function recentCheckIns(
  db: DrizzleD1Database,
  eventId: string,
  limit: number,
): Promise<RegistrationPage["rows"]> {
  const rows = await db
    .select()
    .from(registrations)
    .where(checkedInTo(eventId))
    .orderBy(desc(registrations.checkedInAt))
    .limit(limit);

  return withTickets(db, rows);
}

/** Tickets sold for the event, and how many of them have arrived. */
export async function countCheckIns(
  db: DrizzleD1Database,
  eventId: string,
): Promise<{ sold: number; arrived: number }> {
  const [sold, arrived] = await db.batch([
    db
      .select({ total: sum(ticketTypes.sold).mapWith(Number) })
      .from(ticketTypes)
      .where(eq(ticketTypes.eventId, eventId)),
    db
      .select({ total: sum(registrationTickets.quantity).mapWith(Number) })
      .from(registrationTickets)
      .innerJoin(registrations, eq(registrations.id, registrationTickets.registrationId))
      .where(checkedInTo(eventId)),
  ]);

  return { sold: sold[0]?.total ?? 0, arrived: arrived[0]?.total ?? 0 };
}
