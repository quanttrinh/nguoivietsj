import { describe, expect, onTestFinished, vi } from "vitest";

import { JSON_HEADERS } from "../helpers/constants";
import { errorCodeOf, expectRow, parseJson, statusOf } from "../helpers/http";
import { test, type ApiHarness } from "./harness";

const ADMIN = "admin@example.com";
const STAFF = "staff@example.com";

interface SessionBody {
  data: { user: { email: string; allowed: string[] } | null };
}

function post(api: ApiHarness, path: string, body: unknown): Promise<Response> {
  return api.request(path, {
    method: "POST",
    headers: {
      ...JSON_HEADERS,
      ...(path === "/api/auth/code" ? { "x-turnstile-token": "test-token" } : {}),
    },
    body: JSON.stringify(body),
  });
}

/** Ask for a code and return the one that was emailed. */
async function emailedCode(api: ApiHarness, email: string): Promise<string> {
  await api.db.prepare("DELETE FROM staff_codes").run();
  await post(api, "/api/auth/code", { email });
  await api.settle();

  return expectRow(/"code":"(?<code>\d{6})"/u.exec(api.sentEmails.at(-1) ?? "")?.groups?.code);
}

function otherCode(code: string): string {
  return String((Number(code) + 1) % 1_000_000).padStart(6, "0");
}

async function sessionFor(api: ApiHarness, cookie: string): Promise<SessionBody["data"]["user"]> {
  const response = await api.request("/api/auth/session", { headers: { cookie } });

  const body = await parseJson<SessionBody>(response);

  return body.data.user;
}

test.beforeEach(({ api }) => {
  api.clearSession();
});

describe("staff sign-in", () => {
  test("emails a code that starts a session once", async ({ api }) => {
    const code = await emailedCode(api, ADMIN);
    const response = await post(api, "/api/auth/sign-in", { email: ADMIN, code });
    const cookie = expectRow(response.headers.getSetCookie()[0]);

    expect(response.status).toBe(200);
    expect(cookie).toMatch(/^staff_session=[\w-]{43};/u);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/");
    const [session = ""] = cookie.split(";");
    const user = expectRow(await sessionFor(api, session));
    expect(user.email).toBe(ADMIN);
    expect(user.allowed).toContain("staff");
    expect(await statusOf(post(api, "/api/auth/sign-in", { email: ADMIN, code }))).toBe(401);
  });

  test("uses a host-only secure cookie over HTTPS", async ({ api }) => {
    const code = await emailedCode(api, ADMIN);
    const { api: app } = await import("~/app");
    const response = await app.request(
      "https://nguoivietsj.ca/api/auth/sign-in",
      {
        method: "POST",
        headers: { ...JSON_HEADERS, "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ email: ADMIN, code }),
      },
      api.env,
    );
    const cookie = expectRow(response.headers.getSetCookie()[0]);

    expect(cookie).toMatch(/^__Host-staff_session=/u);
    expect(cookie).toContain("Secure");
    expect(cookie).not.toContain("Domain");
  });

  test("ignores the case of the email", async ({ api }) => {
    const code = await emailedCode(api, STAFF.toUpperCase());

    expect(await statusOf(post(api, "/api/auth/sign-in", { email: STAFF, code }))).toBe(200);
  });

  test("gives known and unknown emails the same answers", async ({ api }) => {
    const code = await emailedCode(api, ADMIN);
    const sent = api.sentEmails.length;
    async function answers(email: string) {
      const responses = [
        await post(api, "/api/auth/code", { email }),
        await post(api, "/api/auth/sign-in", { email, code: otherCode(code) }),
      ];
      await api.settle();

      return Promise.all(
        responses.map(async (response) => ({
          status: response.status,
          body: await response.text(),
        })),
      );
    }

    expect(await answers("nobody@example.com")).toEqual(await answers(ADMIN));
    expect(api.sentEmails).toHaveLength(sent);
  });

  test("locks a code after five wrong attempts", async ({ api }) => {
    const code = await emailedCode(api, ADMIN);
    const attempts = await Promise.all(
      Array.from({ length: 5 }, () =>
        post(api, "/api/auth/sign-in", { email: ADMIN, code: otherCode(code) }),
      ),
    );

    expect(attempts.map((response) => response.status)).toEqual([401, 401, 401, 401, 401]);
    expect(await statusOf(post(api, "/api/auth/sign-in", { email: ADMIN, code }))).toBe(401);
  });

  test.for([
    { path: "/api/auth/code", body: { email: "not-an-email" } },
    { path: "/api/auth/code", body: [] },
    { path: "/api/auth/sign-in", body: { email: ADMIN } },
    { path: "/api/auth/sign-in", body: { email: ADMIN, code: "12345a" } },
    { path: "/api/auth/sign-in", body: { email: ADMIN, code: "1234567" } },
  ])("rejects $body at $path", async ({ path, body }, { api }) => {
    expect(await statusOf(post(api, path, body))).toBe(400);
  });

  test("requires Turnstile before emailing a code", async ({ api }) => {
    const sent = api.sentEmails.length;
    const response = await api.request("/api/auth/code", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ email: ADMIN }),
    });
    await api.settle();

    expect(response.status).toBe(403);
    expect(await errorCodeOf(response)).toBe("turnstile_required");
    expect(api.sentEmails).toHaveLength(sent);
  });

  test("still answers when the email can't be sent", async ({ api }) => {
    const template = api.env.MAILTRAP_TEMPLATE;
    onTestFinished(() => {
      api.env.MAILTRAP_TEMPLATE = template;
    });
    api.env.MAILTRAP_TEMPLATE = "";
    vi.spyOn(console, "error").mockReturnValue();
    await api.db.prepare("DELETE FROM staff_codes").run();

    expect(await statusOf(post(api, "/api/auth/code", { email: ADMIN }))).toBe(200);
    await expect(api.settle()).resolves.toBeUndefined();
  });
});

describe("staff sessions", () => {
  test("reports no user without a session, and is never cached", async ({ api }) => {
    const response = await api.request("/api/auth/session");

    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await sessionFor(api, "")).toBeNull();
    expect(await sessionFor(api, "staff_session=made-up")).toBeNull();
  });

  test("stores only a hash of the token", async ({ api }) => {
    const cookie = await api.signIn(ADMIN);
    const token = expectRow(cookie.split("=")[1]);
    const { results } = await api.db.prepare("SELECT token_hash FROM staff_sessions").all();

    expect(JSON.stringify(results)).not.toContain(token);
  });

  test("ends on sign-out", async ({ api }) => {
    const cookie = await api.signIn(ADMIN);
    const response = await api.request("/api/auth/sign-out", { method: "POST" });

    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie()[0]).toContain("Max-Age=0");
    expect(await sessionFor(api, cookie)).toBeNull();
  });

  test("guards staff routes by session and permission", async ({ api }) => {
    const signedOut = await api.request("/api/admin/users");
    await api.signIn(STAFF);
    const staff = await api.request("/api/admin/users");
    await api.signIn(ADMIN);
    const admin = await api.request("/api/admin/users");

    expect([signedOut.status, staff.status, admin.status]).toEqual([401, 403, 200]);
    expect(await errorCodeOf(staff)).toBe("forbidden");
  });
});
