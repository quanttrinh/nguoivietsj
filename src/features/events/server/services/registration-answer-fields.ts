// @boundary server
import { parseForm } from "~/features/events/domain/forms/check-form";
import { isCustom, questionsOf } from "~/features/events/domain/forms/form";
import type { LocalizedText } from "~/features/events/domain/types";
import { boundedCache } from "~/platform/utils/cache";

/** Minimal field metadata needed to label a registration's custom answers. */
export interface AnswerFieldView {
  key: string;
  label: LocalizedText;
  /** Choices, so an answer can be shown by its label. */
  options: readonly { value: string; label: LocalizedText }[];
}

/**
 * Published versions never change, so `eventId:version` is a stable cache key
 * for them. The cap bounds memory to the small set of recent versions.
 */
const ANSWER_FIELDS_CACHE_LIMIT = 128;
const answerFieldsCache = boundedCache<string, readonly AnswerFieldView[]>(
  ANSWER_FIELDS_CACHE_LIMIT,
);

function remember(key: string, fields: AnswerFieldView[]): readonly AnswerFieldView[] {
  // Callers only serialize these fields, so share one frozen array instead of
  // copying it on every cache hit.
  const shared = Object.freeze(fields);
  answerFieldsCache.set(key, shared);
  return shared;
}

/**
 * Extract answer field labels from a stored form schema using the canonical
 * schema validator, tolerating invalid schemas by returning an empty list.
 */
export function answerFieldsFromSchema(
  schema: Record<string, unknown>,
  cacheKey: string = JSON.stringify(schema),
): readonly AnswerFieldView[] {
  const cached = answerFieldsCache.get(cacheKey);

  if (cached !== undefined) {
    return cached;
  }

  const parsed = parseForm(schema);
  const questions = "form" in parsed ? questionsOf(parsed.form) : [];
  const fields = questions
    .filter((question) => isCustom(question))
    .map((question) => ({
      key: question.key,
      label: question.label,
      options: "options" in question ? question.options : [],
    }));

  return remember(cacheKey, fields);
}
