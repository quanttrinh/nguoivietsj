import { sValidator } from "@hono/standard-validator";
import { drizzle } from "drizzle-orm/d1";
import { type Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { defineMiddleware } from "hono/handler";

import { STATUS_SESSION_TTL_MS } from "~/features/events/domain/status";
import { statusViewPath } from "~/features/events/domain/status-paths";
import { brokenRule } from "~/features/events/server/db/errors";
import { EVENT_EMAIL_FROM, sendEventEmails } from "~/features/events/server/emails/messages";
import { changeContact } from "~/features/events/server/registrations/contact";
import { reportPayment } from "~/features/events/server/registrations/holds";
import { cancelOwnRegistration } from "~/features/events/server/registrations/manage";
import {
  FAILURE_BY_RULE,
  prepareContact,
  RegistrationFailureError,
} from "~/features/events/server/registrations/register";
import { canCheckIn, loadRegistrationView } from "~/features/events/server/registrations/view";
import {
  statusContactSchema,
  statusRequestBodySchema,
  statusVerifyBodySchema,
} from "~/features/events/server/schemas/status";
import { createCheckinQrSvg } from "~/features/events/server/services/checkin-qr";
import {
  findStatusAccess,
  issueStatusCode,
  openStatusWithCode,
} from "~/features/events/server/status/access";
import { resolveRequestLocale } from "~/platform/i18n/resolve";
import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { notFound, rateLimited } from "~/platform/server/api/helpers/responses/common-responses";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";
import { sendEmail } from "~/platform/server/email";
import { codeEmail } from "~/platform/server/email/code-email";
import { serverLogger } from "~/platform/server/logger";
import { apiBodyLimit } from "~/platform/server/middleware/body-limit";
import {
  checkRateLimit,
  clientIdKey,
  clientKey,
  emailKey,
  rateLimit,
  type RateLimitSettings,
} from "~/platform/server/middleware/rate-limit";
import { normalizeEmail } from "~/platform/utils/email";

import { registrationFailureResponse } from "./registration-errors";

const STATUS_SESSION_COOKIE = "status_session";

/** Browsers (and Hono's serializer) cap cookie lifetimes at 400 days. */
const MAX_COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

/** Keep the session token out of URLs and JavaScript-visible storage. */
function statusSessionCookieOptions(
  ctx: Parameters<typeof setCookie>[0],
  maxAge: number = STATUS_SESSION_TTL_MS / 1000,
) {
  return {
    httpOnly: true,
    sameSite: "Lax",
    path: "/api/events/status",
    maxAge: Math.min(MAX_COOKIE_MAX_AGE_SECONDS, Math.max(0, Math.floor(maxAge))),
    secure: URL.parse(ctx.req.url)?.protocol !== "http:",
  } as const;
}

const statusOtpIpRateLimit = {
  limiter: (env) => env.EVENT_ENGINE_STATUS_RATE_LIMITER,
  scope: "status-otp",
  key: (request) => clientKey("status-otp", request),
  label: "Status OTP rate limiter",
} satisfies RateLimitSettings;

interface StatusVariables {
  status: { registrationId: string; token: string };
}

const MAX_STATUS_BODY_BYTES = 2 * 1024;

function statusOtpEmailRateLimit(email: string): RateLimitSettings {
  return {
    limiter: (env) => env.EVENT_ENGINE_STATUS_RATE_LIMITER,
    scope: "status-otp-email",
    key: () => emailKey("status-otp-email", email),
    label: "Status OTP email rate limiter",
  };
}

function statusVerifyRateLimit(registrationId: string): RateLimitSettings {
  return {
    limiter: (env) => env.EVENT_ENGINE_STATUS_RATE_LIMITER,
    scope: "status-verify",
    key: (request) => clientIdKey("status-verify", request, registrationId),
    label: "Status OTP verify rate limiter",
  };
}

function codeSent(ctx: Context) {
  return apiSuccess(ctx, { notice: "event_code_sent" });
}

function codeError(ctx: Context, error: "event_code_invalid" | "event_code_locked") {
  return apiError(ctx, error, 400);
}

/** Email a code when the registration and email match. */
async function deliverStatusCode(
  env: Env,
  request: Request,
  input: { registrationId: string; email: string },
): Promise<void> {
  const email = normalizeEmail(input.email);

  try {
    const limit = await checkRateLimit(request, env, statusOtpEmailRateLimit(email));

    if (!limit.allowed) {
      return;
    }

    const code = await issueStatusCode(env, drizzle(env.DB), {
      email,
      registrationId: input.registrationId,
    });

    if (code === null) {
      return;
    }

    await sendEmail(env, {
      from: EVENT_EMAIL_FROM,
      to: email,
      content: codeEmail(resolveRequestLocale(request), code),
    });
  } catch (error: unknown) {
    serverLogger.error(error, "Status code could not be sent");
  }
}

/** Open the registration behind the status cookie. */
const requireStatus = defineMiddleware<HonoEnv & { Variables: StatusVariables }>(
  async (ctx, next) => {
    const token = getCookie(ctx, STATUS_SESSION_COOKIE);
    const access = token === undefined ? null : await findStatusAccess(drizzle(ctx.env.DB), token);

    if (token === undefined || access === null) {
      return notFound(ctx);
    }

    ctx.set("status", { ...access, token });

    return next();
  },
);

export const eventStatus = new Hono<HonoEnv>()
  .post(
    "/request",
    rateLimit(statusOtpIpRateLimit),
    apiBodyLimit(MAX_STATUS_BODY_BYTES),
    sValidator("json", statusRequestBodySchema, defaultValidationHandler),
    (ctx) => {
      // Runs after the response, so its timing doesn't show whether the registration exists.
      ctx.executionCtx.waitUntil(deliverStatusCode(ctx.env, ctx.req.raw, ctx.req.valid("json")));

      return codeSent(ctx);
    },
  )
  .post(
    "/verify",
    apiBodyLimit(MAX_STATUS_BODY_BYTES),
    sValidator("json", statusVerifyBodySchema, defaultValidationHandler),
    async (ctx) => {
      const { registrationId, code } = ctx.req.valid("json");

      const verifyLimited = await checkRateLimit(
        ctx.req.raw,
        ctx.env,
        statusVerifyRateLimit(registrationId),
      );

      if (!verifyLimited.allowed) {
        return rateLimited(ctx, verifyLimited.retryAfterSeconds);
      }

      const { result, session } = await openStatusWithCode(ctx.env, drizzle(ctx.env.DB), {
        code,
        registrationId,
      });

      if (session === null) {
        return codeError(ctx, result === "locked" ? "event_code_locked" : "event_code_invalid");
      }

      setCookie(ctx, STATUS_SESSION_COOKIE, session.token, statusSessionCookieOptions(ctx));

      return apiSuccess(ctx, { ok: true });
    },
  )
  .get("/link", async (ctx) => {
    // The emailed magic link lands here so the token never appears in the
    // rendered page URL or the browser history. Invalid links still reach the
    // view page, which shows its own invalid-link state.
    const token = ctx.req.query("token");
    const destination = statusViewPath(ctx.req.query("locale"));

    if (token !== undefined && token.length > 0) {
      const access = await findStatusAccess(drizzle(ctx.env.DB), token);

      if (access !== null) {
        // Emailed registration links live far longer than an OTP session, so
        // scope the cookie to the token's own remaining lifetime.
        const remainingSeconds = (access.expiresAt.getTime() - Date.now()) / 1000;
        setCookie(
          ctx,
          STATUS_SESSION_COOKIE,
          token,
          statusSessionCookieOptions(ctx, remainingSeconds),
        );
      }
    }

    return ctx.redirect(destination, 302);
  })
  .post("/payment-sent", requireStatus, async (ctx) => {
    const { registrationId } = ctx.get("status");

    return (await reportPayment(drizzle(ctx.env.DB), registrationId, new Date()))
      ? apiSuccess(ctx, { ok: true })
      : apiError(ctx, "event_registration_change_refused", 409);
  })
  .post("/cancel", requireStatus, async (ctx) => {
    const { registrationId } = ctx.get("status");
    const db = drizzle(ctx.env.DB);

    if (!(await cancelOwnRegistration(db, registrationId, new Date()))) {
      return apiError(ctx, "event_registration_change_refused", 409);
    }

    ctx.executionCtx.waitUntil(
      sendEventEmails(ctx.env, db, new URL(ctx.req.url).origin, { registrationId }),
    );

    return apiSuccess(ctx, { ok: true });
  })
  .post(
    "/contact",
    requireStatus,
    apiBodyLimit(MAX_STATUS_BODY_BYTES),
    sValidator("json", statusContactSchema, defaultValidationHandler),
    async (ctx) => {
      const { registrationId, token } = ctx.get("status");
      const db = drizzle(ctx.env.DB);

      try {
        const { email, phone } = prepareContact(ctx.req.valid("json"));

        if (
          email === null ||
          !(await changeContact(db, { email, phone, registrationId, token }, new Date()))
        ) {
          return apiError(ctx, "event_registration_change_refused", 409);
        }
      } catch (error) {
        if (error instanceof RegistrationFailureError) {
          return registrationFailureResponse(ctx, error);
        }

        if (brokenRule(error) === "duplicate_registration") {
          return registrationFailureResponse(
            ctx,
            new RegistrationFailureError(FAILURE_BY_RULE.duplicate_registration),
          );
        }

        throw error;
      }

      ctx.executionCtx.waitUntil(
        sendEventEmails(ctx.env, db, new URL(ctx.req.url).origin, { registrationId }),
      );

      return apiSuccess(ctx, { ok: true });
    },
  )
  .get("/", async (ctx) => {
    // Read the HttpOnly session cookie first. The header remains as a fallback
    // for API clients and tests that cannot carry browser cookies.
    const token = getCookie(ctx, STATUS_SESSION_COOKIE) ?? ctx.req.header("x-status-token");

    if (token === undefined || token.length === 0) {
      return notFound(ctx);
    }

    const db = drizzle(ctx.env.DB);
    const access = await findStatusAccess(db, token);

    if (access === null) {
      return notFound(ctx);
    }

    const view = await loadRegistrationView(db, access.eventId, access.registrationId);

    if (typeof view === "string") {
      return notFound(ctx);
    }

    const { event, registration, payment, checkin, answerFields, amountDue, currency, paid } = view;

    return apiSuccess(
      ctx,
      {
        event: {
          slug: event.slug,
          defaultLocale: event.defaultLocale,
          timezone: event.timezone,
          title: event.title,
          payments: event.payments,
        },
        registration,
        // Notes and staff accounts stay private.
        payment: payment && { method: payment.method, updatedAt: payment.updatedAt },
        checkin,
        answerFields,
        amountDue,
        currency,
        paid,
        qrSvg: canCheckIn(view) ? createCheckinQrSvg(registration.id) : null,
      },
      { headers: { "x-content-type-options": "nosniff" } },
    );
  });
