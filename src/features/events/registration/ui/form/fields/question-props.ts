// @boundary client
import type { Question } from "~/features/events/domain/forms/form";
import type { LocalizedText } from "~/features/events/domain/types";

/** Messages keyed by field name. */
export type FieldErrors = Readonly<Record<string, string>>;

export interface QuestionProps<TType extends Question["type"]> {
  question: Extract<Question, { type: TType }>;
  errors: FieldErrors;
  /** Pick the visitor's language, or the event's. */
  text: (value: LocalizedText | undefined) => string | undefined;
}
