import { LIMITS } from "~/features/events/domain/limits";
import type { LocalizedText } from "~/features/events/domain/types";

import { type CustomQuestion, type Form, isCustom, type Question, questionsOf } from "./form";

export type Section = Form["sections"][number];
type Choice = Extract<Question, { options: unknown }>["options"][number];

/** Built-in questions a form can have once. */
const BUILT_IN = ["name", "email", "phone", "address", "tickets", "consent"] as const;
const CUSTOM = [
  "text",
  "textarea",
  "number",
  "select",
  "radio",
  "checkboxes",
  "checkbox",
] as const satisfies readonly CustomQuestion["type"][];
export type QuestionType = Question["type"];
type BuiltIn = (typeof BUILT_IN)[number];

export function isBuiltIn(type: QuestionType): type is BuiltIn {
  return BUILT_IN.some((builtIn) => builtIn === type);
}

/** Copy with one setting changed, or removed when it is undefined. */
export function withSetting<Target extends object, Key extends keyof Target>(
  target: Target,
  key: Key,
  value: Target[Key] | undefined,
): Target {
  const next = { ...target };

  if (value === undefined) {
    Reflect.deleteProperty(next, key);
  } else {
    next[key] = value;
  }

  return next;
}

/** Copy with the text of one language changed. Clearing it removes the language. */
export function withText(
  text: LocalizedText | undefined,
  locale: string,
  value: string,
): LocalizedText {
  const others = Object.entries(text ?? {}).filter(([language]) => language !== locale);

  return Object.fromEntries(value === "" ? others : [...others, [locale, value]]);
}

/** Leaves out text that has no language yet. */
export function textOrNone(text: LocalizedText): LocalizedText | undefined {
  return Object.keys(text).length === 0 ? undefined : text;
}

const RESERVED = ["constructor", "prototype"];
const MAX_NAME = 40;

/** Key made from what staff typed, such as `tshirtSize`, different from those already taken. */
export function nameFrom(label: string, taken: readonly string[], fallback: string): string {
  const words =
    label
      .normalize("NFD")
      .replaceAll(/\p{M}/gu, "")
      .replaceAll(/đ/giu, "d")
      .replaceAll(/([a-z])([A-Z])/gu, "$1 $2")
      .toLowerCase()
      .match(/[a-z0-9]+/gu) ?? [];
  const joined = words
    .map((word, index) => (index === 0 ? word : `${word.charAt(0).toUpperCase()}${word.slice(1)}`))
    .join("")
    .replace(/^\d+/u, "")
    .slice(0, MAX_NAME);
  const base = joined === "" ? fallback : `${joined.charAt(0).toLowerCase()}${joined.slice(1)}`;
  const used = new Set([...taken, ...RESERVED]);
  let name = base;

  for (let count = 2; used.has(name); count += 1) {
    name = `${base}${count}`;
  }

  return name;
}

export function newChoice(label: string, locale: string, others: readonly Choice[]): Choice {
  return {
    value: nameFrom(
      label,
      others.map(({ value }) => value),
      "option",
    ),
    label: withText(undefined, locale, label),
  };
}

function keysOf(form: Form) {
  return questionsOf(form)
    .filter((question) => isCustom(question))
    .map(({ key }) => key);
}

/** The same question with its own key. */
export function copyQuestion(form: Form, question: CustomQuestion): CustomQuestion {
  return {
    ...question,
    key: nameFrom(question.key.replace(/\d+$/u, ""), keysOf(form), "question"),
  };
}

/** A question of any type, labelled with what staff typed. */
export function newQuestion(
  form: Form,
  type: QuestionType,
  { label, locale }: { label: string; locale: string },
): Question {
  const text = withText(undefined, locale, label);

  if (type === "info") {
    return { type, text };
  }

  if (isBuiltIn(type)) {
    return label === "" ? { type } : { type, label: text };
  }

  const base = { key: nameFrom(label, keysOf(form), "question"), label: text };

  return type === "select" || type === "radio" || type === "checkboxes"
    ? { type, ...base, options: [newChoice("", locale, [])] }
    : { type, ...base };
}

/** Types that can still be added. Built-in questions appear once. */
export function availableTypes(form: Form): QuestionType[] {
  const used = new Set(questionsOf(form).map(({ type }) => type));

  return [...CUSTOM, "info", ...BUILT_IN.filter((type) => !used.has(type))];
}

export function isFull(section: Section) {
  return section.questions.length >= LIMITS.form.questions;
}

export function replaceSection(form: Form, index: number, section: Section): Form {
  return {
    ...form,
    sections: form.sections.with(index, section),
  };
}

/** Move an item one place, or return the same list when it is already at that end. */
export function moved<Item>(items: readonly Item[], index: number, by: -1 | 1): Item[] {
  const item = items[index];
  const target = index + by;

  return item === undefined || target < 0 || target >= items.length
    ? [...items]
    : items.toSpliced(index, 1).toSpliced(target, 0, item);
}

/** Move a question one place. At the edge of its section it goes to the next one. */
export function moveQuestion(form: Form, sectionIndex: number, index: number, by: -1 | 1): Form {
  const section = form.sections[sectionIndex];
  const question = section?.questions[index];
  const neighbour = form.sections[sectionIndex + by];

  if (section === undefined || question === undefined) {
    return form;
  }

  if (index + by >= 0 && index + by < section.questions.length) {
    const questions = moved(section.questions, index, by);

    return replaceSection(form, sectionIndex, { ...section, questions });
  }

  if (neighbour === undefined || isFull(neighbour)) {
    return form;
  }

  const questions = section.questions.toSpliced(index, 1);
  const received =
    by === 1 ? [question, ...neighbour.questions] : [...neighbour.questions, question];

  return replaceSection(
    replaceSection(form, sectionIndex, { ...section, questions }),
    sectionIndex + by,
    { ...neighbour, questions: received },
  );
}
