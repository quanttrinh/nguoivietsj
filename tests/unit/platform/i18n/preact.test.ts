// @boundary shared
import { h } from "preact";
import { render } from "preact-render-to-string";
import { describe, expect, test } from "vitest";

import { I18nProvider, useLocale, withI18n, useT } from "~/platform/i18n/preact";
import { createT, type TranslationDictionary } from "~/platform/i18n/translate";

interface Injected {
  __i18n?: TranslationDictionary | undefined;
}

function Translated() {
  const t = useT();
  return h("span", null, t("engineAdmin.loading"));
}

function LocaleLabel() {
  return h("span", null, useLocale());
}

function Label({ label }: { label: string }) {
  return h("span", null, label);
}

describe("i18n runtime", () => {
  test("createT returns the dictionary value for a known key", () => {
    expect(createT({ "engineAdmin.loading": "Loading…" })("engineAdmin.loading")).toBe("Loading…");
  });

  test("createT fails fast for a missing key in development", () => {
    if (import.meta.env.DEV) {
      expect(() => createT({})("engineAdmin.loading")).toThrow(/Missing translation key/u);
    }
  });

  test("withI18n wraps a provider around a translator consumer", () => {
    const Wrapped = withI18n<Injected>(Translated);
    expect(render(h(Wrapped, { __i18n: { "engineAdmin.loading": "Chargement…" } }))).toBe(
      "<span>Chargement…</span>",
    );
  });

  test("useLocale returns the locale supplied by I18nProvider", () => {
    const provider = h(I18nProvider, { dictionary: {}, locale: "fr" }, h(LocaleLabel, null));
    expect(render(provider)).toBe("<span>fr</span>");
  });

  test("withI18n renders unwrapped when no dictionary is supplied", () => {
    const Wrapped = withI18n<Injected & { label: string }>(Label);
    expect(render(h(Wrapped, { label: "plain" }))).toBe("<span>plain</span>");
  });
});
