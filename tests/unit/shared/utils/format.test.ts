import { describe, expect, test } from "vitest";

import {
  dateFormatter,
  dateTimeFormatter,
  formatMoney,
  moneyFormatter,
} from "~/platform/utils/format";

describe("format helpers", () => {
  test("cache formatters by locale and time zone", () => {
    expect(dateFormatter("en", "UTC")).toBe(dateFormatter("en", "UTC"));
    expect(dateTimeFormatter("en", "UTC")).toBe(dateTimeFormatter("en", "UTC"));
    expect(moneyFormatter("en", "CAD")).toBe(moneyFormatter("en", "CAD"));
  });

  test("show money and dates in the visitor's language", () => {
    expect(formatMoney(12_345, "en", "CAD")).toBe("CA$123.45");
    expect(dateFormatter("en", "UTC").format(0)).toBe("Jan 1, 1970");
  });
});
