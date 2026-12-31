import { defaultLocale, isLocale, locales, type Locale } from "./locales";

export { defaultLocale, isLocale, localeCodes as locales, type Locale } from "./locales";

/** Read the locale from the address, falling back to the default locale. */
export function getLocale({ pathname }: { pathname: string }): Locale {
  const first = pathname.split("/").find((segment) => segment.length > 0);

  return first !== undefined && isLocale(first) ? first : defaultLocale;
}

/** Remove a leading locale prefix from a pathname. */
export function getPathWithoutLocale(pathname: string): string {
  const first = pathname.split("/").find((segment) => segment.length > 0);

  if (first === undefined || !isLocale(first)) {
    return pathname;
  }

  const stripped = pathname.slice(first.length + 2);

  return stripped.length === 0 ? "/" : `/${stripped}`;
}

/** Build a locale-prefixed path (every locale is prefixed, including the default). */
export function getLocalizedUrl(path: string, locale: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;

  return normalized === "/" ? `/${locale}/` : `/${locale}${normalized}`;
}

export function getLocaleName(locale: string): string {
  return isLocale(locale) ? locales[locale] : locale;
}

/** All supported locales are left-to-right. */
export function getHTMLTextDir(): "ltr" {
  return "ltr";
}

/** Resolve the active locale from the document, for browser-only callers. */
export function resolveBrowserLocale(): Locale {
  const documentObject: Document | undefined = globalThis.document;

  // oxlint-disable-next-line typescript/no-unnecessary-condition -- DOM globals are absent in Workers despite the ambient types.
  if (documentObject === undefined) {
    return defaultLocale;
  }

  const declared = documentObject.documentElement.lang;

  if (isLocale(declared)) {
    return declared;
  }

  return getLocale(globalThis.location);
}
