import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { type Context, Hono } from "hono";
import { defineMiddleware } from "hono/handler";

import { requireAuth, requirePermission } from "~/features/auth/server/middleware";
import { channelUrl } from "~/features/events/server/live/channel-url";
import { requireStatus } from "~/features/events/server/status/middleware";
import { forbidden } from "~/platform/server/api/helpers/responses/common-responses";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";

/** Browsers let any site open a WebSocket, so only accept our own pages. */
const requireSameOrigin = defineMiddleware<HonoEnv>(async (ctx, next) =>
  ctx.req.header("origin") === new URL(ctx.req.url).origin ? next() : forbidden(ctx),
);

const connect = (
  { env, req }: Pick<Context<HonoEnv>, "env" | "req">,
  eventId: string,
  registrationId?: string,
) => env.EVENT_CHANNEL.getByName(eventId).fetch(new Request(channelUrl(registrationId), req.raw));

/** WebSocket upgrades. Separate from the API, whose response headers would break them. */
export const live = new Hono<HonoEnv>()
  .use(requireSameOrigin)
  .get("/api/events/status/live", requireStatus, (ctx) => {
    const { eventId, registrationId } = ctx.get("status");

    return connect(ctx, eventId, registrationId);
  })
  .get(
    "/api/admin/events/:eventId/live",
    requireAuth,
    requirePermission("eventCheckin:read"),
    sValidator("param", type({ eventId: "string.uuid.v7" }), defaultValidationHandler),
    (ctx) => connect(ctx, ctx.req.valid("param").eventId),
  );
