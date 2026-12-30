// @boundary server
import { Hono } from "hono";

import { NO_STORE } from "~/platform/server/api/headers";

async function isReachable(db: D1Database): Promise<boolean> {
  try {
    await db.prepare("SELECT 1").first();

    return true;
  } catch {
    return false;
  }
}

/** Uptime check that fails when the database can't be reached. */
export const health = new Hono<HonoEnv>().get("/", async (ctx) => {
  const ok = await isReachable(ctx.env.DB);

  return ctx.json({ ok }, { status: ok ? 200 : 503, headers: NO_STORE });
});
