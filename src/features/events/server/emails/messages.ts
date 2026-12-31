// @boundary server
import { eq, inArray } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { PAYMENT_METHOD } from "~/features/events/domain/constants";
import { localized } from "~/features/events/domain/localized";
import { statusPageUrl } from "~/features/events/domain/status-paths";
import type { EventPayments, PaymentRecord } from "~/features/events/domain/types";
import { events } from "~/features/events/server/db/events";
import { registrations, registrationTickets } from "~/features/events/server/db/registrations";
import { statusSessions } from "~/features/events/server/db/status";
import { findPayments } from "~/features/events/server/payments/store";
import { createCheckinQrGif } from "~/features/events/server/services/checkin-qr";
import { STATUS_LINK_POLICY } from "~/features/events/server/status/access";
import { newSession } from "~/platform/server/access/sessions";
import { isEmailConfigured, sendEmails, type EmailMessage } from "~/platform/server/email";
import { serverLogger } from "~/platform/server/logger";
import { dateTimeFormatter, formatMoney } from "~/platform/utils/format";

import { sendPendingEmails, type PendingEmail, type SendPendingOptions } from "./outbox";

export const EVENT_EMAIL_FROM = { local: "events", name: "Người Việt SJ Events" } as const;
const QR_CONTENT_ID = "checkin-qr";

export function isEventEmailConfigured(env: Env): boolean {
  return (
    isEmailConfigured(env) &&
    env.MAILTRAP_TEMPLATE_REGISTRATION_RECEIVED.length > 0 &&
    env.MAILTRAP_TEMPLATE_PAYMENT_CONFIRMED.length > 0 &&
    env.MAILTRAP_TEMPLATE_PAYMENT_REMINDER.length > 0 &&
    env.MAILTRAP_TEMPLATE_REGISTRATION_CANCELLED.length > 0
  );
}

interface EmailFacts {
  registration: typeof registrations.$inferSelect;
  event: typeof events.$inferSelect;
  tickets: readonly (typeof registrationTickets.$inferSelect)[];
  payment: PaymentRecord | undefined;
  statusUrl: string;
}

function paymentInstructions({ cash, etransfer }: EventPayments): string {
  const items = [
    ...(etransfer.enabled && etransfer.email !== null ? [`e-Transfer to ${etransfer.email}`] : []),
    ...(cash.enabled && cash.address !== null ? [`Cash in person at ${cash.address}`] : []),
  ];

  return items.length === 0 ? "Please contact the organizers to pay." : items.join("\n");
}

const METHOD_NAMES = {
  [PAYMENT_METHOD.cash]: "Cash",
  [PAYMENT_METHOD.etransfer]: "e-Transfer",
  [PAYMENT_METHOD.other]: "Other",
} as const;

/** Build one email, or null when it can't be sent any more. */
function toMessage(env: Env, kind: PendingEmail["kind"], facts: EmailFacts): EmailMessage | null {
  const { event, payment, registration, statusUrl, tickets } = facts;
  const { currency, email, locale } = registration;

  if (email === null) {
    return null;
  }

  const shared = { from: EVENT_EMAIL_FROM, to: email };
  const variables = {
    full_name: registration.fullName,
    registration_id: registration.id,
    event_title: localized(event.title, locale, event.id, event.defaultLocale),
    status_url: statusUrl,
    locale,
  };

  const amountDue = formatMoney(registration.amountDueMinor, locale, currency);
  const payBy =
    registration.paymentDueAt === null
      ? ""
      : dateTimeFormatter(locale, event.timezone).format(registration.paymentDueAt);

  if (kind === "registration_received") {
    return {
      ...shared,
      templateId: env.MAILTRAP_TEMPLATE_REGISTRATION_RECEIVED,
      variables: {
        ...variables,
        ticket_summary: tickets
          .map(
            (ticket) =>
              `${ticket.quantity} × ${localized(ticket.label, locale, ticket.ticketTypeKey, event.defaultLocale)}`,
          )
          .join("\n"),
        amount_due: amountDue,
        payment_instructions:
          registration.amountDueMinor === 0
            ? "No payment is required for this registration."
            : paymentInstructions(event.paymentOptions),
        pay_by: payBy,
      },
    };
  }

  if (kind === "payment_reminder") {
    return {
      ...shared,
      templateId: env.MAILTRAP_TEMPLATE_PAYMENT_REMINDER,
      variables: {
        ...variables,
        amount_due: amountDue,
        payment_instructions: paymentInstructions(event.paymentOptions),
        pay_by: payBy,
      },
    };
  }

  if (kind === "cancelled") {
    return {
      ...shared,
      templateId: env.MAILTRAP_TEMPLATE_REGISTRATION_CANCELLED,
      variables: {
        ...variables,
        reason:
          registration.cancelReason === "payment_overdue"
            ? "We did not receive payment in time."
            : "The organizers cancelled it.",
      },
    };
  }

  if (payment !== undefined) {
    return {
      ...shared,
      templateId: env.MAILTRAP_TEMPLATE_PAYMENT_CONFIRMED,
      variables: {
        ...variables,
        amount: formatMoney(payment.amountMinor, locale, currency),
        method: METHOD_NAMES[payment.method],
        qr_content_id: QR_CONTENT_ID,
      },
      attachments: [
        {
          content: createCheckinQrGif(registration.id).toBase64(),
          filename: "checkin-qr.gif",
          type: "image/gif",
          disposition: "inline",
          content_id: QR_CONTENT_ID,
        },
      ],
    };
  }

  return null;
}

/** Build and send a batch, giving each email its own status link. */
async function deliver(
  env: Env,
  db: DrizzleD1Database,
  origin: string,
  batch: PendingEmail[],
): Promise<boolean[]> {
  const ids = [...new Set(batch.map((email) => email.registrationId))];
  // Not a batch, because D1 batches mix up joined columns that share a name.
  const [rows, tickets, payments] = await Promise.all([
    db
      .select({ registration: registrations, event: events })
      .from(registrations)
      .innerJoin(events, eq(events.id, registrations.eventId))
      .where(inArray(registrations.id, ids)),
    db.select().from(registrationTickets).where(inArray(registrationTickets.registrationId, ids)),
    findPayments(db, ids),
  ]);
  const links = await Promise.all(
    ids.map(async (id) => {
      const { session, tokenHash } = await newSession(STATUS_LINK_POLICY);

      return { id, session, tokenHash };
    }),
  );
  const messages = batch.map(({ kind, registrationId }) => {
    const row = rows.find(({ registration }) => registration.id === registrationId);
    const link = links.find(({ id }) => id === registrationId);

    return row === undefined || link === undefined
      ? null
      : toMessage(env, kind, {
          registration: row.registration,
          event: row.event,
          tickets: tickets.filter((ticket) => ticket.registrationId === registrationId),
          payment: payments.find((payment) => payment.registrationId === registrationId),
          statusUrl: statusPageUrl(origin, row.registration.locale, link.session.token),
        });
  });
  const ready = messages.filter((message) => message !== null);

  if (ready.length === 0) {
    return messages.map(() => false);
  }

  await db.insert(statusSessions).values(
    links.map(({ id, session, tokenHash }) => ({
      subjectId: id,
      tokenHash,
      expiresAt: session.expiresAt,
    })),
  );
  const accepted = await sendEmails(env, ready);

  return messages.map((message) => message !== null && accepted[ready.indexOf(message)] === true);
}

/** Send what is owed and log the outcome. Anything left is retried by the scheduled job. */
export async function sendEventEmails(
  env: Env,
  db: DrizzleD1Database,
  origin: string,
  options?: SendPendingOptions,
): Promise<void> {
  if (!isEventEmailConfigured(env)) {
    return;
  }

  try {
    const result = await sendPendingEmails(
      db,
      (batch) => deliver(env, db, origin, batch),
      new Date(),
      options,
    );

    if (result.retrying > 0 || result.failed > 0) {
      serverLogger.warn("Some event emails were not sent", result);
    }
  } catch (error) {
    serverLogger.error(error, "Event emails could not be sent");
  }
}
