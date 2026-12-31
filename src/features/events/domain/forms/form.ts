// @boundary shared
import { type } from "arktype";

import { LIMITS } from "~/features/events/domain/limits";
import { localizedTextSchema } from "~/features/events/domain/schemas/common";

export const FORM_FORMAT = 5;

const RESERVED_KEYS = new Set(["constructor", "prototype"]);
const keySchema = type(/^[a-z][a-zA-Z0-9_]{0,63}$/u).narrow((key) => !RESERVED_KEYS.has(key));

/** Show the question only when an earlier answer or ticket matches. */
const showRuleSchema = type({
  question: keySchema,
  is: type("string | boolean").array().atLeastLength(1).atMostLength(LIMITS.form.options),
  "+": "reject",
}).or({ ticket: "1 <= string <= 64", "+": "reject" });
export type ShowRule = typeof showRuleSchema.infer;

const optionSchema = type({
  value: `1 <= string <= ${LIMITS.form.optionValue}`,
  label: localizedTextSchema,
  "+": "reject",
});

const width = { "width?": "'half' | 'full'" } as const;
const showWhen = {
  "showWhen?": showRuleSchema.array().atMostLength(LIMITS.form.showRules),
} as const;
const wording = { "label?": localizedTextSchema, "help?": localizedTextSchema } as const;
const optional = { "required?": "boolean", ...showWhen } as const;
const custom = {
  key: keySchema,
  label: localizedTextSchema,
  "help?": localizedTextSchema,
  ...optional,
  ...width,
  "+": "reject",
} as const;
const options = {
  options: optionSchema.array().atLeastLength(1).atMostLength(LIMITS.form.options),
} as const;
const text = {
  "placeholder?": localizedTextSchema,
  "maxLength?": `1 <= number.integer <= ${LIMITS.form.answerText}`,
} as const;

/** To add a question type, add it here, then its check and its field. */
const questionSchema = type({ type: "'name'", ...wording, ...width, "+": "reject" })
  .or({ type: "'email'", ...wording, ...width, "+": "reject" })
  .or({ type: "'phone'", ...wording, ...optional, ...width, "+": "reject" })
  .or({ type: "'address'", ...wording, ...optional, "+": "reject" })
  .or({ type: "'tickets'", ...wording, "+": "reject" })
  .or({ type: "'consent'", ...wording, "+": "reject" })
  .or({ type: "'info'", text: localizedTextSchema, ...showWhen, "+": "reject" })
  .or({ type: "'text'", ...custom, ...text })
  .or({ type: "'textarea'", ...custom, ...text })
  .or({
    type: "'number'",
    ...custom,
    "min?": "number",
    "max?": "number",
    "decimals?": "boolean",
  })
  .or({ type: "'select'", ...custom, ...options })
  .or({ type: "'radio'", ...custom, ...options })
  .or({ type: "'checkboxes'", ...custom, ...options })
  .or({ type: "'checkbox'", ...custom });

const sectionSchema = type({
  "title?": localizedTextSchema,
  "description?": localizedTextSchema,
  questions: questionSchema.array().atMostLength(LIMITS.form.questions),
  "+": "reject",
});

/** The document edited by staff, stored with each version and used by the page and the server. */
export const formSchema = type({
  version: type.unit(FORM_FORMAT),
  sections: sectionSchema.array().atLeastLength(1).atMostLength(LIMITS.form.sections),
  "+": "reject",
});

export type Form = typeof formSchema.infer;
export type Question = typeof questionSchema.infer;
export type CustomQuestion = Extract<Question, { key: string }>;

export const isCustom = (question: Question): question is CustomQuestion => "key" in question;

export const questionsOf = (form: Form): Question[] =>
  form.sections.flatMap((section) => section.questions);
