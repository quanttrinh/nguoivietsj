import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { eq, sql } from "drizzle-orm";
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
import { events } from "~/features/events/server/db/events";
import { registrations } from "~/features/events/server/db/registrations";
import { sendRegistrationMessage } from "~/features/events/server/emails/announcements";
import { sendEventEmails } from "~/features/events/server/emails/messages";
import {
  activeRegistrations,
  eventExists,
  eventQueries,
  toEventDetail,
} from "~/features/events/server/events/store";
import { notifyChange } from "~/features/events/server/live/notify";
import {
  completedPaymentsQuery,
  confirmPayment,
  latestPayments,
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
  findRegistrations,
  inEvent,
  searchRegistrations,
  ticketsForQuery,
  toSummary,
  type RegistrationPage,
} from "~/features/events/server/registrations/store";
import {
  isPaid,
  canCheckIn,
  loadRegistrationDetail,
  loadRegistrationView,
  toCheckin,
} from "~/features/events/server/registrations/view";
import { directMessageSchema } from "~/features/events/server/schemas/message";
import { paymentExtensionSchema, paymentSchema } from "~/features/events/server/schemas/payment";
import {
  attendeeListSchema,
  manualRegistrationSchema,
} from "~/features/events/server/schemas/registration";
import { createCheckinQrSvg } from "~/features/events/server/services/checkin-qr";
import { keysetQueryFields, registrationCursor } from "~/features/events/server/services/keyset";
import { registrationCreatedResponse } from "~/features/events/server/services/registration-response";
import type { ApiKeysetMeta } from "~/platform/contracts/response";
import { onInvalid } from "~/platform/server/api/on-invalid";
import { apiError, apiSuccess } from "~/platform/server/api/responses";
import { getDb } from "~/platform/server/db/context";
import { isEmailConfigured } from "~/platform/server/email";
import { rateLimit } from "~/platform/server/middleware/rate-limit";

import { registrationFailureResponse } from "../registration-errors";
import {
  eventParam,
  registrationParam,
  loadEvent,
  eventNotFound,
  registrationNotFound,
  invalidPayload,
  staffIdempotency,
  visibleEvent,
} from "./shared";

const supportQuerySchema = type({
  "q?": "string",
  "payment?": type.enumerated(...PAYMENT_FILTERS),
  "checkin?": type.enumerated("checked_in", "not_checked_in"),
  ...keysetQueryFields,
});

const checkInQuerySchema = type({ "q?": "string" });

const registrationEmailRateLimit = rateLimit({
  limiter: (env) => env.ADMIN_PAYMENT_RATE_LIMITER,
  scope: "admin:registration-email",
  failClosed: true,
});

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
  failClosed: true,
});

export const adminRegistrations = new Hono<HonoEnv>()
  .get(
    "/:eventId/support",
    requirePermission("registrations"),
    eventParam,
    sValidator("query", supportQuerySchema, onInvalid),
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = getDb(ctx);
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

      const page = await findRegistrations(db, eventId, {
        query,
        payment,
        checkin,
        limit: LIMITS.list.supportPage,
        before: before ?? undefined,
        after: after ?? undefined,
      });
      const ids = page.rows.map((row) => row.id);
      const [ticketRows, paymentRows] =
        ids.length === 0
          ? [[], []]
          : await db.batch([ticketsForQuery(db, ids), completedPaymentsQuery(db, ids)]);
      const ticketsById = Map.groupBy(ticketRows, (ticket) => ticket.registrationId);
      const currencyById = new Map(page.rows.map((row) => [row.id, row.currency]));
      const payments = latestPayments(paymentRows, (id) => currencyById.get(id) ?? "CAD");
      const { nextCursor, prevCursor } = page;

      return apiSuccess(
        ctx,
        {
          event: visibleEvent(event, ctx.get("ability")),
          registrations: page.rows.map((row) => toSummary(row, ticketsById.get(row.id) ?? [])),
          payments,
          checkins: page.rows.map((row) => toCheckin(row)).filter((item) => item !== null),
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
          } satisfies ApiKeysetMeta,
        },
      );
    },
  )
  .get(
    "/:eventId/check-ins",
    requirePermission("checkIn"),
    eventParam,
    sValidator("query", checkInQuerySchema, onInvalid),
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const { q = "" } = ctx.req.valid("query");
      const query = q.trim().slice(0, LIMITS.search.query);
      const db = getDb(ctx);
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
    requirePermission("checkIn"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const db = getDb(ctx);

      const actorId = ctx.get("user").id;
      const { created, found } = await checkIn(
        db,
        { eventId, registrationId, actorId },
        new Date(),
      );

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
    requirePermission("checkIn"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const actorId = ctx.get("user").id;
      const removed = await undoCheckIn(getDb(ctx), { eventId, registrationId, actorId });

      return removed
        ? apiSuccess(ctx, { removed: true })
        : apiError(ctx, "event_checkin_not_found", 404);
    },
  )
  .post(
    "/:eventId/registrations/:registrationId/payment",
    requirePermission("payments"),
    paymentToggleRateLimit,
    registrationParam,
    sValidator("json", paymentSchema, onInvalid),
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = getDb(ctx);
      const [eventRows, [regRow]] = await db.batch([
        db.select({ id: events.id }).from(events).where(eq(events.id, eventId)),
        db
          .select({ id: registrations.id, email: registrations.email })
          .from(registrations)
          .where(inEvent(eventId, registrationId)),
      ]);

      if (eventRows.length === 0) {
        return eventNotFound(ctx);
      }
      if (regRow === undefined) {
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
      const emailQueued = created && regRow.email !== null && isEmailConfigured(ctx.env);

      if (emailQueued) {
        ctx.executionCtx.waitUntil(
          sendEventEmails(ctx.env, db, new URL(ctx.req.url).origin, { registrationId }).then(
            async () => notifyChange(ctx.env, eventId, registrationId),
          ),
        );
      }

      return apiSuccess(ctx, { payment, emailQueued, created });
    },
  )
  .delete(
    "/:eventId/registrations/:registrationId/payment",
    requirePermission("payments"),
    paymentToggleRateLimit,
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");

      const actorId = ctx.get("user").id;
      const removed = await removePayments(getDb(ctx), {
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
    requirePermission("refunds"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const db = getDb(ctx);
      const actorId = ctx.get("user").id;

      if (!(await cancelRegistration(db, { eventId, registrationId, actorId }, new Date()))) {
        return apiError(ctx, "event_registration_change_refused", 409);
      }

      ctx.executionCtx.waitUntil(
        sendEventEmails(ctx.env, db, new URL(ctx.req.url).origin, { registrationId }).then(
          async () => notifyChange(ctx.env, eventId, registrationId),
        ),
      );

      return apiSuccess(ctx, { cancelled: true });
    },
  )
  .post(
    "/:eventId/registrations/:registrationId/restore",
    requirePermission("refunds"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const db = getDb(ctx);
      const [[eventRow], slugs, types, counts, [row]] = await db.batch([
        ...eventQueries(db, eventId),
        db
          .select({ total: sql<number>`count(*)` })
          .from(registrations)
          .where(activeRegistrations(eventId)),
        db.select().from(registrations).where(inEvent(eventId, registrationId)),
      ]);

      if (eventRow === undefined || row === undefined) {
        return eventRow === undefined ? eventNotFound(ctx) : registrationNotFound(ctx);
      }

      const event = {
        ...toEventDetail(eventRow, slugs, types),
        registrationCount: counts[0]?.total ?? 0,
      };

      try {
        const actorId = ctx.get("user").id;
        const restored = await restoreRegistration(db, { actorId, event, row }, new Date());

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
    requirePermission("refunds"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const input = { eventId, registrationId, actorId: ctx.get("user").id };

      return (await refundPayments(getDb(ctx), input))
        ? apiSuccess(ctx, { refunded: true })
        : apiError(ctx, "event_registration_change_refused", 409);
    },
  )
  .post(
    "/:eventId/registrations/:registrationId/extend",
    requirePermission("payments"),
    staffIdempotency,
    registrationParam,
    sValidator("json", paymentExtensionSchema, onInvalid),
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const { days } = ctx.req.valid("json");
      const input = { eventId, registrationId, days, actorId: ctx.get("user").id };

      return (await extendPayment(getDb(ctx), input, new Date()))
        ? apiSuccess(ctx, { extended: true })
        : apiError(ctx, "event_registration_change_refused", 409);
    },
  )
  .post(
    "/:eventId/registrations/:registrationId/email",
    requirePermission("messages"),
    registrationEmailRateLimit,
    staffIdempotency,
    registrationParam,
    sValidator("json", directMessageSchema, onInvalid),
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const { body, subject } = ctx.req.valid("json");
      const db = getDb(ctx);
      const outcome = await sendRegistrationMessage(
        db,
        { actorId: ctx.get("user").id, body, eventId, registrationId, subject },
        new Date(),
      );

      if (outcome === "event_not_found") {
        return eventNotFound(ctx);
      }

      if (outcome === "not_found") {
        return registrationNotFound(ctx);
      }

      if (outcome === "no_email") {
        return apiError(ctx, "event_registration_no_email", 409);
      }

      ctx.executionCtx.waitUntil(
        sendEventEmails(ctx.env, db, new URL(ctx.req.url).origin, { registrationId }).then(
          async () => notifyChange(ctx.env, eventId, registrationId),
        ),
      );

      return apiSuccess(ctx, { queued: true }, { status: 201 });
    },
  )
  .post(
    "/:eventId/registrations/manual",
    requirePermission("registrations"),
    staffIdempotency,
    eventParam,
    sValidator("json", manualRegistrationSchema, onInvalid),
    loadEvent,
    async (ctx) => {
      const body = ctx.req.valid("json");
      const db = getDb(ctx);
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
        registration,
      });
    },
  )
  // A POST because each use is recorded.
  .post(
    "/:eventId/attendees",
    requirePermission("attendeeExport"),
    eventParam,
    sValidator("json", attendeeListSchema, onInvalid),
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const { format } = ctx.req.valid("json");
      const db = getDb(ctx);
      const event = ctx.get("event");

      const list = await listAttendees(db, { actorId: ctx.get("user").id, eventId, format });

      return apiSuccess(ctx, { event, ...list });
    },
  )
  .get(
    "/:eventId/registrations/:registrationId",
    requirePermission("registrations"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const view = await loadRegistrationDetail(getDb(ctx), eventId, registrationId);

      if (typeof view === "string") {
        return view === "event_not_found" ? eventNotFound(ctx) : registrationNotFound(ctx);
      }

      return apiSuccess(ctx, {
        ...view,
        event: visibleEvent(view.event, ctx.get("ability")),
      });
    },
  )
  .get(
    "/:eventId/registrations/:registrationId/qr",
    requirePermission("registrations"),
    registrationParam,
    async (ctx) => {
      const { eventId, registrationId } = ctx.req.valid("param");
      const view = await loadRegistrationView(getDb(ctx), eventId, registrationId);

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
