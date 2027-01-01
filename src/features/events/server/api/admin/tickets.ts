import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { eq } from "drizzle-orm";
import { Hono } from "hono";

import { requirePermission } from "~/features/auth/server/middleware";
import { events } from "~/features/events/server/db/events";
import {
  createTicketType,
  ticketTypeQuery,
  toTicketType,
  updateTicketType,
} from "~/features/events/server/events/ticket-types";
import {
  ticketKeySchema,
  ticketTypeSchema,
  ticketTypeUpdateSchema,
} from "~/features/events/server/schemas/tickets";
import { validateTicketTypes } from "~/features/events/server/validation";
import { onInvalid } from "~/platform/server/api/on-invalid";
import { apiError, apiSuccess } from "~/platform/server/api/responses";
import { getDb } from "~/platform/server/db/context";

import { eventParam, eventNotFound, invalidPayload } from "./shared";

const eventAndTicketKeyParamSchema = type({
  eventId: "string.uuid.v7",
  key: ticketKeySchema,
});

export const adminTickets = new Hono<HonoEnv>()
  .post(
    "/:eventId/ticket-types",
    requirePermission("events"),
    eventParam,
    sValidator("json", ticketTypeSchema, onInvalid),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const ticketType = ctx.req.valid("json");
      const fields = validateTicketTypes([ticketType]);

      if (fields.length > 0) {
        return invalidPayload(ctx, fields);
      }

      const db = getDb(ctx);
      const [[existing], eventRows] = await db.batch([
        ticketTypeQuery(db, eventId, ticketType.key),
        db.select({ id: events.id }).from(events).where(eq(events.id, eventId)),
      ]);

      if (existing !== undefined) {
        return apiError(ctx, "event_ticket_type_exists", 409);
      }

      if (eventRows.length === 0) {
        return eventNotFound(ctx);
      }

      try {
        return apiSuccess(
          ctx,
          { ticketType: await createTicketType(db, eventId, ticketType, ctx.get("user").id) },
          { status: 201 },
        );
      } catch (error) {
        console.error("Failed to create ticket type", error);
        return apiError(ctx, "event_ticket_type_create_failed", 500);
      }
    },
  )
  .patch(
    "/:eventId/ticket-types/:key",
    requirePermission("events"),
    sValidator("param", eventAndTicketKeyParamSchema, onInvalid),
    sValidator("json", ticketTypeUpdateSchema, onInvalid),
    async (ctx) => {
      const { eventId, key } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = getDb(ctx);
      const [[row], eventRows] = await db.batch([
        ticketTypeQuery(db, eventId, key),
        db.select({ id: events.id }).from(events).where(eq(events.id, eventId)),
      ]);

      if (row === undefined) {
        return eventRows.length === 0
          ? eventNotFound(ctx)
          : apiError(ctx, "event_ticket_type_not_found", 404);
      }

      const current = toTicketType(row);
      const input = { ...current, ...body };

      if (input.capacity !== null && current.ticketsSold > input.capacity) {
        return invalidPayload(ctx, ["capacity"]);
      }

      const fields = validateTicketTypes([input]);

      if (fields.length > 0) {
        return invalidPayload(ctx, fields);
      }

      try {
        return apiSuccess(ctx, {
          ticketType: await updateTicketType(db, { eventId, key }, body, ctx.get("user").id),
        });
      } catch (error) {
        console.error("Failed to update ticket type", error);
        return apiError(ctx, "event_ticket_type_update_failed", 500);
      }
    },
  );
