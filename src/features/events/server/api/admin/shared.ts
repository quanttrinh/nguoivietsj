import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { type Context } from "hono";
import { defineMiddleware } from "hono/handler";

import type { StaffAbility } from "~/features/auth/server/ability";
import type { Staff } from "~/features/auth/server/session";
import { EVENT_STATUS } from "~/features/events/domain/constants";
import type { EventDetail, StaffEvent } from "~/features/events/domain/types";
import { findEvent } from "~/features/events/server/events/store";
import { onInvalid } from "~/platform/server/api/on-invalid";
import { apiError } from "~/platform/server/api/responses";
import { getDb } from "~/platform/server/db/context";
import { idempotency } from "~/platform/server/middleware/idempotency";

/** Deduplicate retried staff mutations per signed-in user. */
export const staffIdempotency = idempotency<HonoEnv & { Variables: { user: Staff } }>(
  (ctx) => ctx.get("user").id,
);

/** Checks the IDs in the address. */
export const eventParamSchema = type({ eventId: "string.uuid.v7" });
export const eventParam = sValidator("param", eventParamSchema, onInvalid);
export const registrationParam = sValidator(
  "param",
  type({ eventId: "string.uuid.v7", registrationId: "string.uuid.v7" }),
  onInvalid,
);

/** Gives the route its event, or answers that there isn't one they can see. Goes after the checks. */
export const loadEvent = defineMiddleware<
  HonoEnv & { Variables: { event: StaffEvent<EventDetail>; ability: StaffAbility } }
>(async (ctx, next) => {
  const event = await findEvent(getDb(ctx), ctx.req.param("eventId") ?? "");

  const visible =
    event?.status === EVENT_STATUS.published || ctx.get("ability").can("viewUnpublished");

  if (event === null || !visible) {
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

/** Only people who edit events see ticket prices and limits. */
export function visibleEvent(
  event: StaffEvent<EventDetail>,
  ability: StaffAbility,
): StaffEvent<EventDetail> {
  return ability.can("events") ? event : { ...event, ticketTypes: [] };
}
