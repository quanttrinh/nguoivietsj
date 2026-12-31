// @boundary client
import {
  addressRef,
  answerRef,
  ticketRef,
} from "~/features/events/domain/forms/check-registration";
import { type CustomQuestion, isCustom, questionsOf } from "~/features/events/domain/forms/form";
import type { PublicForm } from "~/features/events/domain/forms/public-form";
import { type FormAnswers, visibleQuestions } from "~/features/events/domain/forms/visibility";
import { REGISTRATION_SOURCE } from "~/features/events/domain/registration";
import { focusControl } from "~/platform/client/form-controls";

export const DEFAULT_COUNTRY = "CA";

type ContactPayload =
  | { kind: "email"; email: string }
  | { kind: "phone"; phone: string }
  | {
      kind: "mail";
      addressLine1: string;
      addressLine2: string | null;
      city: string;
      province: string;
      postalCode: string;
      country: string;
    };

export interface RegistrationPayload {
  fullName: string;
  contacts: ContactPayload[];
  tickets: { key: string; quantity: number }[];
  consent: true;
  formVersion: number;
  turnstileToken: string;
  answers: Record<string, unknown>;
  metadata: { locale: string; source: string };
}

/** Each choice of a "choose several" question is its own checkbox. */
export const choiceName = (key: string, value: string) => `${answerRef(key)}.${value}`;

function readText(data: FormData, name: string): string {
  const value = data.get(name);

  return typeof value === "string" ? value.trim() : "";
}

function readAnswer(data: FormData, question: CustomQuestion): unknown {
  const name = answerRef(question.key);

  if (question.type === "checkbox") {
    return data.has(name);
  }

  if (question.type === "checkboxes") {
    return question.options
      .map((option) => option.value)
      .filter((value) => data.has(choiceName(question.key, value)));
  }

  const text = readText(data, name);

  return question.type === "number" && text !== "" ? Number(text) : text;
}

/** Answers and tickets as they are on the page now. */
export function readAnswers({ form, tickets }: PublicForm, data: FormData): FormAnswers {
  const custom = questionsOf(form).filter((question) => isCustom(question));

  return {
    answers: Object.fromEntries(
      custom.map((question) => [question.key, readAnswer(data, question)]),
    ),
    tickets: tickets.map(({ key }) => ({ key, quantity: Number(readText(data, ticketRef(key))) })),
  };
}

/** Answers before the page has any fields to read. */
export const initialAnswers = ({ tickets }: PublicForm): FormAnswers => ({
  answers: {},
  tickets: tickets.map(({ defaultQuantity, key }) => ({ key, quantity: defaultQuantity })),
});

function readContacts(data: FormData): ContactPayload[] {
  const email = readText(data, "email");
  const phone = readText(data, "phone");
  const address = (part: string) => readText(data, addressRef(part));
  const contacts: ContactPayload[] = [];

  if (email !== "") {
    contacts.push({ kind: "email", email });
  }

  if (phone !== "") {
    contacts.push({ kind: "phone", phone });
  }

  if (
    ["addressLine1", "addressLine2", "city", "province", "postalCode"].some(
      (part) => address(part) !== "",
    )
  ) {
    contacts.push({
      kind: "mail",
      addressLine1: address("addressLine1"),
      addressLine2: address("addressLine2") || null,
      city: address("city"),
      province: address("province"),
      postalCode: address("postalCode").toUpperCase(),
      country: address("country").toUpperCase() || DEFAULT_COUNTRY,
    });
  }

  return contacts;
}

export function buildPayload(publicForm: PublicForm, data: FormData): RegistrationPayload {
  const current = readAnswers(publicForm, data);
  const visible = [...visibleQuestions(publicForm.form, current)];
  const answers = visible
    .filter((question) => isCustom(question))
    .map(({ key }): [string, unknown] => [key, current.answers[key]])
    .filter(([, value]) => value !== "" && value !== false);

  return {
    fullName: readText(data, "fullName"),
    contacts: readContacts(data),
    tickets: [...current.tickets],
    consent: true,
    formVersion: publicForm.formVersion,
    turnstileToken: readText(data, "turnstileToken"),
    answers: Object.fromEntries(answers),
    metadata: { locale: publicForm.locale, source: REGISTRATION_SOURCE },
  };
}

/** Move to the field a problem is about. */
export function focusRegistrationField(form: HTMLFormElement, ref: string): void {
  const field = form.querySelector(`[data-field-ref="${CSS.escape(ref)}"]`);

  focusControl(
    field?.querySelector<HTMLElement>(
      "qui-input, qui-textarea, qui-number-input, qui-select, qui-radio-group, qui-checkbox",
    ) ?? null,
  );
}
