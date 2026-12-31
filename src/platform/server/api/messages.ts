import type { Locale } from "~/platform/i18n/locales";

import * as en from "../../../../translations/en.json";
import * as fr from "../../../../translations/fr.json";
import * as vi from "../../../../translations/vi.json";

const english = { ...en.sharedApiMessages, ...en.engineApiMessages };

export type ApiCode = keyof typeof english;

/** Words for each error code. */
export const dictionaries: Record<Locale, Record<ApiCode, string>> = {
  en: english,
  fr: { ...fr.sharedApiMessages, ...fr.engineApiMessages },
  vi: { ...vi.sharedApiMessages, ...vi.engineApiMessages },
};
