// @boundary client
import {
  ANSWER_PROBLEMS,
  type AnswerIssue,
} from "~/features/events/domain/forms/check-registration";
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
      first: AnswerIssue;
      message: string;
      issues: ApiIssue[];
    }
  | { status: "error"; message: string };

const register = apiClient.api.events[":slug"].registrations.$post;
const registerManual = apiClient.api.admin.events[":eventId"].registrations.manual.$post;

export function issueMessage(code: AnswerIssue["code"], t: Translator): string {
  const messages: Record<AnswerIssue["code"], string> = {
    required: t("engineRegistration.errors.required"),
    invalid_postal_code: t("engineRegistration.errors.postalCode"),
    invalid_number: t("engineRegistration.errors.invalidNumber"),
    invalid_option: t("engineRegistration.errors.invalidOption"),
    invalid_value: t("engineRegistration.errors.invalidValue"),
    duplicate_contact: t("engineRegistration.errors.duplicateContact"),
  };

  return messages[code];
}

function isFormIssue(value: unknown): value is AnswerIssue {
  return (
    typeof value === "object" &&
    value !== null &&
    "ref" in value &&
    typeof value.ref === "string" &&
    "code" in value &&
    ANSWER_PROBLEMS.some((code) => code === value.code)
  );
}

export function issuesFromError(data: unknown): AnswerIssue[] {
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
      .map((ref) => ({ ref, code: "invalid_value" as const })),
  ];
}

export function mapIssues(
  issues: readonly AnswerIssue[],
  t: Translator,
): {
  errors: Record<string, string>;
  first: AnswerIssue;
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
