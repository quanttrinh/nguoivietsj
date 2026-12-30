// @boundary server
const DEFAULT_COUNTRY_CODE = "1";

/** Normalize short codes (province, postal code, country) to trimmed uppercase. */
export function normalizeUppercaseCode(value: string): string {
  return value.trim().toUpperCase();
}

/** Normalize names for duplicate checks and staff search. */
export function normalizeFullName(value: string): string {
  return (
    value
      .normalize("NFKD")
      .replaceAll(/\p{M}/gu, "")
      .toLowerCase()
      // "đ" is its own letter, so removing accents doesn't change it.
      .replaceAll("đ", "d")
      .replaceAll(/\s+/gu, " ")
      .trim()
  );
}

/** Store phone numbers in a canonical E.164-style form. */
export function normalizePhone(value: string): string {
  const digits = value.replaceAll(/\D/gu, "");

  if (digits.length === 10) {
    return `+${DEFAULT_COUNTRY_CODE}${digits}`;
  }

  if (digits.length === 11 && digits.startsWith(DEFAULT_COUNTRY_CODE)) {
    return `+${digits}`;
  }

  return `+${digits}`;
}
