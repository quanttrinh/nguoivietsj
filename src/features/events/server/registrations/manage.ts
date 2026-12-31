import { and, eq, inArray, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION } from "~/features/events/domain/constants";
import type { EventDetail } from "~/features/events/domain/types";
import { auditRegistrationWhen } from "~/features/events/server/db/audit";
import { emails, registrations } from "~/features/events/server/db/registrations";
import { newId } from "~/platform/utils/uuid";

import { holdUntil, unpaid } from "./holds";
import { inEvent, type RegistrationRow } from "./store";

const DAY_MS = 24 * 60 * 60_000;

interface StaffAction {
  eventId: string;
  registrationId: string;
  actorId: string;
}

type RegistrationAction =
  | typeof AUDIT_ACTION.registrationCancel
  | typeof AUDIT_ACTION.registrationCancelSelf
  | typeof AUDIT_ACTION.registrationRestore
  | typeof AUDIT_ACTION.paymentExtend;

function change(
  db: DrizzleD1Database,
  allowed: SQL | undefined,
  {
    action,
    actorId,
    values,
  }: {
    action: RegistrationAction;
    actorId: string | null;
    values: Partial<typeof registrations.$inferInsert>;
  },
) {
  return [
    auditRegistrationWhen(db, { actorId, action }, allowed),
    db.update(registrations).set(values).where(allowed).returning({ id: registrations.id }),
  ] as const;
}

/** Drop a cancellation email not sent yet, and let the new pay-by date have its own reminder. */
function forgetNotices(db: DrizzleD1Database, allowed: SQL | undefined) {
  const changed = db.select({ id: registrations.id }).from(registrations).where(allowed);

  const unsent = and(eq(emails.kind, "cancelled"), eq(emails.status, "pending"));
  const outdated = or(eq(emails.kind, "payment_reminder"), unsent);

  return db.delete(emails).where(and(inArray(emails.registrationId, changed), outdated));
}

/** Cancel, with an email to the attendee. Someone already checked in can't be cancelled. */
async function cancel(
  db: DrizzleD1Database,
  condition: SQL | undefined,
  by: Pick<Parameters<typeof change>[2], "action" | "actorId"> & { reason: "attendee" | "staff" },
  now: Date,
): Promise<boolean> {
  const allowed = and(
    condition,
    isNull(registrations.cancelledAt),
    isNull(registrations.checkedInAt),
  );
  const canEmail = and(allowed, isNotNull(registrations.email));
  const results = await db.batch([
    db.run(sql`
      INSERT INTO ${emails} (id, registration_id, kind, created_at)
      SELECT ${newId()}, ${registrations.id}, 'cancelled', ${now.getTime()}
      FROM ${registrations} WHERE ${canEmail}
    `),
    ...change(db, allowed, {
      action: by.action,
      actorId: by.actorId,
      values: { cancelledAt: now, cancelReason: by.reason },
    }),
  ]);

  return results[2].length === 1;
}

export const cancelRegistration = (
  db: DrizzleD1Database,
  { actorId, eventId, registrationId }: StaffAction,
  now: Date,
) =>
  cancel(
    db,
    inEvent(eventId, registrationId),
    { action: AUDIT_ACTION.registrationCancel, actorId, reason: "staff" },
    now,
  );

/** Attendees can cancel only until they pay or say they did. */
export const cancelOwnRegistration = (db: DrizzleD1Database, registrationId: string, now: Date) =>
  cancel(
    db,
    and(eq(registrations.id, registrationId), unpaid),
    { action: AUDIT_ACTION.registrationCancelSelf, actorId: null, reason: "attendee" },
    now,
  );

/** Restore with a new pay-by date. The database refuses when no tickets are left. */
export async function restoreRegistration(
  db: DrizzleD1Database,
  { actorId, event, row }: { actorId: string; event: EventDetail; row: RegistrationRow },
  now: Date,
): Promise<boolean> {
  const allowed = and(inEvent(event.id, row.id), isNotNull(registrations.cancelledAt));
  const results = await db.batch([
    forgetNotices(db, allowed),
    ...change(db, allowed, {
      action: AUDIT_ACTION.registrationRestore,
      actorId,
      values: {
        cancelledAt: null,
        cancelReason: null,
        paymentReportedAt: null,
        paymentDueAt: holdUntil(event, row.amountDueMinor, now),
      },
    }),
  ]);

  return results[2].length === 1;
}

/** Give more time to pay, counted from today or the current date, whichever is later. */
export async function extendPayment(
  db: DrizzleD1Database,
  { actorId, days, eventId, registrationId }: StaffAction & { days: number },
  now: Date,
): Promise<boolean> {
  const allowed = and(
    inEvent(eventId, registrationId),
    isNull(registrations.cancelledAt),
    isNotNull(registrations.paymentDueAt),
    lt(registrations.paidMinor, registrations.amountDueMinor),
  );
  const results = await db.batch([
    forgetNotices(db, allowed),
    auditRegistrationWhen(
      db,
      { actorId, action: AUDIT_ACTION.paymentExtend, details: { days } },
      allowed,
    ),
    db
      .update(registrations)
      .set({
        paymentDueAt: sql`max(${registrations.paymentDueAt}, ${now.getTime()}) + ${days * DAY_MS}`,
        // Staff looked and found no payment, so the attendee may report it again.
        paymentReportedAt: null,
      })
      .where(allowed)
      .returning({ id: registrations.id }),
  ]);

  return results[2].length === 1;
}
