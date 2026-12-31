// @boundary shared
import { type Form, isCustom, type Question, questionsOf, type ShowRule } from "./form";

/** What someone filled in, before or after it is sent. */
export interface FormAnswers {
  answers: Readonly<Record<string, unknown>>;
  tickets: readonly { key: string; quantity: number }[];
}

/** Questions to show for these answers. The page and the server both decide with this. */
export function visibleQuestions(form: Form, { answers, tickets }: FormAnswers): Set<Question> {
  const selected = new Set(tickets.filter(({ quantity }) => quantity > 0).map(({ key }) => key));
  const given = new Map<string, readonly unknown[]>();
  const visible = new Set<Question>();

  const matches = (rule: ShowRule) =>
    "ticket" in rule
      ? selected.has(rule.ticket)
      : (given.get(rule.question) ?? []).some((value) =>
          rule.is.some((wanted) => wanted === value),
        );

  // One pass is enough, because a rule can only use questions above it.
  for (const question of questionsOf(form)) {
    const rules = "showWhen" in question ? (question.showWhen ?? []) : [];

    if (rules.every((rule) => matches(rule))) {
      visible.add(question);

      if (isCustom(question)) {
        const answer = answers[question.key] ?? (question.type === "checkbox" ? false : undefined);
        given.set(question.key, Array.isArray(answer) ? answer : [answer]);
      }
    }
  }

  return visible;
}
