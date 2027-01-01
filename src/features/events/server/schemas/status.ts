import { type } from "arktype";

import { LIMITS } from "~/features/events/domain/limits";
import { uuidV7Schema } from "~/features/events/domain/schemas/common";
import { STATUS_CODE_LENGTH } from "~/features/events/domain/status";
import { emailSchema } from "~/platform/server/email/schema";

export const statusRequestBodySchema = type({
  registrationId: uuidV7Schema,
  email: emailSchema,
});

export const statusVerifyBodySchema = type({
  registrationId: uuidV7Schema,
  code: type(`string.digits == ${STATUS_CODE_LENGTH}`),
});

export const statusContactSchema = type({
  email: emailSchema,
  "phone?": `1 <= string <= ${LIMITS.text.phone}`,
});
