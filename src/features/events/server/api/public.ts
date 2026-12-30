// @boundary server
/* oxlint-disable import/max-dependencies -- Public router wiring is explicit. */
import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { drizzle } from "drizzle-orm/d1";
import { type Context, Hono } from "hono";
import { cache } from "hono/cache";

import { CONTACT_KIND } from "~/features/events/domain/constants";
import { resolvePublishedForm } from "~/features/events/domain/form-schema";
import { REGISTRATION_TURNSTILE_ACTION } from "~/features/events/domain/registration";
import { findPublicEvent, listPublicEvents } from "~/features/events/server/events/store";
import {
  register,
  RegistrationFailureError,
} from "~/features/events/server/registrations/register";
import { eventSlugSchema } from "~/features/events/server/schemas/event";
import { registrationSchema } from "~/features/events/server/schemas/registration";
import { registrationCreatedResponse } from "~/features/events/server/services/registration-response";
import { isLocale } from "~/platform/i18n";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { notFound, rateLimited } from "~/platform/server/api/helpers/responses/common-responses";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";
import { apiBodyLimit } from "~/platform/server/middleware/body-limit";
import {
  checkRateLimit,
  clientKey,
  emailKey,
  rateLimit,
  type RateLimitSettings,
} from "~/platform/server/middleware/rate-limit";
import { requireTurnstile } from "~/platform/server/middleware/turnstile";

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

const registrationIpRateLimit = {
  limiter: (env) => env.EVENT_ENGINE_REGISTRATION_RATE_LIMITER,
  scope: "registration",
  key: (request) => clientKey("registration", request),
  label: "Registration rate limiter",
} satisfies RateLimitSettings;

function registrationEmailRateLimit(email: string): RateLimitSettings {
  return {
    limiter: (env) => env.EVENT_ENGINE_REGISTRATION_RATE_LIMITER,
    scope: "registration-email",
    key: () => emailKey("registration-email", email),
    label: "Registration email rate limiter",
  };
}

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
      cacheControl: "public, max-age=60, s-maxage=300",
      keyGenerator: (ctx) => eventCacheKey(ctx, "/api/events"),
      // Fire-and-forget: Hono passes cache.put() to ctx.waitUntil() when false,
      // so the write is still performed but no longer blocks the response.
      wait: false,
    }),
    async (context) => {
      const events = await listPublicEvents(drizzle(context.env.DB), new Date());

      return apiSuccess(
        context,
        { events },
        {
          headers: { "cache-control": "public, max-age=60, s-maxage=300" },
        },
      );
    },
  )
  .get(
    "/:slug",
    // Validate first so unknown query keys get a 400 instead of a cached 200.
    sValidator("param", eventsParamSchema, defaultValidationHandler),
    sValidator("query", eventsQuerySchema, defaultValidationHandler),
    cache({
      cacheName: "event-detail-v2",
      cacheControl: "public, max-age=60, s-maxage=300",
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
      const form = version !== null && onSale ? resolvePublishedForm(event, version, locale) : null;

      return apiSuccess(
        ctx,
        { form },
        { headers: { "cache-control": "public, max-age=60, s-maxage=300" } },
      );
    },
  )
  .post(
    "/:slug/registrations",
    rateLimit(registrationIpRateLimit),
    requireTurnstile(REGISTRATION_TURNSTILE_ACTION),
    apiBodyLimit(MAX_PUBLIC_REGISTRATION_BODY_BYTES),
    sValidator("param", registrationParamSchema, defaultValidationHandler),
    sValidator("json", registrationSchema, defaultValidationHandler),
    async (ctx) => {
      const { slug } = ctx.req.valid("param");
      const body = ctx.req.valid("json");

      const contact = body.contacts.find((item) => item.kind === CONTACT_KIND.email);
      const email = contact?.email ?? null;

      if (email !== null) {
        const emailLimited = await checkRateLimit(
          ctx.req.raw,
          ctx.env,
          registrationEmailRateLimit(email),
        );

        if (!emailLimited.allowed) {
          return rateLimited(ctx, emailLimited.retryAfterSeconds);
        }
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

      return registrationCreatedResponse(ctx, {
        hasEmail: email !== null,
        locale: registration.locale,
        registration,
      });
    },
  );
