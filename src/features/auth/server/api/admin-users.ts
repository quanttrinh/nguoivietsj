// @boundary server
import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { Hono } from "hono";

import { USER_ROLE } from "~/features/auth/roles";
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
import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { notFound } from "~/platform/server/api/helpers/responses/common-responses";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";
import { emailSchema, MAX_EMAIL_ADDRESS_LENGTH, normalizeEmail } from "~/platform/utils/email";

const roleSchema = type.valueOf(USER_ROLE);
const nameSchema = type("1 <= string <= 200");
const userIdSchema = type({ userId: "string" });

const createUserSchema = type({ name: nameSchema, email: emailSchema, role: roleSchema });

const usersQuerySchema = type({
  "page?": type.pipe(type("string.integer.parse"), type("1 <= number.integer <= 10000")),
  "q?": "string",
  "field?": type.enumerated("email", "name"),
  "role?": roleSchema,
});

const updateUserSchema = type({
  "name?": nameSchema,
  "email?": emailSchema,
  "role?": roleSchema,
});

function userDto(account: StaffAccount) {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    role: account.role,
    createdAt: account.createdAt.toISOString(),
  };
}

export const adminUsers = new Hono<HonoEnv>()
  .use("*", requireAuth, requirePermission("user:manage"))
  .get("/", sValidator("query", usersQuerySchema, defaultValidationHandler), async (ctx) => {
    const { page = 1, q: query = "", field = "email", role } = ctx.req.valid("query");
    const { accounts, total } = await listStaff(ctx.env.DB, {
      page,
      query: query.trim().slice(0, MAX_EMAIL_ADDRESS_LENGTH),
      field,
      role,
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
  .post("/", sValidator("json", createUserSchema, defaultValidationHandler), async (ctx) => {
    const { name, email, role } = ctx.req.valid("json");
    const account = await createStaff(ctx.env.DB, { name, email: normalizeEmail(email), role });

    return account === null
      ? apiError(ctx, "user_exists", 409)
      : apiSuccess(ctx, { user: userDto(account) }, { status: 201 });
  })
  .patch(
    "/:userId",
    sValidator("param", userIdSchema, defaultValidationHandler),
    sValidator("json", updateUserSchema, defaultValidationHandler),
    async (ctx) => {
      const { userId } = ctx.req.valid("param");
      const { name, email, role } = ctx.req.valid("json");

      if (name === undefined && email === undefined && role === undefined) {
        return apiError(ctx, "user_update_empty", 400);
      }

      const current = await findStaff(ctx.env.DB, userId);

      if (current === null) {
        return notFound(ctx);
      }

      // Admins can't demote themselves, so there is always one left.
      if (role !== undefined && role !== current.role && userId === ctx.get("user").id) {
        return apiError(ctx, "cannot_change_own_role", 400);
      }

      const result = await updateStaff(ctx.env.DB, current, {
        ...(name === undefined ? {} : { name }),
        ...(email === undefined ? {} : { email: normalizeEmail(email) }),
        ...(role === undefined ? {} : { role }),
      });

      return result === "email_taken"
        ? apiError(ctx, "user_exists", 409)
        : apiSuccess(ctx, { updated: true });
    },
  )
  .post(
    "/:userId/sign-out",
    sValidator("param", userIdSchema, defaultValidationHandler),
    async (ctx) => {
      await signOutStaff(ctx.env.DB, ctx.req.valid("param").userId);

      return apiSuccess(ctx, { signedOut: true });
    },
  )
  .delete("/:userId", sValidator("param", userIdSchema, defaultValidationHandler), async (ctx) => {
    const { userId } = ctx.req.valid("param");

    if (userId === ctx.get("user").id) {
      return apiError(ctx, "cannot_delete_own_account", 400);
    }

    return (await removeStaff(ctx.env.DB, userId))
      ? apiSuccess(ctx, { removed: true })
      : notFound(ctx);
  });
