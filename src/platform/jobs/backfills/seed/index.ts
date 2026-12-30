// @boundary server
/* oxlint-disable eslint/max-lines -- Seed fixture assembly is intentionally linear. */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import { eq, inArray, sql, type SQL } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { drizzle } from "drizzle-orm/sqlite-proxy";

import { createD1Context } from "#tooling/d1/d1";
import { toSqlStatement } from "#tooling/d1/sql";
import { defineBackfill } from "#tooling/manage/backfill";
import { USER_ROLE } from "~/features/auth/roles";
import { AUDIT_ACTION, type EventStatus } from "~/features/events/domain/constants";
import type { EventNotes, LocalizedText, PaymentMethod } from "~/features/events/domain/types";
import { events, eventSlugs, formVersions, ticketTypes } from "~/features/events/server/db/events";
import {
  auditLog,
  emails,
  payments,
  registrations,
  registrationTickets,
} from "~/features/events/server/db/registrations";
import { statusSessions } from "~/features/events/server/db/status";
import { normalizeFullName, normalizePhone } from "~/features/events/server/normalize";
import { user } from "~/platform/server/db/user";

interface SeedTicket {
  key: string;
  priceMinor: number;
  label: LocalizedText;
  capacity: number;
  maxPerRegistration: number;
  defaultQuantity: number;
}

interface SeedEvent {
  key: string;
  id: [number, number];
  slug: string;
  defaultLocale: string;
  status: EventStatus;
  registrationOpen: boolean;
  startsAt: string;
  endsAt: string;
  timezone: string;
  title: LocalizedText;
  summary: LocalizedText;
  location: {
    name: string;
    address: string;
    mapUrl: string | null;
    mapEmbedUrl: string | null;
  };
  payments: {
    etransfer: { enabled: boolean; email: string | null };
    cash: {
      enabled: boolean;
      address: string;
      mapUrl: string | null;
      mapEmbedUrl: string | null;
    };
  };
  notes: EventNotes;
  aliases: string[];
  limits: {
    currency: string;
    maxTicketsPerRegistration: number;
    maxTotalTickets: number;
  };
  tickets: SeedTicket[];
  formDetails: boolean;
  customFields: Record<string, unknown>[];
}

/** JSON values accepted by the custom-answer column. */
type SeedAnswerValue = string | number | boolean | null | Record<string, unknown>;

interface SeedRegistration {
  name: string;
  event: string;
  email: string;
  phone: string | null;
  mail: {
    line1: string;
    city: string;
    province: string;
    postal: string;
    country: string;
  } | null;
  tickets: [string, number][];
  answers: Record<string, SeedAnswerValue>;
  payment: { method: PaymentMethod; amount: number; note: string } | null;
  checkin: string | null;
  created: string;
  token: string;
}

interface SeedFixture {
  createdAt: string;
  events: SeedEvent[];
  registrations: SeedRegistration[];
}

const db = drizzle({
  get: () => Promise.resolve(undefined),
  all: () => Promise.resolve([]),
  run: () => Promise.resolve(undefined),
});

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Untyped tooling boundary; the fixture shape is covered by the seed schema tests.
const fixture = JSON.parse(
  await readFile(new URL("seed-events.json", import.meta.url), "utf8"),
) as SeedFixture;

function seededId(prefix: number, number: number) {
  return `01a19000-${prefix.toString(16).padStart(4, "0")}-7000-8000-${number
    .toString()
    .padStart(12, "0")}`;
}

const SEED_ADMIN = seededId(9, 1);

function eventId(event: SeedEvent) {
  return seededId(event.id[0], event.id[1]);
}

export function seedFormSchema(
  activeKeys: string[],
  customFields: Record<string, unknown>[],
  details: boolean,
): Record<string, unknown> {
  const registration = "registration";
  const detailsKey = "details";
  const sections = [
    {
      key: registration,
      order: 10,
      label: { en: "Registration", fr: "Inscription", vi: "Đăng ký" },
    },
  ];

  if (details) {
    sections.push({
      key: detailsKey,
      order: 20,
      label: {
        en: "Additional details",
        fr: "Détails supplémentaires",
        vi: "Thông tin bổ sung",
      },
    });
  }

  const fields: Record<string, unknown>[] = [
    { ref: "system.fullName", section: registration, order: 10, width: "full" },
    { ref: "system.contacts.email", section: registration, order: 20, width: "full" },
    { ref: "system.contacts.phone", section: registration, order: 30, width: "full" },
    { ref: "system.contacts.mail", section: registration, order: 40, width: "full" },
    { ref: "system.confirmation", section: registration, order: 50, width: "full" },
  ];

  for (const [index, key] of activeKeys.entries()) {
    fields.push({
      ref: `system.tickets.${key}`,
      section: registration,
      order: 60 + index,
      width: "full",
    });
  }

  for (const [index, field] of customFields.entries()) {
    fields.push({
      ref: `custom.${String(field.key)}`,
      section: details ? detailsKey : registration,
      order: 10 + index * 10,
      width: "full",
    });
  }

  fields.push({
    ref: "system.consent",
    section: registration,
    order: 140,
    width: "full",
  });

  return {
    version: 4,
    contacts: {
      email: {
        required: true,
        width: "full",
        label: { en: "Email", fr: "Courriel", vi: "Email" },
      },
      phone: {
        required: false,
        width: "full",
        label: { en: "Phone", fr: "Téléphone", vi: "Số điện thoại" },
      },
      mail: {
        required: false,
        width: "full",
        label: { en: "Mailing address", fr: "Adresse postale", vi: "Địa chỉ thư" },
      },
      confirmation: { mode: "optional", methods: ["email"] },
    },
    sections,
    fields,
    customFields,
  };
}

/** Every fixture event's persisted form schema, exposed for schema-drift tests. */
export function seedFormSchemas(): { slug: string; schema: Record<string, unknown> }[] {
  return fixture.events.map((event) => ({
    slug: event.slug,
    schema: seedFormSchema(
      event.tickets.map((ticket) => ticket.key),
      event.customFields,
      event.formDetails,
    ),
  }));
}

function insertStatement(table: SQLiteTable, rows: Record<string, unknown>[]) {
  if (rows.length === 0) {
    return null;
  }
  return toSqlStatement(db.insert(table).values(rows).getSQL());
}

function deleteStatement(table: SQLiteTable, where: SQL) {
  return toSqlStatement(db.delete(table).where(where).getSQL());
}

const at = (value: string) => new Date(value);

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
      schema: seedFormSchema(
        event.tickets.map((ticket) => ticket.key),
        event.customFields,
        event.formDetails,
      ),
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
      phone: input.phone === null ? null : normalizePhone(input.phone),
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
      confirmBy: "email",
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

  return toSqlStatement(update.getSQL());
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

export function seedEventSql(): { sql: string; tokens: [string, string][] } {
  const { cleanup, inserts, tokens } = buildRows();
  return { sql: [...cleanup, ...inserts].join("\n"), tokens };
}

/** Seed local staff accounts, who sign in with an emailed code. */
export async function seedUsersSql(): Promise<string> {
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
            role: USER_ROLE.admin,
          },
          {
            id: userIds[1],
            name: "Staff",
            email: "staff@example.com",
            createdAt,
            updatedAt: createdAt,
            role: USER_ROLE.event_staff,
          },
        ])
        .onConflictDoUpdate({
          target: user.email,
          set: { role: sql`excluded.role` },
        })
        .getSQL(),
    ),
  ].join("\n");
}

export default defineBackfill({
  description: "Recreate local development fixtures.",
  usage: "node --import ./scripts/register-node.ts manage.ts seed --target local",
  run: async (context, args) => {
    if (args.length > 0) {
      throw new Error("seed does not accept arguments.");
    }

    const d1 = await createD1Context(context.target, context.dryRun, context.log);

    if (d1.target !== "local") {
      throw new Error("Seed data is local-only.");
    }

    const { sql: seedSql, tokens } = seedEventSql();
    d1.log("Seeding local staff accounts.");
    await d1.database.executeFile("DB", "seed-users.sql", await seedUsersSql());
    d1.log("Seeding local events and registrations.");
    await d1.database.executeFile("DB", "seed-events.sql", seedSql);
    d1.log("Seed complete. Test status links:");
    for (const [name, token] of tokens) {
      d1.log(
        `  ${name.padEnd(22)} http://localhost:4321/api/events/status/link?token=${encodeURIComponent(token)}&locale=en`,
      );
    }
    d1.log("Local users: admin@example.com / staff@example.com (email OTP sign-in)");
  },
});
