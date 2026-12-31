import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";

import { requirePermission } from "~/features/auth/server/middleware";
import { LIMITS } from "~/features/events/domain/limits";
import {
  AUDIENCES,
  countAudience,
  listMessages,
  sendMessage,
} from "~/features/events/server/emails/announcements";
import { sendEventEmails } from "~/features/events/server/emails/messages";
import { ANNOUNCEMENTS_PER_DAY } from "~/features/events/server/emails/outbox";
import { findEvent } from "~/features/events/server/events/store";
import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";

const eventParamSchema = type({ eventId: "string.uuid.v7" });

const messageSchema = type({
  subject: type("string.trim").to(`1 <= string <= ${LIMITS.message.subject}`),
  body: type("string.trim").to(`1 <= string <= ${LIMITS.message.body}`),
  audience: type.enumerated(...AUDIENCES),
});

export const adminMessages = new Hono<HonoEnv>()
  .get(
    "/:eventId/messages",
    requirePermission("eventMessage:send"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);
      const [event, audience, messages] = await Promise.all([
        findEvent(db, eventId),
        countAudience(db, eventId),
        listMessages(db, eventId),
      ]);

      return event === null
        ? apiError(ctx, "event_not_found", 404)
        : apiSuccess(ctx, {
            timezone: event.timezone,
            audience,
            messages,
            perDay: ANNOUNCEMENTS_PER_DAY,
          });
    },
  )
  .post(
    "/:eventId/messages",
    requirePermission("eventMessage:send"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    sValidator("json", messageSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);

      if ((await findEvent(db, eventId)) === null) {
        return apiError(ctx, "event_not_found", 404);
      }

      const message = { ...ctx.req.valid("json"), actorId: ctx.get("user").id, eventId };
      await sendMessage(db, message, new Date());
      ctx.executionCtx.waitUntil(sendEventEmails(ctx.env, db, new URL(ctx.req.url).origin));

      return apiSuccess(ctx, { queued: true }, { status: 201 });
    },
  );
