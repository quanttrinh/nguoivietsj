import { sValidator } from "@hono/standard-validator";
import { eq } from "drizzle-orm";
import { Hono } from "hono";

import { requirePermission } from "~/features/auth/server/middleware";
import { events } from "~/features/events/server/db/events";
import {
  countAudienceQuery,
  listMessages,
  sendMessage,
  toAudienceCounts,
} from "~/features/events/server/emails/announcements";
import { sendEventEmails } from "~/features/events/server/emails/messages";
import { ANNOUNCEMENTS_PER_DAY } from "~/features/events/server/emails/outbox";
import { eventExists } from "~/features/events/server/events/store";
import { notifyChange } from "~/features/events/server/live/notify";
import { eventMessageSchema } from "~/features/events/server/schemas/message";
import { onInvalid } from "~/platform/server/api/on-invalid";
import { apiSuccess } from "~/platform/server/api/responses";
import { getDb } from "~/platform/server/db/context";

import { eventNotFound, eventParam, staffIdempotency } from "./shared";

export const adminMessages = new Hono<HonoEnv>()
  .get("/:eventId/messages", requirePermission("messages"), eventParam, async (ctx) => {
    const { eventId } = ctx.req.valid("param");
    const db = getDb(ctx);
    const [[[event], audienceRows], messages] = await Promise.all([
      db.batch([
        db.select({ timezone: events.timezone }).from(events).where(eq(events.id, eventId)),
        countAudienceQuery(db, eventId),
      ]),
      listMessages(db, eventId),
    ]);

    return event === undefined
      ? eventNotFound(ctx)
      : apiSuccess(ctx, {
          timezone: event.timezone,
          audience: toAudienceCounts(audienceRows),
          messages,
          perDay: ANNOUNCEMENTS_PER_DAY,
        });
  })
  .post(
    "/:eventId/messages",
    requirePermission("messages"),
    staffIdempotency,
    eventParam,
    sValidator("json", eventMessageSchema, onInvalid),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = getDb(ctx);

      if (!(await eventExists(db, eventId))) {
        return eventNotFound(ctx);
      }

      const message = { ...ctx.req.valid("json"), actorId: ctx.get("user").id, eventId };
      await sendMessage(db, message, new Date());
      ctx.executionCtx.waitUntil(
        sendEventEmails(ctx.env, db, new URL(ctx.req.url).origin).then(async () =>
          notifyChange(ctx.env, eventId),
        ),
      );

      return apiSuccess(ctx, { queued: true }, { status: 201 });
    },
  );
