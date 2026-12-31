import { type as ark } from "arktype";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { DEFAULT_COUNTRY } from "~/features/events/domain/defaults";
import { parseForm } from "~/features/events/domain/forms/check-form";
import {
  type AnswerIssue,
  checkRegistration,
} from "~/features/events/domain/forms/check-registration";
import { LIMITS } from "~/features/events/domain/limits";
import type {
  Contact,
  EventDetail,
  FormVersionRecord,
  RegistrationInput,
  RegistrationResult,
  RegistrationTicketRecord,
  TicketSelection,
  TicketTypeRecord,
} from "~/features/events/domain/types";
import { brokenRule, type DatabaseRule } from "~/features/events/server/db/errors";
import type { registrations } from "~/features/events/server/db/registrations";
import {
  normalizeUppercaseCode,
  normalizeFullName,
  parsePhone,
} from "~/features/events/server/normalize";
import type { ManualRegistrationInput } from "~/features/events/server/schemas/registration";
import { STATUS_LINK_POLICY } from "~/features/events/server/status/access";
import { isLocale } from "~/platform/i18n";
import { newSession } from "~/platform/server/access/sessions";
import { serverLogger } from "~/platform/server/logger";
import { normalizeEmail } from "~/platform/utils/email";
import { TEXT_ENCODER } from "~/platform/utils/text-coding";

import { holdUntil } from "./holds";
import { saveRegistration } from "./store";

const RESERVED_FIELD_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const REGISTRATION_FAILURE = {
  registrationClosed: "event_registration_closed",
  eventUnavailable: "event_unavailable",
  duplicate: "event_duplicate_registration",
  eventCapacity: "event_capacity_reached",
  ticketTypeCapacity: "event_ticket_type_capacity_reached",
  ticketLimit: "event_ticket_limit_reached",
  ticketTypeUnavailable: "event_ticket_type_unavailable",
  invalidFormVersion: "event_invalid_form_version",
  invalidPayload: "event_invalid_payload",
  registrationFailed: "event_registration_failed",
} as const;

export type RegistrationFailureCode =
  (typeof REGISTRATION_FAILURE)[keyof typeof REGISTRATION_FAILURE];

export class RegistrationFailureError extends Error {
  readonly code: RegistrationFailureCode;
  readonly fields: string[] | undefined;
  readonly issues: AnswerIssue[] | undefined;

  constructor(
    code: RegistrationFailureCode,
    options: { fields?: string[]; issues?: AnswerIssue[] } = {},
  ) {
    super(code);
    this.name = "RegistrationFailureError";
    this.code = code;
    this.fields = options.fields;
    this.issues = options.issues;
  }
}

/** Byte length of a JSON-serialized value, used for D1 size limits. */
function jsonByteLength(value: unknown) {
  return TEXT_ENCODER.encode(JSON.stringify(value)).byteLength;
}

const fullNameSchema = ark(`1 <= string <= ${LIMITS.text.fullName}`).matching(
  /^\p{L}[\p{L}\p{M}]*(?:[ '’-]+\p{L}[\p{L}\p{M}]*)*$/u,
);
const answerKeySchema = ark(`1 <= string <= ${LIMITS.text.jsonKey}`)
  .matching(/^[a-z][a-zA-Z0-9_]{0,63}$/u)
  .narrow((key) => !RESERVED_FIELD_KEYS.has(key));
const answerValuesSchema = ark.Record(
  answerKeySchema,
  ark("unknown").narrow((value) => jsonByteLength(value) <= LIMITS.registration.answerBytes),
);

export const FAILURE_BY_RULE: Record<DatabaseRule, RegistrationFailureCode> = {
  duplicate_registration: REGISTRATION_FAILURE.duplicate,
  event_capacity_reached: REGISTRATION_FAILURE.eventCapacity,
  ticket_type_capacity_reached: REGISTRATION_FAILURE.ticketTypeCapacity,
  foreign_key: REGISTRATION_FAILURE.invalidPayload,
  unique: REGISTRATION_FAILURE.registrationFailed,
};

const invalidPayload = (field: string) =>
  new RegistrationFailureError(REGISTRATION_FAILURE.invalidPayload, { fields: [field] });

type RegistrationValues = typeof registrations.$inferInsert;
function preparePhone(input: string): string {
  const phone = parsePhone(input);

  if (phone === null) {
    throw new RegistrationFailureError(REGISTRATION_FAILURE.invalidPayload, {
      issues: [{ ref: "phone", code: "invalid_phone" }],
    });
  }

  return phone;
}

/** Store contact details the same way every time, so repeats can be found. */
export function prepareContact({
  address,
  email,
  phone,
}: Pick<ManualRegistrationInput, "address" | "email" | "phone">): Contact {
  return {
    email: email == null ? null : normalizeEmail(email.trim()),
    phone: phone == null ? null : preparePhone(phone),
    address:
      address == null
        ? null
        : {
            line1: address.line1.trim(),
            line2: address.line2?.trim() ?? null,
            city: address.city.trim(),
            province: normalizeUppercaseCode(address.province),
            postalCode: normalizeUppercaseCode(address.postalCode),
            country: normalizeUppercaseCode(address.country ?? DEFAULT_COUNTRY),
          },
  };
}

function prepareName(input: string): Pick<RegistrationValues, "fullName" | "nameNormalized"> {
  const fullName = input.trim();

  if (fullNameSchema(fullName) instanceof ark.errors) {
    throw invalidPayload("fullName");
  }

  return { fullName, nameNormalized: normalizeFullName(fullName) };
}

interface ChosenTicket {
  type: TicketTypeRecord;
  quantity: number;
}

interface TicketPreparation {
  tickets: RegistrationTicketRecord[];
  total: number;
  amountMinor: number;
}

/** Limits are for the public. Staff may go over them. */
function checkLimits(event: EventDetail, chosen: readonly ChosenTicket[], total: number) {
  for (const { quantity, type } of chosen) {
    if (quantity < type.minPerRegistration || quantity > (type.maxPerRegistration ?? Infinity)) {
      throw new RegistrationFailureError(REGISTRATION_FAILURE.ticketLimit);
    }

    if (type.ticketsSold + quantity > (type.capacity ?? Infinity)) {
      throw new RegistrationFailureError(REGISTRATION_FAILURE.ticketTypeCapacity);
    }
  }

  if (total > (event.limits.maxTicketsPerRegistration ?? Infinity)) {
    throw new RegistrationFailureError(REGISTRATION_FAILURE.ticketLimit);
  }

  if (event.ticketsTotal + total > (event.limits.maxTotalTickets ?? Infinity)) {
    throw new RegistrationFailureError(REGISTRATION_FAILURE.eventCapacity);
  }
}

function prepareTickets(
  event: EventDetail,
  selections: readonly TicketSelection[],
  source: "public" | "staff",
): TicketPreparation {
  const isPublic = source === "public";
  const types = event.ticketTypes.filter((type) => type.active || !isPublic);
  const wanted = selections.filter(({ quantity }) => quantity !== 0);
  const quantities = new Map(wanted.map(({ key, quantity }) => [key, quantity]));

  if (quantities.size < wanted.length || (isPublic && wanted.length === 0)) {
    throw invalidPayload("tickets");
  }

  const chosen = types.flatMap((type) => {
    const quantity = quantities.get(type.key);

    return quantity === undefined ? [] : [{ type, quantity }];
  });

  if (chosen.length < wanted.length) {
    throw isPublic
      ? new RegistrationFailureError(REGISTRATION_FAILURE.ticketTypeUnavailable)
      : invalidPayload("tickets");
  }

  const total = chosen.reduce((sum, { quantity }) => sum + quantity, 0);

  if (isPublic) {
    checkLimits(event, chosen, total);
  }

  return {
    total,
    amountMinor: chosen.reduce((sum, { quantity, type }) => sum + quantity * type.priceMinor, 0),
    tickets: chosen.map(({ quantity, type }) => ({
      key: type.key,
      quantity,
      unitPriceMinor: type.priceMinor,
      currency: event.limits.currency,
      label: type.label,
    })),
  };
}

function checkAnswers(
  answers: Record<string, unknown>,
  formVersion: number | null,
): Record<string, unknown> {
  const hasAnswers = Object.keys(answers).length > 0;

  if (hasAnswers && (formVersion === null || answerValuesSchema(answers) instanceof ark.errors)) {
    throw invalidPayload("answers");
  }

  return answers;
}

/** The language the attendee used, for their emails and status page. */
function registrationLocale(metadata: Record<string, unknown>, fallback: string): string {
  const { locale } = metadata;

  return typeof locale === "string" && isLocale(locale) ? locale : fallback;
}

async function save(
  db: DrizzleD1Database,
  event: EventDetail,
  values: Omit<
    RegistrationValues,
    "id" | "eventId" | "amountDueMinor" | "currency" | "paymentDueAt"
  >,
  { amountMinor, tickets, total }: TicketPreparation,
): Promise<RegistrationResult> {
  const { session, tokenHash } = await newSession(STATUS_LINK_POLICY);

  try {
    const id = await saveRegistration(db, {
      values: {
        ...values,
        eventId: event.id,
        amountDueMinor: amountMinor,
        currency: event.limits.currency,
        paymentDueAt: holdUntil(event, amountMinor, new Date()),
      },
      tickets,
      statusSession: { tokenHash, expiresAt: session.expiresAt },
    });

    return {
      id,
      eventId: event.id,
      amountMinor,
      ticketsTotal: total,
      statusToken: session.token,
      locale: values.locale,
    };
  } catch (error) {
    const rule = brokenRule(error);

    if (rule === null || rule === "unique") {
      serverLogger.error(error, "Registration could not be saved");
    }

    throw new RegistrationFailureError(
      rule === null ? REGISTRATION_FAILURE.registrationFailed : FAILURE_BY_RULE[rule],
    );
  }
}

/** Register someone from the public form. The database refuses duplicates and full events. */
export async function register(
  db: DrizzleD1Database,
  { event, form }: { event: EventDetail; form: FormVersionRecord | null },
  input: RegistrationInput,
): Promise<RegistrationResult> {
  if (!event.registrationOpen) {
    throw new RegistrationFailureError(REGISTRATION_FAILURE.registrationClosed);
  }

  if (form === null) {
    throw new RegistrationFailureError(REGISTRATION_FAILURE.eventUnavailable);
  }

  const name = prepareName(input.fullName);
  const tickets = prepareTickets(event, input.tickets, "public");
  const parsed = parseForm(form.schema);

  if ("problems" in parsed || (input.formVersion !== null && input.formVersion !== form.version)) {
    throw new RegistrationFailureError(REGISTRATION_FAILURE.invalidFormVersion);
  }

  const { answers, contact, issues } = checkRegistration(parsed.form, input);

  if (issues.length > 0) {
    throw new RegistrationFailureError(REGISTRATION_FAILURE.invalidPayload, {
      fields: ["answers"],
      issues,
    });
  }

  return save(
    db,
    event,
    {
      ...name,
      ...prepareContact(contact),
      source: "public",
      locale: registrationLocale(input.metadata, event.defaultLocale),
      formVersion: form.version,
      answers: checkAnswers(answers, form.version),
      consentAt: new Date(),
    },
    tickets,
  );
}

/** Register someone for them. Staff may skip the form, repeat a person and go over the limits. */
export async function registerByStaff(
  db: DrizzleD1Database,
  event: EventDetail,
  input: ManualRegistrationInput,
): Promise<RegistrationResult> {
  return save(
    db,
    event,
    {
      ...prepareName(input.fullName),
      ...prepareContact(input),
      source: "staff",
      locale: registrationLocale(input.metadata, event.defaultLocale),
      formVersion: input.formVersion,
      answers: checkAnswers(input.answers, input.formVersion),
      consentAt: input.consent === true ? new Date() : null,
    },
    prepareTickets(event, input.tickets, "staff"),
  );
}
