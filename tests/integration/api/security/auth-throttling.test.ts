import { describe, expect, onTestFinished, vi } from "vitest";

import type { D1 } from "../../helpers/d1";
import { seededRegistration } from "../../helpers/status-session";
import { test, type ApiHarness } from "../harness";

const REGISTRATION_SLUG = "test-event-2027";
const TURNSTILE_URL = "https://turnstile.test/siteverify";

function registrationBody(email: string): Record<string, unknown> {
  return {
    fullName: "Throttling Test Person",
    email,
    tickets: [{ key: "general", quantity: 1 }],
    consent: true,
    formVersion: 1,
  };
}

function postRegistration(
  api: ApiHarness,
  body: Record<string, unknown>,
  token?: string,
): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token !== undefined) {
    headers["x-turnstile-token"] = token;
  }

  return api.request(`/api/events/${REGISTRATION_SLUG}/registrations`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function errorCode(response: Response) {
  const body = await response.json<{ error?: { code?: string } }>();

  return body.error?.code;
}

async function countRows(db: D1, sql: string, ...params: unknown[]) {
  const row = await db
    .prepare(sql)
    .bind(...params)
    .first<{ count: number }>();
  expect.assert(row !== null, "expected a D1 row count");

  return row.count;
}

async function eventId(db: D1) {
  const row = await db
    .prepare("SELECT event_id AS id FROM event_slugs WHERE slug = ?")
    .bind(REGISTRATION_SLUG)
    .first<{ id: string }>();
  expect.assert(row !== null, `expected seeded event ${REGISTRATION_SLUG}`);

  return row.id;
}

function countOtpRows(db: D1, registrationId: string) {
  return countRows(
    db,
    "SELECT COUNT(*) AS count FROM status_codes WHERE subject_id = ?",
    registrationId,
  );
}

function countSessions(db: D1, registrationId: string) {
  return countRows(
    db,
    "SELECT COUNT(*) AS count FROM status_sessions WHERE subject_id = ?",
    registrationId,
  );
}

function postVerify(api: ApiHarness, registrationId: string, code: string): Promise<Response> {
  return api.request("/api/events/status/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ registrationId, code }),
  });
}

function targetUrl(input: RequestInfo | URL) {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }

  return input.url;
}

/** Replace only the Turnstile siteverify call; keep the harness's other fetch behavior. */
function stubTurnstile(success: boolean) {
  const previousFetch = globalThis.fetch;

  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    if (targetUrl(input).startsWith(TURNSTILE_URL)) {
      return Promise.resolve(
        Response.json({
          success,
          ...(success ? { action: "event-registration", hostname: "localhost" } : {}),
          ...(success ? {} : { "error-codes": ["invalid-input-response"] }),
        }),
      );
    }

    return previousFetch(input, init);
  });

  onTestFinished(() => {
    vi.stubGlobal("fetch", previousFetch);
  });
}

describe("abuse controls enforced end-to-end", () => {
  test("registration flood returns 429 and leaves the registrations table unchanged", async ({
    api,
  }) => {
    const id = await eventId(api.db);
    const before = await countRows(
      api.db,
      "SELECT COUNT(*) AS count FROM registrations WHERE event_id = ?",
      id,
    );

    onTestFinished(() => {
      api.limiters.registration.allow = true;
    });
    api.limiters.registration.allow = false;

    const response = await postRegistration(
      api,
      registrationBody("throttled-registration@example.com"),
      "test-token",
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await errorCode(response)).toBe("rate_limited");
    expect(
      await countRows(api.db, "SELECT COUNT(*) AS count FROM registrations WHERE event_id = ?", id),
    ).toBe(before);
  });

  test.for([
    { label: "missing token", token: undefined, status: 403, code: "turnstile_required" },
    { label: "blank token", token: "  ", status: 403, code: "turnstile_required" },
    {
      label: "siteverify-rejected token",
      token: "test-token",
      reject: true,
      status: 403,
      code: "turnstile_required",
    },
    {
      label: "unconfigured secret",
      token: "test-token",
      noSecret: true,
      status: 500,
      code: "internal_server_error",
    },
  ])("blocks registration with a $label ($status)", async (flow, { api }) => {
    if (flow.reject === true) {
      stubTurnstile(false);
    }
    if (flow.noSecret === true) {
      const original = api.env.TURNSTILE_SECRET;
      onTestFinished(() => {
        api.env.TURNSTILE_SECRET = original;
      });
      api.env.TURNSTILE_SECRET = "";
    }

    const id = await eventId(api.db);
    const before = await countRows(
      api.db,
      "SELECT COUNT(*) AS count FROM registrations WHERE event_id = ?",
      id,
    );
    const response = await postRegistration(
      api,
      registrationBody(`turnstile-${flow.label.replaceAll(" ", "-")}@example.com`),
      flow.token,
    );

    expect(response.status).toBe(flow.status);
    expect(await errorCode(response)).toBe(flow.code);
    expect(
      await countRows(api.db, "SELECT COUNT(*) AS count FROM registrations WHERE event_id = ?", id),
    ).toBe(before);
  });

  test("a valid Turnstile token passes the challenge and reaches body validation", async ({
    api,
  }) => {
    const response = await postRegistration(
      api,
      { ...registrationBody("turnstile-valid@example.com"), fullName: "" },
      "test-token",
    );

    expect(response.status).toBe(400);
    expect(await errorCode(response)).toBe("bad_request");
  });

  test("status request and verify throttling leaves D1 OTP and session counts unchanged", async ({
    api,
  }) => {
    const { registrationId, email } = await seededRegistration(api.db, 0);
    const otpsBefore = await countOtpRows(api.db, registrationId);
    const sessionsBefore = await countSessions(api.db, registrationId);

    onTestFinished(() => {
      api.limiters.status.allow = true;
    });
    api.limiters.status.allow = false;

    const request = await api.request("/api/events/status/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ registrationId, email }),
    });
    const verify = await postVerify(api, registrationId, "000000");

    expect(request.status).toBe(429);
    expect(request.headers.get("retry-after")).toBe("60");
    expect(await errorCode(request)).toBe("rate_limited");
    expect(verify.status).toBe(429);
    expect(verify.headers.get("retry-after")).toBe("60");
    expect(await errorCode(verify)).toBe("rate_limited");
    expect(await countOtpRows(api.db, registrationId)).toBe(otpsBefore);
    expect(await countSessions(api.db, registrationId)).toBe(sessionsBefore);
  });

  test.for([
    {
      label: "sign-in",
      limiter: "verifyOtp",
      path: "/api/auth/sign-in",
      body: { email: "admin@example.com", otp: "123456" },
    },
    {
      label: "send verification OTP",
      limiter: "sendOtp",
      path: "/api/auth/code",
      body: { email: "admin@example.com", type: "sign-in" },
    },
  ] as const)("rate-limits the $label endpoint end-to-end", async (flow, { api }) => {
    onTestFinished(() => {
      api.limiters[flow.limiter].allow = true;
    });
    api.limiters[flow.limiter].allow = false;

    await api.request("/api/auth/code", {
      method: "POST",
      headers: { "content-type": "application/json", "x-turnstile-token": "test-token" },
      body: JSON.stringify({ email: "admin@example.com", type: "sign-in" }),
    });

    const response = await api.request(flow.path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(flow.path === "/api/auth/code" ? { "x-turnstile-token": "test-token" } : {}),
      },
      body: JSON.stringify(flow.body),
    });

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await errorCode(response)).toBe("rate_limited");
  });

  test("email-scoped limiter is applied to send-verification-otp", async ({ api }) => {
    const keys: string[] = [];
    const original = api.env.AUTH_SEND_OTP_RATE_LIMITER;
    api.env.AUTH_SEND_OTP_RATE_LIMITER = {
      limit: ({ key }: { key: string }) => {
        keys.push(key);

        return Promise.resolve({ success: !key.startsWith("auth:send-otp:email:") });
      },
    };
    onTestFinished(() => {
      api.env.AUTH_SEND_OTP_RATE_LIMITER = original;
    });

    const response = await api.request("/api/auth/code", {
      method: "POST",
      headers: { "content-type": "application/json", "x-turnstile-token": "test-token" },
      body: JSON.stringify({ email: "admin@example.com", type: "sign-in" }),
    });

    expect(keys).toContain("auth:send-otp:email:admin@example.com");
    expect(response.status).toBe(429);
    expect(await errorCode(response)).toBe("rate_limited");
  });
});
