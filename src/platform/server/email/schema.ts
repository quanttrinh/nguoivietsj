import { type } from "arktype";

import { MAX_EMAIL_ADDRESS_LENGTH } from "~/platform/utils/email";

/** Trimmed, lowercased email address within RFC length limits. */
export const emailSchema = type("string.trim")
  .pipe(type("string.lower"))
  .to(`1 <= string.email <= ${MAX_EMAIL_ADDRESS_LENGTH}`);
