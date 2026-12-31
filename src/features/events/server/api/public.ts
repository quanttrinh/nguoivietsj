import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { drizzle } from "drizzle-orm/d1";
import { type Context, Hono } from "hono";
import { cache } from "hono/cache";

import { publicForm } from "~/features/events/domain/forms/public-form";
import { REGISTRATION_TURNSTILE_ACTION } from "~/features/events/domain/registration";
import { findPublicEvent, listPublicEvents } from "~/features/events/server/events/store";
import { notifyChange } from "~/features/events/server/live/notify";
import {
  register,
  RegistrationFailureError,
} from "~/features/events/server/registrations/register";
import { eventSlugSchema } from "~/features/events/server/schemas/event";
import { registrationSchema } from "~/features/events/server/schemas/registration";
import { registrationCreatedResponse } from "~/features/events/server/services/registration-response";
import { isLocale } from "~/platform/i18n";
import { onInvalid } from "~/platform/server/api/on-invalid";
import { apiSuccess, notFound, rateLimited } from "~/platform/server/api/responses";
import { apiBodyLimit } from "~/platform/server/middleware/body-limit";
import {
  isRateLimited,
  rateLimit,
  type RateLimitPolicy,
} from "~/platform/server/middleware/rate-limit";
import { requireTurnstile } from "~/platform/server/middleware/turnstile";
import { normalizeEmail } from "~/platform/utils/email";

import { registrationFailureResponse } from "./registration-errors";

const eventsParamSchema = type({
  slug: eventSlugSchema,
});

const MAX_PUBLIC_REGISTRATION_BODY_BYTES = 64 * 1024;

const eventsQuerySchema = type({
  "locale?": "string",
  "+": "reject",
});

const registrationParamSchema = type({
  slug: eventSlugSchema,
});

const CLIENT_LIMIT: RateLimitPolicy = {
  limiter: (env) => env.EVENT_ENGINE_REGISTRATION_RATE_LIMITER,
  scope: "registration",
};
const EMAIL_LIMIT: RateLimitPolicy = { ...CLIENT_LIMIT, scope: "registration-email" };

/** Short, so edits and remaining tickets show quickly, but a busy page still rarely reaches D1. */
const EVENT_CACHE_CONTROL = "public, max-age=10, s-maxage=30";

/**
 * Cache on path plus a validated locale only.
 *
 * Hono's default key is the full URL, so `?x=<random>` always missed the cache
 * and reached D1. Unknown query keys are rejected by the validator above.
 */
function eventCacheKey(ctx: Context, path: string) {
  const requestUrl = URL.parse(ctx.req.url);

  if (requestUrl === null) {
    throw new Error("eventCacheKey: invalid request URL");
  }

  const key = URL.parse(path, requestUrl.origin);

  if (key === null) {
    throw new Error("eventCacheKey: invalid cache URL");
  }

  const locale = requestUrl.searchParams.get("locale");

  if (locale !== null && isLocale(locale)) {
    key.searchParams.set("locale", locale);
  }

  return key.href;
}

export const publicEvents = new Hono<HonoEnv>()
  .get(
    "/",
    cache({
      cacheName: "event-list-v2",
      keyGenerator: (ctx) => eventCacheKey(ctx, "/api/events"),
      // Fire-and-forget: Hono passes cache.put() to ctx.waitUntil() when false,
      // so the write is still performed but no longer blocks the response.
      wait: false,
    }),
    async (context) => {
      const events = await listPublicEvents(drizzle(context.env.DB), new Date());

      return apiSuccess(context, { events }, { headers: { "cache-control": EVENT_CACHE_CONTROL } });
    },
  )
  .get(
    "/:slug",
    // Validate first so unknown query keys get a 400 instead of a cached 200.
    sValidator("param", eventsParamSchema, onInvalid),
    sValidator("query", eventsQuerySchema, onInvalid),
    cache({
      cacheName: "event-detail-v3",
      keyGenerator: (ctx) =>
        eventCacheKey(ctx, `/api/events/${encodeURIComponent(ctx.req.param("slug") ?? "")}`),
      // Fire-and-forget: Hono passes cache.put() to ctx.waitUntil() when false,
      // so the write is still performed but no longer blocks the response.
      wait: false,
    }),
    async (ctx) => {
      const { slug } = ctx.req.valid("param");

      const found = await findPublicEvent(drizzle(ctx.env.DB), slug, new Date());

      if (found === null) {
        return notFound(ctx);
      }

      const { event, form: version } = found;
      const requested = ctx.req.valid("query").locale;
      const locale =
        requested !== undefined && isLocale(requested) ? requested : event.defaultLocale;
      const onSale = event.ticketTypes.some((ticket) => ticket.active);
      const form = version !== null && onSale ? publicForm(event, version, locale) : null;

      return apiSuccess(ctx, { form }, { headers: { "cache-control": EVENT_CACHE_CONTROL } });
    },
  )
  .post(
    "/:slug/registrations",
    rateLimit(CLIENT_LIMIT),
    requireTurnstile(REGISTRATION_TURNSTILE_ACTION),
    apiBodyLimit(MAX_PUBLIC_REGISTRATION_BODY_BYTES),
    sValidator("param", registrationParamSchema, onInvalid),
    sValidator("json", registrationSchema, onInvalid),
    async (ctx) => {
      const { slug } = ctx.req.valid("param");
      const body = ctx.req.valid("json");

      const { email } = body;

      if (email != null && (await isRateLimited(ctx.env, EMAIL_LIMIT, normalizeEmail(email)))) {
        return rateLimited(ctx);
      }

      const db = drizzle(ctx.env.DB);
      const found = await findPublicEvent(db, slug, new Date());

      if (found === null) {
        return notFound(ctx);
      }

      let registration;

      try {
        registration = await register(db, found, body);
      } catch (error) {
        if (error instanceof RegistrationFailureError) {
          return registrationFailureResponse(ctx, error);
        }

        throw error;
      }

      ctx.executionCtx.waitUntil(notifyChange(ctx.env, found.event.id));

      return registrationCreatedResponse(ctx, {
        hasEmail: email !== null,
        locale: registration.locale,
        registration,
      });
    },
  );
