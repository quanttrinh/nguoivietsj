import { boundedCache } from "./cache";
/** Shared locale-aware formatting helpers. */

const MAX_CACHED_FORMATTERS = 100;

const dateFormatters = boundedCache<string, Intl.DateTimeFormat>(MAX_CACHED_FORMATTERS);
const dateTimeFormatters = boundedCache<string, Intl.DateTimeFormat>(MAX_CACHED_FORMATTERS);
const eventTimeFormatters = boundedCache<string, Intl.DateTimeFormat>(MAX_CACHED_FORMATTERS);
const timeFormatters = boundedCache<string, Intl.DateTimeFormat>(MAX_CACHED_FORMATTERS);
const moneyFormatters = boundedCache<string, Intl.NumberFormat>(MAX_CACHED_FORMATTERS);

function cacheKey(locale: string, suffix: string) {
  return `${locale}\u0000${suffix}`;
}

function createDateTimeFormatter(
  locale: string,
  timeZone: string | undefined,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat(locale, {
      ...options,
      ...(timeZone === undefined ? {} : { timeZone }),
    });
  } catch {
    // A bad time zone is the common data error.
    // Retry without it before giving up on the caller's locale.
    try {
      return new Intl.DateTimeFormat(locale, options);
    } catch {
      // The locale is also invalid.
      // Fall back to the runtime default locale and preserve a valid time zone.
      try {
        return new Intl.DateTimeFormat(undefined, {
          ...options,
          ...(timeZone === undefined ? {} : { timeZone }),
        });
      } catch {
        return new Intl.DateTimeFormat(undefined, options);
      }
    }
  }
}

function createMoneyFormatter(locale: string, currency: string): Intl.NumberFormat {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency });
  } catch {
    // Invalid currency or locale.
    // A decimal formatter still renders an amount that callers can display.
    const decimalOptions: Intl.NumberFormatOptions = {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    };

    try {
      return new Intl.NumberFormat(locale, decimalOptions);
    } catch {
      return new Intl.NumberFormat(undefined, decimalOptions);
    }
  }
}

export function dateFormatter(locale: string, timeZone?: string): Intl.DateTimeFormat {
  return dateFormatters.getOrSet(cacheKey(locale, timeZone ?? ""), () =>
    createDateTimeFormatter(locale, timeZone, { dateStyle: "medium" }),
  );
}

export function dateTimeFormatter(locale: string, timeZone?: string): Intl.DateTimeFormat {
  return dateTimeFormatters.getOrSet(cacheKey(locale, timeZone ?? ""), () =>
    createDateTimeFormatter(locale, timeZone, {
      dateStyle: "medium",
      timeStyle: "short",
    }),
  );
}

export function timeFormatter(locale: string, timeZone: string): Intl.DateTimeFormat {
  return timeFormatters.getOrSet(cacheKey(locale, timeZone), () =>
    createDateTimeFormatter(locale, timeZone, { timeStyle: "short" }),
  );
}

/** Weekday, date and time, for showing when an event starts and ends. */
export function eventTimeFormatter(locale: string, timeZone: string): Intl.DateTimeFormat {
  return eventTimeFormatters.getOrSet(cacheKey(locale, timeZone), () =>
    createDateTimeFormatter(locale, timeZone, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
  );
}

export function moneyFormatter(locale: string, currency: string): Intl.NumberFormat {
  return moneyFormatters.getOrSet(cacheKey(locale, currency), () =>
    createMoneyFormatter(locale, currency),
  );
}

export function formatMoney(amountMinor: number, locale: string, currency: string): string {
  const amount = amountMinor / 100;

  try {
    const formatter = moneyFormatter(locale, currency);
    const formatted = formatter.format(amount);

    // When the currency code was rejected, the cached formatter is decimal.
    // Append the original code so the amount is still unambiguous.
    return formatter.resolvedOptions().style === "currency"
      ? formatted
      : `${formatted} ${currency}`;
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}
