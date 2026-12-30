/* oxlint-disable typescript/no-unsafe-type-assertion -- API response bodies are asserted in tests. */
import { describe, expect, onTestFinished } from "vitest";

import { test } from "./harness";

describe("api error surface", () => {
  test("unknown routes return the error envelope", async ({ api }) => {
    const response = await api.request("/api/does-not-exist");
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(404);
    expect(body).toMatchObject({ status: "error" });
  });

  test("unsupported methods return 405", async ({ api }) => {
    const response = await api.request("/api/events", { method: "PUT" });

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
    expect(await response.json()).toMatchObject({ error: { code: "method_not_allowed" } });
  });

  test("a failed database call returns the localized error body", async ({ api }) => {
    const original = api.env.EVENT_ENGINE_DB;
    onTestFinished(() => {
      api.env.EVENT_ENGINE_DB = original;
    });
    api.env.EVENT_ENGINE_DB = {
      prepare: () => {
        throw new Error("secret database detail");
      },
    };

    const response = await api.request("/api/events", { headers: { "x-locale": "vi" } });
    const text = await response.text();

    expect(response.status).toBe(500);
    expect(JSON.parse(text)).toMatchObject({
      status: "error",
      error: { code: "internal_server_error" },
    });
    expect(text).not.toContain("secret");
  });

  test("cross-site POST requests are rejected", async ({ api }) => {
    const response = await api.request("/api/events/status/request", {
      method: "POST",
      headers: {
        "content-type": "text/plain",
        "sec-fetch-site": "cross-site",
        origin: "https://evil.example",
      },
      body: "registrationId=x&email=a@example.com",
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "forbidden" } });
  });

  test("payloads above the API limit return 413", async ({ api }) => {
    const response = await api.request("/api/auth/sign-in/email-otp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@example.com", password: "x".repeat(1024 * 1024) }),
    });

    expect(response.status).toBe(413);
  });

  test("validation errors are localized from x-locale", async ({ api }) => {
    const response = await api.request("/api/events/status/verify", {
      method: "POST",
      headers: { "content-type": "application/json", "x-locale": "fr" },
      body: JSON.stringify({ registrationId: "not-a-uuid", code: "1" }),
    });
    const body = (await response.json()) as {
      error?: { code?: string; message?: string };
    };

    expect(response.status).toBe(400);
    expect(body.error?.code).toBeTruthy();
    expect(body.error?.message?.length).toBeGreaterThan(0);
  });
});
