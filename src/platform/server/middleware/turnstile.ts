import { type } from "arktype";
import type { Context, MiddlewareHandler } from "hono";
import { defineMiddleware } from "hono/handler";

import { apiError, internalServerError } from "~/platform/server/api/responses";

const turnstileTokenSchema = type("0 < string <= 2048");

const siteverifyResponseSchema = type({
  success: "boolean",
  "challenge_ts?": "string",
  "hostname?": "string",
  "error-codes?": "string[]",
  "action?": "string",
  "cdata?": "string",
});
type SiteverifyResponse = typeof siteverifyResponseSchema.infer;

async function verifyTurnstile(ctx: Context<HonoEnv>, token: string): Promise<SiteverifyResponse> {
  const remoteip = ctx.req.header("CF-Connecting-IP");
  const response = await fetch(ctx.env.TURNSTILE_SITEVERIFY_URL, {
    method: "POST",
    body: new URLSearchParams({
      secret: ctx.env.TURNSTILE_SECRET,
      response: token,
      ...(remoteip === undefined ? {} : { remoteip }),
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(`Turnstile siteverify request failed with status ${response.status}`);
  }

  return siteverifyResponseSchema.assert(await response.json());
}

function challengeRequired(ctx: Context<HonoEnv>): Response {
  return apiError(ctx, "turnstile_required", 403);
}

export function requireTurnstile(expectedAction?: string): MiddlewareHandler<HonoEnv> {
  return defineMiddleware<HonoEnv>(async (ctx, next) => {
    const token = turnstileTokenSchema(ctx.req.header("X-Turnstile-Token"));

    if (token instanceof type.errors) {
      return challengeRequired(ctx);
    }

    if (ctx.env.TURNSTILE_SECRET === "") {
      console.error("Turnstile secret is not configured");
      return internalServerError(ctx);
    }

    let result: Awaited<ReturnType<typeof verifyTurnstile>>;

    try {
      result = await verifyTurnstile(ctx, token);
    } catch (error) {
      console.error(error);
      return apiError(ctx, "turnstile_verification_failed", 500);
    }

    if (!result.success) {
      return challengeRequired(ctx);
    }

    // Cloudflare test keys return no matching action or hostname, so skip
    // those checks only for local dev and preview builds.
    const allowTestKey = import.meta.env.DEV || import.meta.env.MODE === "preview";
    if (expectedAction !== undefined && !allowTestKey && result.action !== expectedAction) {
      return apiError(ctx, "turnstile_failed", 403);
    }

    // A token solved for this widget on another hostname must not be reusable
    // here. Cloudflare always returns the hostname on successful verification.
    const requestHostname = URL.parse(ctx.req.url)?.hostname ?? null;
    if (!allowTestKey && (requestHostname === null || result.hostname !== requestHostname)) {
      return apiError(ctx, "turnstile_failed", 403);
    }

    return next();
  });
}
