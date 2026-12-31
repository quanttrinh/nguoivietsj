// @boundary shared
import { defaultLocale, isLocale, type Locale } from "~/generated/i18n/locales";

function supportedLocale(value: string | null | undefined): Locale | null {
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
function preferredAcceptLanguageLocale(header: string | null): Locale | null {
  let locale: Locale | null = null;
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

/** Resolve the locale of a request from `x-locale` or `Accept-Language`. */
export function resolveRequestLocale(request: Request): Locale {
  const headerLocale = supportedLocale(request.headers.get("x-locale"));

  if (headerLocale !== null) {
    return headerLocale;
  }

  return preferredAcceptLanguageLocale(request.headers.get("accept-language")) ?? defaultLocale;
}
