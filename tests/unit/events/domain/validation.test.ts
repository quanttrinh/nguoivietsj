import { describe, expect, test } from "vitest";

import { toUtcTimestamp } from "~/features/events/domain/datetime";
import { validateEvent } from "~/features/events/server/validation";

const EVENT = {
  slug: "lunar-new-year",
  defaultLocale: "en",
  title: { en: "Lunar New Year" },
  aliases: [],
  startsAt: "2027-02-06T15:00:00.000Z",
  endsAt: "2027-02-06T20:00:00.000Z",
  timezone: "America/Toronto",
  limits: { currency: "CAD" },
};

describe("event rules", () => {
  test.for([
    ["nothing", {}, []],
    ["an unknown timezone", { timezone: "Not/AZone" }, ["timezone"]],
    // `Intl` accepts any three letters.
    ["a currency that isn't real", { limits: { currency: "ABC" } }, ["limits.currency"]],
    ["an end before the start", { endsAt: "2027-02-06T14:00:00.000Z" }, ["startsAt", "endsAt"]],
    ["a repeated alias", { aliases: ["tet", "tet"] }, ["aliases/1"]],
    ["no title in the main language", { title: { fr: "Nouvel An" } }, ["title"]],
  ] as const)("reports %s", ([, change, fields]) => {
    expect(validateEvent({ ...EVENT, ...change }, {})).toEqual(fields);
  });

  test("refuses links that aren't web addresses", () => {
    const location = { name: "", address: "", mapUrl: "javascript:alert(1)", mapEmbedUrl: null };

    expect(validateEvent(EVENT, { location })).toEqual(["location.mapUrl"]);
  });

  test("requires HTTPS without credentials for external registration URLs", () => {
    expect(
      validateEvent(EVENT, {
        externalRegistration: { mode: "redirect", url: "https://example.com/register" },
      }),
    ).toEqual([]);
    expect(
      validateEvent(EVENT, {
        externalRegistration: { mode: "embed", url: "http://example.com/form" },
      }),
    ).toEqual(["externalRegistration.url"]);
    expect(
      validateEvent(EVENT, {
        externalRegistration: { mode: "redirect", url: "https://user:pass@example.com/form" },
      }),
    ).toEqual(["externalRegistration.url"]);
  });
});

describe("event timestamp normalization", () => {
  test("normalizes an offset timestamp to UTC ISO", () => {
    expect(toUtcTimestamp("2026-01-01T10:00:00-05:00")).toBe("2026-01-01T15:00:00.000Z");
  });

  test("keeps an unparseable value for the existing date validator to reject", () => {
    expect(toUtcTimestamp("not-a-date")).toBe("not-a-date");
  });
});
