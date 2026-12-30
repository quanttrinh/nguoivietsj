// @boundary server
import { runAuthMaintenance } from "~/features/auth/server/maintenance";
import { eventEmailQueue } from "~/features/events/server/services/email-queue";
import { runEventMaintenance } from "~/features/events/server/services/maintenance";
import { runMaintenance, type MaintenanceTask } from "~/maintenance";
import { api } from "~/platform/app";
import { isEmailQueue, processEmailBatch } from "~/platform/server/email/queue";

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

  queue(batch: MessageBatch, env: Env): Promise<void> {
    if (isEmailQueue(batch.queue)) {
      return processEmailBatch(batch, env, eventEmailQueue);
    }

    for (const message of batch.messages) {
      message.ack();
    }

    return Promise.resolve();
  },

  scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    const tasks: MaintenanceTask[] = [
      {
        name: "event-engine",
        run: (now) => runEventMaintenance(env.EVENT_ENGINE_DB, now),
      },
      {
        name: "auth",
        run: (now) => runAuthMaintenance(env.DB, now),
      },
    ];

    ctx.waitUntil(runMaintenance(tasks));
  },
} satisfies ExportedHandler<Env>;
