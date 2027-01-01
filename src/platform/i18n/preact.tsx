import { createContext, type ComponentType, type JSX } from "preact";
import { useContext, useMemo } from "preact/hooks";

import type { IslandI18n } from "./catalogs";
import type { StaffKey, TranslationKey } from "./keys";
import type { Locale } from "./locales";
import { createT, type Translator } from "./translate";

const I18nContext = createContext<{ locale: Locale; t: Translator<TranslationKey> } | null>(null);

function useI18n() {
  const i18n = useContext(I18nContext);

  if (i18n === null) {
    throw new Error("Wrap the component Astro renders in withI18n");
  }

  return i18n;
}

export function useLocale(): Locale {
  return useI18n().locale;
}

export function useT(): Translator {
  return useI18n().t;
}

/** Can also read the staff translations, which public pages don't have. */
export function useStaffT(): Translator<StaffKey> {
  return useI18n().t;
}

/** Give a component rendered by Astro its translations. Pass `publicI18n` or `staffI18n`. */
export function withI18n(Component: ComponentType): ComponentType<{ i18n: IslandI18n }> {
  return function WithI18n({ i18n: { locale, messages } }): JSX.Element {
    const value = useMemo(() => ({ locale, t: createT(messages) }), [locale, messages]);

    return (
      <I18nContext.Provider value={value}>
        <Component />
      </I18nContext.Provider>
    );
  };
}
