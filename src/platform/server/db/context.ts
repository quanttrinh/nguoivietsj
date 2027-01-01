import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import type { Context } from "hono";

const instances = new WeakMap<D1Database, DrizzleD1Database>();

/** One Drizzle wrapper per D1 binding, created only when a route touches D1. */
export function getDb(ctx: Pick<Context<HonoEnv>, "env">): DrizzleD1Database {
  const cached = instances.get(ctx.env.DB);

  if (cached !== undefined) {
    return cached;
  }

  const db = drizzle(ctx.env.DB);
  instances.set(ctx.env.DB, db);

  return db;
}
