// @boundary server
import { and, eq, gt, isNull, lte, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { auditLog, emails, registrations } from "~/features/events/server/db/registrations";

const REMINDER_LEAD_MS = 2 * 24 * 60 * 60_000;

const newRowId = sql`lower(hex(randomblob(16)))`;

/** Registrations with no money received or reported. Part payments are left for staff. */
const unpaid = and(
  eq(registrations.paidMinor, 0),
  isNull(registrations.paymentReportedAt),
  isNull(registrations.cancelledAt),
);

/** Email everyone whose payment is due within two days, once each. */
export async function remindUnpaid(db: DrizzleD1Database, now: Date): Promise<void> {
  const soon = new Date(now.getTime() + REMINDER_LEAD_MS);
  await db.run(sql`
    INSERT INTO ${emails} (id, registration_id, kind, created_at)
    SELECT ${newRowId}, ${registrations.id}, 'payment_reminder', ${now.getTime()}
    FROM ${registrations}
    WHERE ${and(unpaid, gt(registrations.paymentDueAt, now), lte(registrations.paymentDueAt, soon))}
    ON CONFLICT DO NOTHING
  `);
}

/** Cancel overdue registrations with their email and audit entry, all or nothing. */
export async function cancelOverdue(db: DrizzleD1Database, now: Date): Promise<number> {
  const overdue = and(unpaid, lte(registrations.paymentDueAt, now));
  const [, , cancelled] = await db.batch([
    db.run(sql`
      INSERT INTO ${emails} (id, registration_id, kind, created_at)
      SELECT ${newRowId}, ${registrations.id}, 'cancelled', ${now.getTime()}
      FROM ${registrations} WHERE ${overdue}
    `),
    db.run(sql`
      INSERT INTO ${auditLog} (id, event_id, registration_id, action, created_at)
      SELECT ${newRowId}, ${registrations.eventId}, ${registrations.id}, 'registration.payment_overdue', ${now.getTime()}
      FROM ${registrations} WHERE ${overdue}
    `),
    db
      .update(registrations)
      .set({ cancelledAt: now, cancelReason: "payment_overdue" })
      .where(overdue)
      .returning({ id: registrations.id }),
  ]);

  return cancelled.length;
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
