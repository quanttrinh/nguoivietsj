/** Every translation. For the server and prerendering only, so pages don't ship other languages. */
import * as en from "../../../translations/en.json";
import * as fr from "../../../translations/fr.json";
import * as vi from "../../../translations/vi.json";
import type { Catalog, PublicCatalog, StaffCatalog, TranslationKey } from "./keys";
import { defaultLocale, isLocale, type Locale } from "./locales";
import { createT, type Messages, type Translator } from "./translate";

const catalogs: Record<Locale, Catalog> = { en, fr, vi };

function localeOf(locale: string | undefined): Locale {
  return locale !== undefined && isLocale(locale) ? locale : defaultLocale;
}

/** Translator for Astro files. */
export function getT(locale: string | undefined): Translator<TranslationKey> {
  return createT(catalogs[localeOf(locale)]);
}

export interface IslandI18n {
  locale: Locale;
  messages: Messages;
}

/** The translations an interactive part of a public page needs. */
export function publicI18n(
  currentLocale: string | undefined,
): IslandI18n & { messages: PublicCatalog } {
  const locale = localeOf(currentLocale);
  const { engineEvents, engineRegistration, engineRegistrationStatus, shared } = catalogs[locale];

  const messages = {
    engineEvents,
    engineRegistration,
    engineRegistrationStatus,
    shared,
  };

  return { locale, messages };
}

/** The translations the staff app needs. */
export function staffI18n(currentLocale: string | undefined): IslandI18n {
  const { locale, messages } = publicI18n(currentLocale);
  const { engineAdmin, engineCheckin, site } = catalogs[locale];

  return {
    locale,
    messages: { ...messages, engineAdmin, engineCheckin, site } satisfies StaffCatalog,
  };
}
