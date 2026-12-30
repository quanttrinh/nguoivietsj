import { describe, expect, onTestFinished } from "vitest";

import { test } from "./harness";

describe("health API", () => {
  test("reports a healthy database and is never cached", async ({ api }) => {
    const response = await api.request("/api/health");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  test("returns 503 when the database can't be reached", async ({ api }) => {
    const original = api.env.DB;
    onTestFinished(() => {
      api.env.DB = original;
    });
    api.env.DB = {
      prepare: () => ({ first: () => Promise.reject(new Error("database unavailable")) }),
    };

    const response = await api.request("/api/health");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
