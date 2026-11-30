import { describe, expect, test } from "vitest";

import { localizeAuthResponse } from "~/features/auth/server/api/auth";
import { resolveRequestLocale } from "~/platform/i18n/resolve";
import { messageFor } from "~/platform/server/api/helpers/responses/api-error-factory";

import enMessages from "../../../../translations/en.json";
import frMessages from "../../../../translations/fr.json";
import viMessages from "../../../../translations/vi.json";

function authLocale(inputRequest: Request): string {
  return resolveRequestLocale(inputRequest, { allowQuery: true });
}

function request(url: string, headers?: HeadersInit): Request {
  return new Request(url, headers === undefined ? {} : { headers });
}

function jsonResponse(body: unknown, status = 400): Response {
  return Response.json(body, { status });
}

describe("auth locale resolution", () => {
  test("prefers an explicit supported query locale", () => {
    expect(
      authLocale(
        request("https://example.com/api/auth/sign-in?locale=fr", {
          "accept-language": "vi",
        }),
      ),
    ).toBe("fr");
  });

  test("falls back to X-Locale", () => {
    expect(
      authLocale(
        request("https://example.com/api/auth/sign-in", {
          "x-locale": "vi",
          "accept-language": "fr",
        }),
      ),
    ).toBe("vi");
  });

  test("uses Accept-Language with regional fallback", () => {
    expect(
      authLocale(
        request("https://example.com/api/auth/sign-in", {
          "accept-language": "fr-CA,fr;q=0.9,en;q=0.8",
        }),
      ),
    ).toBe("fr");
  });

  test("orders Accept-Language by q value", () => {
    expect(
      authLocale(
        request("https://example.com/api/auth/sign-in", {
          "accept-language": "en;q=0.9, fr;q=1",
        }),
      ),
    ).toBe("fr");
  });

  test("defaults to the configured default locale", () => {
    expect(authLocale(request("https://example.com/api/auth/sign-in"))).toBe("en");
  });
});

describe("localizeAuthResponse", () => {
  test("adds a localized message to a Better Auth code body", async () => {
    const response = await localizeAuthResponse(
      jsonResponse({ code: "INVALID_EMAIL_OR_PASSWORD" }, 401),
      request("https://example.com/api/auth/sign-in", { "x-locale": "vi" }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      code: "INVALID_EMAIL_OR_PASSWORD",
      message: "Email hoặc mật khẩu không đúng.",
    });
    expect(response.headers.get("vary")).toContain("Accept-Language");
  });

  test("localizes an OTP error code", async () => {
    const response = await localizeAuthResponse(
      jsonResponse({ code: "INVALID_OTP", message: "Invalid OTP" }, 400),
      request("https://example.com/api/auth/sign-in/email-otp", { "x-locale": "vi" }),
    );

    await expect(response.json()).resolves.toEqual({
      code: "INVALID_OTP",
      message: "Mã không hợp lệ. Vui lòng thử lại.",
    });
  });

  test("localizes a bare 429 body", async () => {
    const response = await localizeAuthResponse(
      jsonResponse({ message: "Too many requests. Please try again later." }, 429),
      request("https://example.com/api/auth/sign-in", { "x-locale": "fr" }),
    );

    await expect(response.json()).resolves.toEqual({
      message: "Trop de requêtes. Réessayez plus tard.",
    });
  });

  test("localizes an error-string body", async () => {
    const response = await localizeAuthResponse(
      jsonResponse({ error: "not_found" }, 404),
      request("https://example.com/api/auth/sign-in?locale=fr"),
    );

    await expect(response.json()).resolves.toEqual({ error: "not_found", message: "Introuvable." });
  });

  test("keeps an authored message", async () => {
    const response = await localizeAuthResponse(
      jsonResponse({ error: "not_found", message: "Custom" }, 404),
      request("https://example.com/api/auth/sign-in?locale=fr"),
    );

    await expect(response.json()).resolves.toEqual({ error: "not_found", message: "Custom" });
  });

  test("returns a still-readable response when a JSON body is malformed", async () => {
    const malformed = new Response('{ "code": ', {
      status: 500,
      headers: { "content-type": "application/json" },
    });
    const result = await localizeAuthResponse(
      malformed,
      request("https://example.com/api/auth/get-session"),
    );

    await expect(result.text()).resolves.toBe('{ "code": ');
  });

  test("returns the original response on a pass-through path", async () => {
    const authored = jsonResponse({ error: "not_found", message: "Custom" }, 404);
    authored.headers.set("content-length", "999");
    const result = await localizeAuthResponse(
      authored,
      request("https://example.com/api/auth/sign-in?locale=fr"),
    );

    expect(result).toBe(authored);
    expect(result.headers.get("content-length")).toBe("999");
  });

  test("passes through successes and non-JSON responses", async () => {
    const success = jsonResponse({ status: "success" }, 200);
    const plain = new Response("plain", { status: 500, headers: { "content-type": "text/plain" } });
    const req = request("https://example.com/api/auth/get-session");

    expect(await localizeAuthResponse(success, req)).toBe(success);
    expect(await localizeAuthResponse(plain, req)).toBe(plain);
  });
});

describe("generated API message catalog", () => {
  test("matches authored dictionaries for every code and locale", () => {
    const all = { en: enMessages, fr: frMessages, vi: viMessages };

    for (const locale of ["en", "fr", "vi"] as const) {
      const expected = all[locale].sharedApiMessages;

      expect(messageFor("not_found", locale)).toBe(expected.not_found);
      expect(messageFor("INVALID_EMAIL_OR_PASSWORD", locale)).toBe(
        expected.INVALID_EMAIL_OR_PASSWORD,
      );
      expect(messageFor("INVALID_OTP", locale)).toBe(expected.INVALID_OTP);
      expect(messageFor("OTP_EXPIRED", locale)).toBe(expected.OTP_EXPIRED);
      expect(messageFor("TOO_MANY_ATTEMPTS", locale)).toBe(expected.TOO_MANY_ATTEMPTS);
    }
  });
});
