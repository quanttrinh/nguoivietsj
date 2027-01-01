import { Hono } from "hono";
import { describe, expect, test as unitTest, vi } from "vitest";

import {
  isRateLimited,
  rateLimit,
  type RateLimitPolicy,
} from "~/platform/server/middleware/rate-limit";
import { requireTurnstile } from "~/platform/server/middleware/turnstile";

import { test } from "./harness";

function testEnv(overrides: Partial<Record<keyof Env, unknown>> = {}): Env {
  return overrides as Env;
}

function alwaysFails(): never {
  throw new Error("limiter down");
}

function turnstileApp(expectedAction?: string): Hono {
  const app = new Hono();
  app.post("/register", requireTurnstile(expectedAction), (ctx) => ctx.json({ ok: true }));
  return app;
}

async function withFetch<TResult>(
  fetchImpl: typeof fetch,
  run: () => Promise<TResult> | TResult,
): Promise<TResult> {
  const original = globalThis.fetch;
  globalThis.fetch = fetchImpl;

  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}

describe("isRateLimited", () => {
  unitTest("counts each scope and id separately, up to the limit", async () => {
    const keys: string[] = [];
    function counting(success: boolean): RateLimitPolicy {
      return {
        scope: "test",
        limiter: () => ({
          limit: ({ key }) => {
            keys.push(key);
            return Promise.resolve({ success });
          },
        }),
      };
    }

    await expect(isRateLimited(testEnv(), counting(true), "a")).resolves.toBe(false);
    await expect(isRateLimited(testEnv(), counting(false), "b")).resolves.toBe(true);
    expect(keys).toEqual(["test:a", "test:b"]);
  });

  unitTest.for([
    { name: "is missing", limiter: () => undefined },
    { name: "fails", limiter: () => ({ limit: alwaysFails }) },
  ])("follows failClosed when the limiter $name", async ({ limiter }) => {
    const policy = { limiter, scope: "test" };
    vi.spyOn(console, "error").mockReturnValue();

    await expect(isRateLimited(testEnv(), policy, "a")).resolves.toBe(false);
    await expect(isRateLimited(testEnv(), { ...policy, failClosed: true }, "a")).resolves.toBe(
      true,
    );
  });
});

describe("rateLimit middleware", () => {
  unitTest.for([
    { success: true, status: 200, retryAfter: null },
    { success: false, status: 429, retryAfter: "60" },
  ])("answers $status by client address", async ({ retryAfter, status, success }) => {
    const limit = vi.fn(() => Promise.resolve({ success }));
    const app = new Hono().get(
      "/",
      rateLimit({ limiter: () => ({ limit }), scope: "test" }),
      (ctx) => ctx.text("ok"),
    );

    const response = await app.request(
      "/",
      { headers: { "cf-connecting-ip": " 1.2.3.4 " } },
      testEnv(),
    );

    expect(response.status).toBe(status);
    expect(response.headers.get("retry-after")).toBe(retryAfter);
    expect(limit).toHaveBeenCalledWith({ key: "test:1.2.3.4" });
  });
});

describe("turnstile middleware", () => {
  const turnstileEnv = testEnv({
    TURNSTILE_SECRET: "test-secret",
    TURNSTILE_SITEVERIFY_URL: "https://turnstile.test/siteverify",
  });

  unitTest("rejects a missing or malformed token", async () => {
    const app = turnstileApp();
    const missing = await app.request(
      "http://localhost/register",
      { method: "POST" },
      turnstileEnv,
    );
    const empty = await app.request(
      "http://localhost/register",
      { method: "POST", headers: { "x-turnstile-token": "  " } },
      turnstileEnv,
    );

    expect(missing.status).toBe(403);
    expect(empty.status).toBe(403);
  });

  unitTest("fails when the secret is not configured", async () => {
    const app = turnstileApp();
    const response = await app.request(
      "http://localhost/register",
      { method: "POST", headers: { "x-turnstile-token": "token" } },
      testEnv({ TURNSTILE_SECRET: "" }),
    );
    const body = await response.json<{ error?: { code?: string } }>();

    expect(response.status).toBe(500);
    expect(body.error?.code).toBe("internal_server_error");
  });

  unitTest("fails when siteverify rejects the request", async () => {
    const app = turnstileApp();
    const response = await withFetch(
      () => Promise.resolve(new Response("nope", { status: 502 })),
      () =>
        app.request(
          "http://localhost/register",
          { method: "POST", headers: { "x-turnstile-token": "token" } },
          turnstileEnv,
        ),
    );
    const body = await response.json<{ error?: { code?: string } }>();

    expect(response.status).toBe(500);
    expect(body.error?.code).toBe("turnstile_verification_failed");
  });

  unitTest("fails when the siteverify fetch throws", async () => {
    const app = turnstileApp();
    const response = await withFetch(
      () => Promise.reject(new Error("network down")),
      () =>
        app.request(
          "http://localhost/register",
          { method: "POST", headers: { "x-turnstile-token": "token" } },
          turnstileEnv,
        ),
    );

    expect(response.status).toBe(500);
  });

  unitTest("fails when the siteverify response has an invalid shape", async () => {
    const app = turnstileApp();
    const response = await withFetch(
      () => Promise.resolve(Response.json({ success: "yes" })),
      () =>
        app.request(
          "http://localhost/register",
          { method: "POST", headers: { "x-turnstile-token": "token" } },
          turnstileEnv,
        ),
    );

    expect(response.status).toBe(500);
  });

  unitTest("rejects an unsuccessful verification", async () => {
    const app = turnstileApp();
    const response = await withFetch(
      () => Promise.resolve(Response.json({ success: false, "error-codes": ["invalid-input"] })),
      () =>
        app.request(
          "http://localhost/register",
          { method: "POST", headers: { "x-turnstile-token": "token" } },
          turnstileEnv,
        ),
    );
    const body = await response.json<{ error?: { code?: string } }>();

    expect(response.status).toBe(403);
    expect(body.error?.code).toBe("turnstile_required");
  });

  unitTest("allows Cloudflare test keys in development", async () => {
    const app = turnstileApp("event-registration");
    const response = await withFetch(
      () => Promise.resolve(Response.json({ success: true, action: "other", hostname: "other" })),
      () =>
        app.request(
          "http://localhost/register",
          { method: "POST", headers: { "x-turnstile-token": "token" } },
          turnstileEnv,
        ),
    );

    expect(response.status).toBe(200);
  });

  unitTest("rejects a mismatched action outside development", async () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("MODE", "production");

    try {
      const app = turnstileApp("event-registration");
      const response = await withFetch(
        () =>
          Promise.resolve(Response.json({ success: true, action: "wrong", hostname: "localhost" })),
        () =>
          app.request(
            "http://localhost/register",
            { method: "POST", headers: { "x-turnstile-token": "token" } },
            turnstileEnv,
          ),
      );
      const body = await response.json<{ error?: { code?: string } }>();

      expect(response.status).toBe(403);
      expect(body.error?.code).toBe("turnstile_failed");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  unitTest("rejects a mismatched hostname outside development", async () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("MODE", "production");

    try {
      const app = turnstileApp("event-registration");
      const response = await withFetch(
        () =>
          Promise.resolve(
            Response.json({
              success: true,
              action: "event-registration",
              hostname: "evil.example",
            }),
          ),
        () =>
          app.request(
            "http://localhost/register",
            { method: "POST", headers: { "x-turnstile-token": "token" } },
            turnstileEnv,
          ),
      );
      const body = await response.json<{ error?: { code?: string } }>();

      expect(response.status).toBe(403);
      expect(body.error?.code).toBe("turnstile_failed");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  unitTest("accepts a valid token and forwards the client address", async () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("MODE", "production");

    try {
      const app = turnstileApp("event-registration");
      const response = await withFetch(
        () =>
          Promise.resolve(
            Response.json({ success: true, action: "event-registration", hostname: "localhost" }),
          ),
        () =>
          app.request(
            "http://localhost/register",
            {
              method: "POST",
              headers: {
                "x-turnstile-token": "token",
                "cf-connecting-ip": "203.0.113.8",
              },
            },
            turnstileEnv,
          ),
      );

      expect(response.status).toBe(200);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  unitTest("skips the action check when none is expected", async () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("MODE", "production");

    try {
      const app = turnstileApp();
      const response = await withFetch(
        () => Promise.resolve(Response.json({ success: true, hostname: "localhost" })),
        () =>
          app.request(
            "http://localhost/register",
            { method: "POST", headers: { "x-turnstile-token": "token" } },
            turnstileEnv,
          ),
      );

      expect(response.status).toBe(200);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("body limit middleware", () => {
  test("rejects oversized API payloads", async ({ api }) => {
    const response = await api.request("/api/auth/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@example.com", code: "x".repeat(1024 * 1024) }),
    });
    const body = await response.json<{ error?: { code?: string } }>();

    expect(response.status).toBe(413);
    expect(body.error?.code).toBe("payload_too_large");
  });
});
