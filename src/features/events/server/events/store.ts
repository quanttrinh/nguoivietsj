import { and, asc, desc, eq, gt, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION, EVENT_STATUS } from "~/features/events/domain/constants";
import type {
  EventCreateInput,
  EventDetail,
  EventRecord,
  EventUpdateInput,
  FormVersionRecord,
  PublicEventSummary,
  StaffEvent,
} from "~/features/events/domain/types";
import { auditEntry } from "~/features/events/server/db/audit";
import { events, eventSlugs, formVersions, ticketTypes } from "~/features/events/server/db/events";
import { registrations } from "~/features/events/server/db/registrations";
import { publishedForm, toFormVersion } from "~/features/events/server/forms/store";
import { newId } from "~/platform/utils/uuid";

import { toTicketType } from "./ticket-types";

type EventRow = typeof events.$inferSelect;
type SlugRow = typeof eventSlugs.$inferSelect;

function toDate(value: string | null) {
  return value === null ? null : new Date(value);
}

function toEvent(row: EventRow, slugs: readonly SlugRow[], ticketsTotal: number): EventRecord {
  return {
    id: row.id,
    slug: slugs.find((slug) => slug.isPrimary)?.slug ?? row.id,
    aliases: slugs
      .filter((slug) => !slug.isPrimary)
      .map((slug) => slug.slug)
      .toSorted(),
    defaultLocale: row.defaultLocale,
    status: row.status,
    registrationOpen: row.registrationOpen,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    timezone: row.timezone,
    title: row.title,
    summary: row.summary,
    location: row.location,
    payments: row.paymentOptions,
    notes: row.notes,
    externalRegistration: row.externalRegistration ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ticketsTotal,
  };
}

export function activeRegistrations(eventId: SQL | string) {
  return and(eq(registrations.eventId, eventId), isNull(registrations.cancelledAt));
}

export async function listEvents(
  db: DrizzleD1Database,
  { limit, offset, publishedOnly }: { limit: number; offset: number; publishedOnly: boolean },
): Promise<{ events: StaffEvent<EventRecord>[]; total: number }> {
  const visible = publishedOnly ? eq(events.status, EVENT_STATUS.published) : undefined;
  const page = db
    .select({ id: events.id })
    .from(events)
    .where(visible)
    .orderBy(desc(events.createdAt), desc(events.id))
    .limit(limit)
    .offset(offset);
  const [rows, slugs, totals] = await db.batch([
    db
      .select({
        event: events,
        ticketsTotal: sql<number>`(SELECT coalesce(sum(${ticketTypes.sold}), 0) FROM ${ticketTypes} WHERE ${ticketTypes.eventId} = ${events.id})`,
        registrationCount: sql<number>`(SELECT count(*) FROM ${registrations} WHERE ${activeRegistrations(sql`${events.id}`)})`,
      })
      .from(events)
      .where(inArray(events.id, page))
      .orderBy(desc(events.createdAt), desc(events.id)),
    db.select().from(eventSlugs).where(inArray(eventSlugs.eventId, page)),
    db
      .select({ total: sql<number>`count(*)` })
      .from(events)
      .where(visible),
  ]);
  const slugsByEvent = Map.groupBy(slugs, (slug) => slug.eventId);

  return {
    events: rows.map(({ event, ticketsTotal, registrationCount }) =>
      Object.assign(toEvent(event, slugsByEvent.get(event.id) ?? [], ticketsTotal), {
        registrationCount,
      }),
    ),
    total: totals[0]?.total ?? 0,
  };
}

const UNENDED_EVENT_GRACE_MS = 24 * 60 * 60 * 1000;

function isPublic(now: Date) {
  const startCutoff = new Date(now.getTime() - UNENDED_EVENT_GRACE_MS);

  return and(
    eq(events.status, EVENT_STATUS.published),
    or(
      gt(events.endsAt, now),
      and(isNull(events.endsAt), or(isNull(events.startsAt), gt(events.startsAt, startCutoff))),
    ),
  );
}

export async function listPublicEvents(
  db: DrizzleD1Database,
  now: Date,
): Promise<PublicEventSummary[]> {
  const rows = await db
    .select({
      id: events.id,
      slug: eventSlugs.slug,
      defaultLocale: events.defaultLocale,
      registrationOpen: events.registrationOpen,
      startsAt: events.startsAt,
      timezone: events.timezone,
      title: events.title,
      summary: events.summary,
      externalRegistration: events.externalRegistration,
    })
    .from(events)
    .innerJoin(eventSlugs, and(eq(eventSlugs.eventId, events.id), eq(eventSlugs.isPrimary, true)))
    .where(isPublic(now))
    .orderBy(isNull(events.startsAt), asc(events.startsAt), asc(events.id));

  return rows.map((row) =>
    Object.assign(row, {
      startsAt: row.startsAt?.toISOString() ?? null,
      externalRegistration: row.externalRegistration ?? null,
    }),
  );
}

/** What an event's page needs for its title and link preview. */
export type EventPreview = Pick<
  EventRecord,
  | "slug"
  | "defaultLocale"
  | "registrationOpen"
  | "startsAt"
  | "timezone"
  | "title"
  | "summary"
  | "location"
  | "externalRegistration"
>;

/** Find a public event's title, date and place by its current or an old slug. */
export async function findEventPreview(
  db: DrizzleD1Database,
  slug: string,
  now: Date,
): Promise<EventPreview | null> {
  const id = sql`(SELECT ${eventSlugs.eventId} FROM ${eventSlugs} WHERE ${eventSlugs.slug} = ${slug})`;
  const [row] = await db
    .select({
      slug: eventSlugs.slug,
      defaultLocale: events.defaultLocale,
      registrationOpen: events.registrationOpen,
      startsAt: events.startsAt,
      timezone: events.timezone,
      title: events.title,
      summary: events.summary,
      location: events.location,
      externalRegistration: events.externalRegistration,
    })
    .from(events)
    .innerJoin(eventSlugs, and(eq(eventSlugs.eventId, events.id), eq(eventSlugs.isPrimary, true)))
    .where(and(eq(events.id, id), isPublic(now)));

  return row === undefined
    ? null
    : Object.assign(row, {
        startsAt: row.startsAt?.toISOString() ?? null,
        externalRegistration: row.externalRegistration ?? null,
      });
}

/** The reads that make up one event, for a batch. */
export function eventQueries(db: DrizzleD1Database, id: string | SQL, visible?: SQL) {
  return [
    db
      .select()
      .from(events)
      .where(and(eq(events.id, id), visible)),
    db.select().from(eventSlugs).where(eq(eventSlugs.eventId, id)),
    db
      .select()
      .from(ticketTypes)
      .where(eq(ticketTypes.eventId, id))
      .orderBy(asc(ticketTypes.sortOrder), asc(ticketTypes.key)),
  ] as const;
}

export function toEventDetail(
  row: EventRow,
  slugs: readonly SlugRow[],
  types: readonly (typeof ticketTypes.$inferSelect)[],
): EventDetail {
  return {
    ...toEvent(
      row,
      slugs,
      types.reduce((total, ticket) => total + ticket.sold, 0),
    ),
    limits: {
      currency: row.currency,
      maxTicketsPerRegistration: row.maxTicketsPerRegistration,
      maxTotalTickets: row.capacity,
    },
    paymentHoldDays: row.paymentHoldDays,
    ticketTypes: types.map((ticket) => toTicketType(ticket)),
  };
}

export async function findEvent(
  db: DrizzleD1Database,
  id: string,
): Promise<StaffEvent<EventDetail> | null> {
  const [rows, slugs, types, counts] = await db.batch([
    ...eventQueries(db, id),
    db
      .select({ total: sql<number>`count(*)` })
      .from(registrations)
      .where(activeRegistrations(id)),
  ]);
  const [row] = rows;

  return row === undefined
    ? null
    : { ...toEventDetail(row, slugs, types), registrationCount: counts[0]?.total ?? 0 };
}

/** Find a public event by its current or an old slug, with the form people fill in. */
export async function findPublicEvent(
  db: DrizzleD1Database,
  slug: string,
  now: Date,
): Promise<{ event: EventDetail; form: FormVersionRecord | null } | null> {
  const id = sql`(SELECT ${eventSlugs.eventId} FROM ${eventSlugs} WHERE ${eventSlugs.slug} = ${slug})`;
  const [rows, slugs, types, forms] = await db.batch([
    ...eventQueries(db, id, isPublic(now)),
    db.select().from(formVersions).where(publishedForm(id)),
  ]);
  const [row] = rows;
  const [form] = forms;

  return row === undefined
    ? null
    : {
        event: toEventDetail(row, slugs, types),
        form: form === undefined ? null : toFormVersion(form),
      };
}

export async function eventExists(db: DrizzleD1Database, id: string): Promise<boolean> {
  return (await db.$count(events, eq(events.id, id))) > 0;
}

export async function createEvent(
  db: DrizzleD1Database,
  input: EventCreateInput,
  actorId: string,
): Promise<StaffEvent<EventDetail>> {
  const id = newId();

  const statements: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]] = [
    db.insert(events).values({
      id,
      status: input.status,
      registrationOpen: input.registrationOpen,
      startsAt: toDate(input.startsAt),
      endsAt: toDate(input.endsAt),
      timezone: input.timezone,
      defaultLocale: input.defaultLocale,
      title: input.title,
      summary: input.summary,
      location: input.location,
      paymentOptions: input.payments,
      notes: input.notes,
      externalRegistration: input.externalRegistration,
      currency: input.limits.currency,
      maxTicketsPerRegistration: input.limits.maxTicketsPerRegistration,
      capacity: input.limits.maxTotalTickets,
      paymentHoldDays: input.paymentHoldDays,
    }),
    db
      .insert(eventSlugs)
      .values([
        { slug: input.slug, eventId: id, isPrimary: true },
        ...input.aliases.map((slug) => ({ slug, eventId: id })),
      ]),
    auditEntry(db, { eventId: id, actorId, action: AUDIT_ACTION.eventCreate }),
  ];

  if (input.ticketTypes.length > 0) {
    statements.push(
      db
        .insert(ticketTypes)
        .values(input.ticketTypes.map((ticket) => ({ ...ticket, eventId: id }))),
    );
  }

  await db.batch(statements);

  const created = await findEvent(db, id);

  if (created === null) {
    throw new Error("The new event could not be read back");
  }

  return created;
}

export async function updateEvent(
  db: DrizzleD1Database,
  id: string,
  input: EventUpdateInput,
  actorId: string,
): Promise<StaffEvent<EventDetail> | null> {
  const statements: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]] = [
    // Drizzle skips undefined values, so only the fields in the request change.
    db
      .update(events)
      .set({
        status: input.status,
        registrationOpen: input.registrationOpen,
        startsAt: input.startsAt === undefined ? undefined : toDate(input.startsAt),
        endsAt: input.endsAt === undefined ? undefined : toDate(input.endsAt),
        timezone: input.timezone,
        defaultLocale: input.defaultLocale,
        title: input.title,
        summary: input.summary,
        location: input.location,
        paymentOptions: input.payments,
        notes: input.notes,
        externalRegistration: input.externalRegistration,
        currency: input.limits?.currency,
        maxTicketsPerRegistration: input.limits?.maxTicketsPerRegistration,
        capacity: input.limits?.maxTotalTickets,
        paymentHoldDays: input.paymentHoldDays,
        updatedAt: new Date(),
      })
      .where(eq(events.id, id)),
    auditEntry(db, {
      eventId: id,
      actorId,
      action: AUDIT_ACTION.eventUpdate,
      details: { fields: Object.keys(input) },
    }),
  ];

  if (input.aliases !== undefined) {
    const isAlias = and(eq(eventSlugs.eventId, id), eq(eventSlugs.isPrimary, false));
    statements.push(db.delete(eventSlugs).where(isAlias));

    if (input.aliases.length > 0) {
      statements.push(
        db.insert(eventSlugs).values(input.aliases.map((slug) => ({ slug, eventId: id }))),
      );
    }
  }

  await db.batch(statements);

  return findEvent(db, id);
}
