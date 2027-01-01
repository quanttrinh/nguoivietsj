import { eq, inArray } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { localized } from "~/features/events/domain/localized";
import { statusPageUrl } from "~/features/events/domain/status-paths";
import type { EventPayments, PaymentRecord } from "~/features/events/domain/types";
import { events } from "~/features/events/server/db/events";
import {
  messages,
  registrations,
  type registrationTickets,
} from "~/features/events/server/db/registrations";
import { statusSessions } from "~/features/events/server/db/status";
import { completedPaymentsQuery, latestPayments } from "~/features/events/server/payments/store";
import { ticketsForQuery } from "~/features/events/server/registrations/store";
import { createCheckinQrGif } from "~/features/events/server/services/checkin-qr";
import { STATUS_LINK_POLICY } from "~/features/events/server/status/access";
import { defaultLocale, isLocale, type Locale } from "~/platform/i18n/locales";
import { newSession } from "~/platform/server/access/sessions";
import {
  isEmailConfigured,
  sendEmails,
  type EmailContent,
  type EmailMessage,
} from "~/platform/server/email";
import { dateTimeFormatter, formatMoney } from "~/platform/utils/format";

import { sendPendingEmails, type PendingEmail, type SendPendingOptions } from "./outbox";
import { EVENT_EMAIL_TEXT, type EventEmailText } from "./text";

export const EVENT_EMAIL_FROM = { local: "no-reply", name: "Người Việt SJ Events" } as const;
const QR_CONTENT_ID = "checkin-qr";

interface EmailFacts {
  registration: typeof registrations.$inferSelect;
  event: typeof events.$inferSelect;
  tickets: readonly (typeof registrationTickets.$inferSelect)[];
  payment: PaymentRecord | undefined;
  message: typeof messages.$inferSelect | undefined;
  statusUrl: string;
}

function paymentInstructions(text: EventEmailText, { cash, etransfer }: EventPayments): string {
  const items = [
    ...(etransfer.enabled && etransfer.email !== null ? [text.payByTransfer(etransfer.email)] : []),
    ...(cash.enabled && cash.address !== null ? [text.payByCash(cash.address)] : []),
  ];

  return items.length === 0 ? text.askOrganizers : items.join("\n");
}

type KindContent = Omit<EmailContent, "locale" | "subject" | "greeting" | "button">;

/** The part of an email that depends on what happened, or null when it can't be sent any more. */
function kindContent(
  kind: PendingEmail["kind"],
  { event, message, payment, registration, tickets }: EmailFacts,
  { eventTitle, locale, text }: { eventTitle: string; locale: Locale; text: EventEmailText },
): KindContent | null {
  function money(amountMinor: number) {
    return formatMoney(amountMinor, locale, registration.currency);
  }
  const id = { label: text.registrationId, value: registration.id };
  const instructions = paymentInstructions(text, event.paymentOptions);
  const payBy =
    registration.paymentDueAt === null
      ? null
      : dateTimeFormatter(locale, event.timezone).format(registration.paymentDueAt);

  switch (kind) {
    case "registration_received": {
      const isFree = registration.amountDueMinor === 0;
      const ticketLines = tickets.map(
        ({ label, quantity, ticketTypeKey }) =>
          `${quantity} × ${localized(label, locale, ticketTypeKey, event.defaultLocale)}`,
      );

      return {
        heading: text.received.heading,
        paragraphs: [text.received.body(eventTitle), text.received.status],
        rows: [
          id,
          { label: text.tickets, value: ticketLines.join("\n") },
          { label: text.amountDue, value: money(registration.amountDueMinor) },
          ...(payBy === null ? [] : [{ label: text.payBy, value: payBy }]),
        ],
        note: { title: text.payment, text: isFree ? text.nothingToPay : instructions },
        footer: text.linkLifetime,
      };
    }
    case "payment_reminder": {
      return {
        heading: text.reminder.heading,
        paragraphs: [
          text.reminder.body(eventTitle, money(registration.amountDueMinor)),
          ...(payBy === null ? [] : [text.reminder.deadline(payBy)]),
          text.reminder.alreadyPaid,
        ],
        note: { title: text.payment, text: instructions },
      };
    }
    case "cancelled": {
      const reasons = {
        attendee: text.cancelled.byYou,
        payment_overdue: text.cancelled.overdue,
        staff: text.cancelled.byOrganizers,
      };

      return {
        heading: text.cancelled.heading,
        paragraphs: [
          text.cancelled.body(eventTitle),
          reasons[registration.cancelReason ?? "staff"],
          text.cancelled.mistake,
        ],
      };
    }
    case "payment_confirmed": {
      return payment === undefined
        ? null
        : {
            heading: text.confirmed.heading,
            paragraphs: [text.confirmed.body(eventTitle)],
            rows: [
              id,
              { label: text.amountPaid, value: money(payment.amountMinor) },
              { label: text.method, value: text.methods[payment.method] },
            ],
            qr: {
              content_id: QR_CONTENT_ID,
              title: text.confirmed.qrTitle,
              help: text.confirmed.qrHelp,
            },
          };
    }
    case "event_reminder": {
      const { address, name } = event.location;
      const place = [name, address].filter((part) => part !== "").join("\n");

      return {
        heading: text.upcoming.heading,
        paragraphs: [text.upcoming.body(eventTitle), text.upcoming.qrHelp],
        rows: [
          ...(event.startsAt === null
            ? []
            : [
                {
                  label: text.upcoming.date,
                  value: dateTimeFormatter(locale, event.timezone).format(event.startsAt),
                },
              ]),
          ...(place === "" ? [] : [{ label: text.upcoming.place, value: place }]),
        ],
      };
    }
    case "message": {
      return message === undefined
        ? null
        : { heading: message.subject, paragraphs: message.body.split(/\n{2,}/u) };
    }
    default: {
      return kind satisfies never;
    }
  }
}

/** Build one email in the registration's language, or null when it can't be sent any more. */
function toMessage(kind: PendingEmail["kind"], facts: EmailFacts): EmailMessage | null {
  const { event, registration, statusUrl } = facts;
  const locale = isLocale(registration.locale) ? registration.locale : defaultLocale;
  const text = EVENT_EMAIL_TEXT[locale];
  const eventTitle = localized(event.title, locale, event.id, event.defaultLocale);
  const content = kindContent(kind, facts, { eventTitle, locale, text });

  if (registration.email === null || content === null) {
    return null;
  }

  return {
    from: EVENT_EMAIL_FROM,
    to: registration.email,
    content: {
      ...content,
      locale,
      subject: `${content.heading}: ${eventTitle}`,
      greeting: text.greeting(registration.fullName),
      button: { label: text.viewStatus, url: statusUrl },
      footer: content.footer === undefined ? text.noReply : `${content.footer} ${text.noReply}`,
    },
    ...(content.qr === undefined
      ? {}
      : {
          attachments: [
            {
              content: createCheckinQrGif(registration.id).toBase64(),
              filename: "checkin-qr.gif",
              type: "image/gif",
              disposition: "inline",
              content_id: QR_CONTENT_ID,
            },
          ],
        }),
  };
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
  const messageIds = [...new Set(batch.flatMap(({ messageId }) => messageId ?? []))];
  const [rows, [tickets, paymentRows, written]] = await Promise.all([
    db
      .select({ registration: registrations, event: events })
      .from(registrations)
      .innerJoin(events, eq(events.id, registrations.eventId))
      .where(inArray(registrations.id, ids)),
    messageIds.length === 0
      ? db
          .batch([ticketsForQuery(db, ids), completedPaymentsQuery(db, ids)])
          .then(([ticketRows, payments]) => [ticketRows, payments, []] as const)
      : db.batch([
          ticketsForQuery(db, ids),
          completedPaymentsQuery(db, ids),
          db.select().from(messages).where(inArray(messages.id, messageIds)),
        ]),
  ]);
  const links = await Promise.all(
    ids.map(async (id) => {
      const { session, tokenHash } = await newSession(STATUS_LINK_POLICY);

      return { id, session, tokenHash };
    }),
  );
  const rowsById = new Map(rows.map((entry) => [entry.registration.id, entry]));
  const linksById = new Map(links.map((entry) => [entry.id, entry]));
  const ticketsById = Map.groupBy(tickets, (ticket) => ticket.registrationId);
  const paymentsById = new Map(
    latestPayments(paymentRows, (id) => rowsById.get(id)?.registration.currency ?? "CAD").map(
      (payment) => [payment.registrationId, payment],
    ),
  );
  const writtenById = new Map(written.map((entry) => [entry.id, entry]));
  const ready: EmailMessage[] = [];
  const positions: (number | null)[] = [];

  for (const { kind, messageId, registrationId } of batch) {
    const row = rowsById.get(registrationId);
    const link = linksById.get(registrationId);

    if (row === undefined || link === undefined) {
      positions.push(null);
      continue;
    }

    const content = toMessage(kind, {
      registration: row.registration,
      event: row.event,
      tickets: ticketsById.get(registrationId) ?? [],
      payment: paymentsById.get(registrationId),
      message: messageId === null ? undefined : writtenById.get(messageId),
      statusUrl: statusPageUrl(origin, row.registration.locale, link.session.token),
    });

    if (content === null) {
      positions.push(null);
    } else {
      positions.push(ready.length);
      ready.push(content);
    }
  }

  if (ready.length === 0) {
    return batch.map(() => false);
  }

  await db.insert(statusSessions).values(
    links.map(({ id, session, tokenHash }) => ({
      subjectId: id,
      tokenHash,
      expiresAt: session.expiresAt,
    })),
  );
  const accepted = await sendEmails(env, ready);

  return positions.map((position) => position !== null && accepted[position] === true);
}

/** Send what is owed and log the outcome. Anything left is retried by the scheduled job. */
export async function sendEventEmails(
  env: Env,
  db: DrizzleD1Database,
  origin: string,
  options?: SendPendingOptions,
): Promise<void> {
  if (!isEmailConfigured(env)) {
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
      console.warn("Some event emails were not sent", result);
    }
  } catch (error) {
    console.error("Event emails could not be sent", error);
  }
}
