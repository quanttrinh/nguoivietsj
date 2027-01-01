import { and, inArray, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { events, ticketTypes } from "~/features/events/server/db/events";
import { registrations } from "~/features/events/server/db/registrations";
import { statusCodes, statusSessions } from "~/features/events/server/db/status";
import { CODE_POLICY } from "~/platform/server/access/codes";
import { idempotencyKeys } from "~/platform/server/db/idempotency";

/** Registration data is kept for three calendar months after the event ends. */
export const REGISTRATION_RETENTION_MONTHS = 3;

function monthsAgo(months: number, now: Date): Date {
  const result = new Date(now);
  const day = result.getUTCDate();

  // Set day to 1 first so month subtraction cannot overflow into the next month.
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() - months);

  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();

  result.setUTCDate(Math.min(day, lastDay));

  return result;
}

/** Cutoff used to find events whose registration retention period has elapsed. */
export function registrationRetentionCutoff(now: Date): Date {
  return monthsAgo(REGISTRATION_RETENTION_MONTHS, now);
}

/** Remove expired status access, then old registrations after saving what the event achieved. */
export async function runEventMaintenance(database: D1Database, now: Date): Promise<void> {
  const db = drizzle(database);
  const codeCutoff = new Date(now.getTime() - CODE_POLICY.dailyWindowMs);
  const cutoff = registrationRetentionCutoff(now);
  const expired = db
    .select({ id: events.id })
    .from(events)
    .where(
      and(
        // Events don't need an end time, but their registrations still expire.
        sql`coalesce(${events.endsAt}, ${events.startsAt}) <= ${cutoff.getTime()}`,
        sql`EXISTS (SELECT 1 FROM ${registrations} WHERE ${registrations.eventId} = ${events.id})`,
      ),
    );

  await db.batch([
    db.delete(idempotencyKeys).where(lte(idempotencyKeys.expiresAt, now)),
    db.delete(statusSessions).where(lte(statusSessions.expiresAt, now)),
    db.delete(statusCodes).where(lte(statusCodes.createdAt, codeCutoff)),
    db
      .update(events)
      .set({
        totals: sql`(
          SELECT json_object(
            'registrations', count(*),
            'cancelled', count(${registrations.cancelledAt}),
            'checkedIn', count(${registrations.checkedInAt}),
            'paidMinor', coalesce(sum(${registrations.paidMinor}), 0),
            'tickets', (
              SELECT json(json_group_object(${ticketTypes.key}, ${ticketTypes.sold}))
              FROM ${ticketTypes} WHERE ${ticketTypes.eventId} = ${events.id}
            )
          )
          FROM ${registrations} WHERE ${registrations.eventId} = ${events.id}
        )`,
      })
      .where(inArray(events.id, expired)),
    // Tickets, payments, emails, status access and audit entries go with their registration.
    db.delete(registrations).where(inArray(registrations.eventId, expired)),
  ]);
}
