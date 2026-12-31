// @boundary server
import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { Hono, type Context } from "hono";

import { checkSignInCode, sendSignInCode } from "~/features/auth/server/codes";
import {
  currentStaff,
  endStaffSession,
  saveSessionCookie,
  startStaffSession,
} from "~/features/auth/server/session";
import type { Locale } from "~/generated/i18n/locales";
import { resolveRequestLocale } from "~/platform/i18n/resolve";
import { NO_STORE } from "~/platform/server/api/headers";
import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { rateLimited } from "~/platform/server/api/helpers/responses/common-responses";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";
import { serverLogger } from "~/platform/server/logger";
import {
  checkRateLimit,
  clientKey,
  emailKey,
  rateLimit,
  type RateLimitCheck,
  type RateLimitSettings,
} from "~/platform/server/middleware/rate-limit";
import { emailSchema, normalizeEmail } from "~/platform/utils/email";

const codeRequestSchema = type({ email: emailSchema });
const signInSchema = type({ email: emailSchema, code: "string.digits & string == 6" });

type AuthLimit = Pick<RateLimitSettings, "limiter" | "scope">;

const SEND_LIMIT: AuthLimit = {
  limiter: (env) => env.AUTH_SEND_OTP_RATE_LIMITER,
  scope: "auth:send-otp",
};
const VERIFY_LIMIT: AuthLimit = {
  limiter: (env) => env.AUTH_VERIFY_OTP_RATE_LIMITER,
  scope: "auth:verify-otp",
};

const limitByClient = (limit: AuthLimit) =>
  rateLimit({
    ...limit,
    key: (request) => clientKey(limit.scope, request),
    onUnavailable: "deny",
  });

const checkEmailLimit = (
  ctx: Context<HonoEnv>,
  limit: AuthLimit,
  email: string,
): Promise<RateLimitCheck> =>
  checkRateLimit(ctx.req.raw, ctx.env, {
    ...limit,
    key: () => emailKey(`${limit.scope}:email`, email),
    onUnavailable: "deny",
  });

async function sendInBackground(env: Env, email: string, locale: Locale): Promise<void> {
  try {
    await sendSignInCode(env, email, locale);
  } catch (error) {
    serverLogger.error(error, "Sign-in code could not be sent");
  }
}

export const authRoutes = new Hono<HonoEnv>()
  .post(
    "/code",
    limitByClient(SEND_LIMIT),
    sValidator("json", codeRequestSchema, defaultValidationHandler),
    async (ctx) => {
      const email = normalizeEmail(ctx.req.valid("json").email);
      const limit = await checkEmailLimit(ctx, SEND_LIMIT, email);

      if (!limit.allowed) {
        return rateLimited(ctx, limit.retryAfterSeconds);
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
    limitByClient(VERIFY_LIMIT),
    sValidator("json", signInSchema, defaultValidationHandler),
    async (ctx) => {
      const input = ctx.req.valid("json");
      const email = normalizeEmail(input.email);
      const limit = await checkEmailLimit(ctx, VERIFY_LIMIT, email);

      if (!limit.allowed) {
        return rateLimited(ctx, limit.retryAfterSeconds);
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

    return apiSuccess(ctx, { user: current?.staff ?? null }, { headers: NO_STORE });
  });
