import { drizzle } from "drizzle-orm/d1";
import { getCookie } from "hono/cookie";
import { defineMiddleware } from "hono/handler";

import { findStatusAccess } from "~/features/events/server/status/access";
import { notFound } from "~/platform/server/api/helpers/responses/common-responses";

export const STATUS_SESSION_COOKIE = "status_session";

export interface StatusVariables {
  status: { eventId: string; registrationId: string; token: string };
}

/** Open the registration behind the status cookie. */
export const requireStatus = defineMiddleware<HonoEnv & { Variables: StatusVariables }>(
  async (ctx, next) => {
    const token = getCookie(ctx, STATUS_SESSION_COOKIE);
    const access = token === undefined ? null : await findStatusAccess(drizzle(ctx.env.DB), token);

    if (token === undefined || access === null) {
      return notFound(ctx);
    }

    ctx.set("status", { ...access, token });

    return next();
  },
);
