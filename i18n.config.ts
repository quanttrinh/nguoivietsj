import type { I18nOptions } from "./plugins/i18n";

export const i18nConfig: I18nOptions = {
  defaultLocale: "en",
  locales: { en: "English", fr: "Français", vi: "Tiếng Việt" },
  virtualModuleId: "virtual:i18n-picker",
  withI18nSpecifier: "~/platform/i18n/preact",
  apiSuffix: "ApiMessages",
  translationsDir: "translations",
  sourceDir: "src",
  generatedDir: "src/generated/i18n",
};
