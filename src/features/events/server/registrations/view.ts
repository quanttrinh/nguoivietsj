import { and, eq, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import type {
  AnswerFieldView,
  CheckinRecord,
  EventDetail,
  PaymentRecord,
  RegistrationRecord,
  StaffEvent,
} from "~/features/events/domain/types";
import { formVersions } from "~/features/events/server/db/events";
import { registrations, registrationTickets } from "~/features/events/server/db/registrations";
import { registrationEmailsQuery, toEmailSummary } from "~/features/events/server/emails/outbox";
import {
  activeRegistrations,
  eventQueries,
  toEventDetail,
} from "~/features/events/server/events/store";
import { completedPaymentsQuery, latestPayments } from "~/features/events/server/payments/store";
import { answerFieldsFromSchema } from "~/features/events/server/services/registration-answer-fields";

import { inEvent, toRegistration, type RegistrationRow } from "./store";

export function isPaid(row: RegistrationRow) {
  return row.paidMinor >= row.amountDueMinor;
}

/** Only a paid registration that still stands gets a check-in code. */
export function canCheckIn({ paid, registration }: RegistrationView) {
  return paid && registration.state !== "cancelled";
}

export function toCheckin(row: RegistrationRow): CheckinRecord | null {
  return row.checkedInAt === null
    ? null
    : { registrationId: row.id, checkedInAt: row.checkedInAt.toISOString() };
}

/** Everything the staff and attendee pages show about one registration. */
export interface RegistrationView {
  event: StaffEvent<EventDetail>;
  registration: RegistrationRecord;
  payment: PaymentRecord | null;
  checkin: Pick<CheckinRecord, "checkedInAt"> | null;
  answerFields: readonly AnswerFieldView[];
  amountDue: number;
  currency: string;
  paid: boolean;
}

function registrationViewQueries(db: DrizzleD1Database, eventId: string, registrationId: string) {
  return [
    ...eventQueries(db, eventId),
    db
      .select({ total: sql<number>`count(*)` })
      .from(registrations)
      .where(activeRegistrations(eventId)),
    db.select().from(registrations).where(inEvent(eventId, registrationId)),
    db
      .select()
      .from(registrationTickets)
      .where(eq(registrationTickets.registrationId, registrationId)),
    completedPaymentsQuery(db, [registrationId]),
    db
      .select()
      .from(formVersions)
      .where(
        and(
          eq(formVersions.eventId, eventId),
          eq(
            formVersions.version,
            sql`(SELECT ${registrations.formVersion} FROM ${registrations} WHERE ${inEvent(eventId, registrationId)})`,
          ),
        ),
      ),
  ] as const;
}

type ViewBatchResult = Awaited<ReturnType<typeof runRegistrationViewBatch>>;

function runRegistrationViewBatch(db: DrizzleD1Database, eventId: string, registrationId: string) {
  return db.batch([...registrationViewQueries(db, eventId, registrationId)]);
}

function buildRegistrationView([
  eventRows,
  slugs,
  types,
  counts,
  regRows,
  tickets,
  paymentRows,
  forms,
]: ViewBatchResult): RegistrationView | "event_not_found" | "registration_not_found" {
  const [eventRow] = eventRows;

  if (eventRow === undefined) {
    return "event_not_found";
  }

  const [row] = regRows;

  if (row === undefined) {
    return "registration_not_found";
  }

  const event: StaffEvent<EventDetail> = {
    ...toEventDetail(eventRow, slugs, types),
    registrationCount: counts[0]?.total ?? 0,
  };
  const registration = toRegistration(row, tickets);
  const [payment] = latestPayments(paymentRows, () => row.currency);
  const [form] = forms;
  const checkin = toCheckin(row);

  return {
    event,
    registration,
    payment: payment ?? null,
    checkin: checkin === null ? null : { checkedInAt: checkin.checkedInAt },
    answerFields: form === undefined ? [] : answerFieldsFromSchema(form.schema),
    amountDue: row.amountDueMinor,
    currency: row.currency,
    paid: isPaid(row),
  };
}

export async function loadRegistrationView(
  db: DrizzleD1Database,
  eventId: string,
  registrationId: string,
): Promise<RegistrationView | "event_not_found" | "registration_not_found"> {
  const results = await runRegistrationViewBatch(db, eventId, registrationId);

  return buildRegistrationView(results);
}

export async function loadRegistrationDetail(
  db: DrizzleD1Database,
  eventId: string,
  registrationId: string,
): Promise<
  | (RegistrationView & { emails: ReturnType<typeof toEmailSummary>[] })
  | "event_not_found"
  | "registration_not_found"
> {
  const [eventRows, slugs, types, counts, regRows, tickets, paymentRows, forms, emailRows] =
    await db.batch([
      ...registrationViewQueries(db, eventId, registrationId),
      registrationEmailsQuery(db, registrationId),
    ]);
  const view = buildRegistrationView([
    eventRows,
    slugs,
    types,
    counts,
    regRows,
    tickets,
    paymentRows,
    forms,
  ]);

  if (typeof view === "string") {
    return view;
  }

  return {
    ...view,
    emails: emailRows.map((email) => toEmailSummary(email)),
  };
}
