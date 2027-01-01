import type { MiddlewareHandler } from "hono";
import { defineMiddleware } from "hono/handler";

import { rateLimited } from "~/platform/server/api/responses";

export interface RateLimitPolicy {
  limiter: (env: Env) => RateLimit | undefined;
  /** Starts every key, so policies that share a limiter count separately. */
  scope: string;
  /** Refuse requests when the limiter is missing or fails. Otherwise they go through. */
  failClosed?: boolean;
}

/** Cloudflare always sets the address. Only local development can be without it. */
export function clientAddress(request: Request): string {
  return request.headers.get("cf-connecting-ip")?.trim() ?? "unknown";
}

/** Count one request against a policy, and tell whether it is over the limit. */
export async function isRateLimited(
  env: Env,
  { failClosed = false, limiter, scope }: RateLimitPolicy,
  id: string,
): Promise<boolean> {
  try {
    const binding = limiter(env);

    if (binding === undefined) {
      throw new Error("The rate limiter is not configured.");
    }

    const { success } = await binding.limit({ key: `${scope}:${id}` });

    return !success;
  } catch (error) {
    console.error(`Rate limiter ${scope} failed`, error);
    return failClosed;
  }
}

/** Limit how often one address can call a route. */
export function rateLimit(policy: RateLimitPolicy): MiddlewareHandler<HonoEnv> {
  return defineMiddleware<HonoEnv>(async (ctx, next) =>
    (await isRateLimited(ctx.env, policy, clientAddress(ctx.req.raw))) ? rateLimited(ctx) : next(),
  );
}
