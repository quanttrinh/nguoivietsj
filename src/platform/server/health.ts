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

/** Uptime check that reports each database on its own. */
export const health = new Hono<HonoEnv>().get("/", async (ctx) => {
  const [app, events] = await Promise.all([
    isReachable(ctx.env.APP_DB),
    isReachable(ctx.env.EVENT_ENGINE_DB),
  ]);
  const ok = app && events;

  return ctx.json({ ok, app, events }, { status: ok ? 200 : 503, headers: NO_STORE });
});
