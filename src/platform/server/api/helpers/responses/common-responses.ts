// @boundary server
import type { Context } from "hono";

import { apiError } from "./api-error-factory";
import type { ErrorBody, JsonResponse } from "./api-response";

export function notFound(ctx: Context): JsonResponse<ErrorBody, 404> {
  return apiError(ctx, "not_found", 404);
}

export function forbidden(ctx: Context): JsonResponse<ErrorBody, 403> {
  return apiError(ctx, "forbidden", 403);
}

export function unauthorized(ctx: Context): JsonResponse<ErrorBody, 401> {
  return apiError(ctx, "unauthorized", 401);
}

export function badRequest(ctx: Context): JsonResponse<ErrorBody, 400> {
  return apiError(ctx, "bad_request", 400);
}

export function internalServerError(ctx: Context): JsonResponse<ErrorBody, 500> {
  return apiError(ctx, "internal_server_error", 500);
}

export function serviceUnavailable(ctx: Context): JsonResponse<ErrorBody, 503> {
  return apiError(ctx, "service_unavailable", 503);
}

export function rateLimited(ctx: Context, retryAfterSeconds: number): JsonResponse<ErrorBody, 429> {
  return apiError(ctx, "rate_limited", 429, {
    headers: { "retry-after": String(retryAfterSeconds) },
  });
}
