import { defineMiddleware } from "hono/handler";

import type { StatusVariables } from "~/features/events/server/status/middleware";
import { serverLogger } from "~/platform/server/logger";

import { channelUrl } from "./channel-url";

/** Update open pages. The change is already saved, so a failure only means they update later. */
export async function notifyChange(
  env: Env,
  eventId: string,
  registrationId?: string,
): Promise<void> {
  try {
    await env.EVENT_CHANNEL.getByName(eventId).fetch(channelUrl(registrationId), {
      method: "POST",
    });
  } catch (error) {
    serverLogger.error(error, "Open pages could not be updated");
  }
}

const CHANGED_PATH = /\/events\/(?<eventId>[^/]+)(?:\/registrations\/(?<registrationId>[^/]+)\/)?/u;

/** Update open pages after any successful change made by staff. */
export const notifyStaffChanges = defineMiddleware<HonoEnv>(async (ctx, next) => {
  await next();
  const { eventId, registrationId } = CHANGED_PATH.exec(ctx.req.path)?.groups ?? {};

  if (ctx.req.method !== "GET" && ctx.res.ok && eventId !== undefined) {
    ctx.executionCtx.waitUntil(notifyChange(ctx.env, eventId, registrationId));
  }
});

/** Update open pages after someone changes their own registration. */
export const notifyAttendeeChanges = defineMiddleware<
  HonoEnv & { Variables: Partial<StatusVariables> }
>(async (ctx, next) => {
  await next();
  const status = ctx.get("status");

  if (ctx.res.ok && status !== undefined) {
    ctx.executionCtx.waitUntil(notifyChange(ctx.env, status.eventId, status.registrationId));
  }
});
