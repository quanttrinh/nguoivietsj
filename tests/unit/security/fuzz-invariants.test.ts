import { fc, test as fcTest } from "@fast-check/vitest";
import { describe, expect } from "vitest";

import { eventSlugFromPath } from "~/features/events/domain/event-paths";
import { checkForm, parseForm } from "~/features/events/domain/forms/check-form";
import { checkRegistration } from "~/features/events/domain/forms/check-registration";
import { STARTER_FORM } from "~/features/events/domain/forms/starter";
import { statusViewPath } from "~/features/events/domain/status-paths";
import { safeExternalUrl } from "~/features/events/domain/url";
import { normalizeFullName } from "~/features/events/server/normalize";
import { registrationCursor } from "~/features/events/server/services/keyset";
import { safeRedirect } from "~/platform/client/navigation";
import { localeCodes } from "~/platform/i18n/locales";
import { resolveRequestLocale } from "~/platform/i18n/resolve";
import { toCsv, type CsvCell } from "~/platform/utils/csv";
import { newId } from "~/platform/utils/uuid";

const UNIT_FUZZ = { numRuns: 200 } as const;
const ORIGIN = "https://nguoivietsj.ca";
const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);
const VALID_LOCALES = new Set<string>(localeCodes);

const hostileRedirect = fc.oneof(
  fc.constantFrom(
    "//evil.example",
    "/\\evil.example",
    "https://evil.example/admin",
    "http://nguoivietsj.ca.evil.example/",
    "https://nguoivietsj.ca@evil.example/",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "%2f%2fevil.example",
    "///evil.example",
    "\t//evil.example",
    "/en/admin",
    "",
  ),
  fc.string({ maxLength: 120 }),
);

const hostileUrl = fc.oneof(
  fc.constantFrom(
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "  \tjavascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "ftp://example.com/file",
    "https://example.com/path?a=1#b",
    "http://example.com",
    "mailto:events@nguoivietsj.ca",
    "",
  ),
  fc.string({ maxLength: 120 }),
);

const csvCell: fc.Arbitrary<CsvCell> = fc.oneof(
  fc.constant(null),
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.integer(),
  fc.constantFrom(
    "=CMD|' /C calc'!A0",
    "+1+1",
    "-1+1",
    "@SUM(1+1)",
    "\t=1+1",
    "\r=1+1",
    'a"b,c\r\nd',
    "-42.5",
    "+12",
    "Nguyễn Văn Đạt",
  ),
  fc.string({ maxLength: 60 }),
);

const asciiHeader = fc.string({ maxLength: 80 }).map((s) => s.replaceAll(/[^\u0020-\u007E]/gu, ""));

describe("security and parser property fuzzing", () => {
  fcTest.prop([hostileRedirect], UNIT_FUZZ)(
    "safeRedirect never leaves the configured origin",
    (raw) => {
      const search = `?redirect=${encodeURIComponent(raw)}`;
      const result = safeRedirect(search, { origin: ORIGIN, fallback: "/en/" });

      expect(new URL(result).origin).toBe(ORIGIN);
    },
  );

  fcTest.prop([hostileUrl], UNIT_FUZZ)(
    "safeExternalUrl only permits http, https, and mailto protocols",
    (raw) => {
      const result = safeExternalUrl(raw);

      if (result !== null) {
        expect(ALLOWED_PROTOCOLS.has(new URL(result).protocol)).toBe(true);
      }
    },
  );

  fcTest.prop([fc.array(fc.array(csvCell, { minLength: 1, maxLength: 6 }), { maxLength: 8 })], {
    numRuns: 150,
  })("toCsv emits UTF-8 BOM and escapes formula cells", (rows) => {
    const csv = toCsv(rows);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);

    // Every formula-like string cell must be prefixed with an apostrophe.
    for (const row of rows) {
      for (const cell of row) {
        if (
          typeof cell === "string" &&
          /^[=+\-@\t\r]/u.test(cell) &&
          !/^[+-]?\d+(?:\.\d+)?$/u.test(cell)
        ) {
          expect(csv).toContain(`'${cell.replaceAll('"', '""')}`);
        }
      }
    }
  });

  fcTest.prop(
    [
      fc.oneof(
        fc.string({ maxLength: 700 }),
        fc
          .jsonValue()
          .map((value) =>
            new TextEncoder()
              .encode(JSON.stringify(value))
              .toBase64({ alphabet: "base64url", omitPadding: true }),
          ),
        fc.constantFrom(
          new TextEncoder()
            .encode('{"__proto__":{"polluted":true},"createdAt":"2027-01-01T00:00:00.000Z"}')
            .toBase64({ alphabet: "base64url", omitPadding: true }),
          "a".repeat(600),
          "",
        ),
      ),
    ],
    UNIT_FUZZ,
  )("registrationCursor.decode never throws on arbitrary or hostile tokens", (token) => {
    const decoded = registrationCursor.decode(token);

    if (decoded !== null) {
      expect(typeof decoded.createdAt).toBe("string");
      expect(typeof decoded.id).toBe("string");
    }
  });

  fcTest.prop(
    [
      fc
        .integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2035, 0, 1) })
        .map((ms) => new Date(ms).toISOString()),
    ],
    UNIT_FUZZ,
  )("registrationCursor round-trips valid cursors", (createdAt) => {
    const cursor = { createdAt, id: newId() };

    expect(registrationCursor.decode(registrationCursor.encode(cursor))).toEqual(cursor);
  });

  fcTest.prop([fc.jsonValue()], UNIT_FUZZ)(
    "parseForm and checkForm never throw on arbitrary JSON",
    (raw) => {
      const parsed = parseForm(raw);

      if ("form" in parsed) {
        expect(Array.isArray(checkForm(parsed.form, ["general"]))).toBe(true);
      } else {
        expect(Array.isArray(parsed.problems)).toBe(true);
      }
    },
  );

  fcTest.prop(
    [
      fc.record({
        fullName: fc.string({ maxLength: 60 }),
        email: fc.oneof(fc.constant(null), fc.string({ maxLength: 60 })),
        phone: fc.oneof(fc.constant(null), fc.string({ maxLength: 40 })),
        address: fc.constant(null),
        tickets: fc.array(
          fc.record({
            key: fc.string({ maxLength: 20 }),
            quantity: fc.integer({ min: -5, max: 20 }),
          }),
          { maxLength: 3 },
        ),
        consent: fc.constant(true as const),
        formVersion: fc.constant(1),
        answers: fc.dictionary(fc.string({ maxLength: 20 }), fc.jsonValue(), { maxKeys: 5 }),
      }),
    ],
    UNIT_FUZZ,
  )("checkRegistration never throws on arbitrary answers", (input) => {
    const result = checkRegistration(STARTER_FORM, input);

    expect(Array.isArray(result.issues)).toBe(true);
  });

  fcTest.prop([asciiHeader, asciiHeader], UNIT_FUZZ)(
    "resolveRequestLocale always returns a supported locale",
    (acceptLanguage, xLocale) => {
      const request = new Request(ORIGIN, {
        headers: { "accept-language": acceptLanguage, "x-locale": xLocale },
      });

      expect(VALID_LOCALES.has(resolveRequestLocale(request))).toBe(true);
    },
  );

  fcTest.prop(
    [
      fc.oneof(
        fc.string({ maxLength: 100 }),
        fc.constantFrom(
          "  Nguyễn   Văn   Đạt  ",
          "Đặng Thị Ánh Hồng",
          "CAFÉ\u0301\t\n  résumé",
          "   ",
        ),
      ),
    ],
    UNIT_FUZZ,
  )("normalizeFullName is idempotent, lowercase, trimmed, and strips diacritics", (raw) => {
    const normalized = normalizeFullName(raw);

    expect(normalizeFullName(normalized)).toBe(normalized);
    expect(normalized).toBe(normalized.trim());
    expect(normalized).toBe(normalized.toLowerCase());
    expect(normalized).not.toMatch(/\s{2,}/u);
    expect(normalized).not.toMatch(/\p{M}/u);
    expect(normalized).not.toContain("đ");
  });

  fcTest.prop([fc.string({ maxLength: 120 })], UNIT_FUZZ)(
    "eventSlugFromPath never returns reserved slugs",
    (pathname) => {
      const slug = eventSlugFromPath(pathname);

      if (slug !== null) {
        expect(slug).not.toBe("registration");
        expect(slug).not.toBe("status");
        expect(slug.length).toBeGreaterThan(0);
      }
    },
  );

  fcTest.prop([hostileRedirect], UNIT_FUZZ)(
    "statusViewPath always produces a safe localized path",
    (rawLocale) => {
      expect(statusViewPath(rawLocale)).toMatch(/^\/(?:en|fr|vi)\/events\/status\/view$/u);
    },
  );
});
