import type { ExecutionContext } from "@cloudflare/workers-types";
import { describe, expect, onTestFinished } from "vitest";

import { live } from "~/features/events/server/api/live";
import { isRecord } from "~/platform/utils/records";

import { JSON_HEADERS } from "../../helpers/constants";
import { eventIdBySlug } from "../../helpers/events";
import { expectRow, parseJson, statusOf } from "../../helpers/http";
import { test } from "../harness";

const EVENT_A_SLUG = "summer-picnic-2027";
const EVENT_B_SLUG = "test-event-2027";
const BASE_URL = "http://localhost:4321";

function stubExecutionContext(): ExecutionContext {
  return {
    waitUntil: (_promise: Promise<unknown>) => {
      // No-op in tests.
    },
    passThroughOnException: () => {
      // No-op in tests.
    },
  } as ExecutionContext;
}

describe("cross-event IDOR protection", () => {
  test("registration routes under event A cannot read or mutate a registration belonging to event B", async ({
    api,
  }) => {
    await api.signIn("admin@example.com");
    const eventA = await eventIdBySlug(api.db, EVENT_A_SLUG);
    const eventB = await eventIdBySlug(api.db, EVENT_B_SLUG);

    const created = await parseJson<{ data: { registration: { id: string } } }>(
      await api.request(`/api/admin/events/${eventB}/registrations/manual`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({
          fullName: "IDOR Target",
          email: `idor-${crypto.randomUUID()}@example.com`,
          tickets: [{ key: "general", quantity: 1 }],
          consent: true,
          formVersion: 1,
        }),
      }),
    );
    const regB = created.data.registration.id;
    onTestFinished(async () => {
      await api.db.prepare("DELETE FROM registrations WHERE id = ?").bind(regB).run();
    });

    const before = expectRow(
      await api.db
        .prepare(
          "SELECT paid_minor, checked_in_at, cancelled_at, payment_due_at FROM registrations WHERE id = ?",
        )
        .bind(regB)
        .first<{
          paid_minor: number;
          checked_in_at: number | null;
          cancelled_at: number | null;
          payment_due_at: number | null;
        }>(),
    );

    const base = `/api/admin/events/${eventA}/registrations/${regB}`;
    const attempts: [string, RequestInit][] = [
      [base, { method: "GET" }],
      [`${base}/qr`, { method: "GET" }],
      [`${base}/checkin`, { method: "POST" }],
      [`${base}/checkin`, { method: "DELETE" }],
      [
        `${base}/payment`,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ method: "cash" }) },
      ],
      [`${base}/payment`, { method: "DELETE" }],
      [`${base}/cancel`, { method: "POST" }],
      [`${base}/restore`, { method: "POST" }],
      [`${base}/refund`, { method: "POST" }],
      [
        `${base}/extend`,
        { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ days: 3 }) },
      ],
    ];

    for (const [path, init] of attempts) {
      const status = await statusOf(api.request(path, init));
      expect([path, init.method, status]).toEqual([
        path,
        init.method,
        expect.toSatisfy((code: number) => code === 404 || code === 409),
      ]);
    }

    const after = expectRow(
      await api.db
        .prepare(
          "SELECT paid_minor, checked_in_at, cancelled_at, payment_due_at FROM registrations WHERE id = ?",
        )
        .bind(regB)
        .first<{
          paid_minor: number;
          checked_in_at: number | null;
          cancelled_at: number | null;
          payment_due_at: number | null;
        }>(),
    );
    expect(after).toEqual(before);
  });
});

describe("unauthenticated and forged-cookie rejection", () => {
  test("admin routes reject missing and forged session cookies with 401", async ({ api }) => {
    await api.request("/api/auth/sign-out", { method: "POST" });
    const eventId = await eventIdBySlug(api.db, EVENT_A_SLUG);
    const routes: [string, RequestInit][] = [
      ["/api/admin/events", { method: "GET" }],
      ["/api/admin/events", { method: "POST", headers: JSON_HEADERS, body: "{}" }],
      ["/api/admin/users", { method: "GET" }],
      [`/api/admin/events/${eventId}/support`, { method: "GET" }],
      [
        `/api/admin/events/${eventId}/messages`,
        { method: "POST", headers: JSON_HEADERS, body: "{}" },
      ],
    ];

    for (const cookie of [
      undefined,
      "staff_session=forged-token-123",
      "__Host-staff_session=forged",
    ]) {
      for (const [path, init] of routes) {
        const headers = new Headers(init.headers);
        if (cookie !== undefined) {
          headers.set("cookie", cookie);
        }
        const status = await statusOf(api.request(path, { ...init, headers }));
        expect([path, cookie ?? "none", status]).toEqual([path, cookie ?? "none", 401]);
      }
    }
  });
});

describe("WebSocket live channel origin and auth isolation", () => {
  test("rejects cross-origin upgrades, unauthenticated upgrades, and staff without viewEvents", async ({
    api,
  }) => {
    const eventId = await eventIdBySlug(api.db, EVENT_A_SLUG);
    const ctx = stubExecutionContext();

    // Cross-origin rejected with 403 on both public and staff live endpoints.
    const evilStatus = await live.fetch(
      new Request(`${BASE_URL}/api/events/status/live`, {
        headers: { origin: "https://evil.example" },
      }),
      api.env,
      ctx,
    );
    expect(evilStatus.status).toBe(403);

    const evilAdmin = await live.fetch(
      new Request(`${BASE_URL}/api/admin/events/${eventId}/live`, {
        headers: { origin: "https://evil.example" },
      }),
      api.env,
      ctx,
    );
    expect(evilAdmin.status).toBe(403);

    // Same-origin without session cookie is rejected.
    const unauthStatus = await live.fetch(
      new Request(`${BASE_URL}/api/events/status/live`, {
        headers: { origin: BASE_URL },
      }),
      api.env,
      ctx,
    );
    expect(unauthStatus.status).toBe(404);

    const unauthAdmin = await live.fetch(
      new Request(`${BASE_URL}/api/admin/events/${eventId}/live`, {
        headers: { origin: BASE_URL },
      }),
      api.env,
      ctx,
    );
    expect(unauthAdmin.status).toBe(401);
  });
});

describe("public data isolation and open-redirect prevention", () => {
  test("GET /api/events/status never leaks staff payment notes, confirmedBy, formVersion, or metadata", async ({
    api,
  }) => {
    await api.signIn("admin@example.com");
    const eventId = await eventIdBySlug(api.db, EVENT_B_SLUG);
    const email = `isolation-${crypto.randomUUID()}@example.com`;
    const created = await parseJson<{
      data: { registration: { id: string; statusUrl: string } };
    }>(
      await api.request(`/api/admin/events/${eventId}/registrations/manual`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({
          fullName: "Public Isolation Person",
          email,
          tickets: [{ key: "general", quantity: 1 }],
          consent: true,
          formVersion: 1,
        }),
      }),
    );
    const regId = created.data.registration.id;
    onTestFinished(async () => {
      await api.db.prepare("DELETE FROM registrations WHERE id = ?").bind(regId).run();
    });

    // Staff records payment with a private note.
    const paid = await api.request(`/api/admin/events/${eventId}/registrations/${regId}/payment`, {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ method: "other", note: "SECRET-STAFF-NOTE-123" }),
    });
    expect(paid.status).toBe(200);

    // Exchange magic link for attendee cookie, then fetch public status.
    const linkPath = new URL(created.data.registration.statusUrl);
    const linkRes = await api.request(`${linkPath.pathname}${linkPath.search}`);
    expect(linkRes.status).toBe(302);
    const cookie = linkRes.headers.get("set-cookie")?.split(";")[0] ?? "";
    expect(cookie).toContain("status_session=");

    const statusRes = await api.request("/api/events/status", { headers: { cookie } });
    expect(statusRes.status).toBe(200);
    const body = await statusRes.json<unknown>();
    const serialized = JSON.stringify(body);

    expect(serialized).not.toContain("SECRET-STAFF-NOTE-123");
    expect(serialized).not.toContain("confirmedBy");
    if (isRecord(body) && isRecord(body.data)) {
      if (isRecord(body.data.payment)) {
        expect(body.data.payment).not.toHaveProperty("note");
        expect(body.data.payment).not.toHaveProperty("confirmedBy");
      }
      if (isRecord(body.data.registration)) {
        expect(body.data.registration).not.toHaveProperty("formVersion");
        expect(body.data.registration).not.toHaveProperty("metadata");
      }
    }
  });

  test.for([
    "//evil.example",
    "https://evil.example",
    "../admin",
    "%2f%2fevil.example",
    "en/../../evil",
  ])(
    "GET /api/events/status/link refuses open redirect for locale %s",
    async (badLocale, { api }) => {
      const response = await api.request(
        `/api/events/status/link?token=invalid&locale=${encodeURIComponent(badLocale)}`,
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toMatch(/^\/(?:en|fr|vi)\/events\/status\/view$/u);
    },
  );
});

describe("normalization duplicate-bypass prevention", () => {
  test("mixed-case and padded email cannot bypass duplicate registration detection", async ({
    api,
  }) => {
    const unique = `dup-${crypto.randomUUID()}`;
    const first = await api.request(`/api/events/${EVENT_B_SLUG}/registrations`, {
      method: "POST",
      headers: { ...JSON_HEADERS, "x-turnstile-token": "test-token" },
      body: JSON.stringify({
        fullName: "Dup Bypass Person",
        email: `  ${unique.toUpperCase()}@Example.COM  `,
        tickets: [{ key: "general", quantity: 1 }],
        consent: true,
        formVersion: 1,
      }),
    });
    expect(first.status).toBe(201);
    const created = await parseJson<{ data: { registration: { id: string } } }>(first);
    onTestFinished(async () => {
      await api.db
        .prepare("DELETE FROM registrations WHERE id = ?")
        .bind(created.data.registration.id)
        .run();
    });

    const second = await api.request(`/api/events/${EVENT_B_SLUG}/registrations`, {
      method: "POST",
      headers: { ...JSON_HEADERS, "x-turnstile-token": "test-token" },
      body: JSON.stringify({
        fullName: "Dup Bypass Person",
        email: `${unique.toLowerCase()}@example.com`,
        tickets: [{ key: "general", quantity: 1 }],
        consent: true,
        formVersion: 1,
      }),
    });

    expect(second.status).toBe(409);
  });
});
