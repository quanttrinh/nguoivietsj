import { parseForm } from "~/features/events/domain/forms/check-form";
import { isCustom, questionsOf } from "~/features/events/domain/forms/form";
import type { AnswerFieldView } from "~/features/events/domain/types";

/** The custom questions of a stored form, or none when the form can't be read. */
export function answerFieldsFromSchema(schema: Record<string, unknown>): AnswerFieldView[] {
  const parsed = parseForm(schema);

  return ("form" in parsed ? questionsOf(parsed.form) : [])
    .filter((question) => isCustom(question))
    .map((question) => ({
      key: question.key,
      label: question.label,
      options: "options" in question ? question.options : [],
    }));
}
