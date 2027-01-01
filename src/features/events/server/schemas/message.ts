import { type } from "arktype";

import { LIMITS } from "~/features/events/domain/limits";
import { AUDIENCES } from "~/features/events/server/emails/announcements";

const subjectSchema = type("string.trim").to(`1 <= string <= ${LIMITS.message.subject}`);
const bodySchema = type("string.trim").to(`1 <= string <= ${LIMITS.message.body}`);

export const directMessageSchema = type({
  subject: subjectSchema,
  body: bodySchema,
});

export const eventMessageSchema = type({
  subject: subjectSchema,
  body: bodySchema,
  audience: type.enumerated(...AUDIENCES),
});
