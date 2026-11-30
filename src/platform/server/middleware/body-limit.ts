// @boundary server
import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";

import { apiError } from "~/platform/server/api/helpers/responses/api-error-factory";

const MAX_API_BODY_BYTES = 1024 * 1024;

/** Reject request bodies over `maxSize` bytes with the API's localized 413 error. */
export function apiBodyLimit(maxSize: number = MAX_API_BODY_BYTES): MiddlewareHandler<HonoEnv> {
  return bodyLimit({
    maxSize,
    onError: (ctx) => apiError(ctx, "payload_too_large", 413),
  });
}
