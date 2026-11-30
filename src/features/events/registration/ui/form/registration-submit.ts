// @boundary client
import { REGISTRATION_VALIDATION_CODE } from "~/features/events/domain/form-schema/constants";
import type {
  RegistrationFormIssue,
  RegistrationValidationCode,
} from "~/features/events/domain/form-schema/types";
import { apiClient, apiResponseMessage } from "~/platform/client/api/client";
import { clientLogger } from "~/platform/client/logger";
import type { ApiIssue } from "~/platform/contracts/response";
import type { Translator } from "~/platform/i18n/translate";
import { isRecord } from "~/platform/utils/records";

import type { RegistrationPayload } from "./registration-form-state";
import type { RegistrationSuccess } from "./registration-success-storage";

export type RegistrationSubmissionResult =
  | { status: "success"; success: RegistrationSuccess }
  | {
      status: "issues";
      errors: Record<string, string>;
      first: RegistrationFormIssue;
      message: string;
      issues: ApiIssue[];
    }
  | { status: "error"; message: string };

const register = apiClient.api.events[":slug"].registrations.$post;
const registerManual = apiClient.api.admin.events[":eventId"].registrations.manual.$post;

export function issueMessage(code: RegistrationValidationCode, t: Translator): string {
  switch (code) {
    case REGISTRATION_VALIDATION_CODE.required: {
      return t("engineRegistration.errors.required");
    }
    case REGISTRATION_VALIDATION_CODE.invalidEmail: {
      return t("engineRegistration.errors.email");
    }
    case REGISTRATION_VALIDATION_CODE.invalidPhone: {
      return t("engineRegistration.errors.phone");
    }
    case REGISTRATION_VALIDATION_CODE.invalidPostalCode: {
      return t("engineRegistration.errors.postalCode");
    }
    case REGISTRATION_VALIDATION_CODE.invalidNumber: {
      return t("engineRegistration.errors.invalidNumber");
    }
    case REGISTRATION_VALIDATION_CODE.invalidOption: {
      return t("engineRegistration.errors.invalidOption");
    }
    case REGISTRATION_VALIDATION_CODE.atLeastOneContact: {
      return t("engineRegistration.errors.atLeastOneContact");
    }
    case REGISTRATION_VALIDATION_CODE.confirmationRequired: {
      return t("engineRegistration.errors.confirmationRequired");
    }
    case REGISTRATION_VALIDATION_CODE.confirmationContact: {
      return t("engineRegistration.errors.confirmationContact");
    }
    case REGISTRATION_VALIDATION_CODE.confirmationMultiple: {
      return t("engineRegistration.errors.confirmationMultiple");
    }
    case REGISTRATION_VALIDATION_CODE.confirmationNotAllowed: {
      return t("engineRegistration.errors.confirmationNotAllowed");
    }
    case REGISTRATION_VALIDATION_CODE.duplicateContact: {
      return t("engineRegistration.errors.duplicateContact");
    }
    case REGISTRATION_VALIDATION_CODE.groupOneOf: {
      return t("engineRegistration.errors.groupOneOf");
    }
    case REGISTRATION_VALIDATION_CODE.groupAtLeastOne: {
      return t("engineRegistration.errors.groupAtLeastOne");
    }
    case REGISTRATION_VALIDATION_CODE.groupAllOf: {
      return t("engineRegistration.errors.groupAllOf");
    }
    case REGISTRATION_VALIDATION_CODE.ticketUnavailable: {
      return t("engineRegistration.errors.ticketUnavailable");
    }
    case REGISTRATION_VALIDATION_CODE.unknownAnswer:
    case REGISTRATION_VALIDATION_CODE.invalidValue: {
      return t("engineRegistration.errors.invalidValue");
    }
    default: {
      return t("engineRegistration.errors.invalidValue");
    }
  }
}

function isFormIssue(value: unknown): value is RegistrationFormIssue {
  return (
    typeof value === "object" &&
    value !== null &&
    "ref" in value &&
    typeof value.ref === "string" &&
    "code" in value &&
    typeof value.code === "string"
  );
}

export function issuesFromError(data: unknown): RegistrationFormIssue[] {
  if (!isRecord(data) || !isRecord(data.error)) {
    return [];
  }

  const issues = Array.isArray(data.error.issues) ? data.error.issues.filter(isFormIssue) : [];
  const known = new Set(issues.map((issue) => issue.ref));
  const fields = Array.isArray(data.error.fields) ? data.error.fields : [];

  return [
    ...issues,
    ...fields
      .filter((ref): ref is string => typeof ref === "string" && ref.length > 0 && !known.has(ref))
      .map((ref) => ({ ref, code: REGISTRATION_VALIDATION_CODE.invalidValue })),
  ];
}

export function mapIssues(
  issues: readonly RegistrationFormIssue[],
  t: Translator,
): {
  errors: Record<string, string>;
  first: RegistrationFormIssue;
  message: string;
  issues: ApiIssue[];
} | null {
  const first = issues[0];

  if (first === undefined) {
    return null;
  }

  const errors: Record<string, string> = {};
  const localized: ApiIssue[] = [];

  for (const issue of issues) {
    const message = issueMessage(issue.code, t);

    errors[issue.ref] = message;
    localized.push({ code: issue.code, ref: issue.ref, message });
  }

  return { errors, first, message: issueMessage(first.code, t), issues: localized };
}

async function failureResult(
  response: { ok: false; json: () => Promise<unknown> },
  t: Translator,
): Promise<RegistrationSubmissionResult> {
  const data: unknown = await response.json();
  const mapped = mapIssues(issuesFromError(data), t);

  if (mapped !== null) {
    return { status: "issues", ...mapped };
  }

  return {
    status: "error",
    message: apiResponseMessage(data, t("engineRegistration.errors.submit")),
  };
}

export function successResult(data: {
  data: {
    registration: { id: string; statusUrl?: string };
    emailQueued: boolean;
  };
  meta?: { warnings?: ApiIssue[] | undefined };
}): RegistrationSubmissionResult {
  return {
    status: "success",
    success: {
      id: data.data.registration.id,
      statusUrl: data.data.registration.statusUrl,
      emailQueued: data.data.emailQueued,
      warnings: data.meta?.warnings ?? [],
    },
  };
}

export async function postRegistration(
  slug: string,
  payload: RegistrationPayload,
  t: Translator,
): Promise<RegistrationSubmissionResult> {
  try {
    const { turnstileToken, ...body } = payload;
    const response = await register({
      param: { slug },
      json: body,
      ...(turnstileToken.length > 0 ? { header: { "x-turnstile-token": turnstileToken } } : {}),
    });

    if (!response.ok) {
      return await failureResult(response, t);
    }

    return successResult(await response.json());
  } catch (error) {
    clientLogger.error(error);
    return { status: "error", message: t("engineRegistration.errors.submit") };
  }
}

export async function postStaffRegistration(
  eventId: string,
  payload: RegistrationPayload,
  t: Translator,
): Promise<RegistrationSubmissionResult> {
  try {
    const { turnstileToken: _, ...body } = payload;
    const response = await registerManual({
      param: { eventId },
      json: body,
    });

    if (!response.ok) {
      return await failureResult(response, t);
    }

    return successResult(await response.json());
  } catch (error) {
    clientLogger.error(error);
    return { status: "error", message: t("engineRegistration.errors.submit") };
  }
}
