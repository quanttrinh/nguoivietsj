import { type } from "arktype";

import { LIMITS } from "~/features/events/domain/limits";
import { unknownRecordSchema } from "~/features/events/domain/schemas/common";
import { isLocale } from "~/platform/i18n";
import { emailSchema } from "~/platform/server/email/schema";

import { ticketKeySchema } from "./tickets";

/** The language someone registers in, for their emails and status page. */
const localeSchema = type("string").narrow((locale): boolean => isLocale(locale));

const addressSchema = type({
  line1: type(`1 <= string <= ${LIMITS.text.addressLine}`),
  "line2?": type(`1 <= string <= ${LIMITS.text.addressLine} | null`),
  city: type(`2 <= string <= ${LIMITS.text.city}`),
  province: type(`2 <= string <= 2`),
  postalCode: type(`3 <= string <= ${LIMITS.text.postalCode}`),
  "country?": type(`2 <= string <= 2`),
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

const registrationPayloadSchema = type({
  fullName: type(`1 <= string <= ${LIMITS.text.fullName}`),
  ...contactFields,
  tickets: ticketSelectionSchema.array().atLeastLength(1).atMostLength(LIMITS.event.ticketTypes),
  consent: type("true"),
  "formVersion?": type(`1 <= number.integer <= ${LIMITS.registration.maxFormVersion} | null`),
  "answers?": unknownRecordSchema,
  "locale?": localeSchema,
});

export const registrationSchema = registrationPayloadSchema.pipe((value) => ({
  ...value,
  formVersion: value.formVersion ?? null,
  answers: value.answers ?? {},
}));
export type RegistrationInput = typeof registrationSchema.infer;

const manualRegistrationPayloadSchema = type({
  fullName: type(`1 <= string <= ${LIMITS.text.fullName}`),
  ...contactFields,
  "tickets?": ticketSelectionSchema.array().atMostLength(LIMITS.event.ticketTypes),
  "consent?": type("boolean"),
  "formVersion?": type(`1 <= number.integer <= ${LIMITS.registration.maxFormVersion} | null`),
  "answers?": unknownRecordSchema,
  "locale?": localeSchema,
});

export const attendeeListSchema = type({ "+": "reject", format: "'csv' | 'print'" });

/**
 * Staff-assisted registration input.
 *
 * Business checks such as registration-window, capacity, duplicate, and form
 * validation are intentionally skipped, so this schema only validates shape.
 */
export const manualRegistrationSchema = manualRegistrationPayloadSchema.pipe((value) => ({
  ...value,
  tickets: value.tickets ?? [],
  formVersion: value.formVersion ?? null,
  answers: value.answers ?? {},
}));
export type ManualRegistrationInput = typeof manualRegistrationSchema.infer;
