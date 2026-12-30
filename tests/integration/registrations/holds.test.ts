import { and, eq, isNull } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { events, ticketTypes } from "~/features/events/server/db/events";
import {
  auditLog,
  emails,
  registrations,
  registrationTickets,
} from "~/features/events/server/db/registrations";
import {
  cancelOverdue,
  remindUnpaid,
  reportPayment,
} from "~/features/events/server/registrations/holds";

import { startMainDatabase } from "../helpers/d1";

const EVENT = "event-1";
const DAY_MS = 24 * 60 * 60_000;
const START = new Date("2027-01-01T00:00:00Z");
const DUE = day(7);
const LABEL = { en: "General" };

let dispose: () => Promise<void>;
let db: DrizzleD1Database;

function day(count: number): Date {
  return new Date(START.getTime() + count * DAY_MS);
}

type RegistrationInput = Partial<typeof registrations.$inferInsert> & { quantity?: number };

/** Save a paid-event registration with its tickets in one batch. */
function register(id: string, { quantity = 1, ...values }: RegistrationInput = {}) {
  return db.batch([
    db.insert(registrations).values({
      id,
      eventId: EVENT,
      source: "public",
      locale: "en",
      fullName: id,
      nameNormalized: id,
      email: `${id}@example.com`,
      answers: {},
      amountDueMinor: 2000,
      currency: "CAD",
      consentAt: START,
      paymentDueAt: DUE,
      ...values,
    }),
    db.insert(registrationTickets).values({
      registrationId: id,
      eventId: EVENT,
      ticketTypeKey: "general",
      quantity,
      unitPriceMinor: 2000,
      label: LABEL,
    }),
  ]);
}

function change(id: string, values: Partial<typeof registrations.$inferInsert>) {
  return db.update(registrations).set(values).where(eq(registrations.id, id));
}

const pay = (at: Date) =>
  ({ paidAt: at, paidAmountMinor: 2000, paymentMethod: "etransfer" }) as const;

/** Match the database rule that rejected a write. */
const brokenRule = (name: string) => ({
  cause: { message: expect.stringContaining(name) as unknown },
});

async function sold(): Promise<number | undefined> {
  const [row] = await db.select({ sold: ticketTypes.sold }).from(ticketTypes);

  return row?.sold;
}

async function emailKinds(): Promise<string[]> {
  const rows = await db.select({ kind: emails.kind }).from(emails);

  return rows.map((row) => row.kind).toSorted();
}

beforeAll(async () => {
  const database = await startMainDatabase();
  db = drizzle(database.db);
  ({ dispose } = database);
});

afterAll(() => dispose());

beforeEach(async () => {
  await db.delete(registrations);
  await db.delete(events);
  await db.insert(events).values({
    id: EVENT,
    status: "published",
    timezone: "America/Moncton",
    defaultLocale: "en",
    title: LABEL,
    summary: LABEL,
    location: {},
    paymentOptions: {},
    notes: [],
    currency: "CAD",
    capacity: 5,
  });
  await db
    .insert(ticketTypes)
    .values({ eventId: EVENT, key: "general", label: LABEL, priceMinor: 2000, capacity: 3 });
});

describe("payment holds", () => {
  it("cancels an overdue registration, frees its tickets and records why", async () => {
    await register("late", { quantity: 3 });
    expect(await cancelOverdue(db, new Date(DUE.getTime() - 1))).toBe(0);
    expect(await sold()).toBe(3);

    expect(await cancelOverdue(db, DUE)).toBe(1);
    expect(await cancelOverdue(db, DUE)).toBe(0);
    expect(await sold()).toBe(0);
    expect(await emailKinds()).toEqual(["cancelled"]);
    expect(await db.select().from(auditLog)).toMatchObject([
      { registrationId: "late", actorId: null, action: "registration.payment_overdue" },
    ]);
  });

  it("keeps paid, reported and open-ended registrations", async () => {
    await register("paid", pay(START));
    await register("reported");
    await register("open", { paymentDueAt: null });
    expect(await reportPayment(db, "reported", day(6))).toBe(true);

    expect(await cancelOverdue(db, day(30))).toBe(0);
    expect(await sold()).toBe(3);
  });

  it("ignores a payment report after cancellation or for a free registration", async () => {
    await register("late");
    await register("free", { amountDueMinor: 0, paymentDueAt: null });
    await cancelOverdue(db, DUE);

    expect(await reportPayment(db, "late", DUE)).toBe(false);
    expect(await reportPayment(db, "free", DUE)).toBe(false);
  });

  it("lets only one of payment and cancellation win", async () => {
    await register("race");
    const [, paid] = await Promise.all([
      cancelOverdue(db, DUE),
      db
        .update(registrations)
        .set(pay(DUE))
        .where(and(eq(registrations.id, "race"), isNull(registrations.cancelledAt)))
        .returning(),
    ]);
    const [row] = await db.select().from(registrations);

    expect(row?.cancelledAt === null).toBe(paid.length === 1);
    expect(row?.paidAt === null).toBe(paid.length === 0);
  });

  it("sends one reminder in the last two days", async () => {
    await register("late");
    await remindUnpaid(db, day(4));
    expect(await emailKinds()).toEqual([]);

    await remindUnpaid(db, day(5));
    await remindUnpaid(db, day(6));
    expect(await emailKinds()).toEqual(["payment_reminder"]);
  });

  it("allows the same person to register again after cancellation", async () => {
    await register("first", { email: "same@example.com" });
    await expect(register("second", { email: "same@example.com" })).rejects.toThrow(
      "registrations.email",
    );

    await cancelOverdue(db, DUE);
    await register("second", { email: "same@example.com" });
    expect(await sold()).toBe(1);
  });

  it("restores a cancelled registration only when tickets are left", async () => {
    await register("first", { quantity: 2 });
    await cancelOverdue(db, DUE);
    await register("second", { quantity: 2 });
    const restore = { cancelledAt: null, cancelReason: null, paymentDueAt: null };

    await expect(change("first", restore)).rejects.toMatchObject(
      brokenRule("ticket_type_capacity_reached"),
    );
    expect(await sold()).toBe(2);

    await db.delete(registrations).where(eq(registrations.id, "second"));
    await change("first", restore);
    expect(await sold()).toBe(2);
  });
});

describe("ticket capacity", () => {
  it("never oversells when many people register at once", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, index) => register(`person-${index}`)),
    );

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(3);
    expect(await sold()).toBe(3);
    expect(await db.select().from(registrations)).toHaveLength(3);
  });

  it("applies the event limit across ticket types", async () => {
    await db
      .insert(ticketTypes)
      .values({ eventId: EVENT, key: "child", label: LABEL, sold: 4, capacity: null });

    await register("fits");
    await expect(register("over")).rejects.toThrow("event_capacity_reached");
  });

  it("lets staff go over the limit", async () => {
    await register("staff", { source: "staff", quantity: 9 });

    expect(await sold()).toBe(9);
  });

  it("subtracts tickets once when a registration is deleted", async () => {
    await register("active");
    await register("cancelled");
    await change("cancelled", { cancelledAt: START, cancelReason: "staff" });
    expect(await sold()).toBe(1);

    await db.delete(registrations);
    expect(await sold()).toBe(0);
  });
});

describe("registration rules", () => {
  it.each([
    ["checking in before payment", "registrations_checked_in", { checkedInAt: START }],
    [
      "a payment below the amount due",
      "registrations_paid",
      { ...pay(START), paidAmountMinor: 1999 },
    ],
    ["a payment without a method", "registrations_paid", { paidAt: START, paidAmountMinor: 2000 }],
    ["cancelling without a reason", "registrations_cancelled", { cancelledAt: START }],
    [
      "cancelling a paid registration as overdue",
      "registrations_cancelled",
      { ...pay(START), cancelledAt: START, cancelReason: "payment_overdue" as const },
    ],
    [
      "checking in a cancelled registration",
      "registrations_checked_in",
      { ...pay(START), checkedInAt: START, cancelledAt: START, cancelReason: "staff" as const },
    ],
  ])("rejects %s", async (_name, rule, values) => {
    await register("person");

    await expect(change("person", values)).rejects.toMatchObject(brokenRule(rule));
  });

  it("allows check-in once paid", async () => {
    await register("person");
    await change("person", pay(START));
    await change("person", { checkedInAt: START });

    const unpaid = { paidAt: null, paidAmountMinor: null, paymentMethod: null };

    await expect(change("person", unpaid)).rejects.toMatchObject(
      brokenRule("registrations_checked_in"),
    );
  });
});
