import { parseAccept } from "hono/utils/accept";

import { defaultLocale, isLocale, type Locale } from "./locales";

/** The language of a request: what our own pages ask for, then what the browser prefers. */
export function resolveRequestLocale({ headers }: Request): Locale {
  const accepted = parseAccept(headers.get("accept-language") ?? "");

  return (
    [headers.get("x-locale") ?? "", ...accepted.filter(({ q }) => q > 0).map(({ type }) => type)]
      .map((language) => language.toLowerCase().split("-")[0] ?? "")
      .find((language) => isLocale(language)) ?? defaultLocale
  );
}
