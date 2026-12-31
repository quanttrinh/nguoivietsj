// @boundary shared
import { LIMITS } from "~/features/events/domain/limits";
import type { ContactInput, RegistrationInput } from "~/features/events/domain/types";

import { type CustomQuestion, type Form, isCustom } from "./form";
import { visibleQuestions } from "./visibility";

export const ANSWER_PROBLEMS = [
  "required",
  "invalid_postal_code",
  "invalid_number",
  "invalid_option",
  "invalid_value",
  "duplicate_contact",
] as const;

/** `ref` is the name of the field on the page. */
export interface AnswerIssue {
  ref: string;
  code: (typeof ANSWER_PROBLEMS)[number];
}

export const answerRef = (key: string) => `answers.${key}`;
export const ticketRef = (key: string) => `tickets.${key}`;
export const addressRef = (part: string) => `address.${part}`;

const POSTAL_CODE = /^[A-Z]\d[A-Z] \d[A-Z]\d$/u;

/** The longest answer a text question takes. */
export const textLimit = ({
  type,
  maxLength,
}: Extract<CustomQuestion, { type: `text${string}` }>) =>
  maxLength ?? LIMITS.form[type === "text" ? "shortText" : "answerText"];

const isAnswered = (value: unknown) =>
  value !== undefined &&
  value !== null &&
  value !== false &&
  value !== "" &&
  !(Array.isArray(value) && value.length === 0);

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

function addressIssues(contact: ContactInput): AnswerIssue[] {
  return contact.kind !== "mail" || POSTAL_CODE.test(contact.postalCode.trim().toUpperCase())
    ? []
    : [{ ref: addressRef("postalCode"), code: "invalid_postal_code" }];
}

export interface CheckedRegistration {
  issues: AnswerIssue[];
  /** Only the questions that were shown. */
  answers: Record<string, unknown>;
  contacts: ContactInput[];
}

/** Check a registration against its form, and drop anything the person wasn't asked. */
export function checkRegistration(form: Form, input: RegistrationInput): CheckedRegistration {
  const issues: AnswerIssue[] = [];
  const answers: Record<string, unknown> = {};
  const contacts: ContactInput[] = [];

  function checkContact(kind: ContactInput["kind"], ref: string, isRequired: boolean) {
    const [contact, ...others] = input.contacts.filter((item) => item.kind === kind);

    if (contact !== undefined) {
      contacts.push(contact);
      issues.push(...addressIssues(contact));
    } else if (isRequired) {
      issues.push({ ref, code: "required" });
    }

    if (others.length > 0) {
      issues.push({ ref, code: "duplicate_contact" });
    }
  }

  for (const question of visibleQuestions(form, input)) {
    if (question.type === "email") {
      checkContact("email", "email", true);
    } else if (question.type === "phone") {
      checkContact("phone", "phone", question.required === true);
    } else if (question.type === "address") {
      checkContact("mail", addressRef("addressLine1"), question.required === true);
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

  return { issues, answers, contacts };
}
