// @boundary shared
import { defaultLocale, isLocale } from "~/generated/i18n/locales";

function supportedLocale(value: string | null | undefined): string | null {
  if (value == null) {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  const exact = normalized.split(";")[0]?.trim() ?? "";

  if (isLocale(exact)) {
    return exact;
  }

  const base = exact.split("-")[0] ?? "";

  return isLocale(base) ? base : null;
}

/** Highest-quality supported locale from `Accept-Language`, or null. */
function preferredAcceptLanguageLocale(header: string | null): string | null {
  let locale: string | null = null;
  let bestWeight = 0;

  for (const part of header?.split(",") ?? []) {
    const candidate = supportedLocale(part);

    if (candidate !== null) {
      const quality = /;\s*q\s*=\s*(?<value>[^;]*)/iu.exec(part)?.groups?.value;
      const weight = quality === undefined ? 1 : Number(quality);

      // Bounds reject q=0, NaN, and out-of-range values; ties keep header order.
      if (weight > 0 && weight <= 1 && weight > bestWeight) {
        locale = candidate;
        bestWeight = weight;
      }
    }
  }

  return locale;
}

/**
 * Resolve the locale of a request from `x-locale` or `Accept-Language`.
 * Auth additionally accepts `?locale` (Better Auth links carry it).
 */
export function resolveRequestLocale(
  request: Request,
  options: { allowQuery?: boolean } = {},
): string {
  if (options.allowQuery === true) {
    const queryLocale = supportedLocale(URL.parse(request.url)?.searchParams.get("locale") ?? null);

    if (queryLocale !== null) {
      return queryLocale;
    }
  }

  const headerLocale = supportedLocale(request.headers.get("x-locale"));

  if (headerLocale !== null) {
    return headerLocale;
  }

  return preferredAcceptLanguageLocale(request.headers.get("accept-language")) ?? defaultLocale;
}
