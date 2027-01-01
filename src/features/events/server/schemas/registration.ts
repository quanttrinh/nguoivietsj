import { type } from "arktype";

import { DEFAULT_COUNTRY } from "~/features/events/domain/defaults";
import { LIMITS } from "~/features/events/domain/limits";
import { localeSchema, unknownRecordSchema } from "~/features/events/domain/schemas/common";
import { emailSchema } from "~/platform/server/email/schema";

import { ticketKeySchema } from "./tickets";

const addressSchema = type({
  line1: type("string.trim").to(`1 <= string <= ${LIMITS.text.addressLine}`),
  line2: type("string.trim")
    .to(`1 <= string <= ${LIMITS.text.addressLine}`)
    .or(type("null"))
    .default(null),
  city: type("string.trim").to(`2 <= string <= ${LIMITS.text.city}`),
  province: type("string.trim").pipe(type("string.upper")).to("2 <= string <= 2"),
  postalCode: type("string.trim")
    .pipe(type("string.upper"))
    .to(`3 <= string <= ${LIMITS.text.postalCode}`),
  country: type("string.trim")
    .pipe(type("string.upper"))
    .to("2 <= string <= 2")
    .default(DEFAULT_COUNTRY),
});
export type AddressInput = typeof addressSchema.infer;

const contactFields = {
  "email?": emailSchema.or(type("null")),
  "phone?": type(`1 <= string <= ${LIMITS.text.phone}`).or(type("null")),
  "address?": addressSchema.or(type("null")),
} as const;

const ticketSelectionSchema = type({
  key: ticketKeySchema,
  quantity: type(`0 <= number.integer <= ${LIMITS.registration.ticketsPerRegistration}`),
});
export type TicketSelection = typeof ticketSelectionSchema.infer;

export const registrationSchema = type({
  fullName: type(`1 <= string <= ${LIMITS.text.fullName}`),
  ...contactFields,
  tickets: ticketSelectionSchema.array().atLeastLength(1).atMostLength(LIMITS.event.ticketTypes),
  consent: type("true"),
  formVersion: type(`1 <= number.integer <= ${LIMITS.registration.maxFormVersion} | null`).default(
    null,
  ),
  answers: unknownRecordSchema.default(() => ({})),
  "locale?": localeSchema,
});
export type RegistrationInput = typeof registrationSchema.infer;

export const attendeeListSchema = type({ "+": "reject", format: "'csv' | 'print'" });

/**
 * Staff-assisted registration input.
 *
 * Business checks such as registration-window, capacity, duplicate, and form
 * validation are intentionally skipped, so this schema only validates shape.
 */
export const manualRegistrationSchema = type({
  fullName: type(`1 <= string <= ${LIMITS.text.fullName}`),
  ...contactFields,
  tickets: ticketSelectionSchema
    .array()
    .atMostLength(LIMITS.event.ticketTypes)
    .default(() => []),
  "consent?": type("boolean"),
  formVersion: type(`1 <= number.integer <= ${LIMITS.registration.maxFormVersion} | null`).default(
    null,
  ),
  answers: unknownRecordSchema.default(() => ({})),
  "locale?": localeSchema,
});
export type ManualRegistrationInput = typeof manualRegistrationSchema.infer;
