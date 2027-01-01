import { DEFAULT_COUNTRY } from "~/features/events/domain/defaults";
import {
  addressRef,
  answerRef,
  ticketRef,
} from "~/features/events/domain/forms/check-registration";
import { type CustomQuestion, isCustom, questionsOf } from "~/features/events/domain/forms/form";
import type { PublicForm } from "~/features/events/domain/forms/public-form";
import { type FormAnswers, visibleQuestions } from "~/features/events/domain/forms/visibility";
import type { AddressInput } from "~/features/events/domain/types";
import { focusControl } from "~/platform/client/form-controls";
import { defaultLocale, isLocale, type Locale } from "~/platform/i18n/locales";

export interface RegistrationPayload {
  fullName: string;
  email: string | null;
  phone: string | null;
  address: AddressInput | null;
  tickets: { key: string; quantity: number }[];
  consent: true;
  formVersion: number;
  turnstileToken: string;
  answers: Record<string, unknown>;
  locale: Locale;
}

/** Each choice of a "choose several" question is its own checkbox. */
export function choiceName(key: string, value: string) {
  return `${answerRef(key)}.${value}`;
}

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
export function initialAnswers({ tickets }: PublicForm): FormAnswers {
  return {
    answers: {},
    tickets: tickets.map(({ defaultQuantity, key }) => ({ key, quantity: defaultQuantity })),
  };
}

function readAddress(data: FormData): AddressInput | null {
  function part(name: string) {
    return readText(data, addressRef(name));
  }
  const parts = ["addressLine1", "addressLine2", "city", "province", "postalCode"];

  return parts.every((name) => part(name) === "")
    ? null
    : {
        line1: part("addressLine1"),
        line2: part("addressLine2") || null,
        city: part("city"),
        province: part("province"),
        postalCode: part("postalCode").toUpperCase(),
        country: part("country").toUpperCase() || DEFAULT_COUNTRY,
      };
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
    email: readText(data, "email") || null,
    phone: readText(data, "phone") || null,
    address: readAddress(data),
    tickets: [...current.tickets],
    consent: true,
    formVersion: publicForm.formVersion,
    turnstileToken: readText(data, "turnstileToken"),
    answers: Object.fromEntries(answers),
    locale: isLocale(publicForm.locale) ? publicForm.locale : defaultLocale,
  };
}

/** Move to the field a problem is about. */
export function focusRegistrationField(form: HTMLFormElement, ref: string): void {
  const field = form.querySelector(`[data-field-ref="${CSS.escape(ref)}"]`);

  void focusControl(
    field?.querySelector<HTMLElement>(
      "qui-input, qui-textarea, qui-number-input, qui-select, qui-radio-group, qui-checkbox",
    ) ?? null,
  );
}
