import type { formSchema, questionSchema, showRuleSchema } from "./form-schema";

// The checks are in their own file, so the public form doesn't download them.
export type Form = typeof formSchema.infer;
export type Question = typeof questionSchema.infer;
export type ShowRule = typeof showRuleSchema.infer;
export type CustomQuestion = Extract<Question, { key: string }>;

export function isCustom(question: Question): question is CustomQuestion {
  return "key" in question;
}

export function questionsOf(form: Form): Question[] {
  return form.sections.flatMap((section) => section.questions);
}
