import { and, eq, lte } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { defineMiddleware } from "hono/handler";

import { apiError } from "~/platform/server/api/responses";
import { getDb } from "~/platform/server/db/context";
import { idempotencyKeys } from "~/platform/server/db/idempotency";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60_000;
const VALID_KEY = /^[\u0021-\u007E]{1,128}$/u;

async function hashBody(request: Request): Promise<string> {
  const bytes = await request.clone().arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return new Uint8Array(digest).toHex();
}

/**
 * Deduplicate retried mutations carrying an `Idempotency-Key` header.
 * Place after auth/rate-limit and before body validators so the raw request body can be cloned.
 */
export function idempotency<TEnv extends HonoEnv>(
  actorFor: (ctx: Context<TEnv>) => string,
): MiddlewareHandler<TEnv> {
  return defineMiddleware<TEnv>(async (ctx, next) => {
    const raw = ctx.req.header("idempotency-key");

    if (raw === undefined) {
      return next();
    }

    const key = raw.trim();

    if (!VALID_KEY.test(key)) {
      return apiError(ctx, "bad_request", 400, { fields: ["idempotency-key"] });
    }

    const scopeKey = `${actorFor(ctx)}:${ctx.req.method}:${new URL(ctx.req.url).pathname}:${key}`;
    const requestHash = await hashBody(ctx.req.raw);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_MS);
    const db = getDb(ctx);

    const [, inserted, existingRows] = await db.batch([
      db
        .delete(idempotencyKeys)
        .where(and(eq(idempotencyKeys.scopeKey, scopeKey), lte(idempotencyKeys.expiresAt, now))),
      db
        .insert(idempotencyKeys)
        .values({ scopeKey, requestHash, expiresAt })
        .onConflictDoNothing()
        .returning({ scopeKey: idempotencyKeys.scopeKey }),
      db.select().from(idempotencyKeys).where(eq(idempotencyKeys.scopeKey, scopeKey)),
    ]);

    if (inserted.length === 0) {
      const [existing] = existingRows;

      if (existing === undefined) {
        return apiError(ctx, "idempotency_in_progress", 409);
      }

      if (existing.requestHash !== requestHash) {
        return apiError(ctx, "idempotency_key_conflict", 409);
      }

      if (existing.status === null || existing.responseBody === null) {
        return apiError(ctx, "idempotency_in_progress", 409);
      }

      return new Response(existing.responseBody, {
        status: existing.status,
        headers: {
          "content-type": "application/json; charset=UTF-8",
          "cache-control": "no-store",
          "idempotency-replayed": "true",
        },
      });
    }

    await next();

    if (ctx.res.status === 400 || ctx.res.status >= 500) {
      await db.delete(idempotencyKeys).where(eq(idempotencyKeys.scopeKey, scopeKey));
      return;
    }

    const responseBody = await ctx.res.clone().text();
    await db
      .update(idempotencyKeys)
      .set({ status: ctx.res.status, responseBody })
      .where(eq(idempotencyKeys.scopeKey, scopeKey));
  });
}
