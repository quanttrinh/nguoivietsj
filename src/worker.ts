import { drizzle } from "drizzle-orm/d1";

import { api } from "~/app";
import { runAuthMaintenance } from "~/features/auth/server/maintenance";
import { remindAttendees } from "~/features/events/server/emails/announcements";
import { sendEventEmails } from "~/features/events/server/emails/messages";
import { runEventMaintenance } from "~/features/events/server/maintenance";
import { eventPage } from "~/features/events/server/pages/event-page";
import { cancelOverdue, remindUnpaid } from "~/features/events/server/registrations/holds";
import { runMaintenance, type MaintenanceTask } from "~/maintenance";

/** Must match the daily schedule in cloudflare.config.ts. Any other schedule handles unpaid registrations and emails. */
const DAILY_CRON = "0 3 * * *";

/** Handle unpaid registrations first, so their emails go out in the same run. */
async function settleUnpaid(env: Env, now: Date): Promise<void> {
  const db = drizzle(env.DB);
  const tasks: MaintenanceTask[] = [
    {
      name: "cancel overdue",
      run: async () => {
        await cancelOverdue(db, now);
      },
    },
    { name: "remind unpaid", run: () => remindUnpaid(db, now) },
    { name: "remind attendees", run: () => remindAttendees(db, now) },
  ];

  await runMaintenance(tasks, now);
  await sendEventEmails(env, db, env.PUBLIC_ORIGIN);
}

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
    const page = await eventPage({
      url,
      db: drizzle(env.DB),
      origin: env.PUBLIC_ORIGIN,
      loadPage: (path) => handle(new Request(new URL(path, url)), env, ctx),
    });

    if (page !== null) {
      return page;
    }

    return handle(request, env, ctx);
  },

  scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    if (controller.cron !== DAILY_CRON) {
      ctx.waitUntil(settleUnpaid(env, new Date(controller.scheduledTime)));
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
