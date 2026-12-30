// @boundary shared
import { type } from "arktype";

export const MAX_EMAIL_ADDRESS_LENGTH = 254;

export const emailSchema = type(`1 <= string.email <= ${MAX_EMAIL_ADDRESS_LENGTH}`);

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}
