import { type } from "arktype";

import { EVENT_STATUS, EXTERNAL_REGISTRATION_MODE } from "~/features/events/domain/constants";
import { DEFAULT_TIMEZONE } from "~/features/events/domain/defaults";
import {
  DEFAULT_PAYMENT_HOLD_DAYS,
  LIMITS,
  MAX_PAYMENT_HOLD_DAYS,
} from "~/features/events/domain/limits";
import {
  localeSchema,
  localizedTextSchema,
  nullableTimestampSchema,
  urlSchema,
} from "~/features/events/domain/schemas/common";
import { defaultLocale } from "~/platform/i18n";
import { emailSchema } from "~/platform/server/email/schema";

import { eventNotesSchema } from "./notes";
import { ticketTypeSchema } from "./tickets";

export const eventSlugSchema = type(`1 <= string <= ${LIMITS.event.slug}`).matching(
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/u,
);

const locationSchema = type({
  name: type(`string <= ${LIMITS.event.locationName}`),
  address: type(`string <= ${LIMITS.event.locationAddress}`),
  mapUrl: urlSchema.or(type("null")).default(null),
  mapEmbedUrl: urlSchema.or(type("null")).default(null),
});
export type EventLocation = typeof locationSchema.infer;

const etransferPaymentSchema = type({
  enabled: type("boolean").default(false),
  email: emailSchema.or(type("null")).default(null),
});

const cashPaymentSchema = type({
  enabled: type("boolean").default(false),
  address: type(`string <= ${LIMITS.event.cashAddress}`).or(type("null")).default(null),
  mapUrl: urlSchema.or(type("null")).default(null),
  mapEmbedUrl: urlSchema.or(type("null")).default(null),
});

const paymentsSchema = type({
  etransfer: etransferPaymentSchema.default(() => ({ enabled: false, email: null })),
  cash: cashPaymentSchema.default(() => ({
    enabled: false,
    address: null,
    mapUrl: null,
    mapEmbedUrl: null,
  })),
});
export type EventPayments = typeof paymentsSchema.infer;

const limitsSchema = type({
  currency: type(`${LIMITS.text.currency} <= string <= ${LIMITS.text.currency}`).matching(
    /^[A-Z]{3}$/u,
  ),
  maxTicketsPerRegistration: type("0 <= number.integer <= 1000000 | null").default(null),
  maxTotalTickets: type("0 <= number.integer <= 1000000 | null").default(null),
});
export type EventTicketLimits = typeof limitsSchema.infer;

const paymentHoldDaysSchema = type(`1 <= number.integer <= ${MAX_PAYMENT_HOLD_DAYS} | null`);

const externalRegistrationSchema = type({
  mode: type.valueOf(EXTERNAL_REGISTRATION_MODE),
  url: urlSchema,
});
export type ExternalRegistration = typeof externalRegistrationSchema.infer;

export const eventCreateSchema = type({
  slug: eventSlugSchema,
  defaultLocale: localeSchema.default(defaultLocale),
  aliases: eventSlugSchema
    .array()
    .atMostLength(LIMITS.event.aliases)
    .default(() => []),
  title: localizedTextSchema,
  summary: localizedTextSchema.default(() => ({})),
  startsAt: nullableTimestampSchema.default(null),
  endsAt: nullableTimestampSchema.default(null),
  timezone: type(`1 <= string <= ${LIMITS.event.timezone}`).default(DEFAULT_TIMEZONE),
  status: type.valueOf(EVENT_STATUS).default(EVENT_STATUS.draft),
  registrationOpen: type("boolean").default(false),
  limits: limitsSchema,
  paymentHoldDays: paymentHoldDaysSchema.default(DEFAULT_PAYMENT_HOLD_DAYS),
  location: locationSchema.default(() => ({
    name: "",
    address: "",
    mapUrl: null,
    mapEmbedUrl: null,
  })),
  payments: paymentsSchema.default(() => ({
    etransfer: { enabled: false, email: null },
    cash: { enabled: false, address: null, mapUrl: null, mapEmbedUrl: null },
  })),
  notes: eventNotesSchema.default(() => ({})),
  externalRegistration: externalRegistrationSchema.or(type("null")).default(null),
  ticketTypes: ticketTypeSchema
    .array()
    .atMostLength(LIMITS.event.ticketTypes)
    .default(() => []),
});
export type EventCreateInput = typeof eventCreateSchema.infer;

export const eventUpdateSchema = type({
  "defaultLocale?": localeSchema,
  "aliases?": eventSlugSchema.array().atMostLength(LIMITS.event.aliases),
  "title?": localizedTextSchema,
  "summary?": localizedTextSchema,
  "startsAt?": nullableTimestampSchema,
  "endsAt?": nullableTimestampSchema,
  "timezone?": type(`1 <= string <= ${LIMITS.event.timezone}`),
  "status?": type.valueOf(EVENT_STATUS),
  "registrationOpen?": type("boolean"),
  "limits?": limitsSchema,
  "paymentHoldDays?": paymentHoldDaysSchema,
  "location?": locationSchema,
  "payments?": paymentsSchema,
  "notes?": eventNotesSchema,
  "externalRegistration?": externalRegistrationSchema.or(type("null")),
});
export type EventUpdateInput = typeof eventUpdateSchema.infer;
