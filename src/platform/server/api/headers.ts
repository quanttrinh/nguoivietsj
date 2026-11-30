// @boundary server
/** Response headers shared by API helpers and feature routes. */

export const NO_STORE = { "cache-control": "no-store" } as const;

export const LOCALE_VARY = { vary: "Accept-Language, X-Locale" } as const;

/** Merge the locale vary value into an existing Vary header. */
export function appendLocaleVary(vary?: string): string {
  return vary === undefined || vary.length === 0
    ? LOCALE_VARY.vary
    : `${vary}, ${LOCALE_VARY.vary}`;
}
