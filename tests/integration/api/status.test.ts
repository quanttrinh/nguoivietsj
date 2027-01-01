import { createHash } from "node:crypto";

import { describe, expect, onTestFinished } from "vitest";

import { STATUS_SESSION_TTL_MS } from "~/features/events/domain/status";
import { CODE_POLICY } from "~/platform/server/access/codes";

import { refuseWrites } from "../helpers/d1";
import {
  requestStatusCode,
  seededRegistration,
  statusSessionCookie,
  statusSessionSetCookie,
} from "../helpers/status-session";
import { test, type ApiHarness } from "./harness";

const JSON_POST = { method: "POST", headers: { "content-type": "application/json" } };

/** Ask for a code and wait for the email that follows the response. */
async function requestWithDelivery(
  api: ApiHarness,
  input: { registrationId: string; email: string },
): Promise<Response> {
  const response = await api.request("/api/events/status/request", {
    ...JSON_POST,
    body: JSON.stringify(input),
  });
  await api.settle();

  return response;
}

async function verify(api: ApiHarness, registrationId: string, code: string) {
  const response = await api.request("/api/events/status/verify", {
    ...JSON_POST,
    body: JSON.stringify({ registrationId, code }),
  });
  const body = await response.json<{ data?: unknown; error?: { code?: string } | null }>();

  return { response, data: body.data, error: body.error?.code };
}

function setLimiter(harness: ApiHarness, limit: () => Promise<{ success: boolean }>) {
  harness.env.EVENT_ENGINE_STATUS_RATE_LIMITER = { limit };
}

function statusCookieHeader(token: string): Record<string, string> {
  return { cookie: `status_session=${token}` };
}

describe("registration status API", () => {
  test("keeps staff-only details private", async ({ api }) => {
    const response = await api.request("/api/events/status", {
      headers: { cookie: "status_session=local-ada-lovelace-summer-picnic-2027" },
    });
    const { data } = await response.json<{ data: { payment: object; registration: object } }>();

    expect(Object.keys(data.payment)).toStrictEqual(["method", "updatedAt"]);
    expect(data.registration).not.toHaveProperty("formVersion");
    expect(data.registration).not.toHaveProperty("metadata");
  });

  test("acknowledges status requests without leaking existence", async ({ api }) => {
    const { registrationId, email } = await seededRegistration(api.db);
    const response = await api.request("/api/events/status/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ registrationId, email }),
    });
    const body = await response.json<{ data?: { notice?: string } }>();

    expect(response.status).toBe(200);
    expect(body.data?.notice).toBe("event_code_sent");

    const unknown = await api.request("/api/events/status/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ registrationId, email: "nobody@example.com" }),
    });

    expect(unknown.status).toBe(200);
    await api.settle();
  });

  test("rate limits status requests at the IP level", async ({ api }) => {
    const { registrationId, email } = await seededRegistration(api.db);

    try {
      api.limiters.status.allow = false;

      const response = await api.request("/api/events/status/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ registrationId, email }),
      });

      expect(response.status).toBe(429);
    } finally {
      api.limiters.status.allow = true;
    }
  });

  test("sends a code only when the registration and email match", async ({ api }) => {
    const { registrationId } = await seededRegistration(api.db, 4);
    const sentBefore = api.sentEmails.length;
    const unknown = await requestWithDelivery(api, {
      registrationId: "01a19000-0001-7000-8000-000000000099",
      email: "nobody@example.com",
    });
    const mismatch = await requestWithDelivery(api, {
      registrationId,
      email: "nobody@example.com",
    });

    expect(unknown.status).toBe(200);
    expect(mismatch.status).toBe(200);
    expect(api.sentEmails).toHaveLength(sentBefore);
  });

  test("sends one code, then waits before sending another", async ({ api }) => {
    const registration = await seededRegistration(api.db, 3);
    const sentBefore = api.sentEmails.length;
    await requestWithDelivery(api, registration);
    await requestWithDelivery(api, registration);

    expect(api.sentEmails).toHaveLength(sentBefore + 1);
  });

  test("sends no code when the email's rate limit rejects it", async ({ api }) => {
    const registration = await seededRegistration(api.db, 4);
    const original = api.env.EVENT_ENGINE_STATUS_RATE_LIMITER;
    const sentBefore = api.sentEmails.length;
    let calls = 0;
    onTestFinished(() => {
      api.env.EVENT_ENGINE_STATUS_RATE_LIMITER = original;
    });
    setLimiter(api, () => {
      calls += 1;
      return Promise.resolve({ success: calls === 1 });
    });

    const response = await requestWithDelivery(api, registration);

    expect(response.status).toBe(200);
    expect(api.sentEmails).toHaveLength(sentBefore);
  });

  test("still answers when the code can't be saved", async ({ api }) => {
    const registration = await seededRegistration(api.db, 4);
    await refuseWrites(api.db, "INSERT ON status_codes");

    const response = await requestWithDelivery(api, registration);

    expect(response.status).toBe(200);
  });

  test("rejects a code that was never sent", async ({ api }) => {
    const { registrationId } = await seededRegistration(api.db, 4);
    const { response, error } = await verify(api, registrationId, "000000");

    expect(response.status).toBe(400);
    expect(error).toBe("event_code_invalid");
  });

  test("locks a code after too many wrong attempts", async ({ api }) => {
    const registration = await seededRegistration(api.db, 5);
    const code = await requestStatusCode(api, registration);
    const wrong = code === "111111" ? "222222" : "111111";
    const errors: (string | undefined)[] = [];

    for (let attempt = 0; attempt < CODE_POLICY.maxAttempts; attempt += 1) {
      const { error } = await verify(api, registration.registrationId, wrong);
      errors.push(error);
    }

    expect(errors.at(0)).toBe("event_code_invalid");
    expect(errors.at(-1)).toBe("event_code_locked");

    const { error } = await verify(api, registration.registrationId, code);
    expect(error).toBe("event_code_invalid");
  });

  test("rejects an expired code", async ({ api }) => {
    const registration = await seededRegistration(api.db, 6);
    const code = await requestStatusCode(api, registration);
    await api.db
      .prepare("UPDATE status_codes SET expires_at = 0 WHERE subject_id = ?")
      .bind(registration.registrationId)
      .run();

    const { error } = await verify(api, registration.registrationId, code);
    expect(error).toBe("event_code_invalid");
  });

  test("opens the status page with a code, which works once", async ({ api }) => {
    const registration = await seededRegistration(api.db, 1);
    const code = await requestStatusCode(api, registration);
    const { response, data } = await verify(api, registration.registrationId, code);
    const cookie = statusSessionCookie(response);
    const setCookie = statusSessionSetCookie(response);

    expect(response.status).toBe(200);
    // The token is only in the cookie, never in the body.
    expect(data).toEqual({ ok: true });
    expect(cookie).toMatch(/^status_session=/u);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/api/events/status");
    expect(setCookie).toContain(`Max-Age=${STATUS_SESSION_TTL_MS / 1000}`);

    const status = await api.request("/api/events/status", { headers: { cookie } });
    const document = await status.json<{
      data?: { registration?: { id: string }; paid?: boolean; qrSvg?: string | null };
    }>();

    expect(status.status).toBe(200);
    expect(document.data?.registration?.id).toBe(registration.registrationId);
    expect(document.data?.paid).toBe(true);
    expect(document.data?.qrSvg).toBeTruthy();

    const { error } = await verify(api, registration.registrationId, code);
    expect(error).toBe("event_code_invalid");
  });

  test("returns an unpaid status document without a QR code", async ({ api }) => {
    const response = await api.request("/api/events/status", {
      headers: statusCookieHeader("local-alan-turing-summer-picnic-2027"),
    });
    const document = await response.json<{
      data?: { paid?: boolean; qrSvg?: string | null };
    }>();

    expect(response.status).toBe(200);
    expect(document.data?.paid).toBe(false);
    expect(document.data?.qrSvg).toBeNull();
  });

  test("includes custom registration answers and their field labels", async ({ api }) => {
    const response = await api.request("/api/events/status", {
      headers: statusCookieHeader("local-mary-jackson-summer-picnic-2027"),
    });
    const document = await response.json<{
      data?: {
        registration?: { answers: Record<string, unknown> };
        answerFields?: { key: string; label: Record<string, string> }[];
      };
    }>();

    expect(response.status).toBe(200);
    expect(Object.keys(document.data?.registration?.answers ?? {}).length).toBeGreaterThan(0);
    expect(document.data?.answerFields?.length).toBeGreaterThan(0);
  });

  test("closes the status page when its session expires", async ({ api }) => {
    const token = "status-expired-token-1234567890";
    const { registrationId } = await seededRegistration(api.db);
    await api.db
      .prepare("INSERT INTO status_sessions (token_hash, subject_id, expires_at) VALUES (?, ?, 1)")
      .bind(createHash("sha256").update(token).digest("hex"), registrationId)
      .run();

    const response = await api.request("/api/events/status", {
      headers: statusCookieHeader(token),
    });

    expect(response.status).toBe(404);
  });

  test("returns 404 when no status token is supplied", async ({ api }) => {
    const response = await api.request("/api/events/status");

    expect(response.status).toBe(404);
  });

  test("returns 404 for an invalid status token", async ({ api }) => {
    const response = await api.request("/api/events/status", {
      headers: statusCookieHeader("A".repeat(43)),
    });

    expect(response.status).toBe(404);
  });

  test("exchanges a magic link for a cookie without leaking the token", async ({ api }) => {
    const token = "local-alan-turing-summer-picnic-2027";
    const response = await api.request(
      `/api/events/status/link?token=${encodeURIComponent(token)}&locale=fr`,
      { redirect: "manual" },
    );
    const location = response.headers.get("location") ?? "";
    const setCookie = statusSessionSetCookie(response);

    expect(response.status).toBe(302);
    expect(location).toBe("/fr/events/status/view");
    expect(location).not.toContain(token);
    expect(setCookie).toContain(`status_session=${token}`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/api/events/status");

    // The emailed token lives far longer than an OTP session, so the cookie
    // must inherit the token's own remaining lifetime.
    const maxAge = /Max-Age=(?<maxAge>\d+)/u.exec(setCookie)?.groups?.maxAge ?? "0";
    expect(Number(maxAge)).toBeGreaterThan(STATUS_SESSION_TTL_MS / 1000);
  });

  test("falls back to the default locale for unsupported link locales", async ({ api }) => {
    const response = await api.request(
      "/api/events/status/link?token=local-alan-turing-summer-picnic-2027&locale=%2F%2Fevil.example",
      { redirect: "manual" },
    );

    expect(response.headers.get("location")).toBe("/en/events/status/view");
  });

  test("invalid magic links redirect without setting a cookie", async ({ api }) => {
    const response = await api.request("/api/events/status/link?token=not-a-real-token&locale=en", {
      redirect: "manual",
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/en/events/status/view");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(statusSessionSetCookie(response)).toBe("");
  });

  test("missing magic link tokens redirect without setting a cookie", async ({ api }) => {
    const response = await api.request("/api/events/status/link?locale=en", {
      redirect: "manual",
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/en/events/status/view");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(statusSessionSetCookie(response)).toBe("");
  });

  test("rate limits status verification", async ({ api }) => {
    const { registrationId } = await seededRegistration(api.db, 0);

    try {
      api.limiters.status.allow = false;

      const response = await api.request("/api/events/status/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ registrationId, code: "000000" }),
      });

      expect(response.status).toBe(429);
    } finally {
      api.limiters.status.allow = true;
    }
  });

  test("treats retrying an identical contact update as an idempotent no-op", async ({ api }) => {
    const link = await api.request(
      "/api/events/status/link?token=local-alan-turing-summer-picnic-2027&locale=en",
      { redirect: "manual" },
    );
    const cookie = statusSessionSetCookie(link).split(";")[0] ?? "";
    const row = await api.db
      .prepare("SELECT id, email FROM registrations WHERE full_name = 'Alan Turing'")
      .first<{ id: string; email: string }>();
    expect.assert(row !== null);

    const before = await api.db
      .prepare(
        "SELECT count(*) AS total FROM audit_log WHERE registration_id = ? AND action = 'registration.contact'",
      )
      .bind(row.id)
      .first<{ total: number }>();

    const retry = await api.request("/api/events/status/contact", {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ email: row.email }),
    });

    expect(retry.status).toBe(200);
    const after = await api.db
      .prepare(
        "SELECT count(*) AS total FROM audit_log WHERE registration_id = ? AND action = 'registration.contact'",
      )
      .bind(row.id)
      .first<{ total: number }>();
    expect(after?.total).toBe(before?.total);
  });
});
