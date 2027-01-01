import { describe, expect } from "vitest";

import { refuseWrites, type D1 } from "../helpers/d1";
import { test } from "./harness";

const UNKNOWN_EVENT_ID = "01900000-0000-7000-8000-000000000000";
const UNKNOWN_REGISTRATION_ID = "01900000-0001-7000-8000-000000000001";
const MALFORMED_ID = "not-a-uuid";

interface SuccessEnvelope<TData> {
  status: "success";
  data: TData;
  meta: { warnings?: { code: string }[] };
}

interface ErrorEnvelope {
  status: "error";
  data: null;
  error: { code: string; fields?: string[] };
}

async function success<TData>(response: Response): Promise<SuccessEnvelope<TData>> {
  return response.json<SuccessEnvelope<TData>>();
}

async function failure(response: Response): Promise<ErrorEnvelope> {
  return response.json<ErrorEnvelope>();
}

async function seededEvent(db: D1, slug: string): Promise<{ id: string }> {
  const row = await db
    .prepare("SELECT event_id AS id FROM event_slugs WHERE slug = ?")
    .bind(slug)
    .first<{ id: string }>();
  expect.assert(row !== null, `missing seeded event: ${slug}`);

  return row;
}

async function seededRegistration(
  db: D1,
  fullName: string,
): Promise<{ eventId: string; registrationId: string }> {
  const row = await db
    .prepare("SELECT id, event_id FROM registrations WHERE full_name = ? LIMIT 1")
    .bind(fullName)
    .first<{ id: string; event_id: string }>();
  expect.assert(row !== null, `missing seeded registration: ${fullName}`);

  return { eventId: row.event_id, registrationId: row.id };
}

function manualBody(
  fullName: string,
  email: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    fullName,
    email,
    consent: true,
    ...overrides,
  };
}

function postJson(body: Record<string, unknown>): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

test.beforeAll(async ({ api }) => {
  await api.signIn("admin@example.com");
});

describe("admin manual registration API", () => {
  test("creates a manual registration and warns when email is not queued", async ({ api }) => {
    api.disableEmail();
    const { id: eventId } = await seededEvent(api.db, "summer-picnic-2027");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson(
        manualBody("Manual Tester", "manual.tester@example.com", {
          tickets: [{ key: "child", quantity: 1 }],
        }),
      ),
    );
    const body = await success<{
      registration: { id: string; statusUrl: string };
      emailQueued: boolean;
    }>(response);

    expect(response.status).toBe(201);
    expect(body.data.registration).toMatchObject({
      statusUrl: expect.stringContaining("/api/events/status/link") as string,
    });
    expect(body.data.emailQueued).toBe(false);

    const stored = await api.db
      .prepare("SELECT source FROM registrations WHERE id = ?")
      .bind(body.data.registration.id)
      .first<{ source: string }>();
    expect.assert(stored !== null);
    expect(stored.source).toBe("staff");
  });

  test("reports emailQueued when the mail transport is configured", async ({ api }) => {
    const { id: eventId } = await seededEvent(api.db, "test-event-2027");

    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson(
        manualBody("Manual Queued", "manual.queued@example.com", {
          tickets: [{ key: "general", quantity: 1 }],
        }),
      ),
    );
    const body = await success<{ emailQueued: boolean }>(response);

    expect(response.status).toBe(201);
    expect(body.data.emailQueued).toBe(true);
  });

  test.for([
    {
      name: "a blank full name",
      body: { fullName: "   " },
      fields: ["fullName"],
    },
    {
      name: "an unknown ticket key",
      body: { fullName: "Bad Ticket", tickets: [{ key: "bogus", quantity: 1 }] },
      fields: ["tickets"],
    },
    {
      name: "answers without a form version",
      body: { fullName: "No Version", answers: { company: "Acme" } },
      fields: ["answers"],
    },
  ])("rejects a manual registration with ($name)", async ({ body: payload, fields }, { api }) => {
    const { id: eventId } = await seededEvent(api.db, "summer-picnic-2027");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson(payload),
    );
    const body = await failure(response);

    expect(response.status).toBe(400);
    expect(body.error).toMatchObject({ code: "event_invalid_payload", fields });
  });

  // The route validator runs manualRegistrationSchema once; the service keeps
  // only the narrower D1 byte-length checks and their original error code.
  test.for([
    {
      label: "oversized answers",
      overrides: { formVersion: 1, answers: { company: "x".repeat(9 * 1024) } },
      field: "answers",
    },
  ])("rejects a manual registration with $label", async ({ overrides, field }, { api }) => {
    const { id: eventId } = await seededEvent(api.db, "summer-picnic-2027");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson(manualBody("Oversize Payload", `${field}-oversize@example.com`, overrides)),
    );
    const body = await failure(response);

    expect(response.status).toBe(400);
    expect(body.error).toMatchObject({ code: "event_invalid_payload", fields: [field] });
  });

  test.for([
    ["+84 912 345 678", "+84912345678"],
    ["1 (506) 555-0100", "+15065550100"],
    ["0912345678", null],
    ["123 456 7890", null],
    ["not a phone", null],
  ] as const)("checks the phone number %s", async ([phone, stored], { api }) => {
    const { id: eventId } = await seededEvent(api.db, "summer-picnic-2027");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson({
        fullName: "Phone Check",
        consent: true,
        phone,
        tickets: [{ key: "child", quantity: 1 }],
      }),
    );

    if (stored === null) {
      expect(response.status).toBe(400);
      expect((await failure(response)).error).toMatchObject({
        issues: [{ ref: "phone", code: "invalid_phone" }],
      });
    } else {
      expect(response.status).toBe(201);
      expect(
        await api.db
          .prepare("SELECT phone FROM registrations WHERE full_name = 'Phone Check' AND phone = ?")
          .bind(stored)
          .first("phone"),
      ).toBe(stored);
    }
  });

  test("stores contact details in one format", async ({ api }) => {
    const { id: eventId } = await seededEvent(api.db, "summer-picnic-2027");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson({
        fullName: "Mixed Formats",
        consent: true,
        email: "Mixed@Example.com",
        phone: "(416) 555-1234",
        address: {
          line1: "1 First Street",
          city: "Toronto",
          province: "on",
          postalCode: "m5v 1a1",
        },
        tickets: [{ key: "child", quantity: 1 }],
      }),
    );
    expect(response.status).toBe(201);

    const row = await api.db
      .prepare("SELECT email, phone, address FROM registrations WHERE full_name = 'Mixed Formats'")
      .first<{ email: string; phone: string; address: string }>();
    expect(row).toMatchObject({ email: "mixed@example.com", phone: "+14165551234" });
    expect(JSON.parse(row?.address ?? "null")).toStrictEqual({
      line1: "1 First Street",
      line2: null,
      city: "Toronto",
      province: "ON",
      postalCode: "M5V 1A1",
      country: "CA",
    });
  });

  test("does not let a manual registration's email block a public registration", async ({
    api,
  }) => {
    const { id: eventId } = await seededEvent(api.db, "test-event-2027");
    const email = "manual-then-public@example.com";

    const manualResponse = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson({
        fullName: "Manual First",
        email,
        consent: true,
        tickets: [{ key: "general", quantity: 1 }],
      }),
    );
    expect(manualResponse.status).toBe(201);

    const publicResponse = await api.request("/api/events/test-event-2027/registrations", {
      method: "POST",
      headers: { "content-type": "application/json", "x-turnstile-token": "test-token" },
      body: JSON.stringify({
        fullName: "Public Second",
        email,
        tickets: [{ key: "general", quantity: 1 }],
        consent: true,
        formVersion: 1,
      }),
    });
    const publicBody = await publicResponse.json<{
      status?: string;
      data?: { registration?: { id?: string } };
      error?: { code?: string } | null;
    }>();

    expect(publicResponse.status).toBe(201);
    expect(publicBody.status).toBe("success");
    expect(publicBody.error).toBeNull();
    expect(publicBody.data?.registration?.id).toBeTruthy();

    const stored = await api.db
      .prepare("SELECT id, source FROM registrations WHERE email = ?")
      .bind(email)
      .all<{ id: string; source: string }>();
    expect(stored.results).toHaveLength(2);
    expect(new Set(stored.results.map((row) => row.id)).size).toBe(2);
    expect(new Set(stored.results.map((row) => row.source))).toEqual(new Set(["public", "staff"]));
  });

  test.for([
    { label: "empty", body: {} },
    { label: "blank name", body: { fullName: "" } },
    { label: "invalid tickets", body: { fullName: "Valid Name", tickets: "bad" } },
  ])("rejects a malformed manual registration payload ($label)", async ({ body }, { api }) => {
    const { id: eventId } = await seededEvent(api.db, "summer-picnic-2027");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson(body),
    );
    const error = await failure(response);

    expect(response.status).toBe(400);
    expect(error.error.code).toBe("bad_request");
  });

  test("propagates an unexpected error during manual registration", async ({ api }) => {
    const { id: eventId } = await seededEvent(api.db, "summer-picnic-2027");
    await refuseWrites(api.db, "INSERT ON registrations");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson(manualBody("Refused Write", "refused.write@example.com")),
    );

    expect(response.status).toBe(500);
  });

  test("returns 404 when creating a manual registration for an unknown event", async ({ api }) => {
    const response = await api.request(
      `/api/admin/events/${UNKNOWN_EVENT_ID}/registrations/manual`,
      postJson(manualBody("Orphan Manual", "orphan.manual@example.com")),
    );
    const body = await failure(response);

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("event_not_found");
  });
});

describe("admin check-in API", () => {
  test("rejects check-in while payment is outstanding", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Dorothy Vaughan");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/checkin`,
      { method: "POST" },
    );
    const body = await failure(response);

    expect(response.status).toBe(402);
    expect(body.error.code).toBe("event_payment_required");
  });

  test("checks in a paid registration and then removes the check-in", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Grace Hopper");
    const checkinPath = `/api/admin/events/${eventId}/registrations/${registrationId}/checkin`;

    const checkinResponse = await api.request(checkinPath, { method: "POST" });
    const checkinBody = await success<{
      registration: { id: string };
      checkin: { checkedInAt: string };
      alreadyCheckedIn: boolean;
    }>(checkinResponse);

    expect(checkinResponse.status).toBe(201);
    expect(checkinBody.data).toMatchObject({
      registration: { id: registrationId },
      alreadyCheckedIn: false,
    });
    expect(checkinBody.data.checkin.checkedInAt).toBeTruthy();

    const removeResponse = await api.request(checkinPath, { method: "DELETE" });
    const removeBody = await success<{ removed: boolean }>(removeResponse);

    expect(removeResponse.status).toBe(200);
    expect(removeBody.data).toEqual({ removed: true });

    const stored = await api.db
      .prepare("SELECT checked_in_at FROM registrations WHERE id = ?")
      .bind(registrationId)
      .first<{ checked_in_at: number | null }>();
    expect(stored).toEqual({ checked_in_at: null });
  });

  test("lists arrivals, and what someone still owes, for the door", async ({ api }) => {
    const { eventId } = await seededRegistration(api.db, "Dorothy Vaughan");
    async function list(search = "") {
      const response = await api.request(`/api/admin/events/${eventId}/check-ins${search}`);
      expect(response.status).toBe(200);
      return success<{
        counts: { sold: number; arrived: number };
        arrivals: { fullName: string; amountOwed: number; checkedInAt: string | null }[];
      }>(response);
    }

    const recent = await list();
    expect(recent.data.arrivals.every(({ checkedInAt }) => checkedInAt !== null)).toBe(true);
    expect(recent.data.counts.arrived).toBeLessThan(recent.data.counts.sold);

    const found = await list("?q=dorothy");
    expect(found.data.counts).toEqual(recent.data.counts);
    expect(found.data.arrivals).toHaveLength(1);
    expect(found.data.arrivals[0]).toMatchObject({
      fullName: "Dorothy Vaughan",
      checkedInAt: null,
    });
    expect(found.data.arrivals[0]?.amountOwed).toBeGreaterThan(0);
    expect(found.data.arrivals[0]).not.toHaveProperty("email");
  });

  test("reports an existing check-in without creating a duplicate", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Ada Lovelace");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/checkin`,
      { method: "POST" },
    );
    const body = await success<{
      checkin: { checkedInAt: string };
      alreadyCheckedIn: boolean;
    }>(response);

    expect(response.status).toBe(200);
    expect(body.data.alreadyCheckedIn).toBe(true);
    expect(body.data.checkin.checkedInAt).toBe("2026-10-28T18:10:00.000Z");
  });

  test("returns 404 when checking in an unknown registration", async ({ api }) => {
    const { eventId } = await seededRegistration(api.db, "Ada Lovelace");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${UNKNOWN_REGISTRATION_ID}/checkin`,
      { method: "POST" },
    );
    const body = await failure(response);

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("event_registration_not_found");
  });

  test("returns 404 when checking in an unknown event", async ({ api }) => {
    const response = await api.request(
      `/api/admin/events/${UNKNOWN_EVENT_ID}/registrations/${UNKNOWN_REGISTRATION_ID}/checkin`,
      { method: "POST" },
    );
    const body = await failure(response);

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("event_not_found");
  });

  test("returns 404 when removing a check-in that does not exist", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Dorothy Vaughan");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/checkin`,
      { method: "DELETE" },
    );
    const body = await failure(response);

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("event_checkin_not_found");
  });

  test.for(["POST", "DELETE"])(
    "rejects a malformed registration id on check-in %s",
    async (method, { api }) => {
      const { eventId } = await seededRegistration(api.db, "Ada Lovelace");
      const response = await api.request(
        `/api/admin/events/${eventId}/registrations/${MALFORMED_ID}/checkin`,
        { method },
      );

      expect(response.status).toBe(400);
    },
  );
});

describe("admin registration QR API", () => {
  test("returns a QR document for a paid registration", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Ada Lovelace");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/qr`,
    );
    const body = await success<{
      event: { id: string };
      registration: { id: string };
      qrAvailable: boolean;
      qrSvg: string | null;
    }>(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      event: { id: eventId },
      registration: { id: registrationId },
      qrAvailable: true,
    });
    expect(body.data.qrSvg).toContain("<svg");
  });

  test("omits the QR svg for an unpaid registration", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Dorothy Vaughan");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/qr`,
    );
    const body = await success<{ qrAvailable: boolean; qrSvg: string | null }>(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({ qrAvailable: false, qrSvg: null });
  });

  test("treats a zero balance as QR-available without a payment", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Mary Jackson");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/qr`,
    );
    const body = await success<{ qrAvailable: boolean; qrSvg: string | null }>(response);

    expect(response.status).toBe(200);
    expect(body.data.qrAvailable).toBe(true);
    expect(body.data.qrSvg).toContain("<svg");
  });

  test("falls back to the event currency for a registration without tickets", async ({ api }) => {
    const { id: eventId } = await seededEvent(api.db, "summer-picnic-2027");
    const created = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson(manualBody("No Ticket Holder", "no.ticket@example.com")),
    );
    const createdBody = await success<{ registration: { id: string } }>(created);
    expect.assert(created.status === 201);

    const detail = await api.request(
      `/api/admin/events/${eventId}/registrations/${createdBody.data.registration.id}`,
    );
    const body = await success<{ amountDue: number; currency: string }>(detail);

    expect(detail.status).toBe(200);
    expect(body.data).toMatchObject({ amountDue: 0, currency: "CAD" });
  });

  test.for([
    {
      name: "unknown event",
      path: (_eventId: string, registrationId: string) =>
        `/api/admin/events/${UNKNOWN_EVENT_ID}/registrations/${registrationId}/qr`,
      code: "event_not_found",
    },
    {
      name: "unknown registration",
      path: (eventId: string, _registrationId: string) =>
        `/api/admin/events/${eventId}/registrations/${UNKNOWN_REGISTRATION_ID}/qr`,
      code: "event_registration_not_found",
    },
  ])("returns 404 for ($name) on QR lookup", async ({ path, code }, { api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Ada Lovelace");
    const response = await api.request(path(eventId, registrationId));
    const body = await failure(response);

    expect(response.status).toBe(404);
    expect(body.error.code).toBe(code);
  });

  test("rejects malformed QR parameters", async ({ api }) => {
    const response = await api.request(
      `/api/admin/events/${MALFORMED_ID}/registrations/${MALFORMED_ID}/qr`,
    );

    expect(response.status).toBe(400);
  });
});

describe("admin payment recording API", () => {
  test("records a payment for an unpaid registration", async ({ api }) => {
    api.disableEmail();
    const { eventId, registrationId } = await seededRegistration(api.db, "Alan Turing");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/payment`,
      postJson({ method: "cash", note: "Admin cash" }),
    );
    const body = await success<{
      payment: {
        id: string;
        registrationId: string;
        amountMinor: number;
        currency: string;
        method: string;
        note: string | null;
      };
      emailQueued: boolean;
      created: boolean;
    }>(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      payment: {
        registrationId,
        amountMinor: 1500,
        currency: "CAD",
        method: "cash",
        note: "Admin cash",
      },
      emailQueued: false,
      created: true,
    });

    const stored = await api.db
      .prepare("SELECT id, amount_minor FROM payments WHERE registration_id = ?")
      .bind(registrationId)
      .first<{ id: string; amount_minor: number }>();
    expect.assert(stored !== null && stored.id === body.data.payment.id);
    expect(stored.amount_minor).toBe(1500);
  });

  test("updates an existing payment without re-queuing the email", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Alan Turing");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/payment`,
      postJson({ method: "etransfer", note: "Updated note" }),
    );
    const body = await success<{
      payment: { method: string; note: string | null };
      emailQueued: boolean;
      created: boolean;
    }>(response);

    expect(response.status).toBe(200);
    expect(body.data).toMatchObject({
      payment: { method: "etransfer", note: "Updated note" },
      emailQueued: false,
      created: false,
    });

    const rows = await api.db
      .prepare("SELECT id FROM payments WHERE registration_id = ?")
      .bind(registrationId)
      .all<{ id: string }>();
    expect(rows.results).toHaveLength(1);
  });

  test("throttles payment toggles when the limiter rejects", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Dorothy Vaughan");
    const path = `/api/admin/events/${eventId}/registrations/${registrationId}/payment`;

    await api.db
      .prepare("DELETE FROM payments WHERE registration_id = ?")
      .bind(registrationId)
      .run();
    api.limiters.payment.allow = false;

    try {
      const post = await api.request(path, postJson({ method: "cash" }));
      expect(post.status).toBe(429);

      const del = await api.request(path, { method: "DELETE" });
      expect(del.status).toBe(429);

      const rows = await api.db
        .prepare("SELECT id FROM payments WHERE registration_id = ?")
        .bind(registrationId)
        .all<{ id: string }>();
      expect(rows.results).toHaveLength(0);
    } finally {
      api.limiters.payment.allow = true;
    }
  });

  test("emails a confirmation for each new payment, in the event's currency", async ({ api }) => {
    const { id: eventId } = await seededEvent(api.db, "summer-picnic-2027");
    const person = manualBody("Payment Email", "payment.email@example.com", {
      tickets: [{ key: "general", quantity: 1 }],
    });
    const manual = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson(person),
    );
    const created = await success<{ registration: { id: string } }>(manual);
    await api.settle();
    const sentBefore = api.sentEmails.length;
    const path = `/api/admin/events/${eventId}/registrations/${created.data.registration.id}/payment`;
    const recorded = await success<{ emailQueued: boolean; created: boolean }>(
      await api.request(path, postJson({ method: "cash" })),
    );
    await api.settle();

    expect(recorded.data).toMatchObject({ emailQueued: true, created: true });
    const sent = api.sentEmails.slice(sentBefore);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Payment confirmed");
    expect(sent[0]).toContain("CA$");
  });

  test("refuses a payment when nothing is owed", async ({ api }) => {
    const { id: eventId } = await seededEvent(api.db, "summer-picnic-2027");
    const person = manualBody("Nothing Owed", "nothing.owed@example.com");
    const manual = await api.request(
      `/api/admin/events/${eventId}/registrations/manual`,
      postJson(person),
    );
    const created = await success<{ registration: { id: string } }>(manual);
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${created.data.registration.id}/payment`,
      postJson({ method: "cash" }),
    );

    const body = await failure(response);

    expect(response.status).toBe(409);
    expect(body.error.code).toBe("event_payment_update_failed");
  });

  test("deletes a recorded payment and reports a missing payment", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Alan Turing");
    const path = `/api/admin/events/${eventId}/registrations/${registrationId}/payment`;

    const deleteResponse = await api.request(path, { method: "DELETE" });
    const deleteBody = await success<{ removed: boolean }>(deleteResponse);

    expect(deleteResponse.status).toBe(200);
    expect(deleteBody.data).toEqual({ removed: true });

    const missingResponse = await api.request(path, { method: "DELETE" });
    const missingBody = await failure(missingResponse);

    expect(missingResponse.status).toBe(404);
    expect(missingBody.error.code).toBe("event_payment_not_found");
  });

  test.for([
    { name: "a missing method", body: {} },
    { name: "an unknown method", body: { method: "cheque" } },
    { name: "other without a note", body: { method: "other" } },
    { name: "an overlong note", body: { method: "cash", note: "x".repeat(501) } },
  ])("rejects ($name) when recording a payment", async ({ body: payload }, { api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Alan Turing");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/payment`,
      postJson(payload),
    );
    const body = await failure(response);

    expect(response.status).toBe(400);
    expect(body.error.code).toBe("bad_request");
  });

  test("returns 404 when recording a payment for an unknown registration", async ({ api }) => {
    const { eventId } = await seededRegistration(api.db, "Alan Turing");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${UNKNOWN_REGISTRATION_ID}/payment`,
      postJson({ method: "cash" }),
    );
    const body = await failure(response);

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("event_registration_not_found");
  });

  test("returns 404 when recording a payment for an unknown event", async ({ api }) => {
    const response = await api.request(
      `/api/admin/events/${UNKNOWN_EVENT_ID}/registrations/${UNKNOWN_REGISTRATION_ID}/payment`,
      postJson({ method: "cash" }),
    );
    const body = await failure(response);

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("event_not_found");
  });

  test("returns 404 when deleting a payment that does not exist", async ({ api }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Lillian Gilbreth");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/payment`,
      { method: "DELETE" },
    );
    const body = await failure(response);

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("event_payment_not_found");
  });

  test("rejects malformed payment parameters", async ({ api }) => {
    const { eventId } = await seededRegistration(api.db, "Alan Turing");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${MALFORMED_ID}/payment`,
      postJson({ method: "cash" }),
    );

    expect(response.status).toBe(400);
  });
});

describe("individual registration no-reply email", () => {
  test("queues a no-reply email, shows its subject on the detail page, and hides it from broadcasts", async ({
    api,
  }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Alan Turing");
    const response = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/email`,
      postJson({ subject: "Table assignment", body: "Please check in at desk B." }),
    );
    const body = await success<{ queued: boolean }>(response);

    expect(response.status).toBe(201);
    expect(body.data.queued).toBe(true);

    const detailResponse = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}`,
    );
    const detail = await success<{
      emails: { kind: string; status: string; subject: string | null }[];
    }>(detailResponse);

    expect(detail.data.emails).toContainEqual(
      expect.objectContaining({ kind: "message", subject: "Table assignment" }),
    );

    const broadcastsResponse = await api.request(`/api/admin/events/${eventId}/messages`);
    const broadcasts = await success<{ messages: { subject: string }[] }>(broadcastsResponse);

    expect(broadcasts.data.messages.map((item) => item.subject)).not.toContain("Table assignment");
  });

  test("rejects registrations without an email, unknown registrations, and blank content", async ({
    api,
  }) => {
    const { eventId, registrationId } = await seededRegistration(api.db, "Dorothy Vaughan");

    const blank = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/email`,
      postJson({ subject: "   ", body: "Hello" }),
    );
    expect(blank.status).toBe(400);

    const missing = await api.request(
      `/api/admin/events/${eventId}/registrations/${UNKNOWN_REGISTRATION_ID}/email`,
      postJson({ subject: "Hello", body: "World" }),
    );
    expect(missing.status).toBe(404);

    await api.db
      .prepare("UPDATE registrations SET email = NULL WHERE id = ?")
      .bind(registrationId)
      .run();
    const noEmail = await api.request(
      `/api/admin/events/${eventId}/registrations/${registrationId}/email`,
      postJson({ subject: "Hello", body: "World" }),
    );
    const noEmailBody = await failure(noEmail);

    expect(noEmail.status).toBe(409);
    expect(noEmailBody.error.code).toBe("event_registration_no_email");
  });
});
