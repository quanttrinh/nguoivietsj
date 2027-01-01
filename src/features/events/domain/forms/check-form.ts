import { type } from "arktype";

import { type Form, isCustom, type Question, type ShowRule } from "./form";
import { formSchema } from "./form-schema";

export interface FormProblem {
  path: string;
  message: string;
}

const ONCE = ["name", "email", "tickets", "consent"] as const;
const AT_MOST_ONCE = ["phone", "address"] as const;

function isEmpty(text: Record<string, string> | undefined) {
  return text !== undefined && Object.keys(text).length === 0;
}

/** Answers a rule can look for, or null when the question can't be used in a rule. */
function ruleAnswers(question: Question): readonly (string | boolean)[] | null {
  if (question.type === "checkbox") {
    return [true, false];
  }

  return "options" in question ? question.options.map((option) => option.value) : null;
}

function questionProblems(question: Question): string[] {
  const problems: string[] = [];
  const texts = [
    "label" in question ? question.label : undefined,
    "text" in question ? question.text : undefined,
    ...("options" in question ? question.options.map((option) => option.label) : []),
  ];

  if (texts.some((text) => isEmpty(text))) {
    problems.push("needs text in at least one language");
  }

  if ("options" in question) {
    const values = new Set(question.options.map((option) => option.value));

    if (values.size < question.options.length) {
      problems.push("has the same option value more than once");
    }
  }

  if (question.type === "number" && (question.min ?? -Infinity) > (question.max ?? Infinity)) {
    problems.push("has a minimum above its maximum");
  }

  return problems;
}

/** Find what must be fixed before a form can be published. */
export function checkForm(form: Form, ticketKeys: readonly string[]): FormProblem[] {
  const problems: FormProblem[] = [];
  const above = new Map<string, Question>();
  const counts = new Map<string, number>();

  function ruleProblem(rule: ShowRule): string | null {
    if ("ticket" in rule) {
      if (!counts.has("tickets")) {
        return "needs the tickets question above it";
      }

      return ticketKeys.includes(rule.ticket) ? null : `uses an unknown ticket: ${rule.ticket}`;
    }

    const source = above.get(rule.question);
    const possible = source === undefined ? null : ruleAnswers(source);

    if (source === undefined) {
      return `can only use a question above it: ${rule.question}`;
    }
    if (possible === null) {
      return `can only use a question with choices: ${rule.question}`;
    }

    const unknown = rule.is.find((answer) => !possible.includes(answer));

    return unknown === undefined ? null : `uses an answer that doesn't exist: ${String(unknown)}`;
  }

  for (const [sectionIndex, section] of form.sections.entries()) {
    for (const [index, question] of section.questions.entries()) {
      const path = `sections[${sectionIndex}].questions[${index}]`;
      const rules = "showWhen" in question ? (question.showWhen ?? []) : [];

      problems.push(...questionProblems(question).map((message) => ({ path, message })));

      for (const [ruleIndex, rule] of rules.entries()) {
        const message = ruleProblem(rule);

        if (message !== null) {
          problems.push({ path: `${path}.showWhen[${ruleIndex}]`, message });
        }
      }

      if (isCustom(question)) {
        if (above.has(question.key)) {
          problems.push({ path, message: `uses a key twice: ${question.key}` });
        }
        above.set(question.key, question);
      }

      counts.set(question.type, (counts.get(question.type) ?? 0) + 1);
    }
  }

  for (const kind of ONCE) {
    if (counts.get(kind) !== 1) {
      problems.push({ path: "sections", message: `needs exactly one "${kind}" question` });
    }
  }

  for (const kind of AT_MOST_ONCE) {
    if ((counts.get(kind) ?? 0) > 1) {
      problems.push({ path: "sections", message: `can only have one "${kind}" question` });
    }
  }

  if (ticketKeys.length === 0) {
    problems.push({ path: "tickets", message: "the event needs an active ticket type" });
  }

  return problems;
}

function formPath(path: readonly PropertyKey[]) {
  const joined = path
    .map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`))
    .join("");

  return (joined.startsWith(".") ? joined.slice(1) : joined) || "form";
}

/** Read a form document, or explain what is wrong with it. */
export function parseForm(input: unknown): { form: Form } | { problems: FormProblem[] } {
  const form = formSchema(input);

  return form instanceof type.errors
    ? {
        problems: [...form].map((error) => ({
          path: formPath(error.path),
          message: error.message,
        })),
      }
    : { form };
}
