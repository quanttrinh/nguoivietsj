import type { Context } from "hono";
import type { TypedResponse } from "hono/types";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { JSONParsed } from "hono/utils/types";

import type { ApiIssue, ApiMeta, ApiResponse } from "~/platform/contracts/response";
import { defaultLocale, isLocale } from "~/platform/i18n";
import { resolveRequestLocale } from "~/platform/i18n/resolve";

import { type ApiCode, dictionaries } from "./messages";

export const NO_STORE = { "cache-control": "no-store" };
/** For answers with words in them, which depend on the reader's language. */
export const LOCALE_VARY = { vary: "Accept-Language, X-Locale" };

interface SuccessBody<TData, TMeta extends ApiMeta> {
  status: "success";
  data: TData;
  error: null;
  meta: TMeta;
}
type ErrorBody = Extract<ApiResponse<never>, { status: "error" }>;
type JsonResponse<TBody, TStatus extends ContentfulStatusCode> = Response &
  TypedResponse<JSONParsed<TBody>, TStatus, "json">;
type SuccessStatus = 200 | 201 | 202;
export type ErrorStatus = Exclude<
  ContentfulStatusCode,
  SuccessStatus | 203 | 204 | 205 | 206 | 207 | 208 | 226
>;

interface SuccessOptions<TStatus, TMeta> {
  status?: TStatus;
  meta?: TMeta;
  headers?: Record<string, string>;
}

export function apiSuccess<
  TData,
  TStatus extends SuccessStatus = 200,
  TMeta extends ApiMeta = ApiMeta,
>(
  ctx: Context,
  data: TData,
  options?: SuccessOptions<TStatus, TMeta>,
): JsonResponse<SuccessBody<TData, TMeta>, TStatus>;
export function apiSuccess<TData>(
  ctx: Context,
  data: TData,
  { headers, meta = {}, status = 200 }: SuccessOptions<SuccessStatus, ApiMeta> = {},
): JsonResponse<SuccessBody<TData, ApiMeta>, SuccessStatus> {
  return ctx.json<SuccessBody<TData, ApiMeta>, SuccessStatus>(
    { status: "success", data, error: null, meta },
    status,
    { ...NO_STORE, ...headers },
  );
}

interface ErrorOptions {
  fields?: string[] | undefined;
  issues?: ApiIssue[] | undefined;
  headers?: Record<string, string>;
}

/** The words for a code, in the reader's language. */
export const messageFor = (code: ApiCode, locale: string): string =>
  dictionaries[isLocale(locale) ? locale : defaultLocale][code];

export function apiError<TStatus extends ErrorStatus>(
  ctx: Context,
  code: ApiCode,
  status: TStatus,
  { headers, ...details }: ErrorOptions = {},
): JsonResponse<ErrorBody, TStatus> {
  const message = messageFor(code, resolveRequestLocale(ctx.req.raw));

  return ctx.json<ErrorBody, TStatus>(
    { status: "error", data: null, error: { code, message, ...details }, meta: {} },
    status,
    { ...NO_STORE, ...LOCALE_VARY, ...headers },
  );
}

export const notFound = (ctx: Context): JsonResponse<ErrorBody, 404> =>
  apiError(ctx, "not_found", 404);

export const forbidden = (ctx: Context): JsonResponse<ErrorBody, 403> =>
  apiError(ctx, "forbidden", 403);

export const internalServerError = (ctx: Context): JsonResponse<ErrorBody, 500> =>
  apiError(ctx, "internal_server_error", 500);

/** Every rate limiter counts over one minute. */
export const rateLimited = (ctx: Context): JsonResponse<ErrorBody, 429> =>
  apiError(ctx, "rate_limited", 429, { headers: { "retry-after": "60" } });
