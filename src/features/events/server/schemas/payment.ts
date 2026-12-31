// @boundary server
import { type } from "arktype";

import { PAYMENT_METHOD } from "~/features/events/domain/constants";
import { LIMITS, MAX_PAYMENT_HOLD_DAYS } from "~/features/events/domain/limits";

const nullableNoteSchema = type(`string <= ${LIMITS.payment.note} | null`);

/** More time to pay. */
export const paymentExtensionSchema = type({
  days: `1 <= number.integer <= ${MAX_PAYMENT_HOLD_DAYS}`,
});

export const paymentSchema = type({
  method: type.valueOf(PAYMENT_METHOD),
  "note?": nullableNoteSchema,
}).narrow(
  (value) =>
    value.method !== PAYMENT_METHOD.other ||
    (typeof value.note === "string" && value.note.trim().length > 0),
);
