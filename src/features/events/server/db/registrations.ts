// @boundary server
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

import type { LocalizedText } from "~/features/events/domain/types";
import { createdAt, defineTable, instant, json } from "~/platform/server/db/columns";
import { user } from "~/platform/server/db/user";

import { events, formVersions, ticketTypes } from "./events";

export interface PostalAddress {
  line1: string;
  line2: string | null;
  city: string;
  province: string;
  postalCode: string;
  country: string;
}

/** One row holds the whole journey: registered, paid, checked in or cancelled. */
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
    confirmBy: text({ enum: ["email", "phone", "mail"] }),
    formVersion: integer(),
    answers: json<Record<string, unknown>>().notNull(),
    amountDueMinor: integer().notNull(),
    currency: text().notNull(),
    consentAt: instant(),
    /** Unpaid registrations are cancelled after this. Null means no deadline. */
    paymentDueAt: instant(),
    /** Set when the attendee says they paid, which stops automatic cancellation. */
    paymentReportedAt: instant(),
    paidAt: instant(),
    paidAmountMinor: integer(),
    paymentMethod: text({ enum: ["cash", "etransfer", "other"] }),
    paymentNote: text(),
    paymentConfirmedBy: text().references(() => user.id, { onDelete: "set null" }),
    cancelledAt: instant(),
    cancelReason: text({ enum: ["payment_overdue", "staff"] }),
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
        sql`${table.paymentDueAt} IS NOT NULL AND ${table.paidAt} IS NULL AND ${table.paymentReportedAt} IS NULL AND ${table.cancelledAt} IS NULL`,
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
    check("registrations_confirm_by", sql`${table.confirmBy} IN ('email', 'phone', 'mail')`),
    check("registrations_amount_due", sql`${table.amountDueMinor} >= 0`),
    check(
      "registrations_public_consent",
      sql`${table.source} = 'staff' OR ${table.consentAt} IS NOT NULL`,
    ),
    check(
      "registrations_payment_method",
      sql`${table.paymentMethod} IN ('cash', 'etransfer', 'other')`,
    ),
    check(
      "registrations_paid",
      sql`(${table.paidAt} IS NULL AND ${table.paidAmountMinor} IS NULL AND ${table.paymentMethod} IS NULL) OR (${table.paidAt} IS NOT NULL AND ${table.paidAmountMinor} IS NOT NULL AND ${table.paidAmountMinor} >= ${table.amountDueMinor} AND ${table.paymentMethod} IS NOT NULL)`,
    ),
    check(
      "registrations_cancelled",
      sql`(${table.cancelledAt} IS NULL) = (${table.cancelReason} IS NULL) AND (${table.cancelReason} IS NULL OR ${table.cancelReason} = 'staff' OR (${table.cancelReason} = 'payment_overdue' AND ${table.paidAt} IS NULL))`,
    ),
    check(
      "registrations_checked_in",
      sql`${table.checkedInAt} IS NULL OR (${table.cancelledAt} IS NULL AND (${table.amountDueMinor} = 0 OR ${table.paidAt} IS NOT NULL))`,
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

/** Emails owed for a registration, saved with the change that caused them. */
export const emails = defineTable(
  "emails",
  {
    id: text().primaryKey(),
    registrationId: text()
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    kind: text({
      enum: ["registration_received", "payment_reminder", "payment_confirmed", "cancelled"],
    }).notNull(),
    status: text({ enum: ["pending", "sent", "failed"] })
      .notNull()
      .default("pending"),
    attempts: integer().notNull().default(0),
    queuedAt: instant(),
    sentAt: instant(),
    createdAt: createdAt(),
  },
  (table) => [
    index("emails_registration").on(table.registrationId),
    index("emails_pending")
      .on(table.createdAt)
      .where(sql`${table.status} = 'pending'`),
    uniqueIndex("emails_one_reminder")
      .on(table.registrationId)
      .where(sql`${table.kind} = 'payment_reminder'`),
    check(
      "emails_kind",
      sql`${table.kind} IN ('registration_received', 'payment_reminder', 'payment_confirmed', 'cancelled')`,
    ),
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
