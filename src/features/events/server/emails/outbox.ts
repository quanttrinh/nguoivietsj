import { and, asc, count, eq, gt, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { events } from "~/features/events/server/db/events";
import { emails, messages, registrations } from "~/features/events/server/db/registrations";

/** Small enough to build within the free plan's 10 ms of CPU. */
const BATCH_SIZE = 20;
/** Mailtrap allows 150 a day on the free plan. The other 40 are kept for codes. */
const DAILY_MAX = 110;
/** Reminders and messages can wait, so they leave room for people registering or paying. */
export const ANNOUNCEMENTS_PER_DAY = 80;
const DAY_MS = 24 * 60 * 60_000;
const isAnnouncement = inArray(emails.kind, ["event_reminder", "message"]);
const MAX_ATTEMPTS = 5;
const FIRST_RETRY_MS = 5 * 60_000;

export type PendingEmail = Pick<
  typeof emails.$inferSelect,
  "id" | "registrationId" | "kind" | "messageId"
>;

/** Deliver emails in one request and return whether each was accepted, in order. */
export type SendEmails = (batch: PendingEmail[]) => Promise<boolean[]>;

export interface SendPendingOptions {
  /** Send only this registration's emails, right after the change that caused them. */
  registrationId?: string;
}

/**
 * Claim and send emails that are due. Over the daily limit they wait without using up an attempt.
 *
 * Claiming sets the next retry first, so a crash or failed send needs no cleanup.
 */
export async function sendPendingEmails(
  db: DrizzleD1Database,
  send: SendEmails,
  now: Date,
  { registrationId }: SendPendingOptions = {},
): Promise<{ sent: number; retrying: number; failed: number }> {
  const due = and(
    // A literal, because SQLite can't use the partial index with a bound value.
    sql`${emails.status} = 'pending'`,
    or(isNull(emails.retryAt), lte(emails.retryAt, now)),
    registrationId === undefined ? undefined : eq(emails.registrationId, registrationId),
  );
  const sentToday = sql`(SELECT count(*) FROM ${emails} WHERE status = 'sent' AND sent_at > ${now.getTime() - DAY_MS})`;
  const next = db
    .select({ id: emails.id })
    .from(emails)
    .where(
      and(
        due,
        lt(emails.attempts, MAX_ATTEMPTS),
        sql`${sentToday} <= iif(${isAnnouncement}, ${ANNOUNCEMENTS_PER_DAY}, ${DAILY_MAX}) - ${BATCH_SIZE}`,
      ),
    )
    .orderBy(isAnnouncement, eq(emails.kind, "payment_reminder"), asc(emails.createdAt))
    .limit(BATCH_SIZE);

  const isSettled = or(isNotNull(registrations.cancelledAt), gt(registrations.paidMinor, 0));
  const settled = db.select({ id: registrations.id }).from(registrations).where(isSettled);
  const isOver = or(isNotNull(registrations.cancelledAt), lte(events.startsAt, now));
  const over = db
    .select({ id: registrations.id })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(isOver);
  const pointless = and(
    due,
    or(
      and(eq(emails.kind, "payment_reminder"), inArray(emails.registrationId, settled)),
      and(eq(emails.kind, "event_reminder"), inArray(emails.registrationId, over)),
    ),
  );

  const [, failed, claimed] = await db.batch([
    // A reminder is pointless once someone paid, said so or was cancelled, or the event started.
    db.delete(emails).where(pointless),
    db
      .update(emails)
      .set({ status: "failed" })
      .where(and(due, sql`${emails.attempts} >= ${MAX_ATTEMPTS}`))
      .returning({ id: emails.id }),
    db
      .update(emails)
      .set({
        attempts: sql`${emails.attempts} + 1`,
        // Waits 5 minutes, then four times longer after each attempt.
        retryAt: sql`${now.getTime()} + ${FIRST_RETRY_MS} * (1 << (2 * ${emails.attempts}))`,
      })
      .where(inArray(emails.id, next))
      .returning({
        id: emails.id,
        registrationId: emails.registrationId,
        kind: emails.kind,
        messageId: emails.messageId,
      }),
  ]);

  if (claimed.length === 0) {
    return { sent: 0, retrying: 0, failed: failed.length };
  }

  const accepted = await send(claimed);
  const sentIds = claimed.filter((_, index) => accepted[index] === true).map((email) => email.id);

  if (sentIds.length > 0) {
    await db
      .update(emails)
      .set({ status: "sent", sentAt: now, retryAt: null })
      .where(inArray(emails.id, sentIds));
  }

  return {
    sent: sentIds.length,
    retrying: claimed.length - sentIds.length,
    failed: failed.length,
  };
}

/** Emails that haven't reached people yet, for one event. */
export async function countUnsentEmails(
  db: DrizzleD1Database,
  eventId: string,
): Promise<{ waiting: number; failed: number }> {
  const rows = await db
    .select({ status: emails.status, total: count() })
    .from(emails)
    .innerJoin(registrations, eq(registrations.id, emails.registrationId))
    .where(and(eq(registrations.eventId, eventId), inArray(emails.status, ["pending", "failed"])))
    .groupBy(emails.status);
  function totalOf(status: string) {
    return rows.find((row) => row.status === status)?.total ?? 0;
  }

  return { waiting: totalOf("pending"), failed: totalOf("failed") };
}

/** Every email for one registration, oldest first. */
export function registrationEmailsQuery(db: DrizzleD1Database, registrationId: string) {
  return db
    .select({
      id: emails.id,
      kind: emails.kind,
      status: emails.status,
      sentAt: emails.sentAt,
      subject: sql<
        string | null
      >`(SELECT ${messages.subject} FROM ${messages} WHERE ${messages.id} = ${emails.messageId})`,
    })
    .from(emails)
    .where(eq(emails.registrationId, registrationId))
    .orderBy(asc(emails.createdAt));
}

export function toEmailSummary({
  id,
  kind,
  sentAt,
  status,
  subject,
}: {
  id: string;
  kind: typeof emails.$inferSelect.kind;
  status: typeof emails.$inferSelect.status;
  sentAt: Date | null;
  subject: string | null;
}) {
  return { id, kind, status, sentAt: sentAt?.toISOString() ?? null, subject };
}
