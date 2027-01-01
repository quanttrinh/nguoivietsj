import { describe, expect } from "vitest";

import type { Permission } from "~/features/auth/permissions";

import { JSON_HEADERS } from "../helpers/constants";
import { expectRow, parseJson, statusOf } from "../helpers/http";
import { test, type ApiHarness } from "./harness";

const ID = "01a19000-0000-7000-8000-00000000ffff";

async function signInWith(api: ApiHarness, permissions: Permission[]): Promise<void> {
  const email = `${crypto.randomUUID()}@example.com`;
  await api.signIn("admin@example.com");
  const created = await api.request("/api/admin/users", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ name: "Someone", email, permissions }),
  });
  expect(created.status).toBe(201);
  await api.signIn(email);
}

async function eventId(api: ApiHarness, status: string): Promise<string> {
  const row = await api.db
    .prepare("SELECT id FROM events WHERE status = ? LIMIT 1")
    .bind(status)
    .first<{ id: string }>();

  return expectRow(row).id;
}

describe("route permissions", () => {
  const registration = `/registrations/${ID}`;
  const ROUTES: [method: string, path: string, needs: Permission][] = [
    ["GET", "/check-ins", "checkIn"],
    ["POST", `${registration}/checkin`, "checkIn"],
    ["DELETE", `${registration}/checkin`, "checkIn"],
    ["GET", "/support", "registrations"],
    ["GET", registration, "registrations"],
    ["GET", `${registration}/qr`, "registrations"],
    ["GET", "/activity", "registrations"],
    ["POST", "/registrations/manual", "registrations"],
    ["POST", `${registration}/payment`, "payments"],
    ["DELETE", `${registration}/payment`, "payments"],
    ["POST", `${registration}/extend`, "payments"],
    ["POST", `${registration}/refund`, "refunds"],
    ["POST", `${registration}/cancel`, "refunds"],
    ["POST", `${registration}/restore`, "refunds"],
    ["PATCH", "", "events"],
    ["GET", "/form-versions", "events"],
    ["POST", "/form-versions", "events"],
    ["PUT", "/form-versions/1", "events"],
    ["POST", "/ticket-types", "events"],
    ["PATCH", "/ticket-types/general", "events"],
    ["GET", "/messages", "messages"],
    ["POST", "/messages", "messages"],
    ["POST", `${registration}/email`, "messages"],
    ["POST", "/attendees", "attendeeExport"],
  ];

  test("each route refuses people with only the other permissions", async ({ api }) => {
    const id = await eventId(api, "published");
    const others = {
      checkIn: ["registrations", "payments", "refunds", "events", "messages", "attendeeExport"],
      registrations: ["checkIn", "events", "messages", "blog", "staff"],
      payments: ["checkIn", "registrations", "refunds", "events", "messages", "attendeeExport"],
      refunds: ["checkIn", "registrations", "payments", "events", "messages", "attendeeExport"],
      events: ["checkIn", "registrations", "payments", "refunds", "messages", "attendeeExport"],
      messages: ["checkIn", "registrations", "payments", "refunds", "events", "attendeeExport"],
      attendeeExport: ["checkIn", "registrations", "payments", "refunds", "events", "messages"],
    } satisfies Partial<Record<Permission, Permission[]>>;

    for (const [needs, permissions] of Object.entries(others)) {
      await signInWith(api, permissions);
      for (const [method, path] of ROUTES.filter((route) => route[2] === needs)) {
        const status = await statusOf(api.request(`/api/admin/events/${id}${path}`, { method }));
        expect([method, path, status]).toEqual([method, path, 403]);
      }
    }
  });

  test.for(ROUTES)("%s %s accepts %s", async ([method, path, needs], { api }) => {
    const id = await eventId(api, "published");
    await signInWith(api, [needs]);

    expect(await statusOf(api.request(`/api/admin/events/${id}${path}`, { method }))).not.toBe(403);
  });
});

describe("check-in only", () => {
  test("sees published events, and no others", async ({ api }) => {
    const published = await eventId(api, "published");
    await api.db.prepare("UPDATE events SET status = 'draft' WHERE id <> ?").bind(published).run();
    const draft = await eventId(api, "draft");
    await signInWith(api, ["checkIn"]);
    const list = await parseJson<{
      data: { events: { status: string }[] };
      meta: { pagination: { total: number } };
    }>(await api.request("/api/admin/events"));

    expect(list.data.events.length).toBeGreaterThan(0);
    expect(list.data.events.every(({ status }) => status === "published")).toBe(true);
    expect(list.meta.pagination.total).toBe(list.data.events.length);
    expect(await statusOf(api.request(`/api/admin/events/${published}/title`))).toBe(200);
    expect(await statusOf(api.request(`/api/admin/events/${draft}/title`))).toBe(404);
    expect(await statusOf(api.request(`/api/admin/events/${draft}/check-ins`))).toBe(404);
    expect(await statusOf(api.request(`/api/admin/events/${published}/preview`))).toBe(403);
  });
});

test("someone without permissions can sign in but open nothing", async ({ api }) => {
  await signInWith(api, []);
  const session = await parseJson<{ data: { user: { allowed: string[] } } }>(
    await api.request("/api/auth/session"),
  );

  expect(session.data.user.allowed).toEqual([]);
  expect(await statusOf(api.request("/api/admin/events"))).toBe(403);
  expect(await statusOf(api.request("/api/admin/users"))).toBe(403);
  expect(
    await statusOf(
      api.request("/api/admin/users", { method: "POST", headers: JSON_HEADERS, body: "{}" }),
    ),
  ).toBe(403);
});
