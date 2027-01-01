import { describe, expect, test } from "vitest";

import { safeExternalUrl, safeHttpsUrl } from "~/features/events/domain/url";

describe("safeExternalUrl", () => {
  test("allows http, https, and mailto", () => {
    expect(safeExternalUrl("https://example.com/a")).toBe("https://example.com/a");
    expect(safeExternalUrl("http://example.com/a")).toBe("http://example.com/a");
    expect(safeExternalUrl("mailto:a@example.com")).toBe("mailto:a@example.com");
  });

  test("rejects script, data, and relative URLs", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeExternalUrl("/events")).toBeNull();
    expect(safeExternalUrl("")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});

describe("safeHttpsUrl", () => {
  test("allows valid https URLs and trims whitespace", () => {
    expect(safeHttpsUrl("  https://docs.google.com/forms/d/e/123/viewform?embedded=true  ")).toBe(
      "https://docs.google.com/forms/d/e/123/viewform?embedded=true",
    );
  });

  test("rejects non-https, credentialed, and invalid URLs", () => {
    expect(safeHttpsUrl("http://example.com/form")).toBeNull();
    expect(safeHttpsUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpsUrl("data:text/html,hi")).toBeNull();
    expect(safeHttpsUrl("mailto:a@example.com")).toBeNull();
    expect(safeHttpsUrl("https://user:pass@example.com/form")).toBeNull();
    expect(safeHttpsUrl("")).toBeNull();
    expect(safeHttpsUrl(null)).toBeNull();
  });
});
