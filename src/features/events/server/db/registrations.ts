import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import { user } from "~/features/auth/server/db/user";
import type { LocalizedText, PaymentMethod } from "~/features/events/domain/types";
import type { PostalAddress } from "~/features/events/domain/types";
import { createdAt, defineTable, instant, json, updatedAt } from "~/platform/server/db/columns";

import { events, formVersions, ticketTypes } from "./events";

/** One row per registration, from signing up to checking in or cancelling. */
export const registrations = defineTable(
  "registrations",
  {
    id: text().primaryKey(),
    eventId: text()
      .notNull()
      .references(() => events.id, { onDelete: "restrict" }),
    source: text({ enum: ["public", "staff"] }).notNull(),
    locale: text().notNull(),
    fullName: text().notNull(),
    /** Lowercase without accents, used for search and duplicate checks. */
    nameNormalized: text().notNull(),
    /** Lowercase. */
    email: text(),
    /** E.164, such as +15065550001. */
    phone: text(),
    address: json<PostalAddress>(),
    formVersion: integer(),
    answers: json<Record<string, unknown>>().notNull(),
    amountDueMinor: integer().notNull(),
    currency: text().notNull(),
    consentAt: instant(),
    /** Unpaid registrations are cancelled after this. Null means no deadline. */
    paymentDueAt: instant(),
    /** Set when the attendee says they paid, which stops automatic cancellation. */
    paymentReportedAt: instant(),
    /** Completed payments minus refunds. Database triggers keep this up to date. */
    paidMinor: integer().notNull().default(0),
    cancelledAt: instant(),
    cancelReason: text({ enum: ["attendee", "payment_overdue", "staff"] }),
    checkedInAt: instant(),
    checkedInBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({
      columns: [table.eventId, table.formVersion],
      foreignColumns: [formVersions.eventId, formVersions.version],
    }),
    uniqueIndex("registrations_id_event").on(table.id, table.eventId),
    index("registrations_event_created_at").on(table.eventId, table.createdAt, table.id),
    index("registrations_checked_in")
      .on(table.eventId)
      .where(sql`${table.checkedInAt} IS NOT NULL`),
    index("registrations_payment_due")
      .on(table.paymentDueAt)
      .where(
        sql`${table.paymentDueAt} IS NOT NULL AND ${table.paidMinor} = 0 AND ${table.paymentReportedAt} IS NULL AND ${table.cancelledAt} IS NULL`,
      ),
    uniqueIndex("registrations_public_email")
      .on(table.eventId, table.email)
      .where(
        sql`${table.source} = 'public' AND ${table.email} IS NOT NULL AND ${table.cancelledAt} IS NULL`,
      ),
    uniqueIndex("registrations_public_phone_name")
      .on(table.eventId, table.phone, table.nameNormalized)
      .where(
        sql`${table.source} = 'public' AND ${table.phone} IS NOT NULL AND ${table.cancelledAt} IS NULL`,
      ),
    check("registrations_source", sql`${table.source} IN ('public', 'staff')`),
    check("registrations_amount_due", sql`${table.amountDueMinor} >= 0`),
    check(
      "registrations_public_consent",
      sql`${table.source} = 'staff' OR ${table.consentAt} IS NOT NULL`,
    ),
    check(
      "registrations_cancelled",
      sql`(${table.cancelledAt} IS NULL) = (${table.cancelReason} IS NULL) AND (${table.cancelReason} IS NULL OR ${table.cancelReason} IN ('attendee', 'payment_overdue', 'staff'))`,
    ),
    check(
      "registrations_checked_in",
      sql`${table.checkedInAt} IS NULL OR ${table.cancelledAt} IS NULL`,
    ),
  ],
);

/** Price and label are copies, so later ticket edits never change a past order. */
export const registrationTickets = defineTable(
  "registration_tickets",
  {
    registrationId: text().notNull(),
    eventId: text().notNull(),
    ticketTypeKey: text().notNull(),
    quantity: integer().notNull(),
    unitPriceMinor: integer().notNull(),
    label: json<LocalizedText>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.registrationId, table.ticketTypeKey] }),
    foreignKey({
      columns: [table.registrationId, table.eventId],
      foreignColumns: [registrations.id, registrations.eventId],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.eventId, table.ticketTypeKey],
      foreignColumns: [ticketTypes.eventId, ticketTypes.key],
    }).onDelete("restrict"),
    index("registration_tickets_sold").on(table.eventId, table.ticketTypeKey, table.quantity),
    check("registration_tickets_quantity", sql`${table.quantity} > 0`),
    check("registration_tickets_price", sql`${table.unitPriceMinor} >= 0`),
  ],
);

/**
 * Money received, in the registration's currency. Real payments are always recorded, even late ones.
 */
export const payments = defineTable(
  "payments",
  {
    id: text().primaryKey(),
    registrationId: text()
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    /** Checked by the app only, so a new method needs no migration. */
    method: text().$type<PaymentMethod>().notNull(),
    status: text({ enum: ["pending", "completed", "failed"] })
      .notNull()
      .default("completed"),
    amountMinor: integer().notNull(),
    refundedMinor: integer().notNull().default(0),
    /** The online payment service and its ID. Null for payments staff record. */
    provider: text(),
    providerRef: text(),
    note: text(),
    recordedBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("payments_registration").on(table.registrationId),
    uniqueIndex("payments_provider_ref").on(table.provider, table.providerRef),
    check("payments_status", sql`${table.status} IN ('pending', 'completed', 'failed')`),
    check("payments_amount", sql`${table.amountMinor} > 0`),
    check("payments_refund", sql`${table.refundedMinor} BETWEEN 0 AND ${table.amountMinor}`),
    check("payments_provider", sql`(${table.provider} IS NULL) = (${table.providerRef} IS NULL)`),
  ],
);

/** What staff wrote to an event's attendees. Each person's copy is a row in `emails`. */
export const messages = defineTable(
  "messages",
  {
    id: text().primaryKey(),
    eventId: text()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    subject: text().notNull(),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("messages_event").on(table.eventId, table.createdAt)],
);

/** Emails owed for a registration, saved with the change that caused them. */
export const emails = defineTable(
  "emails",
  {
    id: text().primaryKey(),
    registrationId: text()
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    kind: text({
      enum: [
        "registration_received",
        "payment_reminder",
        "payment_confirmed",
        "cancelled",
        "event_reminder",
        "message",
      ],
    }).notNull(),
    messageId: text().references(() => messages.id, { onDelete: "cascade" }),
    status: text({ enum: ["pending", "sent", "failed"] })
      .notNull()
      .default("pending"),
    attempts: integer().notNull().default(0),
    /** When to try again. Null means it can be sent now. */
    retryAt: instant(),
    sentAt: instant(),
    createdAt: createdAt(),
  },
  (table) => [
    index("emails_registration").on(table.registrationId),
    index("emails_pending")
      .on(table.createdAt)
      .where(sql`${table.status} = 'pending'`),
    index("emails_sent")
      .on(table.sentAt)
      .where(sql`${table.status} = 'sent'`),
    uniqueIndex("emails_one_reminder")
      .on(table.registrationId, table.kind)
      .where(sql`${table.kind} IN ('payment_reminder', 'event_reminder')`),
    index("emails_message").on(table.messageId),
    check(
      "emails_kind",
      sql`${table.kind} IN ('registration_received', 'payment_reminder', 'payment_confirmed', 'cancelled', 'event_reminder', 'message')`,
    ),
    check("emails_message", sql`(${table.kind} = 'message') = (${table.messageId} IS NOT NULL)`),
    check("emails_status", sql`${table.status} IN ('pending', 'sent', 'failed')`),
  ],
);

/** Who changed what. A null actor is the system. */
export const auditLog = defineTable(
  "audit_log",
  {
    id: text().primaryKey(),
    eventId: text()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    registrationId: text().references(() => registrations.id, { onDelete: "cascade" }),
    actorId: text().references(() => user.id, { onDelete: "set null" }),
    action: text().notNull(),
    details: json<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (table) => [
    index("audit_log_event").on(table.eventId, table.createdAt),
    index("audit_log_registration").on(table.registrationId),
  ],
);
