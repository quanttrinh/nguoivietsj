// @boundary server
import type { Context } from "hono";

import { type ApiCode, dictionaries } from "~/generated/i18n/apiMessages";
import type { ApiIssue } from "~/platform/contracts/response";
import { defaultLocale, isLocale, type Locale } from "~/platform/i18n";
import { resolveRequestLocale } from "~/platform/i18n/resolve";

import {
  errorResponse as buildApiError,
  type ErrorBody,
  type ErrorStatus,
  type JsonResponse,
} from "./api-response";

/** Options accepted by the single localized helper (status is a positional argument). */
export interface LocalizedApiErrorOptions {
  message?: string | undefined;
  fields?: string[] | undefined;
  issues?: ApiIssue[] | undefined;
  headers?: Record<string, string> | undefined;
}

/** Dynamic codes allowed; falls back through localized/en generics. */
export function messageFor(code: string, locale: string): string {
  const resolved: Locale = isLocale(locale) ? locale : defaultLocale;
  const localized: Readonly<Record<string, string | undefined>> = dictionaries[resolved];
  const english: Readonly<Record<string, string | undefined>> = dictionaries.en;

  return (
    localized[code] ?? english[code] ?? localized.generic_error ?? english.generic_error ?? code
  );
}

function localizedError<TStatus extends ErrorStatus>(
  ctx: Context,
  code: string,
  status: TStatus,
  options: LocalizedApiErrorOptions,
): JsonResponse<ErrorBody, TStatus> {
  const { message, ...rest } = options;
  const locale = resolveRequestLocale(ctx.req.raw);
  const resolved =
    message !== undefined && message.trim().length > 0 ? message : messageFor(code, locale);

  return buildApiError(ctx, code, { ...rest, status, message: resolved });
}

/** One localized error helper for known catalog codes. */
export function apiError<TStatus extends ErrorStatus>(
  ctx: Context,
  code: ApiCode,
  status: TStatus,
  options: LocalizedApiErrorOptions = {},
): JsonResponse<ErrorBody, TStatus> {
  return localizedError(ctx, code, status, options);
}

/** Escape hatch for runtime codes outside the generated catalog (e.g. upstream auth errors). */
export function dynamicApiError<TStatus extends ErrorStatus>(
  ctx: Context,
  code: string,
  status: TStatus,
  options: LocalizedApiErrorOptions = {},
): JsonResponse<ErrorBody, TStatus> {
  return localizedError(ctx, code, status, options);
}
