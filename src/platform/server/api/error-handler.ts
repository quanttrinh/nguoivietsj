import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";

import type { ApiCode } from "~/platform/server/api/messages";

import { apiError, type ErrorStatus, internalServerError } from "./responses";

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

    return known === undefined
      ? apiError(ctx, "bad_request", 400)
      : apiError(ctx, known.code, known.status);
  }

  console.error("Unhandled API error", ctx.req.method, ctx.req.path, error);

  return internalServerError(ctx);
};
