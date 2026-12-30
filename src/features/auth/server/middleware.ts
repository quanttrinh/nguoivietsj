// @boundary server
import type { MiddlewareHandler } from "hono";
import { defineMiddleware } from "hono/handler";

import { can, type Permission } from "~/features/auth/permissions";
import { currentStaff, type Staff } from "~/features/auth/server/session";
import { forbidden, unauthorized } from "~/platform/server/api/helpers/responses/common-responses";

type AuthEnv = HonoEnv & { Variables: { user: Staff } };

export const requireAuth = defineMiddleware<AuthEnv>(async (ctx, next) => {
  const current = await currentStaff(ctx);

  if (current === null) {
    return unauthorized(ctx);
  }

  ctx.set("user", current.staff);

  return next();
});

export function requirePermission(permission: Permission): MiddlewareHandler<AuthEnv> {
  return defineMiddleware<AuthEnv>(async (ctx, next) =>
    can(ctx.get("user").role, permission) ? next() : forbidden(ctx),
  );
}
