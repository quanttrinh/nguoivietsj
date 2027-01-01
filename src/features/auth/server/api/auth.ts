import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { Hono } from "hono";

import { allowedActions } from "~/features/auth/server/ability";
import { checkSignInCode, sendSignInCode } from "~/features/auth/server/codes";
import {
  currentStaff,
  endStaffSession,
  saveSessionCookie,
  startStaffSession,
} from "~/features/auth/server/session";
import { STAFF_SIGN_IN_TURNSTILE_ACTION } from "~/features/auth/turnstile";
import type { Locale } from "~/platform/i18n/locales";
import { resolveRequestLocale } from "~/platform/i18n/resolve";
import { onInvalid } from "~/platform/server/api/on-invalid";
import { NO_STORE, apiError, apiSuccess, rateLimited } from "~/platform/server/api/responses";
import {
  isRateLimited,
  rateLimit,
  type RateLimitPolicy,
} from "~/platform/server/middleware/rate-limit";
import { requireTurnstile } from "~/platform/server/middleware/turnstile";
import { emailSchema, normalizeEmail } from "~/platform/utils/email";

const codeRequestSchema = type({ email: emailSchema });
const signInSchema = type({ email: emailSchema, code: "string.digits & string == 6" });

const SEND_LIMIT: RateLimitPolicy = {
  limiter: (env) => env.AUTH_SEND_OTP_RATE_LIMITER,
  scope: "auth:send-otp",
  failClosed: true,
};
const VERIFY_LIMIT: RateLimitPolicy = {
  limiter: (env) => env.AUTH_VERIFY_OTP_RATE_LIMITER,
  scope: "auth:verify-otp",
  failClosed: true,
};

async function sendInBackground(env: Env, email: string, locale: Locale): Promise<void> {
  try {
    await sendSignInCode(env, email, locale);
  } catch (error) {
    console.error("Sign-in code could not be sent", error);
  }
}

export const authRoutes = new Hono<HonoEnv>()
  .post(
    "/code",
    rateLimit(SEND_LIMIT),
    requireTurnstile(STAFF_SIGN_IN_TURNSTILE_ACTION),
    sValidator("json", codeRequestSchema, onInvalid),
    async (ctx) => {
      const email = normalizeEmail(ctx.req.valid("json").email);

      if (await isRateLimited(ctx.env, SEND_LIMIT, `email:${email}`)) {
        return rateLimited(ctx);
      }

      // Runs after the response, so its timing doesn't show whether the account exists.
      ctx.executionCtx.waitUntil(
        sendInBackground(ctx.env, email, resolveRequestLocale(ctx.req.raw)),
      );

      return apiSuccess(ctx, { sent: true });
    },
  )
  .post(
    "/sign-in",
    rateLimit(VERIFY_LIMIT),
    sValidator("json", signInSchema, onInvalid),
    async (ctx) => {
      const input = ctx.req.valid("json");
      const email = normalizeEmail(input.email);

      if (await isRateLimited(ctx.env, VERIFY_LIMIT, `email:${email}`)) {
        return rateLimited(ctx);
      }

      const staffId = await checkSignInCode(ctx.env, email, input.code);

      if (staffId === null) {
        return apiError(ctx, "sign_in_code_invalid", 401);
      }

      await startStaffSession(ctx, staffId);

      return apiSuccess(ctx, { signedIn: true });
    },
  )
  .post("/sign-out", async (ctx) => {
    await endStaffSession(ctx);

    return apiSuccess(ctx, { signedOut: true });
  })
  .get("/session", async (ctx) => {
    const current = await currentStaff(ctx);

    if (current !== null) {
      // Keeps the cookie alive as long as the session it belongs to.
      saveSessionCookie(ctx, current.session);
    }

    const user =
      current === null ? null : { ...current.staff, allowed: allowedActions(current.ability) };

    return apiSuccess(ctx, { user }, { headers: NO_STORE });
  });
