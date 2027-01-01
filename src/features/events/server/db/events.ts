import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { user } from "~/features/auth/server/db/user";
import type {
  EventLocation,
  EventNotes,
  EventPayments,
  ExternalRegistration,
  LocalizedText,
} from "~/features/events/domain/types";
import {
  createdAt,
  defineTable,
  flag,
  instant,
  json,
  updatedAt,
} from "~/platform/server/db/columns";

/** What an event achieved, without personal data. */
export interface EventTotals {
  registrations: number;
  cancelled: number;
  checkedIn: number;
  paidMinor: number;
  tickets: Record<string, number>;
}

export const events = defineTable(
  "events",
  {
    id: text().primaryKey(),
    status: text({ enum: ["draft", "published", "archived"] })
      .notNull()
      .default("draft"),
    registrationOpen: flag(),
    startsAt: instant(),
    endsAt: instant(),
    timezone: text().notNull(),
    defaultLocale: text().notNull(),
    title: json<LocalizedText>().notNull(),
    summary: json<LocalizedText>().notNull(),
    location: json<EventLocation>().notNull(),
    paymentOptions: json<EventPayments>().notNull(),
    notes: json<EventNotes>().notNull(),
    externalRegistration: json<ExternalRegistration>(),
    currency: text().notNull(),
    maxTicketsPerRegistration: integer(),
    capacity: integer(),
    /** Days an unpaid registration keeps its tickets. Null means no limit. */
    paymentHoldDays: integer().default(7),
    /** Counts kept after old registrations are deleted. */
    totals: json<EventTotals>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("events_status_starts_at").on(table.status, table.startsAt, table.id),
    index("events_created_at").on(table.createdAt, table.id),
    check("events_status", sql`${table.status} IN ('draft', 'published', 'archived')`),
    check("events_dates", sql`${table.endsAt} >= ${table.startsAt}`),
    check("events_currency", sql`length(${table.currency}) = 3`),
    check("events_max_tickets", sql`${table.maxTicketsPerRegistration} >= 0`),
    check("events_payment_hold", sql`${table.paymentHoldDays} > 0`),
    check("events_capacity", sql`${table.capacity} >= 0`),
  ],
);

/** Every slug an event has used. Old slugs stay reserved so links keep working. */
export const eventSlugs = defineTable(
  "event_slugs",
  {
    slug: text().primaryKey(),
    eventId: text()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    isPrimary: flag(),
    createdAt: createdAt(),
  },
  (table) => [
    index("event_slugs_event").on(table.eventId),
    uniqueIndex("event_slugs_primary")
      .on(table.eventId)
      .where(sql`${table.isPrimary} = 1`),
  ],
);

export const ticketTypes = defineTable(
  "ticket_types",
  {
    eventId: text()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    key: text().notNull(),
    label: json<LocalizedText>().notNull(),
    description: json<LocalizedText>(),
    priceMinor: integer().notNull().default(0),
    minPerRegistration: integer().notNull().default(0),
    maxPerRegistration: integer(),
    defaultQuantity: integer().notNull().default(0),
    capacity: integer(),
    /** Tickets held or bought. Database triggers keep this up to date. */
    sold: integer().notNull().default(0),
    active: integer({ mode: "boolean" }).notNull().default(true),
    sortOrder: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.key] }),
    check("ticket_types_price", sql`${table.priceMinor} >= 0`),
    check("ticket_types_sold", sql`${table.sold} >= 0`),
    check("ticket_types_capacity", sql`${table.capacity} >= 0`),
    check(
      "ticket_types_quantities",
      sql`${table.minPerRegistration} >= 0 AND ${table.defaultQuantity} >= ${table.minPerRegistration} AND (${table.maxPerRegistration} IS NULL OR ${table.defaultQuantity} <= ${table.maxPerRegistration})`,
    ),
  ],
);

export const formVersions = defineTable(
  "form_versions",
  {
    eventId: text()
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    version: integer().notNull(),
    status: text({ enum: ["draft", "published", "archived"] }).notNull(),
    schema: json<Record<string, unknown>>().notNull(),
    createdBy: text().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    publishedAt: instant(),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.version] }),
    uniqueIndex("form_versions_published")
      .on(table.eventId)
      .where(sql`${table.status} = 'published'`),
    check("form_versions_status", sql`${table.status} IN ('draft', 'published', 'archived')`),
    check("form_versions_version", sql`${table.version} > 0`),
  ],
);
