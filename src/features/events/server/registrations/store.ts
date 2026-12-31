import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { CONTACT_KIND, type PaymentFilter } from "~/features/events/domain/constants";
import { refundDueMinor, registrationState } from "~/features/events/domain/registration-state";
import type {
  ContactKind,
  RegistrationContactRecord,
  RegistrationRecord,
  RegistrationSummary,
  RegistrationTicketRecord,
} from "~/features/events/domain/types";
import {
  emails,
  registrations,
  registrationTickets,
} from "~/features/events/server/db/registrations";
import { statusSessions } from "~/features/events/server/db/status";
import { normalizeFullName } from "~/features/events/server/normalize";
import type { RegistrationCursor } from "~/features/events/server/pagination";
import { newId } from "~/platform/utils/uuid";

export type RegistrationRow = typeof registrations.$inferSelect;
type TicketRow = typeof registrationTickets.$inferSelect;

const NO_ADDRESS = {
  addressLine1: null,
  addressLine2: null,
  city: null,
  province: null,
  postalCode: null,
  country: null,
} as const;

/** Contact details in the list form the pages use, with the preferred one marked. */
function toContacts(row: RegistrationRow): RegistrationContactRecord[] {
  const { address, confirmBy, email, phone } = row;
  const present: (ContactKind | null)[] = [
    email === null ? null : CONTACT_KIND.email,
    phone === null ? null : CONTACT_KIND.phone,
    address === null ? null : CONTACT_KIND.mail,
  ];
  const primary = confirmBy ?? present.find((kind) => kind !== null);
  const base = (kind: ContactKind) => ({
    id: `${row.id}:${kind}`,
    label: null,
    isPrimary: kind === primary,
    isConfirmation: kind === confirmBy,
    value: {},
  });
  const contacts: RegistrationContactRecord[] = [];

  if (email !== null) {
    contacts.push({
      ...base(CONTACT_KIND.email),
      ...NO_ADDRESS,
      kind: CONTACT_KIND.email,
      emailAddress: email,
      phoneNumber: null,
    });
  }

  if (phone !== null) {
    contacts.push({
      ...base(CONTACT_KIND.phone),
      ...NO_ADDRESS,
      kind: CONTACT_KIND.phone,
      emailAddress: null,
      phoneNumber: phone,
    });
  }

  if (address !== null) {
    const { line1, line2, ...place } = address;
    contacts.push({
      ...base(CONTACT_KIND.mail),
      ...place,
      kind: CONTACT_KIND.mail,
      emailAddress: null,
      phoneNumber: null,
      addressLine1: line1,
      addressLine2: line2,
    });
  }

  return contacts;
}

export const toTickets = (
  tickets: readonly TicketRow[],
  currency: string,
): RegistrationTicketRecord[] =>
  tickets.map((ticket) => ({
    key: ticket.ticketTypeKey,
    quantity: ticket.quantity,
    unitPriceMinor: ticket.unitPriceMinor,
    currency,
    label: ticket.label,
  }));

function toSummary(row: RegistrationRow, tickets: readonly TicketRow[]): RegistrationSummary {
  return {
    id: row.id,
    eventId: row.eventId,
    formVersion: row.formVersion,
    fullName: row.fullName,
    createdAt: row.createdAt.toISOString(),
    state: registrationState(row),
    paymentDueAt: row.paymentDueAt?.toISOString() ?? null,
    amountDue: row.amountDueMinor,
    amountPaid: row.paidMinor,
    refundDue: refundDueMinor(row),
    metadata: { locale: row.locale, source: row.source },
    contacts: toContacts(row),
    tickets: toTickets(tickets, row.currency),
  };
}

export const toRegistration = (
  row: RegistrationRow,
  tickets: readonly TicketRow[],
): RegistrationRecord => ({ ...toSummary(row, tickets), answers: row.answers });

export const inEvent = (eventId: string, id: string) =>
  and(eq(registrations.eventId, eventId), eq(registrations.id, id));

export async function findRegistration(
  db: DrizzleD1Database,
  eventId: string,
  id: string,
): Promise<{ row: RegistrationRow; registration: RegistrationRecord } | null> {
  const [rows, tickets] = await db.batch([
    db.select().from(registrations).where(inEvent(eventId, id)),
    db.select().from(registrationTickets).where(eq(registrationTickets.registrationId, id)),
  ]);
  const [row] = rows;

  return row === undefined ? null : { row, registration: toRegistration(row, tickets) };
}

export interface NewRegistration {
  values: Omit<typeof registrations.$inferInsert, "id">;
  tickets: readonly RegistrationTicketRecord[];
  statusSession: { tokenHash: string; expiresAt: Date };
}

/** Save a registration, its tickets, status link and owed email, all or nothing. */
export async function saveRegistration(
  db: DrizzleD1Database,
  { values, tickets, statusSession }: NewRegistration,
): Promise<string> {
  const id = newId();
  const statements: [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]] = [
    db.insert(registrations).values({ ...values, id }),
    db.insert(statusSessions).values({ ...statusSession, subjectId: id }),
  ];

  if (tickets.length > 0) {
    statements.push(
      db.insert(registrationTickets).values(
        tickets.map((ticket) => ({
          registrationId: id,
          eventId: values.eventId,
          ticketTypeKey: ticket.key,
          quantity: ticket.quantity,
          unitPriceMinor: ticket.unitPriceMinor,
          label: ticket.label,
        })),
      ),
    );
  }

  if (values.email != null) {
    statements.push(
      db.insert(emails).values({ id: newId(), registrationId: id, kind: "registration_received" }),
    );
  }

  await db.batch(statements);

  return id;
}

export interface RegistrationSearch {
  query: string;
  payment?: PaymentFilter | undefined;
  checkin?: "checked_in" | "not_checked_in" | undefined;
  limit: number;
  /** Newer than this position. */
  before?: RegistrationCursor | undefined;
  /** Older than this position. */
  after?: RegistrationCursor | undefined;
}

export interface RegistrationPage {
  rows: { row: RegistrationRow; summary: RegistrationSummary }[];
  nextCursor: RegistrationCursor | null;
  prevCursor: RegistrationCursor | null;
}

const MIN_PHONE_DIGITS = 3;
const MAX_SEARCH_WORDS = 8;

/** Match every word against the name or email, or digits against the phone number. */
function matchesQuery(query: string): SQL | undefined {
  const words = normalizeFullName(query).split(" ", MAX_SEARCH_WORDS);
  const digits = query.replaceAll(/\D/gu, "");
  const text = sql`${registrations.nameNormalized} || ' ' || coalesce(${registrations.email}, '')`;
  const isPhone = digits.length >= MIN_PHONE_DIGITS && !/\p{L}/u.test(query);

  return or(
    eq(registrations.id, query.toLowerCase()),
    isPhone
      ? sql`instr(${registrations.phone}, ${digits}) > 0`
      : and(...words.map((word) => sql`instr(${text}, ${word}) > 0`)),
  );
}

const toCursor = (row: RegistrationRow | undefined): RegistrationCursor | null =>
  row === undefined ? null : { createdAt: row.createdAt.toISOString(), id: row.id };

const DUE_SOON_MS = 2 * 24 * 60 * 60_000;
const active = isNull(registrations.cancelledAt);
const owes = and(active, lt(registrations.paidMinor, registrations.amountDueMinor));
const nothingPaid = and(owes, eq(registrations.paidMinor, 0));

const PAYMENT_FILTER: Record<PaymentFilter, (now: number) => SQL | undefined> = {
  paid: () => and(active, gte(registrations.paidMinor, registrations.amountDueMinor)),
  unpaid: () => owes,
  due_soon: (now) =>
    and(
      nothingPaid,
      isNull(registrations.paymentReportedAt),
      lte(registrations.paymentDueAt, new Date(now + DUE_SOON_MS)),
    ),
  to_confirm: () => and(nothingPaid, isNotNull(registrations.paymentReportedAt)),
  partly_paid: () => and(owes, gt(registrations.paidMinor, 0)),
  refund_due: () =>
    sql`${registrations.paidMinor} > iif(${registrations.cancelledAt} IS NULL, ${registrations.amountDueMinor}, 0)`,
  cancelled: () => isNotNull(registrations.cancelledAt),
};

const CHECKIN_FILTER = {
  checked_in: isNotNull(registrations.checkedInAt),
  not_checked_in: isNull(registrations.checkedInAt),
} as const;

/** Add the tickets of each registration, in one query. */
export async function withTickets(
  db: DrizzleD1Database,
  rows: readonly RegistrationRow[],
): Promise<RegistrationPage["rows"]> {
  const tickets = await db
    .select()
    .from(registrationTickets)
    .where(
      sql`${registrationTickets.registrationId} IN (SELECT value FROM json_each(${JSON.stringify(rows.map((row) => row.id))}))`,
    );
  const ticketsById = Map.groupBy(tickets, (ticket) => ticket.registrationId);

  return rows.map((row) => ({ row, summary: toSummary(row, ticketsById.get(row.id) ?? []) }));
}

export async function searchRegistrations(
  db: DrizzleD1Database,
  eventId: string,
  options: RegistrationSearch,
): Promise<RegistrationPage> {
  const backwards = options.before !== undefined;
  const cursor = options.before ?? options.after;
  const position = sql`(${registrations.createdAt}, ${registrations.id})`;
  const conditions = [
    eq(registrations.eventId, eventId),
    options.query === "" ? undefined : matchesQuery(options.query),
    options.payment === undefined ? undefined : PAYMENT_FILTER[options.payment](Date.now()),
    options.checkin === undefined ? undefined : CHECKIN_FILTER[options.checkin],
  ];

  if (cursor !== undefined) {
    const at = sql`(${Date.parse(cursor.createdAt)}, ${cursor.id})`;
    conditions.push(backwards ? sql`${position} > ${at}` : sql`${position} < ${at}`);
  }

  const direction = backwards ? asc : desc;
  // One extra row shows whether another page follows, without counting them all.
  const matching = db
    .select()
    .from(registrations)
    .where(and(...conditions))
    .orderBy(direction(registrations.createdAt), direction(registrations.id))
    .limit(options.limit + 1);
  const found = await matching;
  const rows = found.slice(0, options.limit);

  if (backwards) {
    rows.reverse();
  }

  if (rows.length === 0) {
    return { rows: [], nextCursor: null, prevCursor: null };
  }

  const hasMore = found.length > options.limit;

  return {
    rows: await withTickets(db, rows),
    nextCursor: backwards || hasMore ? toCursor(rows.at(-1)) : null,
    prevCursor: (backwards ? hasMore : cursor !== undefined) ? toCursor(rows[0]) : null,
  };
}
