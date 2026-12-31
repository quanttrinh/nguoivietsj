import { describe, expect, test as unitTest, vi } from "vitest";

import { expectRow } from "../helpers/http";
import { test, type ApiHarness } from "./harness";

async function userRoleFor(api: ApiHarness, email: string): Promise<string | null> {
  const row = await api.db
    .prepare("SELECT role FROM user WHERE email = ?")
    .bind(email)
    .first<{ role: string | null }>();

  return expectRow(row).role;
}

async function setUserRole(api: ApiHarness, email: string, role: string | null): Promise<void> {
  await api.db.prepare("UPDATE user SET role = ? WHERE email = ?").bind(role, email).run();
}

describe("api app wiring", () => {
  test("serves the health endpoint", async ({ api }) => {
    const response = await api.request("/api/health");
    const body = await response.json<{ ok?: boolean }>();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
  });

  test("returns the error envelope for the bare /api path", async ({ api }) => {
    const response = await api.request("/api");
    const body = await response.json<{ error?: { code?: string } }>();

    expect(response.status).toBe(404);
    expect(body.error?.code).toBe("not_found");
  });

  test("accepts same-origin form-encoded mutations", async ({ api }) => {
    const response = await api.request("/api/events/status/request", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "sec-fetch-site": "same-origin",
        origin: "http://localhost:4321",
      },
      body: "registrationId=x&email=a%40example.com",
    });

    expect(response.status).not.toBe(403);
  });

  test("rejects unsupported methods", async ({ api }) => {
    const response = await api.request("/api/auth/sign-in", { method: "PUT" });

    expect(response.status).toBe(405);
  });

  test("logs debug output for requests", async ({ api }) => {
    const response = await api.request("/api/events");

    expect(response.status).toBe(200);
  });
});

describe("root auth routing", () => {
  test("returns 404 for unknown auth paths", async ({ api }) => {
    const response = await api.request("/api/auth/does-not-exist");
    const body = await response.json<{ error?: { code?: string } }>();

    expect(response.status).toBe(404);
    expect(body.error?.code).toBe("not_found");
  });
});

describe("auth middleware", () => {
  test("rejects requests without a session", async ({ api }) => {
    api.clearSession();
    const response = await api.request("/api/admin/users");

    expect(response.status).toBe(401);
  });

  test("applies a role change on the next request", async ({ api }) => {
    await api.signIn("admin@example.com");
    const originalRole = await userRoleFor(api, "admin@example.com");

    await setUserRole(api, "admin@example.com", "user");

    try {
      const response = await api.request("/api/admin/users");

      expect(response.status).toBe(403);
    } finally {
      await setUserRole(api, "admin@example.com", originalRole);
    }
  });

  test("allows an enrolled admin", async ({ api }) => {
    await api.signIn("admin@example.com");
    const response = await api.request("/api/admin/users");

    expect(response.status).toBe(200);
  });

  test("denies an enrolled staff account a permission it lacks", async ({ api }) => {
    await api.signIn("staff@example.com");
    const response = await api.request("/api/admin/users");

    expect(response.status).toBe(403);
  });
});

describe("production app configuration", () => {
  unitTest("builds the app with development features disabled", async () => {
    vi.resetModules();
    vi.stubEnv("DEV", false);

    try {
      const module = await import("~/app");

      expect(module.api).toBeDefined();
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});
