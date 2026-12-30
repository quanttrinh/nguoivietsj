// @boundary server
import { drizzle } from "drizzle-orm/d1";

import { runAuthMaintenance } from "~/features/auth/server/maintenance";
import { sendEventEmails } from "~/features/events/server/emails/messages";
import { runEventMaintenance } from "~/features/events/server/maintenance";
import { runMaintenance, type MaintenanceTask } from "~/maintenance";
import { api } from "~/platform/app";

/** Must match the daily schedule in wrangler.json. Any other schedule sends owed emails. */
const DAILY_CRON = "0 3 * * *";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = URL.parse(request.url);

    if (url === null) {
      return new Response("Bad Request", { status: 400 });
    }

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      return api.fetch(request, env, ctx);
    }

    const { handle } = await import("@astrojs/cloudflare/handler");

    return handle(request, env, ctx);
  },

  scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    if (controller.cron !== DAILY_CRON) {
      ctx.waitUntil(sendEventEmails(env, drizzle(env.DB), env.PUBLIC_ORIGIN));
      return;
    }

    const tasks: MaintenanceTask[] = [
      {
        name: "events",
        run: (now) => runEventMaintenance(env.DB, now),
      },
      {
        name: "auth",
        run: (now) => runAuthMaintenance(env.DB, now),
      },
    ];

    ctx.waitUntil(runMaintenance(tasks));
  },
} satisfies ExportedHandler<Env>;
