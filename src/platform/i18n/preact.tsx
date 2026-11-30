// @boundary client
import { createContext, type ComponentChildren, type ComponentType, type JSX } from "preact";
import { useContext, useMemo } from "preact/hooks";

import { defaultLocale, type Locale } from "~/generated/i18n/locales";

import { createT, type TranslationDictionary, type Translator } from "./translate";

interface I18nProviderProps {
  dictionary: TranslationDictionary;
  locale: Locale;
  children?: ComponentChildren | undefined;
}

const I18nContext = createContext<Translator | null>(null);
const LocaleContext = createContext<Locale | null>(null);

export function I18nProvider({ dictionary, locale, children }: I18nProviderProps): JSX.Element {
  const translate = useMemo(() => createT(dictionary), [dictionary]);

  return (
    <LocaleContext.Provider value={locale}>
      <I18nContext.Provider value={translate}>{children}</I18nContext.Provider>
    </LocaleContext.Provider>
  );
}

export function useLocale(): Locale {
  const locale = useContext(LocaleContext);

  if (locale === null) {
    throw new Error("useLocale must be used inside an I18nProvider");
  }

  return locale;
}

export function useT(): Translator {
  const translate = useContext(I18nContext);

  if (translate === null) {
    throw new Error("useT must be used inside an I18nProvider");
  }

  return translate;
}

interface WithI18nProps {
  __i18n?: TranslationDictionary | undefined;
  __locale?: Locale | undefined;
}

export function withI18n<Props extends WithI18nProps>(
  Component: ComponentType<Omit<Props, "__i18n" | "__locale">>,
): ComponentType<Props> {
  function I18nWrapped(props: Props): JSX.Element {
    // oxlint-disable-next-line eslint/no-underscore-dangle -- injected by the Vite transform.
    const { __i18n: dictionary, __locale: locale, ...rest } = props;

    if (dictionary === undefined) {
      return <Component {...rest} />;
    }

    return (
      <I18nProvider dictionary={dictionary} locale={locale ?? defaultLocale}>
        <Component {...rest} />
      </I18nProvider>
    );
  }

  I18nWrapped.displayName = `withI18n(${Component.displayName ?? Component.name})`;
  return I18nWrapped;
}
