import { h } from "preact";
import { render } from "preact-render-to-string";
import { describe, expect, test } from "vitest";

import { publicI18n, staffI18n, useT as useAstroT } from "~/platform/i18n/catalogs";
import { useLocale, useStaffT, useT, withI18n } from "~/platform/i18n/preact";
import { createT } from "~/platform/i18n/translate";

function Label() {
  return h("span", null, `${useLocale()}: ${useT()("shared.cancel")}`);
}

function StaffLabel() {
  return h("span", null, useStaffT()("engineAdmin.loading"));
}

describe("translations", () => {
  test("give components the page's language", () => {
    const cancel = useAstroT("fr")("shared.cancel");

    expect(render(h(withI18n(Label), { i18n: publicI18n("fr") }))).toBe(
      `<span>fr: ${cancel}</span>`,
    );
  });

  test("use English for an unknown language", () => {
    expect(publicI18n("de").locale).toBe("en");
  });

  test("keep staff wording out of public pages", () => {
    expect(publicI18n("en").messages).not.toHaveProperty("engineAdmin");
    expect(render(h(withI18n(StaffLabel), { i18n: staffI18n("en") }))).toContain("Loading");
  });

  test("fail in development when a translation is missing", () => {
    expect(() => createT({})("shared.cancel")).toThrow("Missing translation: shared.cancel");
  });

  test("read a sentence in parts", () => {
    expect(useAstroT("en").list("shared.pageOfParts")).toHaveLength(3);
  });
});
