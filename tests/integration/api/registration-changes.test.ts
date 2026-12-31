import { describe, expect } from "vitest";

import { requestStatusCode, statusSessionCookie } from "../helpers/status-session";
import { test, type ApiHarness } from "./harness";

const EVENT = "01a19000-0000-7000-8000-000000000001";
const DAY_MS = 24 * 60 * 60_000;

interface Registration {
  email: string | null;
  phone: string | null;
  state: string;
  paymentDueAt: string | null;
  amountDue: number;
  amountPaid: number;
  refundDue: number;
}

interface Body {
  data: {
    registration: Registration & { id: string };
    registrations: { id: string }[];
    qrSvg: string | null;
  };
  error?: { code: string } | null;
}

async function send(api: ApiHarness, path: string, json?: Record<string, unknown>) {
  const response = await api.request(`/api/admin/events/${EVENT}/registrations${path}`, {
    method: "POST",
    ...(json === undefined
      ? {}
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(json) }),
  });
  const body = await response.json<Body>();
  await api.settle();

  return { status: response.status, body };
}

async function find(api: ApiHarness, id: string): Promise<Registration> {
  const response = await api.request(`/api/admin/events/${EVENT}/registrations/${id}`);
  const { data } = await response.json<Body>();

  return data.registration;
}

async function listed(api: ApiHarness, payment: string, id: string): Promise<boolean> {
  const response = await api.request(`/api/admin/events/${EVENT}/support?payment=${payment}`);
  const { data } = await response.json<Body>();

  return data.registrations.some((registration) => registration.id === id);
}

let people = 0;

/** Register someone for one paid ticket. */
async function add(api: ApiHarness): Promise<string> {
  people += 1;
  const ticket = await api.db
    .prepare("SELECT key FROM ticket_types WHERE event_id = ? AND price_minor > 0 LIMIT 1")
    .bind(EVENT)
    .first<{ key: string }>();
  const { body, status } = await send(api, "/manual", {
    fullName: "Paying Person",
    email: `payer-${people}@example.com`,
    tickets: [{ key: ticket?.key, quantity: 1 }],
    consent: true,
  });
  expect(status).toBe(201);

  return body.data.registration.id;
}

/** Open the status page from the last emailed link. */
async function openStatus(api: ApiHarness): Promise<Record<string, string>> {
  const link = /"url":"(?<url>[^"]+)"/u.exec(api.sentEmails.at(-1) ?? "")?.groups?.url;
  expect.assert(link !== undefined, "expected a status link");
  const { pathname, search } = new URL(link);

  return { cookie: statusSessionCookie(await api.request(`${pathname}${search}`)) };
}

test.beforeAll(async ({ api }) => {
  await api.signIn("admin@example.com");
});

describe("changing a registration", () => {
  test("gives a pay-by date and lets staff extend it", async ({ api }) => {
    const id = await add(api);
    const { paymentDueAt } = await find(api, id);
    const daysLeft = (Date.parse(paymentDueAt ?? "") - Date.now()) / DAY_MS;
    expect(daysLeft).toBeCloseTo(7, 1);
    expect(api.sentEmails.at(-1)).toMatch(/"label":"Pay by","value":"[^"]+"/u);
    expect(await listed(api, "due_soon", id)).toBe(false);

    expect(await send(api, `/${id}/extend`, { days: 0 })).toMatchObject({ status: 400 });
    expect(await send(api, `/${id}/extend`, { days: 3 })).toMatchObject({ status: 200 });
    const later = await find(api, id);
    expect(Date.parse(later.paymentDueAt ?? "") - Date.parse(paymentDueAt ?? "")).toBe(3 * DAY_MS);
  });

  test("writes in the registration's language and shows staff what was sent", async ({ api }) => {
    const id = await add(api);
    await api.db.prepare("UPDATE registrations SET locale = 'vi' WHERE id = ?").bind(id).run();
    await send(api, `/${id}/cancel`);
    expect(api.sentEmails.at(-1)).toContain("Đăng ký đã bị hủy");

    await api.db
      .prepare(
        "UPDATE emails SET status = 'failed' WHERE registration_id = ? AND kind = 'cancelled'",
      )
      .bind(id)
      .run();
    const response = await api.request(`/api/admin/events/${EVENT}/overview`);
    expect(await response.json()).toMatchObject({ data: { emails: { failed: 1 } } });
    const detail = await api.request(`/api/admin/events/${EVENT}/registrations/${id}`);
    expect(await detail.json()).toMatchObject({
      data: {
        emails: [
          { kind: "registration_received", status: "sent" },
          { kind: "cancelled", status: "failed" },
        ],
      },
    });
  });

  test("lists every attendee for an admin only, and records it", async ({ api }) => {
    const id = await add(api);
    const list = (format: string, headers?: Record<string, string>) =>
      api.request(`/api/admin/events/${EVENT}/attendees`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ format }),
      });
    const response = await list("csv");
    const body = await response.json<{
      data: { attendees: { id: string; tickets: Record<string, number> }[] };
    }>();
    const found = body.data.attendees.find((attendee) => attendee.id === id);
    expect(Object.values(found?.tickets ?? {})).toEqual([1]);

    const entry = await api.db
      .prepare("SELECT action, details FROM audit_log WHERE event_id = ? ORDER BY id DESC LIMIT 1")
      .bind(EVENT)
      .first();
    expect(entry).toEqual({ action: "attendees.export", details: '{"format":"csv"}' });
    expect(await list("pdf")).toMatchObject({ status: 400 });
    expect(await list("csv", { cookie: "none=1" })).toMatchObject({ status: 401 });
  });

  test("cancels with an email, then restores with a new date", async ({ api }) => {
    const id = await add(api);
    expect(await send(api, `/${id}/cancel`)).toMatchObject({ status: 200 });
    expect(api.sentEmails.at(-1)).toContain("Registration cancelled");
    expect(await find(api, id)).toMatchObject({ state: "cancelled" });
    expect(await listed(api, "cancelled", id)).toBe(true);
    expect(await listed(api, "unpaid", id)).toBe(false);

    const refused = { status: 409, body: { error: { code: "event_registration_change_refused" } } };
    expect(await send(api, `/${id}/cancel`)).toMatchObject(refused);
    expect(await send(api, `/${id}/extend`, { days: 3 })).toMatchObject(refused);
    expect(await send(api, `/${id}/checkin`)).toMatchObject({
      status: 409,
      body: { error: { code: "event_registration_cancelled" } },
    });

    expect(await send(api, `/${id}/restore`)).toMatchObject({ status: 200 });
    expect(await find(api, id)).toMatchObject({ state: "awaiting_payment" });
    expect(await send(api, `/${id}/restore`)).toMatchObject(refused);
  });

  test("hides the QR code after cancellation and records the refund once", async ({ api }) => {
    const id = await add(api);
    await send(api, `/${id}/payment`, { method: "cash", note: null });
    expect(await send(api, `/${id}/refund`)).toMatchObject({ status: 409 });
    const headers = await openStatus(api);
    await send(api, `/${id}/cancel`);

    const { amountDue } = await find(api, id);
    expect(await find(api, id)).toMatchObject({ refundDue: amountDue, amountPaid: amountDue });
    expect(await listed(api, "refund_due", id)).toBe(true);
    const page = await api.request("/api/events/status", { headers });
    const status = await page.json<Body>();
    expect(status.data).toMatchObject({ qrSvg: null, registration: { state: "cancelled" } });
    const qr = await api.request(`/api/admin/events/${EVENT}/registrations/${id}/qr`);
    expect(await qr.json()).toMatchObject({ data: { qrAvailable: false, qrSvg: null } });

    expect(await send(api, `/${id}/refund`)).toMatchObject({ status: 200 });
    expect(await find(api, id)).toMatchObject({ refundDue: 0, amountPaid: 0 });
    expect(await send(api, `/${id}/refund`)).toMatchObject({ status: 409 });
  });

  test("spreads a refund over several payments, newest first", async ({ api }) => {
    const id = await add(api);
    const { amountDue } = await find(api, id);
    const insert = api.db.prepare(
      "INSERT INTO payments (id, registration_id, method, amount_minor, created_at, updated_at) VALUES (?, ?, 'cash', ?, ?, 0)",
    );
    await api.db.batch([
      insert.bind(`${id}-1`, id, amountDue, 1),
      insert.bind(`${id}-2`, id, 300, 2),
      insert.bind(`${id}-3`, id, 200, 3),
    ]);
    expect(await find(api, id)).toMatchObject({ refundDue: 500 });

    await send(api, `/${id}/refund`);
    expect(await find(api, id)).toMatchObject({ refundDue: 0, amountPaid: amountDue });
    const { results } = await api.db
      .prepare("SELECT refunded_minor AS n FROM payments WHERE registration_id = ? ORDER BY id")
      .bind(id)
      .all<{ n: number }>();
    expect(results.map(({ n }) => n)).toEqual([0, 300, 200]);
  });

  test("lets the attendee say they paid", async ({ api }) => {
    const id = await add(api);
    const headers = await openStatus(api);
    const report = () =>
      api.request("/api/events/status/payment-sent", { method: "POST", headers });

    expect(await report()).toMatchObject({ status: 200 });
    expect(await report()).toMatchObject({ status: 409 });
    expect(await find(api, id)).toMatchObject({ state: "payment_reported" });
    expect(await listed(api, "to_confirm", id)).toBe(true);

    const anonymous = await api.request("/api/events/status/payment-sent", { method: "POST" });
    expect(anonymous.status).toBe(404);
  });

  test("lets the attendee cancel until they say they paid", async ({ api }) => {
    const id = await add(api);
    const headers = await openStatus(api);
    const cancel = () => api.request("/api/events/status/cancel", { method: "POST", headers });

    expect(await cancel()).toMatchObject({ status: 200 });
    await api.settle();
    expect(api.sentEmails.at(-1)).toContain("You cancelled it.");
    expect(await find(api, id)).toMatchObject({ state: "cancelled" });
    expect(await cancel()).toMatchObject({ status: 409 });

    await send(api, `/${id}/restore`);
    await api.request("/api/events/status/payment-sent", { method: "POST", headers });
    expect(await cancel()).toMatchObject({ status: 409 });
  });

  test("lets the attendee fix their email, and stops links and codes sent to the old one", async ({
    api,
  }) => {
    const id = await add(api);
    const old = await openStatus(api);
    const asked = { registrationId: id, email: `payer-${people}@example.com` };
    const verify = (code: string) =>
      api.request("/api/events/status/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ registrationId: id, code }),
      });
    const opened = await verify(await requestStatusCode(api, asked));
    const oldCode = await requestStatusCode(api, asked);
    const headers = { cookie: statusSessionCookie(opened), "content-type": "application/json" };
    const save = (json: Record<string, unknown>) =>
      api.request("/api/events/status/contact", {
        method: "POST",
        headers,
        body: JSON.stringify(json),
      });

    expect(await save({ email: "not an email" })).toMatchObject({ status: 400 });
    expect(await save({ email: "Fixed@Example.com", phone: "506 555 0001" })).toMatchObject({
      status: 200,
    });
    await api.settle();
    expect(api.sentEmails.at(-1)).toContain("fixed@example.com");
    expect(await verify(oldCode)).toMatchObject({ status: 400 });
    // A phone number can't be added where the form had none.
    expect(await find(api, id)).toMatchObject({ email: "fixed@example.com", phone: null });
    expect(await api.request("/api/events/status", { headers: old })).toMatchObject({
      status: 404,
    });
    expect(await api.request("/api/events/status", { headers })).toMatchObject({ status: 200 });

    const sent = api.sentEmails.length;
    expect(await save({ email: "fixed@example.com" })).toMatchObject({ status: 200 });
    await api.settle();
    expect(api.sentEmails).toHaveLength(sent);

    for (let change = 0; change < 3; change += 1) {
      expect(await save({ email: "fixed@example.com" })).toMatchObject({ status: 200 });
    }
    expect(await save({ email: "sixth@example.com" })).toMatchObject({ status: 409 });
  });

  test("sends a message to the chosen attendees and shows how far it got", async ({ api }) => {
    const id = await add(api);
    const path = `/api/admin/events/${EVENT}/messages`;
    const write = (json: Record<string, unknown>) =>
      api.request(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(json),
      });
    const message = { subject: "Parking", body: "Use lot B.\n\nSee you.", audience: "unpaid" };

    expect(await write({ ...message, subject: "  " })).toMatchObject({ status: 400 });
    expect(await write(message)).toMatchObject({ status: 201 });
    await api.settle();
    expect(api.sentEmails.at(-1)).toContain('"paragraphs":["Use lot B.","See you."]');

    const response = await api.request(path);
    const { data } = await response.json<{
      data: { audience: Record<string, number>; messages: { sent: number; subject: string }[] };
    }>();
    expect(data.messages).toMatchObject([
      { subject: "Parking", sent: data.audience.unpaid, waiting: 0, failed: 0 },
    ]);
    const detail = await api.request(`/api/admin/events/${EVENT}/registrations/${id}`);
    expect(await detail.json()).toMatchObject({
      data: { emails: [{ kind: "registration_received" }, { kind: "message", status: "sent" }] },
    });
  });

  test("updates open pages after changes, and not after failures", async ({ api }) => {
    const id = await add(api);
    const headers = await openStatus(api);
    const change = { eventId: EVENT, to: id };
    api.changes.length = 0;

    await send(api, `/${id}/restore`);
    await find(api, id);
    expect(api.changes).toEqual([]);
    await send(api, `/${id}/extend`, { days: 1 });
    await api.request("/api/events/status/payment-sent", { method: "POST", headers });
    await api.settle();
    expect(api.changes).toEqual([change, change]);
  });
});
