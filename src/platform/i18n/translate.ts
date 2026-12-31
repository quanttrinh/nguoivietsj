import type { PublicKey, TranslationKey, TranslationListKey } from "./keys";

/** Translations grouped by name, as in `translations/*.json`. */
export type Messages = Readonly<Record<string, unknown>>;

export interface Translator<Key extends TranslationKey = PublicKey> {
  (key: Key): string;
  /** For a sentence in parts, such as "Page ", " of " and "". */
  list: (key: TranslationListKey) => readonly string[];
}

function find(messages: Messages, key: string): unknown {
  let value: unknown = messages;

  for (const name of key.split(".")) {
    value = typeof value === "object" && value !== null ? Reflect.get(value, name) : undefined;
  }

  if (import.meta.env.DEV && value === undefined) {
    throw new Error(`Missing translation: ${key}`);
  }

  return value;
}

export function createT(messages: Messages): Translator<TranslationKey> {
  function translate(key: TranslationKey): string {
    const value = find(messages, key);

    return typeof value === "string" ? value : key;
  }

  function list(key: TranslationListKey): readonly string[] {
    const value = find(messages, key);

    return Array.isArray(value) ? value.map(String) : [];
  }

  return Object.assign(translate, { list });
}
