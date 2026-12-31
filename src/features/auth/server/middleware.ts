import type { MiddlewareHandler } from "hono";
import { defineMiddleware } from "hono/handler";

import type { Access } from "~/features/auth/permissions";
import type { StaffAbility } from "~/features/auth/server/ability";
import { currentStaff, type Staff } from "~/features/auth/server/session";
import { apiError, forbidden } from "~/platform/server/api/responses";

type AuthEnv = HonoEnv & { Variables: { user: Staff; ability: StaffAbility } };

export const requireAuth = defineMiddleware<AuthEnv>(async (ctx, next) => {
  const current = await currentStaff(ctx);

  if (current === null) {
    return apiError(ctx, "unauthorized", 401);
  }

  ctx.set("user", current.staff);
  ctx.set("ability", current.ability);

  return next();
});

export function requirePermission(access: Access): MiddlewareHandler<AuthEnv> {
  return defineMiddleware<AuthEnv>(async (ctx, next) =>
    ctx.get("ability").can(access) ? next() : forbidden(ctx),
  );
}
