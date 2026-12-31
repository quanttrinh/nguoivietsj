import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";

import { requirePermission } from "~/features/auth/server/middleware";
import { eventExists } from "~/features/events/server/events/store";
import {
  createTicketType,
  findTicketType,
  updateTicketType,
} from "~/features/events/server/events/ticket-types";
import {
  ticketKeySchema,
  ticketTypeSchema,
  ticketTypeUpdateSchema,
} from "~/features/events/server/schemas/tickets";
import { validateTicketTypes } from "~/features/events/server/validation";
import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";
import { serverLogger } from "~/platform/server/logger";

import { eventParam, eventNotFound, invalidPayload } from "./shared";

const eventAndTicketKeyParamSchema = type({
  eventId: "string.uuid.v7",
  key: ticketKeySchema,
});

export const adminTickets = new Hono<HonoEnv>()
  .post(
    "/:eventId/ticket-types",
    requirePermission("eventTicket:write"),
    eventParam,
    sValidator("json", ticketTypeSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const ticketType = ctx.req.valid("json");
      const fields = validateTicketTypes([ticketType]);

      if (fields.length > 0) {
        return invalidPayload(ctx, fields);
      }

      const db = drizzle(ctx.env.DB);

      const existing = await findTicketType(db, eventId, ticketType.key);

      if (existing !== null) {
        return apiError(ctx, "event_ticket_type_exists", 409);
      }

      // A key hit proves the event exists; only a miss needs the event check.
      if (!(await eventExists(db, eventId))) {
        return eventNotFound(ctx);
      }

      try {
        return apiSuccess(
          ctx,
          { ticketType: await createTicketType(db, eventId, ticketType, ctx.get("user").id) },
          { status: 201 },
        );
      } catch (error) {
        serverLogger.error(error, "Failed to create ticket type");
        return apiError(ctx, "event_ticket_type_create_failed", 500);
      }
    },
  )
  .patch(
    "/:eventId/ticket-types/:key",
    requirePermission("eventTicket:write"),
    sValidator("param", eventAndTicketKeyParamSchema, defaultValidationHandler),
    sValidator("json", ticketTypeUpdateSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId, key } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);

      const current = await findTicketType(db, eventId, key);

      if (current === null) {
        // Only distinguish the two 404s on the miss path; a hit proves the event exists.
        if (!(await eventExists(db, eventId))) {
          return eventNotFound(ctx);
        }

        return apiError(ctx, "event_ticket_type_not_found", 404);
      }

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
        serverLogger.error(error, "Failed to update ticket type");
        return apiError(ctx, "event_ticket_type_update_failed", 500);
      }
    },
  );
