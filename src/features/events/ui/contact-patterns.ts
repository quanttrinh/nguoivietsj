/** HTML pattern for email inputs; server-side validation uses ArkType's string.email. */
export const EMAIL_PATTERN = "[^\\s@]+@[^\\s@]+\\.[^\\s@]+";

const DIGIT = /\d/u;
const LOCAL = [
  "(",
  DIGIT,
  DIGIT,
  DIGIT,
  ")",
  " ",
  DIGIT,
  DIGIT,
  DIGIT,
  "-",
  ...Array.from({ length: 4 }, () => DIGIT),
];
const INTERNATIONAL = /^\+(?:\d ?){0,15}$/u;

/** Format Canadian and US numbers, and let any other country's number follow a `+`. */
export function phoneMask({ value }: { value: string }): (RegExp | string)[] | RegExp {
  if (value.startsWith("+1")) {
    return [/\+/u, /1/u, " ", ...LOCAL];
  }

  if (value.startsWith("+")) {
    return INTERNATIONAL;
  }

  return value.startsWith("1") ? [/1/u, " ", ...LOCAL] : LOCAL;
}
