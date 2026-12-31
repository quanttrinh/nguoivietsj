import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";

import { requireAuth, requirePermission } from "~/features/auth/server/middleware";
import { LIMITS } from "~/features/events/domain/limits";
import { listAudit } from "~/features/events/server/db/audit";
import { brokenRule } from "~/features/events/server/db/errors";
import { countUnsentEmails } from "~/features/events/server/emails/outbox";
import {
  createEvent,
  findEvent,
  listEvents,
  updateEvent,
} from "~/features/events/server/events/store";
import { notifyStaffChanges } from "~/features/events/server/live/notify";
import { eventCreateSchema, eventUpdateSchema } from "~/features/events/server/schemas/event";
import { validateEvent, validateTicketTypes } from "~/features/events/server/validation";
import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";
import { serverLogger } from "~/platform/server/logger";

import { adminForms } from "./forms";
import { adminMessages } from "./messages";
import { adminRegistrations } from "./registrations";
import {
  eventParam,
  loadEvent,
  eventNotFound,
  invalidPayload,
  integerStringSchema,
  eventForRole,
} from "./shared";
import { adminTickets } from "./tickets";

const pageSchema = type.pipe(
  integerStringSchema,
  type(`number.integer >= 1 & number.integer <= ${LIMITS.list.supportMaxPage}`),
);

const eventsQuerySchema = type({
  "page?": pageSchema,
});

export const adminEvents = new Hono<HonoEnv>()
  .use("*", requireAuth, notifyStaffChanges)
  .route("/", adminForms)
  .route("/", adminMessages)
  .route("/", adminRegistrations)
  .route("/", adminTickets)
  .get(
    "/",
    requirePermission("event:list"),
    sValidator("query", eventsQuerySchema, defaultValidationHandler),
    async (ctx) => {
      const page = ctx.req.valid("query").page ?? 1;
      const pageSize = LIMITS.list.events;
      const result = await listEvents(drizzle(ctx.env.DB), {
        limit: pageSize,
        offset: (page - 1) * pageSize,
      });

      return apiSuccess(
        ctx,
        { role: ctx.get("user").role, events: result.events },
        {
          meta: {
            pagination: {
              page,
              pageSize,
              total: result.total,
              totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
            },
          },
        },
      );
    },
  )
  .post(
    "/",
    requirePermission("event:create"),
    sValidator("json", eventCreateSchema, defaultValidationHandler),
    async (ctx) => {
      const input = ctx.req.valid("json");
      const fields = [...validateEvent(input, input), ...validateTicketTypes(input.ticketTypes)];

      if (fields.length > 0) {
        return invalidPayload(ctx, fields);
      }

      try {
        const event = await createEvent(drizzle(ctx.env.DB), input, ctx.get("user").id);

        return apiSuccess(ctx, { event }, { status: 201 });
      } catch (error) {
        if (brokenRule(error) === "unique") {
          return apiError(ctx, "event_exists", 409);
        }

        serverLogger.error(error, "Failed to create event");
        return apiError(ctx, "event_create_failed", 500);
      }
    },
  )
  .get("/:eventId", requirePermission("event:read"), eventParam, loadEvent, (ctx) =>
    apiSuccess(ctx, { event: eventForRole(ctx.get("event"), ctx.get("user").role) }),
  )
  .patch(
    "/:eventId",
    requirePermission("event:update"),
    eventParam,
    sValidator("json", eventUpdateSchema, defaultValidationHandler),
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const fields = validateEvent({ ...ctx.get("event"), ...body }, body);

      if (fields.length > 0) {
        return invalidPayload(ctx, fields);
      }

      try {
        const event = await updateEvent(db, eventId, body, ctx.get("user").id);

        return event === null ? eventNotFound(ctx) : apiSuccess(ctx, { event });
      } catch (error) {
        if (brokenRule(error) === "unique") {
          return apiError(ctx, "event_exists", 409);
        }

        serverLogger.error(error, "Failed to update event");
        return apiError(ctx, "event_update_failed", 500);
      }
    },
  )
  .get("/:eventId/title", requirePermission("eventCheckin:read"), eventParam, loadEvent, (ctx) => {
    const { id, title, slug, defaultLocale } = ctx.get("event");

    return apiSuccess(ctx, { event: { id, title, slug, defaultLocale } });
  })
  .get(
    "/:eventId/activity",
    requirePermission("eventActivity:read"),
    eventParam,
    loadEvent,
    async (ctx) => {
      const { id, title, slug, defaultLocale, timezone } = ctx.get("event");
      const activity = await listAudit(drizzle(ctx.env.DB), id, LIMITS.list.activity);

      return apiSuccess(ctx, { event: { id, title, slug, defaultLocale, timezone }, activity });
    },
  )
  .get("/:eventId/overview", requirePermission("event:read"), eventParam, async (ctx) => {
    const { eventId } = ctx.req.valid("param");
    const db = drizzle(ctx.env.DB);
    const role = ctx.get("user").role;

    const [event, emails] = await Promise.all([
      findEvent(db, eventId),
      countUnsentEmails(db, eventId),
    ]);

    if (event === null) {
      return eventNotFound(ctx);
    }

    return apiSuccess(ctx, { role, event: eventForRole(event, role), emails });
  });
