// @boundary shared
import { describe, expect, test } from "vitest";

import { REGISTRATION_VALIDATION_CODE } from "~/features/events/domain/form-schema/constants";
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
      invalid_email: "engineRegistration.errors.email",
      invalid_phone: "engineRegistration.errors.phone",
      invalid_postal_code: "engineRegistration.errors.postalCode",
      invalid_number: "engineRegistration.errors.invalidNumber",
      invalid_option: "engineRegistration.errors.invalidOption",
      at_least_one_contact: "engineRegistration.errors.atLeastOneContact",
      confirmation_required: "engineRegistration.errors.confirmationRequired",
      confirmation_contact: "engineRegistration.errors.confirmationContact",
      confirmation_multiple: "engineRegistration.errors.confirmationMultiple",
      confirmation_not_allowed: "engineRegistration.errors.confirmationNotAllowed",
      duplicate_contact: "engineRegistration.errors.duplicateContact",
      group_one_of: "engineRegistration.errors.groupOneOf",
      group_at_least_one: "engineRegistration.errors.groupAtLeastOne",
      group_all_of: "engineRegistration.errors.groupAllOf",
      ticket_unavailable: "engineRegistration.errors.ticketUnavailable",
      unknown_answer: "engineRegistration.errors.invalidValue",
      invalid_value: "engineRegistration.errors.invalidValue",
    };

    for (const code of Object.values(REGISTRATION_VALIDATION_CODE)) {
      expect(issueMessage(code, t)).toBe(keys[code]);
    }
  });

  test("keeps well-formed issues and fills in bare field refs", () => {
    const issues = issuesFromError({
      error: {
        issues: [
          { ref: "contact.email", code: "invalid_email" },
          { ref: 42, code: "required" },
        ],
        fields: ["contact.phone", "contact.email", ""],
      },
    });

    expect(issues).toEqual([
      { ref: "contact.email", code: "invalid_email" },
      { ref: "contact.phone", code: "invalid_value" },
    ]);
  });

  test("returns no issues for malformed error envelopes", () => {
    expect(issuesFromError(null)).toEqual([]);
    expect(issuesFromError({ error: "nope" })).toEqual([]);
  });

  test("localizes issues and reports the first message", () => {
    const mapped = mapIssues(
      [
        { ref: "contact.email", code: "invalid_email" },
        { ref: "custom.company", code: "required" },
      ],
      t,
    );

    expect(mapped).not.toBeNull();
    expect(mapped?.first).toEqual({ ref: "contact.email", code: "invalid_email" });
    expect(mapped?.message).toBe("engineRegistration.errors.email");
    expect(mapped?.errors).toEqual({
      "contact.email": "engineRegistration.errors.email",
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
