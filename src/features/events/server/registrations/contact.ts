import { and, eq, isNull, ne, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION } from "~/features/events/domain/constants";
import { auditRegistrationWhen } from "~/features/events/server/db/audit";
import { auditLog, emails, registrations } from "~/features/events/server/db/registrations";
import { statusCodes, statusSessions } from "~/features/events/server/db/status";
import { hashToken } from "~/platform/server/access/sessions";
import { newId } from "~/platform/utils/uuid";

/** Each change of address sends an email, so repeats would use up the daily limit. */
const MAX_CHANGES = 5;

/**
 * Let an attendee fix their email or phone. A phone number can be changed but not added or removed.
 *
 * A new address gets the registration email, and links and codes sent to the old one stop working.
 */
export async function changeContact(
  db: DrizzleD1Database,
  {
    email,
    phone,
    registrationId,
    token,
  }: { email: string; phone: string | null; registrationId: string; token: string },
  now: Date,
): Promise<boolean> {
  const changes = db
    .select({ total: sql`count(*)` })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.registrationId, registrationId),
        eq(auditLog.action, AUDIT_ACTION.registrationContact),
      ),
    );
  const editable = and(
    eq(registrations.id, registrationId),
    isNull(registrations.cancelledAt),
    isNull(registrations.checkedInAt),
  );
  const isNewEmail = sql`${registrations.email} IS NOT ${email}`;
  const isNewPhone =
    phone === null
      ? sql`0`
      : sql`${registrations.phone} IS NOT NULL AND ${registrations.phone} IS NOT ${phone}`;
  const actuallyChanged = sql`(${isNewEmail} OR ${isNewPhone})`;
  const allowed = and(editable, sql`${changes} < ${MAX_CHANGES}`, actuallyChanged);
  const emailChanged = and(allowed, isNewEmail);
  const moved = db.select({ id: registrations.id }).from(registrations).where(emailChanged);
  const results = await db.batch([
    // Kept but expired, because the daily limit counts them.
    db
      .update(statusCodes)
      .set({ expiresAt: now })
      .where(sql`${statusCodes.subjectId} IN ${moved}`),
    db
      .delete(statusSessions)
      .where(
        and(
          sql`${statusSessions.subjectId} IN ${moved}`,
          ne(statusSessions.tokenHash, await hashToken(token)),
        ),
      ),
    db.run(sql`
      INSERT INTO ${emails} (id, registration_id, kind, created_at)
      SELECT ${newId()}, ${registrations.id},
        iif(${registrations.paidMinor} > 0 AND ${registrations.paidMinor} >= ${registrations.amountDueMinor}, 'payment_confirmed', 'registration_received'),
        ${now.getTime()}
      FROM ${registrations} WHERE ${emailChanged}
    `),
    auditRegistrationWhen(db, { actorId: null, action: AUDIT_ACTION.registrationContact }, allowed),
    // Identical retries succeed without writing an audit entry or using up the change limit.
    db
      .select({ id: registrations.id })
      .from(registrations)
      .where(and(editable, sql`NOT (${actuallyChanged})`)),
    db
      .update(registrations)
      .set({
        email,
        ...(phone === null
          ? {}
          : { phone: sql`iif(${registrations.phone} IS NULL, NULL, ${phone})` }),
      })
      .where(allowed)
      .returning({ id: registrations.id }),
  ]);

  return results[4].length === 1 || results[5].length === 1;
}
