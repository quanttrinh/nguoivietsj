import { describe, expect, test } from "vitest";

import { safeRedirect } from "~/platform/client/navigation";

const ORIGIN = "https://example.com";
const FALLBACK = "/vi/admin";
const FALLBACK_URL = `${ORIGIN}${FALLBACK}`;

function redirect(value: string) {
  return safeRedirect(`?redirect=${encodeURIComponent(value)}`, {
    origin: ORIGIN,
    fallback: FALLBACK,
  });
}

describe("safeRedirect", () => {
  test("uses the fallback when no redirect is present", () => {
    expect(safeRedirect("", { origin: ORIGIN, fallback: FALLBACK })).toBe(FALLBACK_URL);
  });

  test("keeps a same-origin absolute URL including hash", () => {
    expect(redirect("https://example.com/vi/events/123?tab=foo#details")).toBe(
      `${ORIGIN}/vi/events/123?tab=foo#details`,
    );
  });

  test("keeps a same-origin relative URL including hash", () => {
    expect(redirect("/vi/events/123?tab=foo#details")).toBe(
      `${ORIGIN}/vi/events/123?tab=foo#details`,
    );
  });

  test("rejects a cross-origin redirect", () => {
    expect(redirect("https://evil.example/vi/admin")).toBe(FALLBACK_URL);
  });

  test.for(["/.//evil.example/login", "//evil.example", String.raw`/\\evil.example`])(
    "never leaves the site for %s",
    (value) => {
      const target = redirect(value);

      expect(new URL(target, ORIGIN).origin).toBe(ORIGIN);
    },
  );

  test("does not throw on a malformed redirect", () => {
    expect(redirect("http://[")).toBe(FALLBACK_URL);
  });
});
