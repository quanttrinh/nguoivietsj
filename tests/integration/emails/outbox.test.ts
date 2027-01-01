import { eq } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { user } from "~/features/auth/server/db/user";
import { events } from "~/features/events/server/db/events";
import { emails, registrations } from "~/features/events/server/db/registrations";
import {
  listMessages,
  remindAttendees,
  sendRegistrationMessage,
} from "~/features/events/server/emails/announcements";
import { sendEventEmails } from "~/features/events/server/emails/messages";
import {
  registrationEmailsQuery,
  sendPendingEmails,
  type SendEmails,
} from "~/features/events/server/emails/outbox";

import { startDatabase } from "../helpers/d1";

const START = new Date("2027-01-01T00:00:00Z");
const MINUTE_MS = 60_000;
const LABEL = { en: "Event" };

let dispose: () => Promise<void>;
let db: DrizzleD1Database;

function minute(count: number) {
  return new Date(START.getTime() + count * MINUTE_MS);
}
const acceptAll: SendEmails = (batch) => Promise.resolve(batch.map(() => true));
const rejectAll: SendEmails = (batch) => Promise.resolve(batch.map(() => false));

const acceptGood: SendEmails = (batch) => Promise.resolve(batch.map(({ id }) => id === "good"));

async function countSent(...args: Parameters<typeof sendPendingEmails>) {
  const { sent } = await sendPendingEmails(...args);

  return sent;
}

function owe(id: string, registrationId = "person") {
  return db
    .insert(emails)
    .values({ id, registrationId, kind: "registration_received", createdAt: START });
}

async function find(id: string) {
  const [row] = await db.select().from(emails).where(eq(emails.id, id));

  return row;
}

beforeAll(async () => {
  const database = await startDatabase();
  db = drizzle(database.db);
  ({ dispose } = database);
  await db.insert(events).values({
    id: "event",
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
  });
  await db.insert(registrations).values(
    ["person", "other"].map((id) => ({
      id,
      eventId: "event",
      source: "public" as const,
      locale: "en",
      fullName: id,
      nameNormalized: id,
      email: `${id}@example.com`,
      answers: {},
      amountDueMinor: 0,
      currency: "CAD",
      consentAt: START,
    })),
  );
});

afterAll(() => dispose());

beforeEach(async () => {
  await db.delete(emails);
});

describe("pending emails", () => {
  it("drops a reminder once the person has settled it", async () => {
    await db.insert(emails).values([
      { id: "paid", registrationId: "other", kind: "payment_reminder", createdAt: START },
      { id: "owing", registrationId: "person", kind: "payment_reminder", createdAt: START },
    ]);
    await db
      .update(registrations)
      .set({ cancelledAt: START, cancelReason: "attendee" })
      .where(eq(registrations.id, "other"));

    expect(await countSent(db, acceptAll, START)).toBe(1);
    expect(await find("paid")).toBeUndefined();
  });

  it("sends each email once, even when two runs overlap", async () => {
    await owe("one");
    await owe("two");
    const send = vi.fn(acceptAll);

    await Promise.all([sendPendingEmails(db, send, START), sendPendingEmails(db, send, START)]);
    await sendPendingEmails(db, send, minute(60));

    expect(send.mock.calls.flatMap(([batch]) => batch.map(({ id }) => id)).toSorted()).toEqual([
      "one",
      "two",
    ]);
    expect(await find("one")).toMatchObject({ status: "sent", sentAt: START, attempts: 1 });
  });

  it("retries only the emails that weren't accepted", async () => {
    await owe("good");
    await owe("bad");

    expect(await sendPendingEmails(db, acceptGood, START)).toEqual({
      sent: 1,
      retrying: 1,
      failed: 0,
    });
    expect(await countSent(db, acceptAll, minute(4))).toBe(0);
    expect(await countSent(db, acceptAll, minute(5))).toBe(1);
  });

  it("retries after a crash without any cleanup", async () => {
    await owe("one");
    await expect(
      sendPendingEmails(db, () => Promise.reject(new Error("offline")), START),
    ).rejects.toThrow("offline");

    expect(await countSent(db, acceptAll, minute(5))).toBe(1);
  });

  it("waits longer each time and stops after five attempts", async () => {
    await owe("one");
    const waits: number[] = [];
    let now = START;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await sendPendingEmails(db, rejectAll, now);
      const email = await find("one");
      const retryAt = email?.retryAt ?? now;
      waits.push((retryAt.getTime() - now.getTime()) / MINUTE_MS);
      now = retryAt;
    }

    expect(waits).toEqual([5, 20, 80, 320, 1280]);
    expect(await sendPendingEmails(db, acceptAll, now)).toEqual({
      sent: 0,
      retrying: 0,
      failed: 1,
    });
    expect(await find("one")).toMatchObject({ status: "failed" });
  });

  it("can send one registration's emails only", async () => {
    await owe("mine");
    await owe("theirs", "other");

    expect(await countSent(db, acceptAll, START, { registrationId: "person" })).toBe(1);
    expect(await find("theirs")).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("sends at most 20 at a time", async () => {
    await db.batch([owe("first"), ...Array.from({ length: 24 }, (_, index) => owe(`${index}`))]);

    expect(await countSent(db, acceptAll, START)).toBe(20);
    expect(await countSent(db, acceptAll, START)).toBe(5);
  });

  it("stops near the daily limit and leaves the rest for tomorrow, without using an attempt", async () => {
    await db.batch([owe("first"), ...Array.from({ length: 129 }, (_, index) => owe(`${index}`))]);
    let sent = 0;

    for (let run = 0; run < 8; run += 1) {
      sent += await countSent(db, acceptAll, START);
    }

    expect(sent).toBe(100);
    expect(await db.$count(emails, eq(emails.attempts, 0))).toBe(30);
    expect(await countSent(db, acceptAll, minute(24 * 60 + 1))).toBe(20);
  });

  it("sends reminders after everything else and keeps room for registrations", async () => {
    await db.batch([owe("first"), ...Array.from({ length: 79 }, (_, index) => owe(`${index}`))]);
    await db.update(emails).set({ status: "sent", sentAt: START });
    await db
      .insert(emails)
      .values({ id: "soon", registrationId: "person", kind: "event_reminder" });
    await owe("new");

    expect(await countSent(db, acceptAll, START)).toBe(1);
    expect(await find("new")).toMatchObject({ status: "sent" });
    expect(await find("soon")).toMatchObject({ status: "pending", attempts: 0 });
  });

  it("reminds people with a confirmed place once, a day before the event", async () => {
    const startsAt = minute(3 * 24 * 60);
    await db.update(events).set({ startsAt });
    await db.update(registrations).set({ createdAt: START });
    await db
      .update(registrations)
      .set({ amountDueMinor: 100 })
      .where(eq(registrations.id, "other"));

    await remindAttendees(db, minute(2 * 24 * 60 - 1));
    expect(await db.$count(emails)).toBe(0);
    await remindAttendees(db, minute(2 * 24 * 60));
    await remindAttendees(db, minute(2 * 24 * 60 + 5));
    expect(await db.select({ to: emails.registrationId, kind: emails.kind }).from(emails)).toEqual([
      { to: "person", kind: "event_reminder" },
    ]);

    // Too late once the event has started.
    expect(await countSent(db, acceptAll, startsAt)).toBe(0);
    expect(await db.$count(emails)).toBe(0);
  });

  it("sends a no-reply email to an individual registration and hides it from event broadcasts", async () => {
    await db.insert(user).values({ id: "staff-1", name: "Staff", email: "staff@example.com" });
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(
        new Response(JSON.stringify({ responses: [{ success: true }] }), { status: 200 }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await sendRegistrationMessage(
      db,
      {
        actorId: "staff-1",
        eventId: "event",
        registrationId: "person",
        subject: "Seat update",
        body: "First line.\n\nSecond paragraph.",
      },
      START,
    );

    expect(outcome).toBe("queued");
    expect(await listMessages(db, "event")).toEqual([]);
    expect(await registrationEmailsQuery(db, "person")).toMatchObject([
      { kind: "message", status: "pending", subject: "Seat update" },
    ]);

    await sendEventEmails(
      {
        MAILTRAP_API_URL: "https://mailtrap.example/api/send",
        MAILTRAP_API_TOKEN: "token",
        MAILTRAP_FROM_DOMAIN: "example.com",
        MAILTRAP_TEMPLATE: "tpl",
      } as unknown as Env,
      db,
      "https://example.com",
      { registrationId: "person" },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    const payload = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
      requests: {
        from: { email: string };
        to: { email: string }[];
        template_variables: { heading: string; paragraphs: string[]; footer?: string };
      }[];
    };
    expect(payload.requests[0]).toMatchObject({
      from: { email: "no-reply@example.com" },
      to: [{ email: "person@example.com" }],
      template_variables: {
        heading: "Seat update",
        paragraphs: ["First line.", "Second paragraph."],
        footer:
          "This is an automated no-reply email. Please do not reply directly to this message.",
      },
    });

    expect(
      await sendRegistrationMessage(
        db,
        {
          actorId: "staff-1",
          eventId: "event",
          registrationId: "missing",
          subject: "Hi",
          body: "Body",
        },
        START,
      ),
    ).toBe("not_found");

    await db.update(registrations).set({ email: null }).where(eq(registrations.id, "other"));
    expect(
      await sendRegistrationMessage(
        db,
        {
          actorId: "staff-1",
          eventId: "event",
          registrationId: "other",
          subject: "Hi",
          body: "Body",
        },
        START,
      ),
    ).toBe("no_email");

    await owe("received-no-reply");
    fetchMock.mockClear();
    await sendEventEmails(
      {
        MAILTRAP_API_URL: "https://mailtrap.example/api/send",
        MAILTRAP_API_TOKEN: "token",
        MAILTRAP_FROM_DOMAIN: "example.com",
        MAILTRAP_TEMPLATE: "tpl",
      } as unknown as Env,
      db,
      "https://example.com",
      { registrationId: "person" },
    );

    const [, receivedInit] = fetchMock.mock.calls[0] ?? [];
    const receivedPayload = JSON.parse(
      typeof receivedInit?.body === "string" ? receivedInit.body : "{}",
    ) as {
      requests: { from: { email: string }; template_variables: { footer?: string } }[];
    };
    expect(receivedPayload.requests[0]).toMatchObject({
      from: { email: "no-reply@example.com" },
    });
    expect(receivedPayload.requests[0]?.template_variables.footer).toContain(
      "This is an automated no-reply email. Please do not reply directly to this message.",
    );
  });
});
