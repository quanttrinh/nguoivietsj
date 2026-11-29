import { describe, expect, test } from "vitest";

import { resolveRequestLocale } from "~/platform/i18n/resolve";

function request(url: string, headers: Record<string, string> = {}): Request {
  return new Request(url, { headers });
}

describe("resolveRequestLocale", () => {
  test("does not read ?locale for generic API errors", () => {
    expect(resolveRequestLocale(request("https://example.com/api/events?locale=fr"))).toBe("en");
  });

  test("auth links opt in to ?locale", () => {
    expect(
      resolveRequestLocale(request("https://example.com/api/auth/verify?locale=fr"), {
        allowQuery: true,
      }),
    ).toBe("fr");
  });

  test("honors x-locale before Accept-Language", () => {
    expect(
      resolveRequestLocale(
        request("https://example.com/api/events", {
          "x-locale": "fr-CA",
          "accept-language": "vi",
        }),
      ),
    ).toBe("fr");
  });

  test("orders Accept-Language by q value, not header order", () => {
    expect(
      resolveRequestLocale(
        request("https://example.com/api/events", {
          "accept-language": "en;q=0.9, fr;q=1",
        }),
      ),
    ).toBe("fr");
  });

  test("skips q=0 locales and keeps order for equal q values", () => {
    expect(
      resolveRequestLocale(
        request("https://example.com/api/events", {
          "accept-language": "fr;q=0, vi;q=0.8, en;q=0.8",
        }),
      ),
    ).toBe("vi");
  });

  test("ignores malformed and out-of-range q values", () => {
    const headers = ["fr;q=abc, en;q=0.9", "fr;q=2, en;q=0.5"];

    for (const acceptLanguage of headers) {
      expect(
        resolveRequestLocale(
          request("https://example.com/api/events", { "accept-language": acceptLanguage }),
        ),
      ).toBe("en");
    }
  });

  test("accepts uppercase Q with whitespace and regional codes", () => {
    expect(
      resolveRequestLocale(
        request("https://example.com/api/events", {
          "accept-language": "fr-CA; Q =0.9, en;q=0.5",
        }),
      ),
    ).toBe("fr");
  });

  test("falls back to the default locale for an empty header", () => {
    expect(resolveRequestLocale(request("https://example.com/api/events"))).toBe("en");
  });
});
