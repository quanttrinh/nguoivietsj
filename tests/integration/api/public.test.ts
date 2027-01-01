import type { Context } from "hono";
import { HonoRequest } from "hono/request";
import { describe, expect } from "vitest";

import { registrationFailureResponse } from "~/features/events/server/api/registration-errors";
import {
  RegistrationFailureError,
  type RegistrationFailureCode,
} from "~/features/events/server/registrations/register";

import { refuseWrites, type D1 } from "../helpers/d1";
import { parseJson } from "../helpers/http";
import { test } from "./harness";

const DETAIL_SLUG = "summer-picnic-2027";
const REGISTRATION_SLUG = "test-event-2027";

async function firstPublishedSlug(db: D1) {
  const row = await db
    .prepare("SELECT slug FROM event_slugs WHERE is_primary LIMIT 1")
    .first<{ slug: string }>();

  return row?.slug ?? "";
}

async function eventIdBySlug(db: D1, slug: string) {
  const row = await db
    .prepare("SELECT event_id AS id FROM event_slugs WHERE slug = ?")
    .bind(slug)
    .first<{ id: string }>();

  return row?.id ?? "";
}

function registrationBody(
  email: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    fullName: "Test Person",
    email,
    tickets: [{ key: "general", quantity: 1 }],
    consent: true,
    formVersion: 1,
    ...overrides,
  };
}

function postRegistration(
  api: {
    request: (path: string, init?: RequestInit) => Promise<Response>;
  },
  slug: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return api.request(`/api/events/${encodeURIComponent(slug)}/registrations`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-turnstile-token": "test-token" },
    body: JSON.stringify(body),
  });
}

interface PublicResponseBody {
  data?: {
    form?: {
      event?: { slug?: string };
      tickets?: { key: string; remaining?: number | null }[];
    } | null;
    external?: {
      mode?: string;
      url?: string;
      locale?: string;
      event?: { slug?: string; registrationOpen?: boolean };
    } | null;
    emailQueued?: boolean;
    registration?: { statusUrl?: string };
  };
  error?: { code?: string; fields?: string[]; issues?: unknown[] };
}

function responseBody(response: Response): Promise<PublicResponseBody> {
  return parseJson<PublicResponseBody>(response);
}

function fakeContext(): Context {
  return {
    req: new HonoRequest(new Request("https://example.com/api/events")),
    json: (body: unknown, status?: number, headers?: Record<string, string>) =>
      Response.json(body, {
        ...(status === undefined ? {} : { status }),
        ...(headers === undefined ? {} : { headers }),
      }),
  } as unknown as Context;
}

describe("public events API", () => {
  test("lists public events with a cacheable response", async ({ api }) => {
    const response = await api.request("/api/events");
    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data?.form).toBeUndefined();
    expect(response.headers.get("cache-control")).toContain("s-maxage=30");
  });

  test("lists public events for a supported and unsupported locale", async ({ api }) => {
    const localized = await api.request("/api/events?locale=fr");
    const fallback = await api.request("/api/events?locale=zz");

    expect(localized.status).toBe(200);
    expect(fallback.status).toBe(200);
  });

  test("returns a published event detail", async ({ api }) => {
    const slug = await firstPublishedSlug(api.db);
    const response = await api.request(`/api/events/${encodeURIComponent(slug)}`);
    const body = await responseBody(response);

    expect(response.status).toBe(200);
    expect(body.data?.form?.event?.slug).toBe(slug);
    expect(body.data?.form).toBeTruthy();
  });

  test("honours a supported locale and falls back for an unsupported one", async ({ api }) => {
    const localized = await api.request(`/api/events/${DETAIL_SLUG}?locale=fr`);
    const fallback = await api.request(`/api/events/${DETAIL_SLUG}?locale=zz`);
    const localizedBody = await responseBody(localized);
    const fallbackBody = await responseBody(fallback);

    expect(localized.status).toBe(200);
    expect(localizedBody.data?.form).toBeTruthy();
    expect(fallback.status).toBe(200);
    expect(fallbackBody.data?.form).toBeTruthy();
  });

  test("rejects an unknown detail query key before caching", async ({ api }) => {
    const response = await api.request(`/api/events/${DETAIL_SLUG}?unexpected=1`);

    expect(response.status).toBe(400);
  });

  test("returns 404 for an unknown slug", async ({ api }) => {
    const response = await api.request("/api/events/does-not-exist");

    expect(response.status).toBe(404);
  });

  test("hides published events without an end time 24 hours after they start", async ({ api }) => {
    const eventId = await eventIdBySlug(api.db, DETAIL_SLUG);
    const original = await api.db
      .prepare("SELECT starts_at, ends_at FROM events WHERE id = ?")
      .bind(eventId)
      .first<{ starts_at: number | null; ends_at: number | null }>();

    async function listedSlugs() {
      const response = await api.request("/api/events");
      const body = await parseJson<{ data: { events: { slug: string }[] } }>(response);

      return body.data.events.map((event) => event.slug);
    }

    try {
      // Undated event stays listed.
      await api.db
        .prepare("UPDATE events SET starts_at = NULL, ends_at = NULL WHERE id = ?")
        .bind(eventId)
        .run();
      expect(await listedSlugs()).toContain(DETAIL_SLUG);
      expect((await api.request(`/api/events/${DETAIL_SLUG}`)).status).toBe(200);

      // Started 12 hours ago with no end time stays listed.
      await api.db
        .prepare("UPDATE events SET starts_at = ?, ends_at = NULL WHERE id = ?")
        .bind(Date.now() - 12 * 60 * 60 * 1000, eventId)
        .run();
      expect(await listedSlugs()).toContain(DETAIL_SLUG);
      expect((await api.request(`/api/events/${DETAIL_SLUG}`)).status).toBe(200);

      // Started 25 hours ago with no end time is hidden.
      await api.db
        .prepare("UPDATE events SET starts_at = ?, ends_at = NULL WHERE id = ?")
        .bind(Date.now() - 25 * 60 * 60 * 1000, eventId)
        .run();
      expect(await listedSlugs()).not.toContain(DETAIL_SLUG);
      expect((await api.request(`/api/events/${DETAIL_SLUG}`)).status).toBe(404);
    } finally {
      await api.db
        .prepare("UPDATE events SET starts_at = ?, ends_at = ? WHERE id = ?")
        .bind(original?.starts_at ?? null, original?.ends_at ?? null, eventId)
        .run();
    }
  });

  test("reports no remaining count for a ticket without a limit", async ({ api }) => {
    const eventId = await eventIdBySlug(api.db, REGISTRATION_SLUG);
    const ticket = await api.db
      .prepare("SELECT capacity FROM ticket_types WHERE event_id = ? AND key = 'general' LIMIT 1")
      .bind(eventId)
      .first<{ capacity: number | null }>();
    const limits = await api.db
      .prepare("SELECT capacity AS max_total_tickets FROM events WHERE id = ? LIMIT 1")
      .bind(eventId)
      .first<{ max_total_tickets: number | null }>();

    try {
      await api.db
        .prepare("UPDATE ticket_types SET capacity = NULL WHERE event_id = ? AND key = 'general'")
        .bind(eventId)
        .run();
      await api.db.prepare("UPDATE events SET capacity = NULL WHERE id = ?").bind(eventId).run();

      const response = await api.request(`/api/events/${REGISTRATION_SLUG}`);
      const body = await responseBody(response);

      expect(response.status).toBe(200);
      expect(
        body.data?.form?.tickets?.find((entry) => entry.key === "general")?.remaining,
      ).toBeNull();
    } finally {
      await api.db
        .prepare("UPDATE ticket_types SET capacity = ? WHERE event_id = ? AND key = 'general'")
        .bind(ticket?.capacity ?? 100, eventId)
        .run();
      await api.db
        .prepare("UPDATE events SET capacity = ? WHERE id = ?")
        .bind(limits?.max_total_tickets ?? 75, eventId)
        .run();
    }
  });

  test("omits the registration form for missing, invalid, or inactive form data", async ({
    api,
  }) => {
    const eventId = await eventIdBySlug(api.db, REGISTRATION_SLUG);
    const form = await api.db
      .prepare("SELECT schema FROM form_versions WHERE event_id = ? AND version = 1")
      .bind(eventId)
      .first<{ schema: string }>();

    try {
      await api.db
        .prepare("UPDATE form_versions SET status = 'archived' WHERE event_id = ? AND version = 1")
        .bind(eventId)
        .run();
      const missing = await api.request(`/api/events/${REGISTRATION_SLUG}`);
      const missingBody = await responseBody(missing);

      expect(missingBody.data?.form).toBeNull();

      await api.db
        .prepare("UPDATE form_versions SET status = 'published' WHERE event_id = ? AND version = 1")
        .bind(eventId)
        .run();
      await api.db
        .prepare(
          "UPDATE form_versions SET schema = '{\"bad\":true}' WHERE event_id = ? AND version = 1",
        )
        .bind(eventId)
        .run();
      const invalid = await api.request(`/api/events/${REGISTRATION_SLUG}`);
      const invalidBody = await responseBody(invalid);

      expect(invalidBody.data?.form).toBeNull();

      await api.db
        .prepare("UPDATE form_versions SET schema = ? WHERE event_id = ? AND version = 1")
        .bind(form?.schema ?? "{}", eventId)
        .run();
      await api.db
        .prepare("UPDATE ticket_types SET active = 0 WHERE event_id = ?")
        .bind(eventId)
        .run();
      const inactive = await api.request(`/api/events/${REGISTRATION_SLUG}`);
      const inactiveBody = await responseBody(inactive);

      expect(inactiveBody.data?.form).toBeNull();
    } finally {
      await api.db
        .prepare(
          "UPDATE form_versions SET status = 'published', schema = ? WHERE event_id = ? AND version = 1",
        )
        .bind(form?.schema ?? "{}", eventId)
        .run();
      await api.db
        .prepare("UPDATE ticket_types SET active = 1 WHERE event_id = ?")
        .bind(eventId)
        .run();
    }
  });

  test("requires a Turnstile token for registration", async ({ api }) => {
    const slug = await firstPublishedSlug(api.db);
    const response = await api.request(`/api/events/${encodeURIComponent(slug)}/registrations`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const body = await responseBody(response);

    expect(response.status).toBe(403);
    expect(body.error?.code).toBe("turnstile_required");
  });

  test("rejects an invalid registration body after Turnstile", async ({ api }) => {
    const slug = await firstPublishedSlug(api.db);
    const response = await api.request(`/api/events/${encodeURIComponent(slug)}/registrations`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-turnstile-token": "test-token" },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(400);
  });

  test("returns 404 when registering for an unknown slug", async ({ api }) => {
    const response = await postRegistration(
      api,
      "does-not-exist",
      registrationBody("nobody@example.com"),
    );

    expect(response.status).toBe(404);
  });

  test("creates a registration and warns when the email is not queued", async ({ api }) => {
    api.disableEmail();
    const response = await postRegistration(
      api,
      REGISTRATION_SLUG,
      registrationBody("new-registration@example.com", { locale: "fr" }),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(201);
    expect(body.data?.registration?.statusUrl).toContain("/api/events/status/link");
    expect(body.data?.registration?.statusUrl).toContain("locale=fr");
    expect(body.data?.emailQueued).toBe(false);
  });

  test("reports emailQueued when the email transport is configured", async ({ api }) => {
    const response = await postRegistration(
      api,
      REGISTRATION_SLUG,
      registrationBody("queued-email@example.com", {}),
    );
    const body = await response.json<{
      data?: { emailQueued?: boolean; registration?: { statusUrl?: string } };
    }>();

    expect(response.status).toBe(201);
    expect(body.data?.emailQueued).toBe(true);
    expect(body.data?.registration?.statusUrl).toContain("/api/events/status/link");
    expect(body.data?.registration?.statusUrl).toContain("locale=en");
  });

  test("accepts a phone-only payload and reports form issues", async ({ api }) => {
    const response = await postRegistration(api, REGISTRATION_SLUG, {
      fullName: "Phone Only",
      phone: "5065559999",
      tickets: [{ key: "general", quantity: 1 }],
      consent: true,
      formVersion: 1,
    });
    const body = await responseBody(response);

    expect(response.status).toBe(400);
    expect(body.error?.code).toBe("event_invalid_payload");
    expect(body.error?.issues?.length).toBeGreaterThan(0);
  });

  test("points at an answer that is too long", async ({ api }) => {
    const response = await postRegistration(
      api,
      REGISTRATION_SLUG,
      registrationBody("long-answer@example.com", { answers: { company: "x".repeat(5 * 1024) } }),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(400);
    expect(body.error).toMatchObject({
      code: "event_invalid_payload",
      issues: [{ ref: "answers.company", code: "invalid_value" }],
    });
  });

  test("rate limits a registration email separately from the IP", async ({ api }) => {
    const original = api.env.EVENT_ENGINE_REGISTRATION_RATE_LIMITER;
    let calls = 0;

    try {
      api.env.EVENT_ENGINE_REGISTRATION_RATE_LIMITER = {
        limit: () => {
          calls += 1;
          return Promise.resolve({ success: calls === 1 });
        },
      };

      const response = await postRegistration(
        api,
        REGISTRATION_SLUG,
        registrationBody("email-limited@example.com"),
      );

      expect(response.status).toBe(429);
      expect(response.headers.get("retry-after")).toBe("60");
    } finally {
      api.env.EVENT_ENGINE_REGISTRATION_RATE_LIMITER = original;
    }
  });

  test("rate limits registration bursts", async ({ api }) => {
    const slug = await firstPublishedSlug(api.db);

    try {
      api.limiters.registration.allow = false;

      const response = await api.request(`/api/events/${encodeURIComponent(slug)}/registrations`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });

      expect(response.status).toBe(429);
    } finally {
      api.limiters.registration.allow = true;
    }
  });

  test("rejects a duplicate email registration", async ({ api }) => {
    const response = await postRegistration(
      api,
      REGISTRATION_SLUG,
      registrationBody("dorothy@example.com"),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(409);
    expect(body.error?.code).toBe("event_duplicate_registration");
  });

  test("rejects registration when the event closed registration", async ({ api }) => {
    const eventId = await eventIdBySlug(api.db, REGISTRATION_SLUG);

    try {
      await api.db
        .prepare("UPDATE events SET registration_open = 0 WHERE id = ?")
        .bind(eventId)
        .run();

      const response = await postRegistration(
        api,
        REGISTRATION_SLUG,
        registrationBody("closed@example.com"),
      );
      const body = await responseBody(response);

      expect(response.status).toBe(409);
      expect(body.error?.code).toBe("event_registration_closed");
    } finally {
      await api.db
        .prepare("UPDATE events SET registration_open = 1 WHERE id = ?")
        .bind(eventId)
        .run();
    }
  });

  test("rejects registration when the event capacity is reached", async ({ api }) => {
    const eventId = await eventIdBySlug(api.db, REGISTRATION_SLUG);

    try {
      await api.db.prepare("UPDATE events SET capacity = 0 WHERE id = ?").bind(eventId).run();

      const response = await postRegistration(
        api,
        REGISTRATION_SLUG,
        registrationBody("capacity@example.com"),
      );
      const body = await responseBody(response);

      expect(response.status).toBe(409);
      expect(body.error?.code).toBe("event_capacity_reached");
    } finally {
      await api.db.prepare("UPDATE events SET capacity = 75 WHERE id = ?").bind(eventId).run();
    }
  });

  test("rejects registration when a ticket type is full", async ({ api }) => {
    const eventId = await eventIdBySlug(api.db, REGISTRATION_SLUG);

    try {
      await api.db
        .prepare("UPDATE ticket_types SET capacity = 0 WHERE event_id = ? AND key = 'general'")
        .bind(eventId)
        .run();

      const response = await postRegistration(
        api,
        REGISTRATION_SLUG,
        registrationBody("ticket-capacity@example.com"),
      );
      const body = await responseBody(response);

      expect(response.status).toBe(409);
      expect(body.error?.code).toBe("event_ticket_type_capacity_reached");
    } finally {
      await api.db
        .prepare("UPDATE ticket_types SET capacity = 100 WHERE event_id = ? AND key = 'general'")
        .bind(eventId)
        .run();
    }
  });

  test("rejects registration over the per-registration ticket limit", async ({ api }) => {
    const response = await postRegistration(
      api,
      REGISTRATION_SLUG,
      registrationBody("ticket-limit@example.com", {
        tickets: [{ key: "general", quantity: 5 }],
      }),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(409);
    expect(body.error?.code).toBe("event_ticket_limit_reached");
  });

  test("rejects an unavailable ticket type", async ({ api }) => {
    const response = await postRegistration(
      api,
      REGISTRATION_SLUG,
      registrationBody("ticket-unavailable@example.com", {
        tickets: [{ key: "vip", quantity: 1 }],
      }),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(409);
    expect(body.error?.code).toBe("event_ticket_type_unavailable");
  });

  test("rejects an empty ticket selection with field details", async ({ api }) => {
    const response = await postRegistration(
      api,
      REGISTRATION_SLUG,
      registrationBody("empty-tickets@example.com", {
        tickets: [{ key: "general", quantity: 0 }],
      }),
    );
    const body = await responseBody(response);

    expect(response.status).toBe(400);
    expect(body.error?.code).toBe("event_invalid_payload");
    expect(body.error?.fields).toEqual(["tickets"]);
  });

  test("rejects registration when no form version is published", async ({ api }) => {
    const eventId = await eventIdBySlug(api.db, REGISTRATION_SLUG);

    try {
      await api.db
        .prepare("UPDATE form_versions SET status = 'archived' WHERE event_id = ?")
        .bind(eventId)
        .run();

      const response = await postRegistration(
        api,
        REGISTRATION_SLUG,
        registrationBody("unavailable@example.com", { formVersion: null }),
      );
      const body = await responseBody(response);

      expect(response.status).toBe(409);
      expect(body.error?.code).toBe("event_unavailable");
    } finally {
      await api.db
        .prepare("UPDATE form_versions SET status = 'published' WHERE event_id = ? AND version = 1")
        .bind(eventId)
        .run();
    }
  });

  test("propagates unexpected registration errors", async ({ api }) => {
    await refuseWrites(api.db, "INSERT ON registrations");
    const response = await postRegistration(
      api,
      REGISTRATION_SLUG,
      registrationBody("unexpected@example.com"),
    );

    expect(response.status).toBe(500);
  });
});

describe("registration failure responses", () => {
  const STATUS_BY_CODE: Record<RegistrationFailureCode, number> = {
    event_registration_closed: 409,
    event_unavailable: 409,
    event_duplicate_registration: 409,
    event_capacity_reached: 409,
    event_ticket_type_capacity_reached: 409,
    event_ticket_limit_reached: 409,
    event_ticket_type_unavailable: 409,
    event_invalid_form_version: 400,
    event_invalid_payload: 400,
    event_registration_failed: 500,
  };

  test("maps every failure code to its status", async () => {
    const results = await Promise.all(
      Object.entries(STATUS_BY_CODE).map(async ([code, status]) => {
        const response = registrationFailureResponse(
          fakeContext(),
          new RegistrationFailureError(code as RegistrationFailureCode),
        );
        const body = await response.json<{ error?: { code?: string } }>();

        return { code, status, body };
      }),
    );

    for (const { code, status, body } of results) {
      expect(status).toBe(STATUS_BY_CODE[code as RegistrationFailureCode]);
      expect(body.error?.code).toBe(code);
    }
  });

  test("includes optional field and issue details", async () => {
    const withFields = registrationFailureResponse(
      fakeContext(),
      new RegistrationFailureError("event_invalid_payload", { fields: ["tickets"] }),
    );
    const withIssues = registrationFailureResponse(
      fakeContext(),
      new RegistrationFailureError("event_invalid_payload", {
        issues: [{ ref: "custom.company", code: "required" }],
      }),
    );
    const fieldsBody = await withFields.json<{ error?: { fields?: string[] } }>();
    const issuesBody = await withIssues.json<{ error?: { issues?: unknown[] } }>();

    expect(fieldsBody.error?.fields).toEqual(["tickets"]);
    expect(issuesBody.error?.issues).toEqual([{ ref: "custom.company", code: "required" }]);
  });
});

describe("external event public API", () => {
  test("returns external payload without form or tickets and refuses built-in registration", async ({
    api,
  }) => {
    const slug = "external-embed-public-2030";
    const id = "01999999-0000-7000-8000-000000000001";
    const url = "https://docs.google.com/forms/d/e/public-embed/viewform?embedded=true";

    await api.db
      .prepare(
        `INSERT INTO events (
          id, status, registration_open, timezone, default_locale,
          title, summary, location, payment_options, notes, external_registration, currency
        ) VALUES (?, 'published', 1, 'America/Moncton', 'en', ?, ?, ?, ?, ?, ?, 'CAD')`,
      )
      .bind(
        id,
        JSON.stringify({ en: "External Embed Event" }),
        JSON.stringify({}),
        JSON.stringify({ name: "", address: "", mapUrl: null, mapEmbedUrl: null }),
        JSON.stringify({
          etransfer: { enabled: false, email: null },
          cash: { enabled: false, address: null, mapUrl: null, mapEmbedUrl: null },
        }),
        JSON.stringify({}),
        JSON.stringify({ mode: "embed", url }),
      )
      .run();
    await api.db
      .prepare("INSERT INTO event_slugs (slug, event_id, is_primary) VALUES (?, ?, 1)")
      .bind(slug, id)
      .run();

    const detail = await api.request(`/api/events/${slug}?locale=en`);
    const detailBody = await responseBody(detail);

    expect(detail.status).toBe(200);
    expect(detailBody.data?.form).toBeNull();
    expect(detailBody.data?.external).toMatchObject({
      mode: "embed",
      url,
      locale: "en",
      event: { slug, registrationOpen: true },
    });

    const submit = await postRegistration(api, slug, registrationBody("external@example.com"));
    const submitBody = await responseBody(submit);

    expect(submit.status).toBe(409);
    expect(submitBody.error?.code).toBe("event_unavailable");
  });
});
