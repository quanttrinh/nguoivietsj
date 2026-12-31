export const locales = { en: "English", fr: "Français", vi: "Tiếng Việt" } as const;
export type Locale = keyof typeof locales;

export const localeCodes = ["en", "fr", "vi"] as const satisfies readonly Locale[];
export const defaultLocale: Locale = "en";

export function isLocale(value: string): value is Locale {
  return Object.hasOwn(locales, value);
}
