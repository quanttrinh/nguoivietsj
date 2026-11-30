// @boundary shared
import type { Translator } from "~/platform/i18n/translate";

/** Returns the key itself so assertions can check which key a helper chose. */
export function identityTranslator(): Translator {
  return Object.assign((key: string): string => key, {
    list: (key: string): readonly string[] => [key],
  });
}
