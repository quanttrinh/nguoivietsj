import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { drizzle } from "drizzle-orm/d1";
import { type Context, Hono } from "hono";

import { requirePermission } from "~/features/auth/server/middleware";
import { checkForm, type FormProblem, parseForm } from "~/features/events/domain/forms/check-form";
import { publicForm } from "~/features/events/domain/forms/public-form";
import type { EventDetail } from "~/features/events/domain/types";
import { brokenRule } from "~/features/events/server/db/errors";
import { createForm, findForm, listForms, updateDraft } from "~/features/events/server/forms/store";
import {
  formDraftUpdateSchema,
  formVersionCreateSchema,
} from "~/features/events/server/schemas/form";
import { isLocale } from "~/platform/i18n";
import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { defaultValidationHandler } from "~/platform/server/api/helpers/validation/validation-handler";
import { serverLogger } from "~/platform/server/logger";

import { eventParamSchema, eventParam, loadEvent, integerStringSchema } from "./shared";

const previewVersionSchema = type.pipe(integerStringSchema, type("number.integer >= 1"));

const previewQuerySchema = type({
  "version?": previewVersionSchema,
  "locale?": "string",
});

const formVersionParamSchema = eventParamSchema.merge({ version: previewVersionSchema });

const formWarnings = (problems: readonly FormProblem[]) =>
  problems.map((problem) => ({ code: "form_problem", ...problem }));

/** Drafts may have problems, as long as the document can be read. */
function checkFormInput(
  event: EventDetail,
  { schema, status }: { schema: unknown; status: string },
) {
  const parsed = parseForm(schema);
  const active = event.ticketTypes.filter((ticket) => ticket.active).map((ticket) => ticket.key);
  const problems = "problems" in parsed ? parsed.problems : checkForm(parsed.form, active);
  const refused = "problems" in parsed || (status === "published" && problems.length > 0);

  return { refused, problems };
}

function invalidForm(ctx: Context, problems: readonly FormProblem[]) {
  const fields = problems.map(({ path }) => path.replace(/^\//u, "").split("/")[0] ?? "");

  return apiError(ctx, "event_invalid_form_schema", 400, {
    fields: [...new Set(fields)].filter((field) => field !== ""),
    issues: formWarnings(problems),
  });
}

export const adminForms = new Hono<HonoEnv>()
  .get(
    "/:eventId/form-versions",
    requirePermission("eventForm:read"),
    eventParam,
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);

      const event = ctx.get("event");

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
    eventParam,
    sValidator("json", formVersionCreateSchema, defaultValidationHandler),
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const { refused, problems } = checkFormInput(ctx.get("event"), body);

      if (refused) {
        return invalidForm(ctx, problems);
      }

      try {
        const formVersion = await createForm(db, eventId, body, ctx.get("user").id);

        return apiSuccess(
          ctx,
          { formVersion },
          { status: 201, meta: { warnings: formWarnings(problems) } },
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
    loadEvent,
    async (ctx) => {
      const { eventId, version } = ctx.req.valid("param");
      const body = ctx.req.valid("json");
      const db = drizzle(ctx.env.DB);
      const { refused, problems } = checkFormInput(ctx.get("event"), body);

      if (refused) {
        return invalidForm(ctx, problems);
      }

      const actorId = ctx.get("user").id;
      const formVersion = await updateDraft(db, eventId, { ...body, version }, actorId);

      return formVersion === null
        ? apiError(ctx, "event_form_version_locked", 409)
        : apiSuccess(ctx, { formVersion }, { meta: { warnings: formWarnings(problems) } });
    },
  )
  .get(
    "/:eventId/preview",
    requirePermission("event:read"),
    eventParam,
    sValidator("query", previewQuerySchema, defaultValidationHandler),
    loadEvent,
    async (ctx) => {
      const { eventId } = ctx.req.valid("param");
      const db = drizzle(ctx.env.DB);

      const event = ctx.get("event");

      const { version = null, locale = event.defaultLocale } = ctx.req.valid("query");
      const formVersion = await findForm(db, eventId, version);

      if (formVersion === null) {
        return apiError(ctx, "event_form_not_found", 404);
      }

      const form = publicForm(event, formVersion, isLocale(locale) ? locale : event.defaultLocale);

      return form === null
        ? apiError(ctx, "event_invalid_form_schema", 400)
        : apiSuccess(ctx, { form });
    },
  );
