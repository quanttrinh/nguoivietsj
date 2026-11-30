// @boundary shared
import type { TranslationKey, TranslationListKey } from "~/generated/i18n/keys";

/** A dictionary containing only the keys a page or island actually uses. */
export type TranslationDictionary = Readonly<
  Partial<Record<TranslationKey, string>> & Partial<Record<TranslationListKey, readonly string[]>>
>;

type StringKey = Exclude<TranslationKey, TranslationListKey>;

export interface Translator {
  (key: StringKey): string;
  /** Array-valued labels (e.g. "Page ", " of ", "") keep their exact type. */
  list: (key: TranslationListKey) => readonly string[];
}

/** Static dictionary lookup; DEV throws on missing keys. */
export function createT(dict: TranslationDictionary): Translator {
  function translate(key: StringKey): string {
    if (import.meta.env.DEV && !(key in dict)) {
      throw new Error(`Missing translation key: ${key}`);
    }

    return dict[key] ?? key;
  }

  return Object.assign(translate, {
    list: (key: TranslationListKey): readonly string[] => {
      if (import.meta.env.DEV && !(key in dict)) {
        throw new Error(`Missing translation key: ${key}`);
      }

      return dict[key] ?? [];
    },
  });
}
