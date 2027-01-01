import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { Hono } from "hono";

import { PERMISSIONS } from "~/features/auth/permissions";
import { requireAuth, requirePermission } from "~/features/auth/server/middleware";
import {
  createStaff,
  findStaff,
  listStaff,
  removeStaff,
  signOutStaff,
  STAFF_PAGE_SIZE,
  updateStaff,
  type StaffAccount,
} from "~/features/auth/server/staff";
import type { ApiPaginatedMeta } from "~/platform/contracts/response";
import { onInvalid } from "~/platform/server/api/on-invalid";
import { apiError, apiSuccess, notFound } from "~/platform/server/api/responses";
import { emailSchema, MAX_EMAIL_ADDRESS_LENGTH, normalizeEmail } from "~/platform/utils/email";

const permissionsSchema = type.enumerated(...PERMISSIONS).array();
const nameSchema = type("1 <= string <= 200");
const userIdSchema = type({ userId: "string" });

const createUserSchema = type({
  name: nameSchema,
  email: emailSchema,
  permissions: permissionsSchema,
});

const usersQuerySchema = type({
  "page?": type.pipe(type("string.integer.parse"), type("1 <= number.integer <= 10000")),
  "q?": "string",
  "field?": type.enumerated("email", "name"),
});

const updateUserSchema = type({
  "name?": nameSchema,
  "email?": emailSchema,
  "permissions?": permissionsSchema,
});

function userDto(account: StaffAccount) {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    permissions: account.permissions,
    createdAt: account.createdAt.toISOString(),
  };
}

export const adminUsers = new Hono<HonoEnv>()
  .use("*", requireAuth, requirePermission("staff"))
  .get("/", sValidator("query", usersQuerySchema, onInvalid), async (ctx) => {
    const { page = 1, q: query = "", field = "email" } = ctx.req.valid("query");
    const { accounts, total } = await listStaff(ctx.env.DB, {
      page,
      query: query.trim().slice(0, MAX_EMAIL_ADDRESS_LENGTH),
      field,
    });

    return apiSuccess(
      ctx,
      { users: accounts.map((account) => userDto(account)) },
      {
        meta: {
          pagination: {
            page,
            pageSize: STAFF_PAGE_SIZE,
            total,
            totalPages: Math.max(1, Math.ceil(total / STAFF_PAGE_SIZE)),
          },
        } satisfies ApiPaginatedMeta,
      },
    );
  })
  .post("/", sValidator("json", createUserSchema, onInvalid), async (ctx) => {
    const { name, email, permissions } = ctx.req.valid("json");
    const account = await createStaff(
      ctx.env.DB,
      {
        name,
        email: normalizeEmail(email),
        permissions,
      },
      ctx.get("user").id,
    );

    return account === null
      ? apiError(ctx, "user_exists", 409)
      : apiSuccess(ctx, { user: userDto(account) }, { status: 201 });
  })
  .patch(
    "/:userId",
    sValidator("param", userIdSchema, onInvalid),
    sValidator("json", updateUserSchema, onInvalid),
    async (ctx) => {
      const { userId } = ctx.req.valid("param");
      const { name, email, permissions } = ctx.req.valid("json");

      if (name === undefined && email === undefined && permissions === undefined) {
        return apiError(ctx, "user_update_empty", 400);
      }

      const current = await findStaff(ctx.env.DB, userId);

      if (current === null) {
        return notFound(ctx);
      }

      const changed = new Set(permissions).symmetricDifference(new Set(current.permissions));

      // Nobody can change their own, so there is always someone left to manage staff.
      if (permissions !== undefined && changed.size > 0 && userId === ctx.get("user").id) {
        return apiError(ctx, "cannot_change_own_permissions", 400);
      }

      const result = await updateStaff(
        ctx.env.DB,
        current,
        {
          ...(name === undefined ? {} : { name }),
          ...(email === undefined ? {} : { email: normalizeEmail(email) }),
          ...(permissions === undefined ? {} : { permissions }),
        },
        ctx.get("user").id,
      );

      return result === "email_taken"
        ? apiError(ctx, "user_exists", 409)
        : apiSuccess(ctx, { updated: true });
    },
  )
  .post("/:userId/sign-out", sValidator("param", userIdSchema, onInvalid), async (ctx) => {
    await signOutStaff(ctx.env.DB, ctx.req.valid("param").userId);

    return apiSuccess(ctx, { signedOut: true });
  })
  .delete("/:userId", sValidator("param", userIdSchema, onInvalid), async (ctx) => {
    const { userId } = ctx.req.valid("param");

    if (userId === ctx.get("user").id) {
      return apiError(ctx, "cannot_delete_own_account", 400);
    }

    return (await removeStaff(ctx.env.DB, userId, ctx.get("user").id))
      ? apiSuccess(ctx, { removed: true })
      : notFound(ctx);
  });
