import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { Hono } from "hono";

import { requireAuth, requirePermission } from "~/features/auth/server/middleware";
import { LIMITS } from "~/features/events/domain/limits";
import { listAudit } from "~/features/events/server/db/audit";
import { brokenRule } from "~/features/events/server/db/errors";
import { countUnsentEmails } from "~/features/events/server/emails/outbox";
import { createEvent, listEvents, updateEvent } from "~/features/events/server/events/store";
import { notifyStaffChanges } from "~/features/events/server/live/notify";
import { eventCreateSchema, eventUpdateSchema } from "~/features/events/server/schemas/event";
import { validateEvent, validateTicketTypes } from "~/features/events/server/validation";
import type { ApiPaginatedMeta } from "~/platform/contracts/response";
import { onInvalid } from "~/platform/server/api/on-invalid";
import { apiError, apiSuccess } from "~/platform/server/api/responses";
import { getDb } from "~/platform/server/db/context";

import { adminForms } from "./forms";
import { adminMessages } from "./messages";
import { adminRegistrations } from "./registrations";
import {
  eventParam,
  loadEvent,
  eventNotFound,
  invalidPayload,
  integerStringSchema,
  visibleEvent,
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
    requirePermission("viewEvents"),
    sValidator("query", eventsQuerySchema, onInvalid),
    async (ctx) => {
      const page = ctx.req.valid("query").page ?? 1;
      const pageSize = LIMITS.list.events;
      const result = await listEvents(getDb(ctx), {
        limit: pageSize,
        offset: (page - 1) * pageSize,
        publishedOnly: !ctx.get("ability").can("viewUnpublished"),
      });

      return apiSuccess(
        ctx,
        { events: result.events },
        {
          meta: {
            pagination: {
              page,
              pageSize,
              total: result.total,
              totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
            },
          } satisfies ApiPaginatedMeta,
        },
      );
    },
  )
  .post(
    "/",
    requirePermission("events"),
    sValidator("json", eventCreateSchema, onInvalid),
    async (ctx) => {
      const input = ctx.req.valid("json");
      const missingTickets =
        input.externalRegistration === null && input.ticketTypes.length === 0
          ? ["ticketTypes"]
          : [];
      const fields = [
        ...validateEvent(input, input),
        ...validateTicketTypes(input.ticketTypes),
        ...missingTickets,
      ];

      if (fields.length > 0) {
        return invalidPayload(ctx, fields);
      }

      try {
        const event = await createEvent(getDb(ctx), input, ctx.get("user").id);

        return apiSuccess(ctx, { event }, { status: 201 });
      } catch (error) {
        if (brokenRule(error) === "unique") {
          return apiError(ctx, "event_exists", 409);
        }

        console.error("Failed to create event", error);
        return apiError(ctx, "event_create_failed", 500);
      }
    },
  )
  .get("/:eventId", requirePermission("viewEvents"), eventParam, loadEvent, (ctx) =>
    apiSuccess(ctx, { event: visibleEvent(ctx.get("event"), ctx.get("ability")) }),
  )
  .patch(
    "/:eventId",
    requirePermission("events"),
    eventParam,
    sValidator("json", eventUpdateSchema, onInvalid),
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = getDb(ctx);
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

        console.error("Failed to update event", error);
        return apiError(ctx, "event_update_failed", 500);
      }
    },
  )
  .get("/:eventId/title", requirePermission("viewEvents"), eventParam, loadEvent, (ctx) => {
    const { id, title, slug, defaultLocale } = ctx.get("event");

    return apiSuccess(ctx, { event: { id, title, slug, defaultLocale } });
  })
  .get(
    "/:eventId/activity",
    requirePermission("registrations"),
    eventParam,
    loadEvent,
    async (ctx) => {
      const { id, title, slug, defaultLocale, timezone } = ctx.get("event");
      const activity = await listAudit(getDb(ctx), id, LIMITS.list.activity);

      return apiSuccess(ctx, { event: { id, title, slug, defaultLocale, timezone }, activity });
    },
  )
  .get(
    "/:eventId/overview",
    requirePermission("viewEvents"),
    eventParam,
    loadEvent,
    async (ctx) => {
      const event = ctx.get("event");
      const emails = await countUnsentEmails(getDb(ctx), event.id);

      return apiSuccess(ctx, { event: visibleEvent(event, ctx.get("ability")), emails });
    },
  );
