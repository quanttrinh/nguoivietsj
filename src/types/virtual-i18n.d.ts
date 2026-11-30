// @boundary shared
/* oxlint-disable eslint/no-underscore-dangle -- virtual module API matches the injected __i18n prop convention. */
declare module "virtual:i18n-picker" {
  import type { TranslationKey } from "~/generated/i18n/keys";
  import type { TranslationDictionary, Translator } from "~/platform/i18n/translate";

  export function __pickI18n(
    locale: string | undefined,
    keys: readonly TranslationKey[],
  ): TranslationDictionary;

  export function useT(locale: string | undefined): Translator;
}
