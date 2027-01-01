import { and, desc, eq, exists, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION } from "~/features/events/domain/constants";
import type { PaymentMethod, PaymentRecord } from "~/features/events/domain/types";
import { auditRegistrationWhen } from "~/features/events/server/db/audit";
import { emails, payments, registrations } from "~/features/events/server/db/registrations";
import { inEvent } from "~/features/events/server/registrations/store";
import { newId } from "~/platform/utils/uuid";

function toPayment(row: typeof payments.$inferSelect, currency: string): PaymentRecord {
  return {
    id: row.id,
    registrationId: row.registrationId,
    amountMinor: row.amountMinor - row.refundedMinor,
    currency,
    method: row.method,
    confirmedBy: row.recordedBy,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Join-free query for completed payments, safe to run inside `db.batch()`. */
export function completedPaymentsQuery(db: DrizzleD1Database, registrationIds: readonly string[]) {
  return db
    .select()
    .from(payments)
    .where(
      and(
        sql`${payments.registrationId} IN (SELECT value FROM json_each(${JSON.stringify(registrationIds)}))`,
        eq(payments.status, "completed"),
      ),
    )
    .orderBy(desc(payments.createdAt), desc(payments.id));
}

export function latestPayments(
  rows: readonly (typeof payments.$inferSelect)[],
  currencyFor: (registrationId: string) => string,
): PaymentRecord[] {
  const latest = new Map<string, PaymentRecord>();

  for (const row of rows) {
    if (!latest.has(row.registrationId)) {
      latest.set(row.registrationId, toPayment(row, currencyFor(row.registrationId)));
    }
  }

  return [...latest.values()];
}

/** Latest completed payment for each registration. */
async function findPayments(
  db: DrizzleD1Database,
  registrationIds: readonly string[],
): Promise<PaymentRecord[]> {
  if (registrationIds.length === 0) {
    return [];
  }

  const rows = await db
    .select({ payment: payments, currency: registrations.currency })
    .from(payments)
    .innerJoin(registrations, eq(registrations.id, payments.registrationId))
    .where(
      and(inArray(payments.registrationId, [...registrationIds]), eq(payments.status, "completed")),
    )
    .orderBy(desc(payments.createdAt), desc(payments.id));
  const latest = new Map<string, PaymentRecord>();

  for (const { payment, currency } of rows) {
    if (!latest.has(payment.registrationId)) {
      latest.set(payment.registrationId, toPayment(payment, currency));
    }
  }

  return [...latest.values()];
}

async function findPayment(
  db: DrizzleD1Database,
  registrationId: string,
): Promise<PaymentRecord | null> {
  const [payment] = await findPayments(db, [registrationId]);

  return payment ?? null;
}

export interface PaymentInput {
  eventId: string;
  registrationId: string;
  method: PaymentMethod;
  note: string | null;
  actorId: string;
}

/** Record what is still owed, with its email and audit entry. Does nothing when it is already paid. */
async function payBalance(db: DrizzleD1Database, input: PaymentInput): Promise<boolean> {
  const id = newId();
  const { actorId, eventId, method, note, registrationId } = input;
  const now = Date.now();
  const registration = inEvent(eventId, registrationId);
  const owed = and(registration, gt(registrations.amountDueMinor, registrations.paidMinor));
  const saved = db.select({ id: payments.id }).from(payments).where(eq(payments.id, id));
  const recorded = and(registration, exists(saved));
  const canEmail = and(recorded, isNotNull(registrations.email), isNull(registrations.cancelledAt));
  const [inserted] = await db.batch([
    db.all(sql`
      INSERT INTO ${payments} (id, registration_id, method, amount_minor, note, recorded_by, created_at, updated_at)
      SELECT ${id}, ${registrations.id}, ${method}, ${registrations.amountDueMinor} - ${registrations.paidMinor},
        ${note}, ${actorId}, ${now}, ${now}
      FROM ${registrations}
      WHERE ${owed}
      RETURNING id
    `),
    auditRegistrationWhen(
      db,
      {
        actorId,
        action: AUDIT_ACTION.paymentConfirm,
        details: { method, ...(note === null ? {} : { note }) },
      },
      recorded,
    ),
    db.run(sql`
      INSERT INTO ${emails} (id, registration_id, kind, created_at)
      SELECT ${newId()}, ${registrations.id}, 'payment_confirmed', ${now}
      FROM ${registrations}
      WHERE ${canEmail}
    `),
  ]);

  return inserted.length === 1;
}

/** Confirm full payment, or change the method and note of the one already recorded. */
export async function confirmPayment(
  db: DrizzleD1Database,
  input: PaymentInput,
): Promise<{ payment: PaymentRecord; created: boolean } | null> {
  const created = await payBalance(db, input);
  const payment = await findPayment(db, input.registrationId);

  if (payment === null || created) {
    return payment === null ? null : { payment, created };
  }

  const { actorId, eventId, method, note, registrationId } = input;
  await db.batch([
    db
      .update(payments)
      .set({ method, note, recordedBy: actorId })
      .where(eq(payments.id, payment.id)),
    auditRegistrationWhen(
      db,
      {
        actorId,
        action: AUDIT_ACTION.paymentUpdate,
        details: { method, ...(note === null ? {} : { note }) },
      },
      inEvent(eventId, registrationId),
    ),
  ]);
  const updated = await findPayment(db, registrationId);

  return updated === null ? null : { payment: updated, created: false };
}

/** Remove the payments staff recorded, with an audit entry in the same transaction. */
export async function removePayments(
  db: DrizzleD1Database,
  {
    actorId,
    eventId,
    registrationId,
  }: Pick<PaymentInput, "actorId" | "eventId" | "registrationId">,
): Promise<boolean> {
  const registration = inEvent(eventId, registrationId);
  const recorded = db
    .select({ id: payments.id })
    .from(payments)
    .innerJoin(registrations, eq(registrations.id, payments.registrationId))
    .where(and(registration, isNull(payments.provider)));
  const wasPaid = and(registration, exists(recorded));
  const [, removed] = await db.batch([
    auditRegistrationWhen(db, { actorId, action: AUDIT_ACTION.paymentUnconfirm }, wasPaid),
    db.delete(payments).where(inArray(payments.id, recorded)).returning({ id: payments.id }),
  ]);

  return removed.length > 0;
}

/** Record that staff gave back all the money due, newest payment first. */
export async function refundPayments(
  db: DrizzleD1Database,
  {
    actorId,
    eventId,
    registrationId,
  }: Pick<PaymentInput, "actorId" | "eventId" | "registrationId">,
): Promise<boolean> {
  const refundDue = sql`${registrations.paidMinor} - iif(${registrations.cancelledAt} IS NULL, ${registrations.amountDueMinor}, 0)`;
  const allowed = and(inEvent(eventId, registrationId), sql`${refundDue} > 0`);
  const [, refunded] = await db.batch([
    auditRegistrationWhen(db, { actorId, action: AUDIT_ACTION.paymentRefund }, allowed),
    db.all(sql`
      UPDATE payments SET
        refunded_minor = refunded_minor + min(amount_minor - refunded_minor, owed.remaining),
        updated_at = ${Date.now()}
      FROM (
        SELECT p.id, ${refundDue} - coalesce(sum(p.amount_minor - p.refunded_minor) OVER (
          ORDER BY p.created_at DESC, p.id DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
        ), 0) AS remaining
        FROM payments p JOIN registrations ON registrations.id = p.registration_id
        WHERE ${allowed} AND p.status = 'completed'
      ) AS owed
      WHERE payments.id = owed.id AND owed.remaining > 0 AND payments.amount_minor > payments.refunded_minor
      RETURNING payments.id
    `),
  ]);

  return refunded.length > 0;
}
