// @boundary server

import { type as ark } from "arktype";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { CONTACT_KIND } from "~/features/events/domain/constants";
import { validateRegistrationForm } from "~/features/events/domain/form-schema";
import { formSchemaSchema } from "~/features/events/domain/form-schema/schema/schema";
import type { RegistrationFormIssue } from "~/features/events/domain/form-schema/types";
import { LIMITS } from "~/features/events/domain/limits";
import type {
  ContactInput,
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
  normalizePhone,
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
  readonly issues: RegistrationFormIssue[] | undefined;

  constructor(
    code: RegistrationFailureCode,
    options: { fields?: string[]; issues?: RegistrationFormIssue[] } = {},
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
type ContactValues = Pick<RegistrationValues, "email" | "phone" | "address" | "confirmBy">;

/** Turn the contact list from the form into one email, phone and address. */
function prepareContacts(contacts: readonly ContactInput[]): ContactValues {
  const kinds = new Set(contacts.map((contact) => contact.kind));
  const [confirmation, ...others] = contacts.filter((contact) => contact.isConfirmation);

  if (kinds.size < contacts.length || others.length > 0) {
    throw invalidPayload("contacts");
  }

  const values: ContactValues = { confirmBy: confirmation?.kind ?? null };

  for (const contact of contacts) {
    if (contact.kind === CONTACT_KIND.email) {
      values.email = normalizeEmail(contact.email.trim());
    } else if (contact.kind === CONTACT_KIND.phone) {
      values.phone = normalizePhone(contact.phone);
    } else {
      values.address = {
        line1: contact.addressLine1.trim(),
        line2: contact.addressLine2?.trim() ?? null,
        city: contact.city.trim(),
        province: normalizeUppercaseCode(contact.province),
        postalCode: normalizeUppercaseCode(contact.postalCode),
        country: normalizeUppercaseCode(contact.country),
      };
    }
  }

  return values;
}

function prepareName(input: string): Pick<RegistrationValues, "fullName" | "nameNormalized"> {
  const fullName = input.trim();

  if (fullNameSchema(fullName) instanceof ark.errors) {
    throw invalidPayload("fullName");
  }

  return { fullName, nameNormalized: normalizeFullName(fullName) };
}

interface TicketPreparation {
  tickets: RegistrationTicketRecord[];
  total: number;
  amountMinor: number;
}

interface TicketLimitChecks {
  /** Per-type quantity and capacity checks, applied before a selection is totalled. */
  checkType: (type: TicketTypeRecord, quantity: number) => void;
  /** Aggregate per-registration and event capacity checks, applied once at the end. */
  checkTotal: (event: EventDetail, total: number) => void;
}

interface TicketPreparationOptions {
  /** Eligible ticket types: active-only publicly, all for staff-assisted registrations. */
  types: readonly TicketTypeRecord[];
  /** Error raised when a selected key is not eligible. */
  unavailableError: () => RegistrationFailureError;
  /** Public registrations must select at least one ticket. */
  requireSelection: boolean;
  /** Limit checks for this path; manual registrations skip all of them. */
  limits: TicketLimitChecks;
}

const REGISTERED_TICKET_LIMITS: TicketLimitChecks = {
  checkType(type, quantity) {
    if (quantity > 0 && quantity < type.minPerRegistration) {
      throw new RegistrationFailureError(REGISTRATION_FAILURE.ticketLimit);
    }

    if (quantity > 0) {
      if (type.maxPerRegistration !== null && quantity > type.maxPerRegistration) {
        throw new RegistrationFailureError(REGISTRATION_FAILURE.ticketLimit);
      }

      if (type.capacity !== null && type.ticketsSold + quantity > type.capacity) {
        throw new RegistrationFailureError(REGISTRATION_FAILURE.ticketTypeCapacity);
      }
    }
  },
  checkTotal(event, total) {
    const combinedLimit = event.limits.maxTicketsPerRegistration;

    if (combinedLimit !== null && total > combinedLimit) {
      throw new RegistrationFailureError(REGISTRATION_FAILURE.ticketLimit);
    }

    const eventLimit = event.limits.maxTotalTickets;

    if (eventLimit !== null && event.ticketsTotal + total > eventLimit) {
      throw new RegistrationFailureError(REGISTRATION_FAILURE.eventCapacity);
    }
  },
};

const UNLIMITED_TICKETS: TicketLimitChecks = {
  // Staff-assisted registrations intentionally bypass all quantity and capacity checks.
  checkType: () => undefined,
  checkTotal: () => undefined,
};

/**
 * Shared ticket selection/totalling for both registration paths. Each path
 * supplies its eligible ticket types, unavailable-key error, and limit checks
 * so error codes and enforcement stay path-specific.
 */
function prepareSelectedTickets(
  event: EventDetail,
  selections: readonly TicketSelection[],
  options: TicketPreparationOptions,
): TicketPreparation {
  const { limits, requireSelection, types, unavailableError } = options;
  const byKey = new Map(types.map((type) => [type.key, type]));
  const selected = new Map<string, number>();

  for (const selection of selections) {
    if (selection.quantity !== 0) {
      if (selected.has(selection.key)) {
        throw invalidPayload("tickets");
      }

      if (!byKey.has(selection.key)) {
        throw unavailableError();
      }

      selected.set(selection.key, selection.quantity);
    }
  }

  if (requireSelection && selected.size === 0) {
    throw invalidPayload("tickets");
  }

  let total = 0;
  let amountMinor = 0;
  const tickets: RegistrationTicketRecord[] = [];

  for (const type of types) {
    const quantity = selected.get(type.key) ?? 0;

    if (quantity > 0) {
      limits.checkType(type, quantity);

      total += quantity;
      amountMinor += quantity * type.priceMinor;
      tickets.push({
        key: type.key,
        quantity,
        unitPriceMinor: type.priceMinor,
        currency: event.limits.currency,
        label: type.label,
      });
    }
  }

  limits.checkTotal(event, total);

  return { tickets, total, amountMinor };
}

function prepareTickets(event: EventDetail, input: RegistrationInput): TicketPreparation {
  return prepareSelectedTickets(event, input.tickets, {
    types: event.ticketTypes.filter((type) => type.active),
    unavailableError: () =>
      new RegistrationFailureError(REGISTRATION_FAILURE.ticketTypeUnavailable),
    requireSelection: true,
    limits: REGISTERED_TICKET_LIMITS,
  });
}

function prepareManualTickets(
  event: EventDetail,
  input: ManualRegistrationInput,
): TicketPreparation {
  return prepareSelectedTickets(event, input.tickets, {
    types: event.ticketTypes,
    unavailableError: () => invalidPayload("tickets"),
    requireSelection: false,
    limits: UNLIMITED_TICKETS,
  });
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
  const contacts = prepareContacts(input.contacts);
  const tickets = prepareTickets(event, input);
  const schema = formSchemaSchema(form.schema);

  if (
    schema instanceof ark.errors ||
    (input.formVersion !== null && input.formVersion !== form.version)
  ) {
    throw new RegistrationFailureError(REGISTRATION_FAILURE.invalidFormVersion);
  }

  const { answers, issues } = validateRegistrationForm(schema, input);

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
      ...contacts,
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
      ...prepareContacts(input.contacts),
      source: "staff",
      locale: registrationLocale(input.metadata, event.defaultLocale),
      formVersion: input.formVersion,
      answers: checkAnswers(input.answers, input.formVersion),
      consentAt: input.consent === true ? new Date() : null,
    },
    prepareManualTickets(event, input),
  );
}
