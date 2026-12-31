import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { drizzle } from "drizzle-orm/d1";
import { type Context } from "hono";
import { defineMiddleware } from "hono/handler";

import { can } from "~/features/auth/permissions";
import type { EventDetail, StaffEvent } from "~/features/events/domain/types";
import { findEvent } from "~/features/events/server/events/store";
import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";

/** Checks the IDs in the address. */
export const eventParamSchema = type({ eventId: "string.uuid.v7" });
export const eventParam = sValidator("param", eventParamSchema, defaultValidationHandler);
export const registrationParam = sValidator(
  "param",
  type({ eventId: "string.uuid.v7", registrationId: "string.uuid.v7" }),
  defaultValidationHandler,
);

/** Gives the route its event, or answers that there isn't one. Goes after the checks. */
export const loadEvent = defineMiddleware<
  HonoEnv & { Variables: { event: StaffEvent<EventDetail> } }
>(async (ctx, next) => {
  const event = await findEvent(drizzle(ctx.env.DB), ctx.req.param("eventId") ?? "");

  if (event === null) {
    return eventNotFound(ctx);
  }

  ctx.set("event", event);

  return next();
});

export function eventNotFound(ctx: Context) {
  return apiError(ctx, "event_not_found", 404);
}

export function registrationNotFound(ctx: Context) {
  return apiError(ctx, "event_registration_not_found", 404);
}

export function invalidPayload(ctx: Context, fields: string[]) {
  return apiError(ctx, "event_invalid_payload", 400, { fields });
}

export const integerStringSchema = type("string.integer.parse");

/** Ticket pricing and capacity require an explicit ticket-read grant. */
export function eventForRole(
  event: StaffEvent<EventDetail>,
  role: string | null | undefined,
): StaffEvent<EventDetail> {
  return can(role, "eventTicket:read") ? event : { ...event, ticketTypes: [] };
}
