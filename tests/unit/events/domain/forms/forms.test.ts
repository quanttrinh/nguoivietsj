import { describe, expect, test } from "vitest";

import { checkForm, parseForm } from "~/features/events/domain/forms/check-form";
import { checkRegistration } from "~/features/events/domain/forms/check-registration";
import type { Form, Question, ShowRule } from "~/features/events/domain/forms/form";
import { EXAMPLE_FORM, STARTER_FORM } from "~/features/events/domain/forms/starter";
import type { RegistrationInput } from "~/features/events/domain/types";

const LABEL = { en: "Label" };
const TICKETS = ["general"];
const BUILT_IN: Question[] = [{ type: "name" }, { type: "email" }, { type: "tickets" }];

/** A form with the required questions around the given ones. */
const formWith = (...questions: Question[]): Form => ({
  version: 5,
  sections: [{ questions: [...BUILT_IN, ...questions, { type: "consent" }] }],
});

const problems = (...questions: Question[]) =>
  checkForm(formWith(...questions), TICKETS).map((problem) => problem.message);

const EMAIL = {
  kind: "email",
  email: "person@example.com",
  label: null,
  isPrimary: true,
  isConfirmation: false,
  value: {},
} as const;

function check(form: Form, answers: Record<string, unknown>, changes?: Partial<RegistrationInput>) {
  return checkRegistration(form, {
    fullName: "Person",
    contacts: [EMAIL],
    tickets: [{ key: "general", quantity: 1 }],
    consent: true,
    formVersion: 1,
    answers,
    metadata: {},
    ...changes,
  });
}

const FIELD = { key: "field", label: LABEL };
const VOLUNTEER = { type: "checkbox", key: "volunteer", label: LABEL } satisfies Question;
const SHIFT = {
  type: "radio",
  key: "shift",
  label: LABEL,
  required: true,
  options: [
    { value: "am", label: LABEL },
    { value: "pm", label: LABEL },
  ],
  showWhen: [{ question: "volunteer", is: [true] }],
} satisfies Question;

describe("form documents", () => {
  test("the starter and example forms can be published", () => {
    for (const form of [STARTER_FORM, EXAMPLE_FORM]) {
      expect(parseForm(form)).toEqual({ form });
      expect(checkForm(form, TICKETS)).toEqual([]);
    }
  });

  test("points at an unknown setting", () => {
    const form = { version: 5, sections: [{ questions: [{ type: "name", requird: true }] }] };

    expect(parseForm(form)).toMatchObject({
      problems: [{ path: "sections[0].questions[0].requird" }],
    });
  });

  test("needs each required question once", () => {
    const form: Form = { version: 5, sections: [{ questions: [...BUILT_IN, { type: "name" }] }] };

    expect(checkForm(form, TICKETS).map((problem) => problem.message)).toEqual([
      'needs exactly one "name" question',
      'needs exactly one "consent" question',
    ]);
  });

  test("only lets a rule use earlier questions, real choices and real tickets", () => {
    const text: Question = { type: "text", key: "note", label: LABEL };
    const after = (rule: ShowRule): Question => ({
      ...VOLUNTEER,
      key: "last",
      showWhen: [rule],
    });

    expect(problems(VOLUNTEER, SHIFT)).toEqual([]);
    expect(problems(SHIFT, VOLUNTEER)).toEqual(["can only use a question above it: volunteer"]);
    expect(problems(text, after({ question: "note", is: ["x"] }))).toEqual([
      "can only use a question with choices: note",
    ]);
    expect(problems(VOLUNTEER, SHIFT, after({ question: "shift", is: ["night"] }))).toEqual([
      "uses an answer that doesn't exist: night",
    ]);
    expect(problems(after({ ticket: "vip" }))).toEqual(["uses an unknown ticket: vip"]);
  });

  test("finds repeated keys and options, empty text and impossible ranges", () => {
    const option = { value: "a", label: LABEL };

    expect(problems(VOLUNTEER, VOLUNTEER)).toEqual(["uses a key twice: volunteer"]);
    expect(
      problems({ type: "select", key: "size", label: {}, options: [option, option] }),
    ).toHaveLength(2);
    expect(problems({ type: "number", key: "age", label: LABEL, min: 5, max: 1 })).toHaveLength(1);
  });
});

describe("answers", () => {
  test("requires and saves a question only when it is shown", () => {
    const form = formWith(VOLUNTEER, SHIFT);

    expect(check(form, { shift: "am" })).toMatchObject({ issues: [], answers: {} });
    expect(check(form, { volunteer: true }).issues).toEqual([
      { ref: "answers.shift", code: "required" },
    ]);
    expect(check(form, { volunteer: true, shift: "am" })).toMatchObject({
      issues: [],
      answers: { volunteer: true, shift: "am" },
    });
  });

  test("hides what depends on a hidden question", () => {
    const third: Question = {
      type: "text",
      key: "third",
      label: LABEL,
      required: true,
      showWhen: [{ question: "shift", is: ["am"] }],
    };
    const form = formWith(VOLUNTEER, SHIFT, third);

    expect(check(form, { shift: "am", third: "x" })).toMatchObject({ issues: [], answers: {} });
  });

  test("shows a question for a ticket", () => {
    const size: Question = {
      type: "text",
      key: "size",
      label: LABEL,
      required: true,
      showWhen: [{ ticket: "general" }],
    };

    expect(check(formWith(size), {}).issues).toHaveLength(1);
    expect(
      check(formWith(size), {}, { tickets: [{ key: "general", quantity: 0 }] }).issues,
    ).toEqual([]);
  });

  test.for<[Question, unknown, string | null]>([
    [{ ...FIELD, type: "text", maxLength: 3 }, "abcd", "invalid_value"],
    [{ ...FIELD, type: "text" }, "x".repeat(201), "invalid_value"],
    [{ ...FIELD, type: "text" }, 5, "invalid_value"],
    [{ ...FIELD, type: "number", min: 1, max: 3 }, 4, "invalid_number"],
    [{ ...FIELD, type: "number" }, 1.5, "invalid_number"],
    [{ ...FIELD, type: "number", decimals: true }, 1.5, null],
    [{ ...FIELD, type: "number" }, 0, null],
    [{ ...FIELD, type: "select", options: SHIFT.options }, "night", "invalid_option"],
    [{ ...FIELD, type: "checkboxes", options: SHIFT.options }, ["am", "pm"], null],
    [{ ...FIELD, type: "checkboxes", options: SHIFT.options }, ["am", "am"], "invalid_option"],
    [{ ...FIELD, type: "checkbox" }, "yes", "invalid_value"],
  ])("checks %j with %j", ([question, value, code]) => {
    expect(check(formWith(question), { field: value }).issues).toEqual(
      code === null ? [] : [{ ref: "answers.field", code }],
    );
  });

  test("needs an email, and drops contact details the form doesn't ask for", () => {
    const phone = { ...EMAIL, kind: "phone", phone: "506-555-0100" } as const;

    expect(check(formWith(), {}, { contacts: [phone] })).toMatchObject({
      issues: [{ ref: "email", code: "required" }],
      contacts: [],
    });
    expect(check(formWith({ type: "phone", required: true }), {}).issues).toEqual([
      { ref: "phone", code: "required" },
    ]);
  });
});
