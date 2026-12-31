import { eq } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { events, ticketTypes } from "~/features/events/server/db/events";
import {
  auditLog,
  emails,
  payments,
  registrations,
  registrationTickets,
} from "~/features/events/server/db/registrations";
import {
  cancelOverdue,
  remindUnpaid,
  reportPayment,
} from "~/features/events/server/registrations/holds";

import { startDatabase } from "../helpers/d1";

const EVENT = "event-1";
const DAY_MS = 24 * 60 * 60_000;
const START = new Date("2027-01-01T00:00:00Z");
const LABEL = { en: "General" };

function day(count: number): Date {
  return new Date(START.getTime() + count * DAY_MS);
}

const DUE = day(7);
const BEFORE_DUE = new Date(DUE.getTime() - 1);

let dispose: () => Promise<void>;
let db: DrizzleD1Database;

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
      createdAt: START,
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

function pay(id: string, values: Partial<typeof payments.$inferInsert> = {}) {
  return db.insert(payments).values({
    id: `payment-${id}`,
    registrationId: id,
    method: "etransfer",
    amountMinor: 2000,
    ...values,
  });
}

async function find(id: string) {
  const [row] = await db.select().from(registrations).where(eq(registrations.id, id));

  return row;
}

async function paid(id: string): Promise<number | undefined> {
  const row = await find(id);

  return row?.paidMinor;
}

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
  const database = await startDatabase();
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
    location: { name: "", address: "", mapUrl: null, mapEmbedUrl: null },
    paymentOptions: {
      etransfer: { enabled: false, email: null },
      cash: { enabled: false, address: null, mapUrl: null, mapEmbedUrl: null },
    },
    notes: {},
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
    expect(await cancelOverdue(db, BEFORE_DUE)).toHaveLength(0);
    expect(await sold()).toBe(3);

    expect(await cancelOverdue(db, DUE)).toHaveLength(1);
    expect(await cancelOverdue(db, DUE)).toHaveLength(0);
    expect(await sold()).toBe(0);
    expect(await emailKinds()).toEqual(["cancelled"]);
    expect(await db.select().from(auditLog)).toMatchObject([
      { registrationId: "late", actorId: null, action: "registration.payment_overdue" },
    ]);
  });

  it("keeps paid, reported and open-ended registrations", async () => {
    await register("paid");
    await pay("paid");
    await register("reported");
    await register("open", { paymentDueAt: null });
    expect(await reportPayment(db, "reported", day(6))).toBe(true);

    expect(await cancelOverdue(db, day(30))).toHaveLength(0);
    expect(await sold()).toBe(3);
  });

  it("ignores a payment report after cancellation or for a free registration", async () => {
    await register("late");
    await register("free", { amountDueMinor: 0, paymentDueAt: null });
    await cancelOverdue(db, DUE);

    expect(await reportPayment(db, "late", DUE)).toBe(false);
    expect(await reportPayment(db, "free", DUE)).toBe(false);
  });

  it("leaves a part payment for staff", async () => {
    await register("deposit");
    await pay("deposit", { amountMinor: 500 });

    expect(await cancelOverdue(db, DUE)).toHaveLength(0);
  });

  it("records a payment that arrives after cancellation", async () => {
    await register("late");
    await cancelOverdue(db, DUE);
    await pay("late");

    expect(await find("late")).toMatchObject({ cancelledAt: DUE, paidMinor: 2000 });
  });

  it("sends one reminder in the last two days", async () => {
    await register("late");
    await remindUnpaid(db, day(4));
    expect(await emailKinds()).toEqual([]);

    await remindUnpaid(db, day(5));
    await remindUnpaid(db, day(6));
    expect(await emailKinds()).toEqual(["payment_reminder"]);
  });

  it("doesn't remind someone who registered in the last day", async () => {
    await register("new", { createdAt: day(5), paymentDueAt: day(6) });
    await remindUnpaid(db, day(5));

    expect(await emailKinds()).toEqual([]);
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

describe("payments", () => {
  beforeEach(() => register("person"));

  it("adds up completed payments and subtracts refunds", async () => {
    await pay("person", { id: "deposit", amountMinor: 500 });
    await pay("person", { id: "rest", method: "cash", amountMinor: 1500 });
    await pay("person", { id: "failed", status: "failed" });
    expect(await paid("person")).toBe(2000);

    await db.update(payments).set({ refundedMinor: 300 }).where(eq(payments.id, "rest"));
    expect(await paid("person")).toBe(1700);

    await db.delete(payments).where(eq(payments.id, "deposit"));
    expect(await paid("person")).toBe(1200);
  });

  it("counts an online payment once it completes, even if it is reported twice", async () => {
    const online = { provider: "example", providerRef: "ref-1", status: "pending" } as const;
    await pay("person", online);
    expect(await paid("person")).toBe(0);

    await db.update(payments).set({ status: "completed" }).where(eq(payments.providerRef, "ref-1"));
    await expect(pay("person", { ...online, id: "again" })).rejects.toMatchObject(
      brokenRule("payments.provider"),
    );
    expect(await paid("person")).toBe(2000);
  });

  it("rejects a refund larger than the payment", async () => {
    await expect(pay("person", { refundedMinor: 2001 })).rejects.toMatchObject(
      brokenRule("payments_refund"),
    );
  });
});

describe("check-in", () => {
  const checkIn = { checkedInAt: START };
  const cancel = { cancelledAt: START, cancelReason: "staff" as const };

  beforeEach(() => register("person"));

  it("needs full payment", async () => {
    await pay("person", { amountMinor: 1999 });
    await expect(change("person", checkIn)).rejects.toMatchObject(brokenRule("payment_required"));

    await pay("person", { id: "rest", amountMinor: 1 });
    await change("person", checkIn);
    expect(await find("person")).toMatchObject({ checkedInAt: START });
  });

  it("still records a refund afterwards", async () => {
    await pay("person");
    await change("person", checkIn);
    await db.update(payments).set({ refundedMinor: 2000 });

    expect(await find("person")).toMatchObject({ checkedInAt: START, paidMinor: 0 });
  });

  it("is blocked for a cancelled registration, which needs a reason", async () => {
    await pay("person");
    await expect(change("person", { cancelledAt: START })).rejects.toMatchObject(
      brokenRule("registrations_cancelled"),
    );

    await change("person", cancel);
    await expect(change("person", checkIn)).rejects.toMatchObject(
      brokenRule("registrations_checked_in"),
    );
  });
});
