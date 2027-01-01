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

import type { PaymentFilter } from "~/features/events/domain/constants";
import { refundDueMinor, registrationState } from "~/features/events/domain/registration-state";
import type {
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

function toTickets(tickets: readonly TicketRow[], currency: string): RegistrationTicketRecord[] {
  return tickets.map((ticket) => ({
    key: ticket.ticketTypeKey,
    quantity: ticket.quantity,
    unitPriceMinor: ticket.unitPriceMinor,
    currency,
    label: ticket.label,
  }));
}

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
    email: row.email,
    phone: row.phone,
    address: row.address,
    tickets: toTickets(tickets, row.currency),
  };
}

export function toRegistration(
  row: RegistrationRow,
  tickets: readonly TicketRow[],
): RegistrationRecord {
  return { ...toSummary(row, tickets), answers: row.answers };
}

export function inEvent(eventId: string, id: string) {
  return and(eq(registrations.eventId, eventId), eq(registrations.id, id));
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

function toCursor(row: RegistrationRow | undefined): RegistrationCursor | null {
  return row === undefined ? null : { createdAt: row.createdAt.toISOString(), id: row.id };
}

const DUE_SOON_MS = 2 * 24 * 60 * 60_000;
const active = isNull(registrations.cancelledAt);
const owes = and(active, lt(registrations.paidMinor, registrations.amountDueMinor));
const nothingPaid = and(owes, eq(registrations.paidMinor, 0));

const PAYMENT_FILTER: Record<PaymentFilter, (now: number) => SQL | undefined> = {
  paid: () => and(active, gte(registrations.paidMinor, registrations.amountDueMinor)),
  unpaid: () => owes,
  due_soon: (now) => and(nothingPaid, lte(registrations.paymentDueAt, new Date(now + DUE_SOON_MS))),
  partly_paid: () => and(owes, gt(registrations.paidMinor, 0)),
  refund_due: () =>
    sql`${registrations.paidMinor} > iif(${registrations.cancelledAt} IS NULL, ${registrations.amountDueMinor}, 0)`,
  cancelled: () => isNotNull(registrations.cancelledAt),
};

const CHECKIN_FILTER = {
  checked_in: isNotNull(registrations.checkedInAt),
  not_checked_in: isNull(registrations.checkedInAt),
} as const;

/** Tickets for a set of registrations, safe to run inside `db.batch()`. */
export function ticketsForQuery(db: DrizzleD1Database, registrationIds: readonly string[]) {
  return db
    .select()
    .from(registrationTickets)
    .where(
      sql`${registrationTickets.registrationId} IN (SELECT value FROM json_each(${JSON.stringify(registrationIds)}))`,
    );
}

/** Add the tickets of each registration, in one query. */
export async function withTickets(
  db: DrizzleD1Database,
  rows: readonly RegistrationRow[],
): Promise<RegistrationPage["rows"]> {
  if (rows.length === 0) {
    return [];
  }

  const tickets = await ticketsForQuery(
    db,
    rows.map((row) => row.id),
  );
  const ticketsById = Map.groupBy(tickets, (ticket) => ticket.registrationId);

  return rows.map((row) => ({ row, summary: toSummary(row, ticketsById.get(row.id) ?? []) }));
}

/** Read a page of matching registration rows without tickets. */
export async function findRegistrations(
  db: DrizzleD1Database,
  eventId: string,
  options: RegistrationSearch,
): Promise<{
  rows: RegistrationRow[];
  nextCursor: RegistrationCursor | null;
  prevCursor: RegistrationCursor | null;
}> {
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
  const found = await db
    .select()
    .from(registrations)
    .where(and(...conditions))
    .orderBy(direction(registrations.createdAt), direction(registrations.id))
    .limit(options.limit + 1);
  const rows = found.slice(0, options.limit);

  if (backwards) {
    rows.reverse();
  }

  if (rows.length === 0) {
    return { rows: [], nextCursor: null, prevCursor: null };
  }

  const hasMore = found.length > options.limit;

  return {
    rows,
    nextCursor: backwards || hasMore ? toCursor(rows.at(-1)) : null,
    prevCursor: (backwards ? hasMore : cursor !== undefined) ? toCursor(rows[0]) : null,
  };
}

export async function searchRegistrations(
  db: DrizzleD1Database,
  eventId: string,
  options: RegistrationSearch,
): Promise<RegistrationPage> {
  const page = await findRegistrations(db, eventId, options);

  return {
    ...page,
    rows: page.rows.length === 0 ? [] : await withTickets(db, page.rows),
  };
}

export { toSummary };
