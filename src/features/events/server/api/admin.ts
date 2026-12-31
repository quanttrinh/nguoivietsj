import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { drizzle } from "drizzle-orm/d1";
import { type Context, Hono } from "hono";

import { can } from "~/features/auth/permissions";
import { requireAuth, requirePermission } from "~/features/auth/server/middleware";
import { PAYMENT_FILTERS } from "~/features/events/domain/constants";
import { checkForm, type FormProblem, parseForm } from "~/features/events/domain/forms/check-form";
import { publicForm } from "~/features/events/domain/forms/public-form";
import { LIMITS } from "~/features/events/domain/limits";
import type { EventDetail, StaffEvent, TicketTypeInput } from "~/features/events/domain/types";
import {
  checkIn,
  countCheckIns,
  recentCheckIns,
  undoCheckIn,
} from "~/features/events/server/check-ins/store";
import { listAudit } from "~/features/events/server/db/audit";
import { brokenRule } from "~/features/events/server/db/errors";
import { sendEventEmails } from "~/features/events/server/emails/messages";
import { countUnsentEmails, findEmails } from "~/features/events/server/emails/outbox";
import {
  createEvent,
  eventExists,
  findEvent,
  listEvents,
  updateEvent,
} from "~/features/events/server/events/store";
import {
  createTicketType,
  findTicketType,
  updateTicketType,
} from "~/features/events/server/events/ticket-types";
import { createForm, findForm, listForms, updateDraft } from "~/features/events/server/forms/store";
import { notifyStaffChanges } from "~/features/events/server/live/notify";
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
import { eventCreateSchema, eventUpdateSchema } from "~/features/events/server/schemas/event";
import {
  formDraftUpdateSchema,
  formVersionCreateSchema,
} from "~/features/events/server/schemas/form";
import { paymentExtensionSchema, paymentSchema } from "~/features/events/server/schemas/payment";
import {
  attendeeListSchema,
  manualRegistrationSchema,
} from "~/features/events/server/schemas/registration";
import {
  ticketKeySchema,
  ticketTypeSchema,
  ticketTypeUpdateSchema,
} from "~/features/events/server/schemas/tickets";
import { createCheckinQrSvg } from "~/features/events/server/services/checkin-qr";
import { keysetQueryFields, registrationCursor } from "~/features/events/server/services/keyset";
import { registrationCreatedResponse } from "~/features/events/server/services/registration-response";
import {
  invalidFields,
  validateEventDates,
  validateEventDetails,
  validateEventFormatting,
  validateEventLocale,
  validateEventNotes,
  validateTicketTypes,
} from "~/features/events/server/validation";
import { isLocale } from "~/platform/i18n";
import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";
import { isEmailConfigured } from "~/platform/server/email";
import { serverLogger } from "~/platform/server/logger";
import { clientKey, rateLimit } from "~/platform/server/middleware/rate-limit";

import { adminMessages } from "./admin-messages";
import { registrationFailureResponse } from "./registration-errors";

const eventParamSchema = type({
  eventId: "string.uuid.v7",
});

const eventAndRegistrationParamSchema = type({
  eventId: "string.uuid.v7",
  registrationId: "string.uuid.v7",
});

const eventAndTicketKeyParamSchema = type({
  eventId: "string.uuid.v7",
  key: ticketKeySchema,
});

const integerStringSchema = type("string.integer.parse");

const pageSchema = type.pipe(
  integerStringSchema,
  type(`number.integer >= 1 & number.integer <= ${LIMITS.list.supportMaxPage}`),
);

const previewVersionSchema = type.pipe(integerStringSchema, type("number.integer >= 1"));

const eventsQuerySchema = type({
  "page?": pageSchema,
});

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

const previewQuerySchema = type({
  "version?": previewVersionSchema,
  "locale?": "string",
});

const formVersionParamSchema = eventParamSchema.merge({ version: previewVersionSchema });

/** Drafts may have problems, as long as the document can be read. */
function checkFormInput(event: EventDetail, input: unknown) {
  const parsed = parseForm(input);
  const active = event.ticketTypes.filter((ticket) => ticket.active).map((ticket) => ticket.key);

  return "problems" in parsed
    ? { unreadable: true, problems: parsed.problems }
    : { unreadable: false, problems: checkForm(parsed.form, active) };
}

const formWarnings = (problems: readonly FormProblem[]) =>
  problems.map((problem) => ({ code: "form_problem", ...problem }));

function invalidForm(ctx: Context, problems: readonly FormProblem[]) {
  return apiError(ctx, "event_invalid_form_schema", 400, {
    fields: invalidFields(problems.map((problem) => problem.path)),
    issues: formWarnings(problems),
  });
}

function eventNotFound(ctx: Context) {
  return apiError(ctx, "event_not_found", 404);
}

/** Ticket pricing and capacity require an explicit ticket-read grant. */
function eventForRole(
  event: StaffEvent<EventDetail>,
  role: string | null | undefined,
): StaffEvent<EventDetail> {
  return can(role, "eventTicket:read") ? event : { ...event, ticketTypes: [] };
}

/** Shared IP budget: toggling payment mints status tokens and queues email. */
const paymentToggleRateLimit = rateLimit({
  limiter: (env) => env.ADMIN_PAYMENT_RATE_LIMITER,
  scope: "admin:payment",
  label: "admin payment toggle",
  key: (request) => clientKey("admin:payment", request),
  onUnavailable: "deny",
});

function registrationNotFound(ctx: Context) {
  return apiError(ctx, "event_registration_not_found", 404);
}

function invalidPayload(ctx: Context, fields: string[]) {
  return apiError(ctx, "event_invalid_payload", 400, { fields });
}

function formNotFound(ctx: Context) {
  return apiError(ctx, "event_form_not_found", 404);
}

function invalidFormSchema(ctx: Context) {
  return apiError(ctx, "event_invalid_form_schema", 400);
}

function mergeTicketType(
  current: TicketTypeInput,
  body: Partial<TicketTypeInput>,
): TicketTypeInput {
  return {
    key: current.key,
    label: body.label ?? current.label,
    description: body.description === undefined ? current.description : body.description,
    priceMinor: body.priceMinor ?? current.priceMinor,
    minPerRegistration: body.minPerRegistration ?? current.minPerRegistration,
    maxPerRegistration:
      body.maxPerRegistration === undefined ? current.maxPerRegistration : body.maxPerRegistration,
    defaultQuantity: body.defaultQuantity ?? current.defaultQuantity,
    capacity: body.capacity === undefined ? current.capacity : body.capacity,
    active: body.active ?? current.active,
    sortOrder: body.sortOrder ?? current.sortOrder,
  };
}

export const adminEvents = new Hono<HonoEnv>()
  .use("*", requireAuth, notifyStaffChanges)
  .route("/", adminMessages)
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
      const detailFields = [
        ...validateEventFormatting({
          timezone: input.timezone,
          currency: input.limits.currency,
        }),
        ...validateEventDetails(input.location, input.payments),
        ...validateEventLocale({
          defaultLocale: input.defaultLocale,
          title: input.title,
          aliases: input.aliases,
          slug: input.slug,
        }),
        ...validateEventNotes(input.notes),
      ];

      if (detailFields.length > 0) {
        return invalidPayload(ctx, detailFields);
      }

      const ticketFields = validateTicketTypes(input.ticketTypes);

      if (ticketFields.length > 0) {
        return invalidPayload(ctx, ticketFields);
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
  .get(
    "/:eventId",
    requirePermission("event:read"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");

      const event = await findEvent(drizzle(ctx.env.DB), eventId);

      return event === null
        ? eventNotFound(ctx)
        : apiSuccess(ctx, { event: eventForRole(event, ctx.get("user").role) });
    },
  )
  .patch(
    "/:eventId",
    requirePermission("event:update"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    sValidator("json", eventUpdateSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const current = await findEvent(db, eventId);

      if (current === null) {
        return eventNotFound(ctx);
      }

      const startsAt = body.startsAt === undefined ? current.startsAt : body.startsAt;
      const endsAt = body.endsAt === undefined ? current.endsAt : body.endsAt;

      if (!validateEventDates(startsAt, endsAt)) {
        return invalidPayload(ctx, ["startsAt", "endsAt"]);
      }

      const detailFields = [
        ...validateEventFormatting({
          timezone: body.timezone ?? current.timezone,
          currency: body.limits?.currency ?? current.limits.currency,
        }),
        ...validateEventDetails(body.location, body.payments),
        ...validateEventLocale({
          defaultLocale: body.defaultLocale ?? current.defaultLocale,
          title: body.title ?? current.title,
          aliases: body.aliases ?? current.aliases,
          slug: current.slug,
        }),
        ...validateEventNotes(body.notes),
      ];

      if (detailFields.length > 0) {
        return invalidPayload(ctx, detailFields);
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
  .get(
    "/:eventId/title",
    requirePermission("eventCheckin:read"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const event = await findEvent(drizzle(ctx.env.DB), eventId);

      return event === null
        ? eventNotFound(ctx)
        : apiSuccess(ctx, {
            event: {
              id: event.id,
              title: event.title,
              slug: event.slug,
              defaultLocale: event.defaultLocale,
            },
          });
    },
  )
  .get(
    "/:eventId/activity",
    requirePermission("eventActivity:read"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);

      const event = await findEvent(db, eventId);

      if (event === null) {
        return eventNotFound(ctx);
      }

      const activity = await listAudit(db, eventId, LIMITS.list.activity);

      return apiSuccess(ctx, {
        event: {
          id: event.id,
          title: event.title,
          slug: event.slug,
          defaultLocale: event.defaultLocale,
          timezone: event.timezone,
        },
        activity,
      });
    },
  )
  .get(
    "/:eventId/overview",
    requirePermission("event:read"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    async (ctx) => {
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
    },
  )
  .get(
    "/:eventId/form-versions",
    requirePermission("eventForm:read"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);

      const event = await findEvent(db, eventId);
      if (event === null) {
        return eventNotFound(ctx);
      }

      const formVersions = await listForms(db, eventId);

      return apiSuccess(ctx, {
        event,
        formVersions: formVersions.map(({ version, schema, status }) => ({
          version,
          schema,
          status,
        })),
      });
    },
  )
  .post(
    "/:eventId/form-versions",
    requirePermission("eventForm:write"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    sValidator("json", formVersionCreateSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const event = await findEvent(db, eventId);

      if (event === null) {
        return eventNotFound(ctx);
      }

      const checked = checkFormInput(event, body.schema);

      if (checked.unreadable || (body.status === "published" && checked.problems.length > 0)) {
        return invalidForm(ctx, checked.problems);
      }

      try {
        const formVersion = await createForm(db, eventId, body, ctx.get("user").id);

        return apiSuccess(
          ctx,
          { formVersion },
          { status: 201, meta: { warnings: formWarnings(checked.problems) } },
        );
      } catch (error) {
        if (brokenRule(error) === "unique") {
          return apiError(ctx, "event_form_version_exists", 409);
        }

        serverLogger.error(error, "Failed to create form version");
        return apiError(ctx, "event_form_version_create_failed", 500);
      }
    },
  )
  .put(
    "/:eventId/form-versions/:version",
    requirePermission("eventForm:write"),
    sValidator("param", formVersionParamSchema, defaultValidationHandler),
    sValidator("json", formDraftUpdateSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId, version } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const event = await findEvent(db, eventId);

      if (event === null) {
        return eventNotFound(ctx);
      }

      const checked = checkFormInput(event, body.schema);

      if (checked.unreadable || (body.status === "published" && checked.problems.length > 0)) {
        return invalidForm(ctx, checked.problems);
      }

      const actorId = ctx.get("user").id;
      const formVersion = await updateDraft(db, eventId, { ...body, version }, actorId);

      return formVersion === null
        ? apiError(ctx, "event_form_version_locked", 409)
        : apiSuccess(ctx, { formVersion }, { meta: { warnings: formWarnings(checked.problems) } });
    },
  )
  .get(
    "/:eventId/preview",
    requirePermission("event:read"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    sValidator("query", previewQuerySchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);

      const event = await findEvent(db, eventId);
      if (event === null) {
        return eventNotFound(ctx);
      }

      const query = ctx.req.valid("query");
      const formVersion = await findForm(db, eventId, query.version ?? null);

      if (formVersion === null) {
        return formNotFound(ctx);
      }

      const localeParam = query.locale;
      const locale =
        localeParam !== undefined && isLocale(localeParam) ? localeParam : event.defaultLocale;

      const form = publicForm(event, formVersion, locale);

      if (form === null) {
        return invalidFormSchema(ctx);
      }

      return apiSuccess(ctx, { form });
    },
  )
  .get(
    "/:eventId/support",
    requirePermission("eventSupport:read"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
    sValidator("query", supportQuerySchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);
      const event = await findEvent(db, eventId);

      if (event === null) {
        return eventNotFound(ctx);
      }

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
    sValidator("param", eventParamSchema, defaultValidationHandler),
    sValidator("query", checkInQuerySchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const { q = "" } = ctx.req.valid("query");
      const query = q.trim().slice(0, LIMITS.search.query);
      const db = drizzle(ctx.env.DB);
      const event = await findEvent(db, eventId);

      if (event === null) {
        return eventNotFound(ctx);
      }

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
    sValidator("param", eventAndRegistrationParamSchema, defaultValidationHandler),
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
    sValidator("param", eventAndRegistrationParamSchema, defaultValidationHandler),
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
    sValidator("param", eventAndRegistrationParamSchema, defaultValidationHandler),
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
    sValidator("param", eventAndRegistrationParamSchema, defaultValidationHandler),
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
    sValidator("param", eventAndRegistrationParamSchema, defaultValidationHandler),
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
    sValidator("param", eventAndRegistrationParamSchema, defaultValidationHandler),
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
    sValidator("param", eventAndRegistrationParamSchema, defaultValidationHandler),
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
    sValidator("param", eventAndRegistrationParamSchema, defaultValidationHandler),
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
    sValidator("param", eventParamSchema, defaultValidationHandler),
    sValidator("json", manualRegistrationSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const event = await findEvent(db, eventId);

      if (event === null) {
        return eventNotFound(ctx);
      }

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
    sValidator("param", eventParamSchema, defaultValidationHandler),
    sValidator("json", attendeeListSchema, defaultValidationHandler),
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const { format } = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const event = await findEvent(db, eventId);

      if (event === null) {
        return eventNotFound(ctx);
      }

      const list = await listAttendees(db, { actorId: ctx.get("user").id, eventId, format });

      return apiSuccess(ctx, { event, ...list });
    },
  )
  .get(
    "/:eventId/registrations/:registrationId",
    requirePermission("eventRegistration:read"),
    sValidator("param", eventAndRegistrationParamSchema, defaultValidationHandler),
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
    sValidator("param", eventAndRegistrationParamSchema, defaultValidationHandler),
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
  )
  .post(
    "/:eventId/ticket-types",
    requirePermission("eventTicket:write"),
    sValidator("param", eventParamSchema, defaultValidationHandler),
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

      const input = mergeTicketType(current, body);

      if (input.capacity !== null && current.ticketsSold > input.capacity) {
        return invalidPayload(ctx, ["capacity"]);
      }

      const fields = validateTicketTypes([input]);

      if (fields.length > 0) {
        return invalidPayload(ctx, fields);
      }

      try {
        return apiSuccess(ctx, {
          ticketType: await updateTicketType(db, eventId, input, ctx.get("user").id),
        });
      } catch (error) {
        serverLogger.error(error, "Failed to update ticket type");
        return apiError(ctx, "event_ticket_type_update_failed", 500);
      }
    },
  );
