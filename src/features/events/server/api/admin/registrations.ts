import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";

import { requirePermission } from "~/features/auth/server/middleware";
import { PAYMENT_FILTERS } from "~/features/events/domain/constants";
import { LIMITS } from "~/features/events/domain/limits";
import {
  checkIn,
  countCheckIns,
  recentCheckIns,
  undoCheckIn,
} from "~/features/events/server/check-ins/store";
import { brokenRule } from "~/features/events/server/db/errors";
import { sendEventEmails } from "~/features/events/server/emails/messages";
import { findEmails } from "~/features/events/server/emails/outbox";
import { eventExists, findEvent } from "~/features/events/server/events/store";
import {
  confirmPayment,
  findPayments,
  removePayments,
  refundPayments,
} from "~/features/events/server/payments/store";
import { listAttendees } from "~/features/events/server/registrations/attendees";
import {
  cancelRegistration,
  extendPayment,
  restoreRegistration,
} from "~/features/events/server/registrations/manage";
import {
  registerByStaff,
  RegistrationFailureError,
  FAILURE_BY_RULE,
} from "~/features/events/server/registrations/register";
import {
  findRegistration,
  searchRegistrations,
  type RegistrationPage,
} from "~/features/events/server/registrations/store";
import {
  isPaid,
  canCheckIn,
  loadRegistrationView,
  toCheckin,
} from "~/features/events/server/registrations/view";
import { paymentExtensionSchema, paymentSchema } from "~/features/events/server/schemas/payment";
import {
  attendeeListSchema,
  manualRegistrationSchema,
} from "~/features/events/server/schemas/registration";
import { createCheckinQrSvg } from "~/features/events/server/services/checkin-qr";
import { keysetQueryFields, registrationCursor } from "~/features/events/server/services/keyset";
import { registrationCreatedResponse } from "~/features/events/server/services/registration-response";
import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";
import { isEmailConfigured } from "~/platform/server/email";
import { clientKey, rateLimit } from "~/platform/server/middleware/rate-limit";

import { registrationFailureResponse } from "../registration-errors";
import {
  eventParam,
  registrationParam,
  loadEvent,
  eventNotFound,
  registrationNotFound,
  invalidPayload,
  eventForRole,
} from "./shared";

const supportQuerySchema = type({
  "q?": "string",
  "payment?": type.enumerated(...PAYMENT_FILTERS),
  "checkin?": type.enumerated("checked_in", "not_checked_in"),
  ...keysetQueryFields,
});

const checkInQuerySchema = type({ "q?": "string" });

/** What volunteers at the door may see about someone. */
function toArrival({ row, summary }: RegistrationPage["rows"][number]) {
  return {
    id: summary.id,
    fullName: summary.fullName,
    tickets: summary.tickets.map(({ key, label, quantity }) => ({ key, label, quantity })),
    amountOwed: Math.max(0, summary.amountDue - summary.amountPaid),
    cancelled: summary.state === "cancelled",
    checkedInAt: row.checkedInAt?.toISOString() ?? null,
  };
}

/** Shared IP budget: toggling payment mints status tokens and queues email. */
const paymentToggleRateLimit = rateLimit({
  limiter: (env) => env.ADMIN_PAYMENT_RATE_LIMITER,
  scope: "admin:payment",
  label: "admin payment toggle",
  key: (request) => clientKey("admin:payment", request),
  onUnavailable: "deny",
});

export const adminRegistrations = new Hono<HonoEnv>()
  .get(
    "/:eventId/support",
    requirePermission("eventSupport:read"),
    eventParam,
    sValidator("query", supportQuerySchema, defaultValidationHandler),
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);
      const event = ctx.get("event");

      const queryParams = ctx.req.valid("query");
      const query = (queryParams.q ?? "").trim().slice(0, LIMITS.search.query);
      const payment = queryParams.payment;
      const checkin = queryParams.checkin;

      if (queryParams.before !== undefined && queryParams.after !== undefined) {
        return invalidPayload(ctx, ["before", "after"]);
      }

      const before = registrationCursor.decode(queryParams.before);
      const after = registrationCursor.decode(queryParams.after);

      if (queryParams.before !== undefined && before === null) {
        return invalidPayload(ctx, ["before"]);
      }
      if (queryParams.after !== undefined && after === null) {
        return invalidPayload(ctx, ["after"]);
      }

      const page = await searchRegistrations(db, eventId, {
        query,
        payment,
        checkin,
        limit: LIMITS.list.supportPage,
        before: before ?? undefined,
        after: after ?? undefined,
      });
      const payments = await findPayments(
        db,
        page.rows.map(({ row }) => row.id),
      );
      const { nextCursor, prevCursor } = page;

      return apiSuccess(
        ctx,
        {
          event: eventForRole(event, ctx.get("user").role),
          registrations: page.rows.map(({ summary }) => summary),
          payments,
          checkins: page.rows.map(({ row }) => toCheckin(row)).filter((item) => item !== null),
          filters: { query, payment: payment ?? null, checkin: checkin ?? null },
        },
        {
          meta: {
            keyset: {
              pageSize: LIMITS.list.supportPage,
              hasNext: nextCursor !== null,
              hasPrev: prevCursor !== null,
              nextCursor: nextCursor === null ? null : registrationCursor.encode(nextCursor),
              prevCursor: prevCursor === null ? null : registrationCursor.encode(prevCursor),
            },
          },
        },
      );
    },
  )
  .get(
    "/:eventId/check-ins",
    requirePermission("eventCheckin:read"),
    eventParam,
    sValidator("query", checkInQuerySchema, defaultValidationHandler),
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const { q = "" } = ctx.req.valid("query");
      const query = q.trim().slice(0, LIMITS.search.query);
      const db = drizzle(ctx.env.DB);
      const event = ctx.get("event");

      const [counts, found] = await Promise.all([
        countCheckIns(db, eventId),
        query === ""
          ? recentCheckIns(db, eventId, LIMITS.list.checkIns)
          : searchRegistrations(db, eventId, { query, limit: LIMITS.list.checkIns }),
      ]);
      const rows = Array.isArray(found) ? found : found.rows;

      return apiSuccess(ctx, {
        event: {
          defaultLocale: event.defaultLocale,
          timezone: event.timezone,
          currency: event.limits.currency,
        },
        counts,
        arrivals: rows.map((row) => toArrival(row)),
      });
    },
  )
  .post(
    "/:eventId/registrations/:registrationId/checkin",
    requirePermission("eventCheckin:write"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);

      const actorId = ctx.get("user").id;
      const created = await checkIn(db, { eventId, registrationId, actorId }, new Date());
      const found = await findRegistration(db, eventId, registrationId);

      if (found === null) {
        return (await eventExists(db, eventId)) ? registrationNotFound(ctx) : eventNotFound(ctx);
      }

      const { registration, row } = found;
      const checkin = toCheckin(row);

      if (registration.state === "cancelled") {
        return apiError(ctx, "event_registration_cancelled", 409);
      }

      if (checkin === null) {
        return isPaid(row)
          ? apiError(ctx, "event_checkin_failed", 409)
          : apiError(ctx, "event_payment_required", 402);
      }

      return apiSuccess(
        ctx,
        {
          registration: {
            id: registration.id,
            fullName: registration.fullName,
            tickets: registration.tickets.map(({ key, label, quantity }) => ({
              key,
              label,
              quantity,
            })),
          },
          checkin: { checkedInAt: checkin.checkedInAt },
          alreadyCheckedIn: !created,
        },
        { status: created ? 201 : 200 },
      );
    },
  )
  .delete(
    "/:eventId/registrations/:registrationId/checkin",
    requirePermission("eventCheckin:write"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const actorId = ctx.get("user").id;
      const removed = await undoCheckIn(drizzle(ctx.env.DB), { eventId, registrationId, actorId });

      return removed
        ? apiSuccess(ctx, { removed: true })
        : apiError(ctx, "event_checkin_not_found", 404);
    },
  )
  .post(
    "/:eventId/registrations/:registrationId/payment",
    requirePermission("eventPayment:write"),
    paymentToggleRateLimit,
    registrationParam,
    sValidator("json", paymentSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const [event, found] = await Promise.all([
        eventExists(db, eventId),
        findRegistration(db, eventId, registrationId),
      ]);

      if (!event) {
        return eventNotFound(ctx);
      }
      if (found === null) {
        return registrationNotFound(ctx);
      }

      const result = await confirmPayment(db, {
        eventId,
        registrationId,
        method: body.method,
        note: body.note ?? null,
        actorId: ctx.get("user").id,
      });

      if (result === null) {
        return apiError(ctx, "event_payment_update_failed", 409);
      }

      const { created, payment } = result;
      const emailQueued = created && found.row.email !== null && isEmailConfigured(ctx.env);

      if (emailQueued) {
        ctx.executionCtx.waitUntil(
          sendEventEmails(ctx.env, db, new URL(ctx.req.url).origin, { registrationId }),
        );
      }

      return apiSuccess(ctx, { payment, emailQueued, created });
    },
  )
  .delete(
    "/:eventId/registrations/:registrationId/payment",
    requirePermission("eventPayment:write"),
    paymentToggleRateLimit,
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");

      const actorId = ctx.get("user").id;
      const removed = await removePayments(drizzle(ctx.env.DB), {
        eventId,
        registrationId,
        actorId,
      });

      return removed
        ? apiSuccess(ctx, { removed: true })
        : apiError(ctx, "event_payment_not_found", 404);
    },
  )
  .post(
    "/:eventId/registrations/:registrationId/cancel",
    requirePermission("eventPayment:write"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);
      const actorId = ctx.get("user").id;

      if (!(await cancelRegistration(db, { eventId, registrationId, actorId }, new Date()))) {
        return apiError(ctx, "event_registration_change_refused", 409);
      }

      ctx.executionCtx.waitUntil(
        sendEventEmails(ctx.env, db, new URL(ctx.req.url).origin, { registrationId }),
      );

      return apiSuccess(ctx, { cancelled: true });
    },
  )
  .post(
    "/:eventId/registrations/:registrationId/restore",
    requirePermission("eventPayment:write"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);
      const [event, found] = await Promise.all([
        findEvent(db, eventId),
        findRegistration(db, eventId, registrationId),
      ]);

      if (event === null || found === null) {
        return event === null ? eventNotFound(ctx) : registrationNotFound(ctx);
      }

      try {
        const actorId = ctx.get("user").id;
        const restored = await restoreRegistration(
          db,
          { actorId, event, row: found.row },
          new Date(),
        );

        return restored
          ? apiSuccess(ctx, { restored: true })
          : apiError(ctx, "event_registration_change_refused", 409);
      } catch (error) {
        const rule = brokenRule(error);

        if (rule === null || rule === "foreign_key") {
          throw error;
        }

        return registrationFailureResponse(
          ctx,
          new RegistrationFailureError(FAILURE_BY_RULE[rule]),
        );
      }
    },
  )
  .post(
    "/:eventId/registrations/:registrationId/refund",
    requirePermission("eventPayment:write"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const input = { eventId, registrationId, actorId: ctx.get("user").id };

      return (await refundPayments(drizzle(ctx.env.DB), input))
        ? apiSuccess(ctx, { refunded: true })
        : apiError(ctx, "event_registration_change_refused", 409);
    },
  )
  .post(
    "/:eventId/registrations/:registrationId/extend",
    requirePermission("eventPayment:write"),
    registrationParam,
    sValidator("json", paymentExtensionSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const { days } = ctx.req.valid("json");
      const input = { eventId, registrationId, days, actorId: ctx.get("user").id };

      return (await extendPayment(drizzle(ctx.env.DB), input, new Date()))
        ? apiSuccess(ctx, { extended: true })
        : apiError(ctx, "event_registration_change_refused", 409);
    },
  )
  .post(
    "/:eventId/registrations/manual",
    requirePermission("eventRegistration:manual"),
    eventParam,
    sValidator("json", manualRegistrationSchema, defaultValidationHandler),
    loadEvent,
    async (ctx) => {
      const body = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const event = ctx.get("event");

      let registration;

      try {
        registration = await registerByStaff(db, event, body);
      } catch (error) {
        if (error instanceof RegistrationFailureError) {
          return registrationFailureResponse(ctx, error);
        }

        throw error;
      }

      return registrationCreatedResponse(ctx, {
        hasEmail: body.email != null,
        locale: registration.locale,
        registration,
      });
    },
  )
  // A POST because each use is recorded.
  .post(
    "/:eventId/attendees",
    requirePermission("eventRegistration:export"),
    eventParam,
    sValidator("json", attendeeListSchema, defaultValidationHandler),
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const { format } = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const event = ctx.get("event");

      const list = await listAttendees(db, { actorId: ctx.get("user").id, eventId, format });

      return apiSuccess(ctx, { event, ...list });
    },
  )
  .get(
    "/:eventId/registrations/:registrationId",
    requirePermission("eventRegistration:read"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);
      const view = await loadRegistrationView(db, eventId, registrationId);

      if (typeof view === "string") {
        return view === "event_not_found" ? eventNotFound(ctx) : registrationNotFound(ctx);
      }

      return apiSuccess(ctx, { ...view, emails: await findEmails(db, registrationId) });
    },
  )
  .get(
    "/:eventId/registrations/:registrationId/qr",
    requirePermission("eventQr:read"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const view = await loadRegistrationView(drizzle(ctx.env.DB), eventId, registrationId);

      if (typeof view === "string") {
        return view === "event_not_found" ? eventNotFound(ctx) : registrationNotFound(ctx);
      }

      const { event, registration } = view;
      const qrAvailable = canCheckIn(view);

      return apiSuccess(ctx, {
        event: {
          id: event.id,
          title: event.title,
          slug: event.slug,
          defaultLocale: event.defaultLocale,
        },
        registration: { id: registration.id, fullName: registration.fullName },
        qrAvailable,
        qrSvg: qrAvailable ? createCheckinQrSvg(registrationId) : null,
      });
    },
  );
