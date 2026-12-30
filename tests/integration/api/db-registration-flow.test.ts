/* oxlint-disable typescript/no-unsafe-type-assertion, typescript/no-unsafe-assignment, typescript/no-unsafe-member-access, typescript/no-unsafe-call -- API response bodies, D1 JSON columns and the fetched email stub are asserted here. */
import { createHash } from "node:crypto";

import { describe, expect } from "vitest";

import type { D1 } from "../helpers/d1";
import { eventIdBySlug } from "../helpers/events";
import { requestStatusCode, statusSessionToken } from "../helpers/status-session";
import { test, type ApiHarness } from "./harness";

const REGISTRATION_SLUG = "test-event-2027";
const FULL_NAME = "Db Flow Lifecycle Attendee";
const EMAIL = "db-flow-lifecycle@example.com";
const ANSWER = "DB Flow Co";
/** Shared lifecycle state created once for the whole file. */
let eventId = "";
let registrationId = "";
let creationStatus = 0;

async function requireRow<Row>(db: D1, sql: string, ...params: unknown[]): Promise<Row> {
  const row = await db
    .prepare(sql)
    .bind(...params)
    .first<Row>();
  expect.assert(row !== null, `expected a D1 row for: ${sql}`);

  return row;
}

async function countRows(db: D1, sql: string, ...params: unknown[]) {
  const row = await db
    .prepare(sql)
    .bind(...params)
    .first<{ count: number }>();
  expect.assert(row !== null, "expected a D1 row count");

  return row.count;
}

async function responseData<Data>(response: Response): Promise<Data> {
  const payload = (await response.json()) as { data: Data };

  return payload.data;
}

async function errorCode(response: Response) {
  const payload = (await response.json()) as { error?: { code?: string } };

  return payload.error?.code;
}

function registrationBody(
  email: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    fullName: FULL_NAME,
    contacts: [{ kind: "email", email, isConfirmation: true }],
    tickets: [{ key: "general", quantity: 1 }],
    consent: true,
    formVersion: 1,
    answers: { company: ANSWER },
    ...overrides,
  };
}

function postRegistration(api: ApiHarness, email: string): Promise<Response> {
  return api.request(`/api/events/${REGISTRATION_SLUG}/registrations`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-turnstile-token": "test-token" },
    body: JSON.stringify(registrationBody(email)),
  });
}

function postJson(body: Record<string, unknown>): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

test.beforeAll(async ({ api }) => {
  // Authenticate once. Enabling 2FA means signIn() would return a challenge
  // from this point on, so admin calls below reuse this single session.
  await api.signIn("admin@example.com");

  eventId = await eventIdBySlug(api.db, REGISTRATION_SLUG);

  const response = await postRegistration(api, EMAIL);
  creationStatus = response.status;
  const data = await responseData<{ registration: { id: string } }>(response);
  registrationId = data.registration.id;
  await api.settle();
});

describe("registration creation persists D1 rows", () => {
  test("persists the registration, contact, ticket, answer and email rows on creation", async ({
    api,
  }) => {
    expect(creationStatus).toBe(201);

    const stored = await requireRow<{ answers: string }>(
      api.db,
      `SELECT event_id, form_version, full_name, name_normalized, email, confirm_by, answers,
              amount_due_minor, currency
         FROM registrations WHERE id = ?`,
      registrationId,
    );
    expect(stored).toMatchObject({
      event_id: eventId,
      form_version: 1,
      full_name: FULL_NAME,
      name_normalized: FULL_NAME.toLowerCase(),
      email: EMAIL,
      confirm_by: "email",
      amount_due_minor: 2000,
      currency: "CAD",
    });
    expect(JSON.parse(stored.answers)).toEqual({ company: ANSWER });

    const ticket = await requireRow(
      api.db,
      "SELECT event_id, ticket_type_key, quantity, unit_price_minor FROM registration_tickets WHERE registration_id = ?",
      registrationId,
    );
    expect(ticket).toEqual({
      event_id: eventId,
      ticket_type_key: "general",
      quantity: 1,
      unit_price_minor: 2000,
    });

    const email = await requireRow(
      api.db,
      "SELECT kind, status, attempts FROM emails WHERE registration_id = ?",
      registrationId,
    );
    expect(email).toEqual({ kind: "registration_received", status: "sent", attempts: 1 });
  });
});

describe("payment and QR reflect persisted state", () => {
  test("records a payment row and reflects the paid state through the QR endpoint", async ({
    api,
  }) => {
    expect(
      await countRows(
        api.db,
        "SELECT COUNT(*) AS count FROM payments WHERE registration_id = ?",
        registrationId,
      ),
    ).toBe(0);

    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/payment`,
      postJson({ method: "cash", note: "DB flow payment" }),
    );
    const data = await responseData<{
      created: boolean;
      payment: {
        id: string;
        registrationId: string;
        amountMinor: number;
        currency: string;
        method: string;
      };
    }>(response);

    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      created: true,
      payment: {
        registrationId,
        amountMinor: 2000,
        currency: "CAD",
        method: "cash",
      },
    });

    const stored = await requireRow(
      api.db,
      "SELECT id, amount_minor, method FROM payments WHERE registration_id = ?",
      registrationId,
    );
    expect(stored).toEqual({ id: data.payment.id, amount_minor: 2000, method: "cash" });
    expect(
      await countRows(
        api.db,
        "SELECT COUNT(*) AS count FROM payments WHERE registration_id = ?",
        registrationId,
      ),
    ).toBe(1);

    const qr = await api.request(`/api/admin/events/${eventId}/registrations/${registrationId}/qr`);
    const qrData = await responseData<{
      registration: { id: string };
      qrAvailable: boolean;
      qrSvg: string | null;
    }>(qr);

    expect(qr.status).toBe(200);
    expect(qrData).toMatchObject({
      registration: { id: registrationId },
      qrAvailable: true,
    });
    expect(qrData.qrSvg).toContain("<svg");
  });
});

async function checkedInAt(db: D1) {
  const row = await requireRow<{ checked_in_at: number | null }>(
    db,
    "SELECT checked_in_at FROM registrations WHERE id = ?",
    registrationId,
  );

  return row.checked_in_at;
}

describe("check-in lifecycle", () => {
  test("checks in once, keeps the first time on repeats, and can be undone", async ({ api }) => {
    const path = `/api/admin/events/${eventId}/registrations/${registrationId}/checkin`;
    expect(await checkedInAt(api.db)).toBeNull();

    const first = await api.request(path, { method: "POST" });
    const repeat = await api.request(path, { method: "POST" });
    const firstData = await responseData<{ checkin: { checkedInAt: string } }>(first);
    const repeatData = await responseData<{ checkin: { checkedInAt: string } }>(repeat);

    expect(first.status).toBe(201);
    expect(firstData).toMatchObject({
      registration: { id: registrationId },
      alreadyCheckedIn: false,
    });
    expect(repeat.status).toBe(200);
    expect(repeatData).toMatchObject({ checkin: firstData.checkin, alreadyCheckedIn: true });
    expect(await checkedInAt(api.db)).toBe(Date.parse(firstData.checkin.checkedInAt));

    const removed = await api.request(path, { method: "DELETE" });

    expect(removed.status).toBe(200);
    expect(await responseData(removed)).toEqual({ removed: true });
    expect(await checkedInAt(api.db)).toBeNull();
  });
});

describe("status flow persists OTP and session rows", () => {
  test("issues, verifies and reads a status session back from D1", async ({ api }) => {
    const code = await requestStatusCode(api, { registrationId, email: EMAIL });

    const verify = await api.request("/api/events/status/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ registrationId, code }),
    });
    const verified = await responseData<{ ok: boolean }>(verify);
    const token = statusSessionToken(verify);

    expect(verify.status).toBe(200);
    expect(verified.ok).toBe(true);
    expect(token).toBeTruthy();

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const session = await requireRow(
      api.db,
      "SELECT subject_id FROM status_sessions WHERE token_hash = ?",
      tokenHash,
    );
    expect(session).toEqual({ subject_id: registrationId });

    // This harness carries an authenticated browser cookie, so use the API
    // header fallback instead of replacing its cookie jar.
    const status = await api.request("/api/events/status", {
      headers: { "x-status-token": token },
    });
    const document = await responseData<{
      registration: { id: string; fullName: string };
      paid: boolean;
      qrSvg: string | null;
    }>(status);

    expect(status.status).toBe(200);
    expect(document.registration).toMatchObject({ id: registrationId, fullName: FULL_NAME });
    expect(document.paid).toBe(true);
    expect(document.qrSvg).toContain("<svg");
  });
});

describe("duplicate registration leaves D1 unchanged", () => {
  test("rejects a duplicate email without adding a registration or sold tickets", async ({
    api,
  }) => {
    const before = await countRows(
      api.db,
      "SELECT COUNT(*) AS count FROM registrations WHERE event_id = ?",
      eventId,
    );
    const statsBefore = await requireRow(
      api.db,
      "SELECT sum(sold) AS sold FROM ticket_types WHERE event_id = ?",
      eventId,
    );

    const response = await postRegistration(api, EMAIL);

    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe("event_duplicate_registration");
    expect(
      await countRows(
        api.db,
        "SELECT COUNT(*) AS count FROM registrations WHERE event_id = ?",
        eventId,
      ),
    ).toBe(before);

    const statsAfter = await requireRow(
      api.db,
      "SELECT sum(sold) AS sold FROM ticket_types WHERE event_id = ?",
      eventId,
    );
    expect(statsAfter).toEqual(statsBefore);
  });
});
