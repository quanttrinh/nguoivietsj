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
import { user } from "~/platform/server/db/app/schemas/auth-schema";

import { createdAt, defineTable, instant, json, updatedAt } from "./columns";
import { events, formVersions, ticketTypes } from "./events";

export interface PostalAddress {
  line1: string;
  line2: string | null;
  city: string;
  province: string;
  postalCode: string;
  country: string;
}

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
    uniqueIndex("registrations_public_email")
      .on(table.eventId, table.email)
      .where(sql`${table.source} = 'public' AND ${table.email} IS NOT NULL`),
    uniqueIndex("registrations_public_phone_name")
      .on(table.eventId, table.phone, table.nameNormalized)
      .where(sql`${table.source} = 'public' AND ${table.phone} IS NOT NULL`),
    check("registrations_source", sql`${table.source} IN ('public', 'staff')`),
    check("registrations_confirm_by", sql`${table.confirmBy} IN ('email', 'phone', 'mail')`),
    check("registrations_amount_due", sql`${table.amountDueMinor} >= 0`),
    check(
      "registrations_public_consent",
      sql`${table.source} = 'staff' OR ${table.consentAt} IS NOT NULL`,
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

export const payments = defineTable(
  "payments",
  {
    registrationId: text()
      .primaryKey()
      .references(() => registrations.id, { onDelete: "cascade" }),
    amountMinor: integer().notNull(),
    currency: text().notNull(),
    method: text({ enum: ["cash", "etransfer", "other"] }).notNull(),
    note: text(),
    confirmedBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check("payments_amount", sql`${table.amountMinor} >= 0`),
    check("payments_method", sql`${table.method} IN ('cash', 'etransfer', 'other')`),
  ],
);
