import { parsePhoneNumberFromString } from "libphonenumber-js/min";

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

/** Return a phone number in E.164 form, or null when no such number can exist. */
export function parsePhone(value: string): string | null {
  const phone = parsePhoneNumberFromString(value, "CA");

  return phone?.isValid() === true ? phone.number : null;
}
