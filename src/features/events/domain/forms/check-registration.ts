import { LIMITS } from "~/features/events/domain/limits";
import type { RegistrationInput } from "~/features/events/domain/types";

import { type CustomQuestion, type Form, isCustom } from "./form";
import { visibleQuestions } from "./visibility";

export const ANSWER_PROBLEMS = [
  "required",
  "invalid_postal_code",
  "invalid_phone",
  "invalid_number",
  "invalid_option",
  "invalid_value",
] as const;

/** `ref` is the name of the field on the page. */
export interface AnswerIssue {
  ref: string;
  code: (typeof ANSWER_PROBLEMS)[number];
}

export function answerRef(key: string) {
  return `answers.${key}`;
}
export function ticketRef(key: string) {
  return `tickets.${key}`;
}
export function addressRef(part: string) {
  return `address.${part}`;
}

const POSTAL_CODE = /^[A-Z]\d[A-Z] \d[A-Z]\d$/u;

/** The longest answer a text question takes. */
export function textLimit({ type, maxLength }: Extract<CustomQuestion, { type: `text${string}` }>) {
  return maxLength ?? LIMITS.form[type === "text" ? "shortText" : "answerText"];
}

function isAnswered(value: unknown) {
  return (
    value !== undefined &&
    value !== null &&
    value !== false &&
    value !== "" &&
    !(Array.isArray(value) && value.length === 0)
  );
}

/** Check one given answer, or return null when it is fine. */
function answerProblem(question: CustomQuestion, value: unknown): AnswerIssue["code"] | null {
  switch (question.type) {
    case "text":
    case "textarea": {
      return typeof value === "string" && value.length <= textLimit(question)
        ? null
        : "invalid_value";
    }
    case "number": {
      const isValid =
        typeof value === "number" &&
        (question.decimals === true ? Number.isFinite(value) : Number.isInteger(value)) &&
        value >= (question.min ?? -Infinity) &&
        value <= (question.max ?? Infinity);

      return isValid ? null : "invalid_number";
    }
    case "select":
    case "radio": {
      return question.options.some((option) => option.value === value) ? null : "invalid_option";
    }
    case "checkboxes": {
      const chosen: unknown[] = Array.isArray(value) ? value : [value];
      const known = question.options.filter((option) => chosen.includes(option.value));

      return known.length === chosen.length ? null : "invalid_option";
    }
    case "checkbox": {
      return value === true ? null : "invalid_value";
    }
    default: {
      return question satisfies never;
    }
  }
}

type ContactInput = Pick<RegistrationInput, "address" | "email" | "phone">;

export interface CheckedRegistration {
  issues: AnswerIssue[];
  /** Only the questions that were shown. */
  answers: Record<string, unknown>;
  contact: ContactInput;
}

/** Check a registration against its form, and drop anything the person wasn't asked. */
export function checkRegistration(form: Form, input: RegistrationInput): CheckedRegistration {
  const issues: AnswerIssue[] = [];
  const answers: Record<string, unknown> = {};
  const contact: ContactInput = {};

  function checkGiven(value: unknown, ref: string, isRequired: boolean) {
    if (value == null && isRequired) {
      issues.push({ ref, code: "required" });
    }
  }

  for (const question of visibleQuestions(form, input)) {
    if (question.type === "email") {
      contact.email = input.email ?? null;
      checkGiven(input.email, "email", true);
    } else if (question.type === "phone") {
      contact.phone = input.phone ?? null;
      checkGiven(input.phone, "phone", question.required === true);
    } else if (question.type === "address") {
      const address = input.address ?? null;
      contact.address = address;
      checkGiven(address, addressRef("addressLine1"), question.required === true);

      if (address !== null && !POSTAL_CODE.test(address.postalCode.trim().toUpperCase())) {
        issues.push({ ref: addressRef("postalCode"), code: "invalid_postal_code" });
      }
    } else if (isCustom(question)) {
      const given = input.answers[question.key];
      const value = typeof given === "string" ? given.trim() : given;
      const ref = answerRef(question.key);

      if (isAnswered(value)) {
        const code = answerProblem(question, value);
        answers[question.key] = value;

        if (code !== null) {
          issues.push({ ref, code });
        }
      } else if (question.required === true) {
        issues.push({ ref, code: "required" });
      }
    }
  }

  return { issues, answers, contact };
}
