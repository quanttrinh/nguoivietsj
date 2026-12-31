import { and, eq, gt, isNotNull, isNull, lte, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION } from "~/features/events/domain/constants";
import { paymentDeadline } from "~/features/events/domain/registration-state";
import type { EventDetail } from "~/features/events/domain/types";
import { auditLog, emails, registrations } from "~/features/events/server/db/registrations";

const DAY_MS = 24 * 60 * 60_000;
const REMINDER_LEAD_MS = 2 * DAY_MS;

const newRowId = sql`lower(hex(randomblob(16)))`;

/** Registrations with no money received or reported. Part payments are left for staff. */
export const unpaid = and(
  // A literal, because SQLite can't use the partial index with a bound value.
  sql`${registrations.paidMinor} = 0`,
  isNull(registrations.paymentReportedAt),
  isNull(registrations.cancelledAt),
);

/** Pay-by date for a registration made or restored now. */
export const holdUntil = (event: EventDetail, amountDueMinor: number, now: Date) => {
  const { paymentHoldDays: holdDays, startsAt } = event;

  return paymentDeadline({
    amountDueMinor,
    holdDays,
    startsAt: startsAt === null ? null : new Date(startsAt),
    now,
  });
};

/** Email everyone whose payment is due within two days, once each. */
export async function remindUnpaid(db: DrizzleD1Database, now: Date): Promise<void> {
  const soon = new Date(now.getTime() + REMINDER_LEAD_MS);
  const yesterday = new Date(now.getTime() - DAY_MS);
  const dueSoon = and(
    unpaid,
    isNotNull(registrations.email),
    // The registration email already gave the date to anyone who registered today.
    lte(registrations.createdAt, yesterday),
    gt(registrations.paymentDueAt, now),
    lte(registrations.paymentDueAt, soon),
  );
  await db.run(sql`
    INSERT INTO ${emails} (id, registration_id, kind, created_at)
    SELECT ${newRowId}, ${registrations.id}, 'payment_reminder', ${now.getTime()}
    FROM ${registrations}
    WHERE ${dueSoon}
    ON CONFLICT DO NOTHING
  `);
}

/** Cancel overdue registrations with their email and audit entry, all or nothing. */
export async function cancelOverdue(
  db: DrizzleD1Database,
  now: Date,
): Promise<{ id: string; eventId: string }[]> {
  const overdue = and(unpaid, lte(registrations.paymentDueAt, now));
  const canEmail = and(overdue, isNotNull(registrations.email));
  const results = await db.batch([
    db.run(sql`
      INSERT INTO ${emails} (id, registration_id, kind, created_at)
      SELECT ${newRowId}, ${registrations.id}, 'cancelled', ${now.getTime()}
      FROM ${registrations} WHERE ${canEmail}
    `),
    db.run(sql`
      INSERT INTO ${auditLog} (id, event_id, registration_id, action, created_at)
      SELECT ${newRowId}, ${registrations.eventId}, ${registrations.id}, ${AUDIT_ACTION.registrationOverdue}, ${now.getTime()}
      FROM ${registrations} WHERE ${overdue}
    `),
    db
      .update(registrations)
      .set({ cancelledAt: now, cancelReason: "payment_overdue" })
      .where(overdue)
      .returning({ id: registrations.id, eventId: registrations.eventId }),
  ]);

  return results[2];
}

/** Record that the attendee says they paid. Returns false when it no longer applies. */
export async function reportPayment(
  db: DrizzleD1Database,
  registrationId: string,
  now: Date,
): Promise<boolean> {
  const reported = await db
    .update(registrations)
    .set({ paymentReportedAt: now })
    .where(and(eq(registrations.id, registrationId), gt(registrations.amountDueMinor, 0), unpaid))
    .returning({ id: registrations.id });

  return reported.length === 1;
}
