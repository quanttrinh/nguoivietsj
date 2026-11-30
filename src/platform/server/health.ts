// @boundary server
import { Hono } from "hono";

import { NO_STORE } from "~/platform/server/api/headers";

// Reuse the two probe statements across requests instead of preparing them on
// every health check — those round trips are frequent and the budget is tight.
const probes = new WeakMap<D1Database, D1PreparedStatement>();

function probe(db: D1Database): D1PreparedStatement {
  const existing = probes.get(db);

  if (existing !== undefined) {
    return existing;
  }

  const statement = db.prepare("SELECT 1");
  probes.set(db, statement);
  return statement;
}

/**
 * Cheap uptime endpoint. It deliberately runs one `SELECT 1` against each D1
 * database so a broken binding or missing migration is visible to monitors.
 */
export const health = new Hono<HonoEnv>().get("/", async (ctx) => {
  try {
    await Promise.all([probe(ctx.env.APP_DB).first(), probe(ctx.env.EVENT_ENGINE_DB).first()]);
  } catch {
    return ctx.json({ ok: false, app: false, events: false }, { status: 503, headers: NO_STORE });
  }

  return ctx.json({ ok: true, app: true, events: true }, { status: 200, headers: NO_STORE });
});
