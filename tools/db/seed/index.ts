import { createHash } from "node:crypto";

import { eq, inArray, sql, type SQL } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { PERMISSIONS } from "~/features/auth/permissions";
import { user } from "~/features/auth/server/db/user";
import { AUDIT_ACTION } from "~/features/events/domain/constants";
import type { Form, Question } from "~/features/events/domain/forms/form";
import { events, eventSlugs, formVersions, ticketTypes } from "~/features/events/server/db/events";
import {
  auditLog,
  emails,
  payments,
  registrations,
  registrationTickets,
} from "~/features/events/server/db/registrations";
import { statusSessions } from "~/features/events/server/db/status";
import { normalizeFullName, parsePhone } from "~/features/events/server/normalize";

import { builder as db, type D1Target, toSqlStatement } from "../database";
import { fixture, type SeedEvent, type SeedRegistration } from "./fixture";

function seededId(prefix: number, number: number) {
  return `01a19000-${prefix.toString(16).padStart(4, "0")}-7000-8000-${number
    .toString()
    .padStart(12, "0")}`;
}

const SEED_ADMIN = seededId(9, 1);

function eventId(event: SeedEvent) {
  return seededId(event.id[0], event.id[1]);
}

export function seedForm(questions: Question[], details: boolean): Form {
  const asked: Question[] = [
    { type: "name" },
    { type: "email" },
    { type: "phone" },
    { type: "address" },
    { type: "tickets" },
    ...(details ? [] : questions),
    { type: "consent" },
  ];

  return {
    version: 5,
    sections: [
      { title: { en: "Registration", fr: "Inscription", vi: "Đăng ký" }, questions: asked },
      ...(details
        ? [
            {
              title: {
                en: "Additional details",
                fr: "Détails supplémentaires",
                vi: "Thông tin bổ sung",
              },
              questions,
            },
          ]
        : []),
    ],
  };
}

/** Every fixture event's persisted form schema, exposed for schema-drift tests. */
export function seedForms(): { slug: string; schema: Form }[] {
  return fixture.events.map((event) => ({
    slug: event.slug,
    schema: seedForm(event.questions, event.formDetails),
  }));
}

function insertStatement(table: SQLiteTable, rows: Record<string, unknown>[]) {
  if (rows.length === 0) {
    return null;
  }
  return toSqlStatement(db.insert(table).values(rows));
}

function deleteStatement(table: SQLiteTable, where: SQL) {
  return toSqlStatement(db.delete(table).where(where));
}

function at(value: string) {
  return new Date(value);
}

function eventRows(event: SeedEvent, createdAt: Date) {
  const id = eventId(event);

  return {
    event: {
      id,
      status: event.status,
      registrationOpen: event.registrationOpen,
      startsAt: at(event.startsAt),
      endsAt: at(event.endsAt),
      timezone: event.timezone,
      defaultLocale: event.defaultLocale,
      title: event.title,
      summary: event.summary,
      location: event.location,
      paymentOptions: event.payments,
      notes: event.notes,
      currency: event.limits.currency,
      maxTicketsPerRegistration: event.limits.maxTicketsPerRegistration,
      capacity: event.limits.maxTotalTickets,
      createdAt,
      updatedAt: createdAt,
    } satisfies typeof events.$inferInsert,
    slugs: [event.slug, ...event.aliases].map((slug, index) => ({
      slug,
      eventId: id,
      isPrimary: index === 0,
    })),
    tickets: event.tickets.map((ticket, index) => ({
      ...ticket,
      eventId: id,
      sortOrder: 10 + index * 10,
    })),
    form: {
      eventId: id,
      version: 1,
      schema: seedForm(event.questions, event.formDetails),
      status: "published",
      createdBy: SEED_ADMIN,
      publishedAt: createdAt,
    } satisfies typeof formVersions.$inferInsert,
  };
}

function registrationRows(input: SeedRegistration, event: SeedEvent, index: number) {
  const id = seededId(1, index + 1);
  const createdAt = at(input.created);
  const tickets = input.tickets.map(([key, quantity]) => {
    const ticket = event.tickets.find((item) => item.key === key);

    if (ticket === undefined) {
      throw new Error(`Unknown seed ticket ${key} for event ${event.slug}`);
    }

    return {
      registrationId: id,
      eventId: eventId(event),
      ticketTypeKey: key,
      quantity,
      unitPriceMinor: ticket.priceMinor,
      label: ticket.label,
    };
  });

  return {
    tickets,
    registration: {
      id,
      eventId: eventId(event),
      source: "public",
      locale: "en",
      fullName: input.name,
      nameNormalized: normalizeFullName(input.name),
      email: input.email.toLowerCase(),
      phone: input.phone === null ? null : parsePhone(input.phone),
      address:
        input.mail === null
          ? null
          : {
              line1: input.mail.line1,
              line2: null,
              city: input.mail.city,
              province: input.mail.province,
              postalCode: input.mail.postal,
              country: input.mail.country,
            },
      formVersion: 1,
      answers: input.answers,
      amountDueMinor: tickets.reduce(
        (total, ticket) => total + ticket.quantity * ticket.unitPriceMinor,
        0,
      ),
      currency: event.limits.currency,
      consentAt: createdAt,
      createdAt,
    } satisfies typeof registrations.$inferInsert,
    email: {
      id: seededId(2, index + 1),
      registrationId: id,
      kind: "registration_received",
      status: "sent",
      sentAt: createdAt,
      createdAt,
    } satisfies typeof emails.$inferInsert,
    payments:
      input.payment === null
        ? []
        : [
            {
              id: seededId(3, index + 1),
              registrationId: id,
              method: input.payment.method,
              amountMinor: input.payment.amount,
              note: input.payment.note,
              recordedBy: SEED_ADMIN,
              createdAt,
              updatedAt: createdAt,
            },
          ],
    audit:
      input.payment === null
        ? []
        : [
            {
              id: seededId(5, index + 1),
              eventId: eventId(event),
              registrationId: id,
              actorId: SEED_ADMIN,
              action: AUDIT_ACTION.paymentConfirm,
              details: { method: input.payment.method },
              createdAt,
            },
          ],
    session: {
      tokenHash: createHash("sha256").update(input.token).digest("hex"),
      subjectId: id,
      expiresAt: at("2027-12-31T23:59:59.999Z"),
      createdAt,
    },
  };
}

/** Check-ins are updates, because the database only accepts them after payment. */
function checkInStatement(input: SeedRegistration, index: number): string | null {
  if (input.checkin === null) {
    return null;
  }

  const isRegistration = eq(registrations.id, seededId(1, index + 1));
  const update = db
    .update(registrations)
    .set({ checkedInAt: at(input.checkin) })
    .where(isRegistration);

  return toSqlStatement(update);
}

function buildRows(): { cleanup: string[]; inserts: string[]; tokens: [string, string][] } {
  const createdAt = at(fixture.createdAt);
  const eventsByKey = new Map(fixture.events.map((event) => [event.key, event]));
  const eventIds = fixture.events.map((event) => eventId(event));
  const eventSets = fixture.events.map((event) => eventRows(event, createdAt));
  const registrationSets = fixture.registrations.map((registration, index) => {
    const event = eventsByKey.get(registration.event);

    if (event === undefined) {
      throw new Error(`Unknown seed event: ${registration.event}`);
    }

    return registrationRows(registration, event, index);
  });

  return {
    cleanup: [
      deleteStatement(registrations, inArray(registrations.eventId, eventIds)),
      deleteStatement(events, inArray(events.id, eventIds)),
    ],
    inserts: [
      insertStatement(
        events,
        eventSets.map((set) => set.event),
      ),
      insertStatement(
        eventSlugs,
        eventSets.flatMap((set) => set.slugs),
      ),
      insertStatement(
        ticketTypes,
        eventSets.flatMap((set) => set.tickets),
      ),
      insertStatement(
        formVersions,
        eventSets.map((set) => set.form),
      ),
      insertStatement(
        registrations,
        registrationSets.map((set) => set.registration),
      ),
      insertStatement(
        registrationTickets,
        registrationSets.flatMap((set) => set.tickets),
      ),
      insertStatement(
        payments,
        registrationSets.flatMap((set) => set.payments),
      ),
      insertStatement(
        auditLog,
        registrationSets.flatMap((set) => set.audit),
      ),
      insertStatement(
        emails,
        registrationSets.map((set) => set.email),
      ),
      insertStatement(
        statusSessions,
        registrationSets.map((set) => set.session),
      ),
      ...fixture.registrations.map((registration, index) => checkInStatement(registration, index)),
    ].filter((statement) => statement !== null),
    tokens: fixture.registrations.map(({ name, token }) => [name, token]),
  };
}

export function seedEventSql(): { statements: string[]; tokens: [string, string][] } {
  const { cleanup, inserts, tokens } = buildRows();
  return { statements: [...cleanup, ...inserts], tokens };
}

/** Seed local staff accounts, who sign in with an emailed code. */
export function seedUsersSql(): string {
  const now = Date.now();
  const createdAt = new Date(now);
  const userIds = [SEED_ADMIN, seededId(9, 2)] as const;

  return [
    toSqlStatement(
      db
        .insert(user)
        .values([
          {
            id: userIds[0],
            name: "Admin",
            email: "admin@example.com",
            createdAt,
            updatedAt: createdAt,
            permissions: [...PERMISSIONS],
          },
          {
            id: userIds[1],
            name: "Staff",
            email: "staff@example.com",
            createdAt,
            updatedAt: createdAt,
            permissions: ["checkIn", "registrations", "payments", "refunds"],
          },
        ])
        .onConflictDoUpdate({
          target: user.email,
          set: { permissions: sql`excluded.permissions` },
        }),
    ),
  ].join("\n");
}

/** Recreate the example data. */
export async function seed(database: D1Target): Promise<void> {
  if (database.target !== "local") {
    throw new Error("Seed data is local-only.");
  }

  const { statements, tokens } = seedEventSql();
  await database.execute(seedUsersSql());
  await database.execute(statements.join("\n"));

  console.log("Sign in as admin@example.com or staff@example.com. Test status links:");
  for (const [name, token] of tokens) {
    console.log(
      `  ${name.padEnd(22)} http://localhost:4321/api/events/status/link?token=${encodeURIComponent(token)}&locale=en`,
    );
  }
}
