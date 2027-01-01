import { and, count, desc, eq, gt, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION } from "~/features/events/domain/constants";
import { auditEntry } from "~/features/events/server/db/audit";
import { events } from "~/features/events/server/db/events";
import { emails, messages, registrations } from "~/features/events/server/db/registrations";
import { newId } from "~/platform/utils/uuid";

import { ANNOUNCEMENTS_PER_DAY } from "./outbox";

export const AUDIENCES = ["all", "paid", "unpaid"] as const;
export type Audience = (typeof AUDIENCES)[number];

const DAY_MS = 24 * 60 * 60_000;

const newRowId = sql`lower(hex(randomblob(16)))`;
const canEmail = and(isNull(registrations.cancelledAt), isNotNull(registrations.email));
const owes = lt(registrations.paidMinor, registrations.amountDueMinor);

/** Remind everyone with a confirmed place, a day ahead or earlier when a day's emails aren't enough. */
export async function remindAttendees(db: DrizzleD1Database, now: Date): Promise<void> {
  const people = db
    .select({ total: count() })
    .from(registrations)
    .where(and(eq(registrations.eventId, events.id), canEmail));
  // D1 binds numbers as decimals, so whole-number division needs the cast.
  const isSoon = and(
    eq(events.status, "published"),
    gt(events.startsAt, now),
    sql`${events.startsAt} <= ${now.getTime()} + ${DAY_MS} * (1 + ${people} / cast(${ANNOUNCEMENTS_PER_DAY} AS INTEGER))`,
  );
  const isGoing = and(
    canEmail,
    sql`${registrations.paidMinor} >= ${registrations.amountDueMinor}`,
    // The registration email already gave the date to anyone who registered today.
    lte(registrations.createdAt, new Date(now.getTime() - DAY_MS)),
  );
  await db.run(sql`
    INSERT INTO ${emails} (id, registration_id, kind, created_at)
    SELECT ${newRowId}, ${registrations.id}, 'event_reminder', ${now.getTime()}
    FROM ${events} JOIN ${registrations} ON ${registrations.eventId} = ${events.id}
    WHERE ${and(isSoon, isGoing)}
    ON CONFLICT DO NOTHING
  `);
}

/** Save a message with a copy for each attendee. They go out within the daily limit. */
export async function sendMessage(
  db: DrizzleD1Database,
  {
    actorId,
    audience,
    body,
    eventId,
    subject,
  }: {
    actorId: string;
    audience: Audience;
    body: string;
    eventId: string;
    subject: string;
  },
  now: Date,
): Promise<void> {
  const id = newId();
  const chosen = { all: undefined, paid: sql`NOT ${owes}`, unpaid: owes }[audience];

  await db.batch([
    db.insert(messages).values({ id, eventId, subject, body, createdAt: now }),
    db.run(sql`
      INSERT INTO ${emails} (id, registration_id, kind, message_id, created_at)
      SELECT ${newRowId}, ${registrations.id}, 'message', ${id}, ${now.getTime()}
      FROM ${registrations}
      WHERE ${and(eq(registrations.eventId, eventId), canEmail, chosen)}
    `),
    auditEntry(db, { eventId, actorId, action: AUDIT_ACTION.messageSend, details: { subject } }),
  ]);
}

/** Save a no-reply message for one registration. */
export async function sendRegistrationMessage(
  db: DrizzleD1Database,
  {
    actorId,
    body,
    eventId,
    registrationId,
    subject,
  }: {
    actorId: string;
    body: string;
    eventId: string;
    registrationId: string;
    subject: string;
  },
  now: Date,
): Promise<"queued" | "event_not_found" | "not_found" | "no_email"> {
  const [eventRows, [registration]] = await db.batch([
    db.select({ id: events.id }).from(events).where(eq(events.id, eventId)),
    db
      .select({ id: registrations.id, email: registrations.email })
      .from(registrations)
      .where(and(eq(registrations.eventId, eventId), eq(registrations.id, registrationId))),
  ]);

  if (eventRows.length === 0) {
    return "event_not_found";
  }

  if (registration === undefined) {
    return "not_found";
  }

  if (registration.email === null) {
    return "no_email";
  }

  const id = newId();

  await db.batch([
    db.insert(messages).values({ id, eventId, registrationId, subject, body, createdAt: now }),
    db.insert(emails).values({
      id: newId(),
      registrationId,
      kind: "message",
      messageId: id,
      createdAt: now,
    }),
    auditEntry(db, {
      eventId,
      registrationId,
      actorId,
      action: AUDIT_ACTION.registrationEmail,
      details: { subject },
    }),
  ]);

  return "queued";
}

function countOf(status: (typeof emails.$inferSelect)["status"]) {
  return sql<number>`count(*) FILTER (WHERE ${emails.status} = ${status})`.mapWith(Number);
}

/** Every message for an event, newest first, with how far each one got. */
export function listMessages(db: DrizzleD1Database, eventId: string) {
  return db
    .select({
      id: messages.id,
      subject: messages.subject,
      body: messages.body,
      createdAt: messages.createdAt,
      sent: countOf("sent"),
      waiting: countOf("pending"),
      failed: countOf("failed"),
    })
    .from(messages)
    .leftJoin(emails, eq(emails.messageId, messages.id))
    .where(and(eq(messages.eventId, eventId), isNull(messages.registrationId)))
    .groupBy(messages.id)
    .orderBy(desc(messages.createdAt));
}

/** Join-free query for how many people each audience has, safe inside `db.batch()`. */
export function countAudienceQuery(db: DrizzleD1Database, eventId: string) {
  return db
    .select({ all: count(), unpaid: sql<number>`count(*) FILTER (WHERE ${owes})`.mapWith(Number) })
    .from(registrations)
    .where(and(eq(registrations.eventId, eventId), canEmail));
}

export function toAudienceCounts(
  rows: readonly { all: number; unpaid: number }[],
): Record<Audience, number> {
  const { all, unpaid } = rows[0] ?? { all: 0, unpaid: 0 };

  return { all, unpaid, paid: all - unpaid };
}
