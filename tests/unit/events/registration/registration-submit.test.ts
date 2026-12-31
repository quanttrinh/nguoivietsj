// @boundary shared
import { describe, expect, test } from "vitest";

import { ANSWER_PROBLEMS } from "~/features/events/domain/forms/check-registration";
import {
  issueMessage,
  issuesFromError,
  mapIssues,
  successResult,
} from "~/features/events/registration/ui/form/registration-submit";

import { identityTranslator } from "../../helpers/translator";

const t = identityTranslator();

describe("registration submission helpers", () => {
  test("maps every known validation code to its exact error key", () => {
    const keys: Record<string, string> = {
      required: "engineRegistration.errors.required",
      invalid_postal_code: "engineRegistration.errors.postalCode",
      invalid_number: "engineRegistration.errors.invalidNumber",
      invalid_option: "engineRegistration.errors.invalidOption",
      duplicate_contact: "engineRegistration.errors.duplicateContact",
      invalid_value: "engineRegistration.errors.invalidValue",
    };

    for (const code of ANSWER_PROBLEMS) {
      expect(issueMessage(code, t)).toBe(keys[code]);
    }
  });

  test("keeps well-formed issues and fills in bare field refs", () => {
    const issues = issuesFromError({
      error: {
        issues: [
          { ref: "email", code: "invalid_option" },
          { ref: 42, code: "required" },
        ],
        fields: ["phone", "email", ""],
      },
    });

    expect(issues).toEqual([
      { ref: "email", code: "invalid_option" },
      { ref: "phone", code: "invalid_value" },
    ]);
  });

  test("returns no issues for malformed error envelopes", () => {
    expect(issuesFromError(null)).toEqual([]);
    expect(issuesFromError({ error: "nope" })).toEqual([]);
  });

  test("localizes issues and reports the first message", () => {
    const mapped = mapIssues(
      [
        { ref: "email", code: "invalid_option" },
        { ref: "custom.company", code: "required" },
      ],
      t,
    );

    expect(mapped).not.toBeNull();
    expect(mapped?.first).toEqual({ ref: "email", code: "invalid_option" });
    expect(mapped?.message).toBe("engineRegistration.errors.invalidOption");
    expect(mapped?.errors).toEqual({
      email: "engineRegistration.errors.invalidOption",
      "custom.company": "engineRegistration.errors.required",
    });
    expect(mapped?.issues).toHaveLength(2);
  });

  test("returns null when there are no issues to map", () => {
    expect(mapIssues([], t)).toBeNull();
  });

  test("maps a successful response into UI state", () => {
    const result = successResult({
      data: {
        registration: { id: "reg_1", statusUrl: "/status" },
        emailQueued: true,
      },
      meta: { warnings: [{ code: "warning", ref: "x", message: "m" }] },
    });

    expect(result).toEqual({
      status: "success",
      success: {
        id: "reg_1",
        statusUrl: "/status",
        emailQueued: true,
        warnings: [{ code: "warning", ref: "x", message: "m" }],
      },
    });
  });
});
