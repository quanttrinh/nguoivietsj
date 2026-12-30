// @boundary server
import { and, gte, isNotNull, isNull } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION } from "~/features/events/domain/constants";
import { auditRegistrationWhen } from "~/features/events/server/db/audit";
import { registrations } from "~/features/events/server/db/registrations";
import { inEvent } from "~/features/events/server/registrations/store";

interface CheckInInput {
  eventId: string;
  registrationId: string;
  actorId: string;
}

/** Check in a paid registration once. Returns false when nothing changed. */
export async function checkIn(
  db: DrizzleD1Database,
  { actorId, eventId, registrationId }: CheckInInput,
  now: Date,
): Promise<boolean> {
  const allowed = and(
    inEvent(eventId, registrationId),
    isNull(registrations.checkedInAt),
    isNull(registrations.cancelledAt),
    gte(registrations.paidMinor, registrations.amountDueMinor),
  );
  const [, changed] = await db.batch([
    auditRegistrationWhen(db, { actorId, action: AUDIT_ACTION.checkIn }, allowed),
    db
      .update(registrations)
      .set({ checkedInAt: now, checkedInBy: actorId })
      .where(allowed)
      .returning({ id: registrations.id }),
  ]);

  return changed.length === 1;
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
