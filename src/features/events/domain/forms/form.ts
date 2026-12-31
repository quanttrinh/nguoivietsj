import type { formSchema, questionSchema, showRuleSchema } from "./form-schema";

// The checks are in their own file, so the public form doesn't download them.
export type Form = typeof formSchema.infer;
export type Question = typeof questionSchema.infer;
export type ShowRule = typeof showRuleSchema.infer;
export type CustomQuestion = Extract<Question, { key: string }>;

export const isCustom = (question: Question): question is CustomQuestion => "key" in question;

export const questionsOf = (form: Form): Question[] =>
  form.sections.flatMap((section) => section.questions);
