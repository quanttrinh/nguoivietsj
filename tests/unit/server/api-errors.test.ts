import { Hono } from "hono";
import { describe, expect, test } from "vitest";

import {
  apiError,
  messageFor,
  type LocalizedApiErrorOptions,
} from "~/platform/server/api/helpers/responses/api-error-factory";
import type { ApiCode } from "~/platform/server/api/messages";

function app(code: ApiCode, status: 400 | 404, options: LocalizedApiErrorOptions = {}) {
  return new Hono().get("/x", (ctx) => apiError(ctx, code, status, options));
}

async function errorBody(response: Response): Promise<{ error: { message: string } }> {
  const body: unknown = await response.json();

  if (
    typeof body !== "object" ||
    body === null ||
    !("error" in body) ||
    typeof body.error !== "object" ||
    body.error === null ||
    !("message" in body.error) ||
    typeof body.error.message !== "string"
  ) {
    throw new Error("Expected an error envelope with a message");
  }

  return { error: { message: body.error.message } };
}

describe("locale-aware API errors", () => {
  test("shared errors follow x-locale", async () => {
    const res = await app("not_found", 404).request("/x", {
      headers: { "x-locale": "fr" },
    });
    const body = await errorBody(res);

    expect(body.error.message).toBe("Introuvable.");
    expect(res.headers.get("vary")).toContain("X-Locale");
  });

  test("event errors follow x-locale", async () => {
    const res = await app("event_not_found", 404).request("/x", {
      headers: { "x-locale": "vi" },
    });
    const body = await errorBody(res);

    expect(body.error.message).toBe("Không tìm thấy sự kiện.");
  });

  // Untyped codes are rejected by ApiCode; the dynamic-code fallback chain is
  // covered by the catalog test in tests/integration/api/middleware.test.ts.
  // The generic code itself resolves to the localized generic message.
  test("generic codes use the localized generic message", async () => {
    const res = await app("generic_error", 400).request("/x", {
      headers: { "x-locale": "fr" },
    });
    const body = await errorBody(res);

    expect(body.error.message).toBe("Une erreur est survenue.");
    expect(body.error.message).not.toBe("Something went wrong.");
  });

  test("codes without a distinct message use the localized shared generic", async () => {
    const cases = [
      ["fr", "Une erreur est survenue."],
      ["vi", "Đã xảy ra lỗi."],
    ] as const;
    const results = await Promise.all(
      cases.map(async ([locale, message]) => {
        const res = await app("internal_server_error", 400).request("/x", {
          headers: { "x-locale": locale },
        });

        return { message, body: await errorBody(res) };
      }),
    );

    for (const { message, body } of results) {
      expect(body.error.message).toBe(message);
    }
  });

  test("messageFor resolves typed codes to localized messages", () => {
    expect(messageFor("generic_error", "fr")).toBe("Une erreur est survenue.");
    expect(messageFor("event_not_found", "vi")).toBe("Không tìm thấy sự kiện.");
  });

  test("blank explicit messages fall back to a localized message", async () => {
    const res = await app("generic_error", 400, { message: "  " }).request("/x", {
      headers: { "x-locale": "fr" },
    });
    const body = await errorBody(res);

    expect(body.error.message).toBe("Une erreur est survenue.");
  });

  test("defaults to the configured default locale", async () => {
    const res = await app("not_found", 404).request("/x");
    const body = await errorBody(res);

    expect(body.error.message).toBe("Not found.");
  });

  test("catalog gaps return a human message, not the raw code", async () => {
    const res = await app("event_invalid_payload", 400).request("/x", {
      headers: { "x-locale": "fr" },
    });
    const body = await errorBody(res);

    expect(body.error.message).toBe("Certains champs sont invalides.");
  });
});
