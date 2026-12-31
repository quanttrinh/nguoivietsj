import type { ExecutionContext } from "@cloudflare/workers-types";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { onTestFinished, test as baseTest, vi } from "vitest";

import { staffSessions } from "~/features/auth/server/db/access";
import { STAFF_SESSION_POLICY } from "~/features/auth/server/session";
import { api } from "~/platform/app";
import { createSession } from "~/platform/server/access/sessions";
import { user } from "~/platform/server/db/user";
import { isRecord } from "~/platform/utils/records";

import { startSeededDatabase, type D1 } from "../helpers/d1";

const BASE_URL = "http://localhost:4321";
const AUTH_SECRET = "test-secret-test-secret-test-secret";

interface LimiterController {
  allow: boolean;
  binding: () => { limit: (input: { key: string }) => Promise<{ success: boolean }> };
}

function createLimiter(): LimiterController {
  const controller: LimiterController = {
    allow: true,
    binding: () => ({
      limit: () => Promise.resolve({ success: controller.allow }),
    }),
  };

  return controller;
}

export interface ApiHarness {
  db: D1;
  env: Record<string, unknown>;
  request: (path: string, init?: RequestInit) => Promise<Response>;
  /** Start a staff session directly and return its cookie. */
  signIn: (email: string) => Promise<string>;
  /** Wait for work that continues after a response. */
  settle: () => Promise<void>;
  /** Bodies of every email sent through the stubbed Mailtrap API. */
  sentEmails: string[];
  /** Remove the email configuration for the current test. */
  disableEmail: () => void;
  clearSession: () => void;
  close: () => Promise<void>;
  limiters: Record<
    "registration" | "status" | "payment" | "sendOtp" | "verifyOtp",
    LimiterController
  >;
}

function fetchUrl(input: RequestInfo | URL) {
  if (typeof input === "string") {
    return input;
  }

  return input instanceof URL ? input.href : input.url;
}

/** Mailtrap takes one email, or many under `requests`. */
function splitBatch(body: string): string[] {
  const parsed: unknown = JSON.parse(body);

  return isRecord(parsed) && Array.isArray(parsed.requests)
    ? parsed.requests.map((request) => JSON.stringify(request))
    : [body];
}

export async function createApiHarness(): Promise<ApiHarness> {
  const { db, dispose } = await startSeededDatabase();
  const limiters = {
    registration: createLimiter(),
    status: createLimiter(),
    payment: createLimiter(),
    sendOtp: createLimiter(),
    verifyOtp: createLimiter(),
  };
  const env = {
    DB: db,
    AUTH_SECRET,
    TURNSTILE_SECRET: "test-turnstile-secret",
    TURNSTILE_SITEVERIFY_URL: "https://turnstile.test/siteverify",
    TURNSTILE_SCRIPT_URL: "https://challenges.cloudflare.com/turnstile/v0/api.js",
    MAILTRAP_API_URL: "https://mailtrap.test/send",
    MAILTRAP_API_TOKEN: "test-token",
    MAILTRAP_FROM_DOMAIN: "example.com",
    MAILTRAP_TEMPLATE_REGISTRATION_RECEIVED: "test-registration-template",
    MAILTRAP_TEMPLATE_PAYMENT_CONFIRMED: "test-payment-template",
    MAILTRAP_TEMPLATE_PAYMENT_REMINDER: "test-reminder-template",
    MAILTRAP_TEMPLATE_REGISTRATION_CANCELLED: "test-cancelled-template",
    MAILTRAP_TEMPLATE_STATUS_OTP: "test-status-otp-template",
    MAILTRAP_TEMPLATE_SIGN_IN_CODE: "test-sign-in-template",
    EVENT_ENGINE_REGISTRATION_RATE_LIMITER: limiters.registration.binding(),
    EVENT_ENGINE_STATUS_RATE_LIMITER: limiters.status.binding(),
    ADMIN_PAYMENT_RATE_LIMITER: limiters.payment.binding(),
    AUTH_SEND_OTP_RATE_LIMITER: limiters.sendOtp.binding(),
    AUTH_VERIFY_OTP_RATE_LIMITER: limiters.verifyOtp.binding(),
  };

  const sentEmails: string[] = [];
  const background: Promise<unknown>[] = [];
  let cookie = "";
  const originalFetch = globalThis.fetch;

  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    if (fetchUrl(input).startsWith("https://turnstile.test/")) {
      return Response.json({
        success: true,
        action: "event-registration",
        hostname: "localhost",
      });
    }

    if (fetchUrl(input).startsWith("https://mailtrap.test/")) {
      const body = typeof init?.body === "string" ? init.body : "";
      const requests = splitBatch(body);
      sentEmails.push(...requests);
      return Response.json(
        fetchUrl(input).endsWith("/batch")
          ? { success: true, responses: requests.map(() => ({ success: true })) }
          : { success: true, message_ids: ["1"] },
      );
    }

    return originalFetch(input, init);
  });

  // Minimal ExecutionContext for direct app.request calls.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- tests do not run inside workerd.
  const context = {
    waitUntil: (promise: Promise<unknown>) => {
      background.push(promise);
    },
    passThroughOnException: () => {
      // No-op.
    },
  } as ExecutionContext;

  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);

    if (!headers.has("sec-fetch-site")) {
      headers.set("sec-fetch-site", "same-origin");
    }

    if (!headers.has("origin")) {
      headers.set("origin", BASE_URL);
    }

    if (cookie.length > 0 && !headers.has("cookie")) {
      headers.set("cookie", cookie);
    }

    const response = await api.request(`${BASE_URL}${path}`, { ...init, headers }, env, context);

    return response;
  }

  async function signIn(email: string): Promise<string> {
    const orm = drizzle(db);
    const [staff] = await orm.select({ id: user.id }).from(user).where(eq(user.email, email));

    if (staff === undefined) {
      throw new Error(`No staff account for ${email}`);
    }

    const { token } = await createSession(orm, staffSessions, STAFF_SESSION_POLICY, staff.id);
    cookie = `staff_session=${token}`;

    return cookie;
  }

  return {
    db,
    env,
    request,
    signIn,
    sentEmails,
    disableEmail: () => {
      const token = env.MAILTRAP_API_TOKEN;
      env.MAILTRAP_API_TOKEN = "";
      onTestFinished(() => {
        env.MAILTRAP_API_TOKEN = token;
      });
    },
    settle: async () => {
      await Promise.all(background.splice(0));
    },
    clearSession: () => {
      cookie = "";
    },
    limiters,
    close: async () => {
      vi.unstubAllGlobals();
      await dispose();
    },
  };
}

/** File-scoped API fixture: one seeded database per test file. */
export const test = baseTest.extend(
  "api",
  { scope: "file" },
  // oxlint-disable-next-line eslint/no-empty-pattern -- builder fixtures require the context argument.
  async ({}, { onCleanup }): Promise<ApiHarness> => {
    const harness = await createApiHarness();

    onCleanup(async () => {
      await harness.close();
    });

    return harness;
  },
);
