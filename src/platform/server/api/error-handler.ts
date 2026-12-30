// @boundary server
import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";

import type { ApiCode } from "~/generated/i18n/apiMessages";
import { serverLogger } from "~/platform/server/logger";

import { apiError } from "./helpers/responses/api-error-factory";
import type { ErrorStatus } from "./helpers/responses/api-response";
import { badRequest, internalServerError } from "./helpers/responses/common-responses";

/** Statuses Hono's own middleware can throw. */
const HTTP_ERRORS = [
  { status: 401, code: "unauthorized" },
  { status: 403, code: "forbidden" },
  { status: 404, code: "not_found" },
  { status: 413, code: "payload_too_large" },
] as const satisfies readonly { status: ErrorStatus; code: ApiCode }[];

/** Answer every thrown error with the localized JSON body, and log the unexpected ones. */
export const handleApiError: ErrorHandler<HonoEnv> = (error, ctx) => {
  if (error instanceof HTTPException && error.status < 500) {
    const known = HTTP_ERRORS.find(({ status }) => status === error.status);

    return known === undefined ? badRequest(ctx) : apiError(ctx, known.code, known.status);
  }

  serverLogger.error({ error, method: ctx.req.method, route: ctx.req.path }, "Unhandled API error");

  return internalServerError(ctx);
};
