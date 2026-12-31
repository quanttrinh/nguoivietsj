// @boundary shared
/* oxlint-disable unicorn/prefer-export-from -- schema types are also used by record interfaces in this module. */
/** Shared event-engine record types plus schema-derived input types. */

import type { RegistrationState } from "~/features/events/domain/registration-state";
import type { LocalizedText } from "~/features/events/domain/schemas/common";
import type {
  EventPayments,
  EventTicketLimits,
  EventLocation,
} from "~/features/events/server/schemas/event";
import type { EventNotes } from "~/features/events/server/schemas/notes";
import type { TicketTypeInput } from "~/features/events/server/schemas/tickets";

import type { CONTACT_KIND, EventStatus, FormVersionStatus, PaymentMethod } from "./constants";

export type { ContactKind, EventStatus, FormVersionStatus, PaymentMethod } from "./constants";

export type {
  ContactInput,
  EmailContact,
  MailContact,
  PhoneContact,
  RegistrationInput,
  TicketSelection,
} from "~/features/events/server/schemas/registration";
export type { EventCreateInput, EventUpdateInput } from "~/features/events/server/schemas/event";
export type { EventNoteBlock, EventNotes } from "~/features/events/server/schemas/notes";
export type { LocalizedText } from "~/features/events/domain/schemas/common";
export type { TicketTypeInput } from "~/features/events/server/schemas/tickets";
export type { FormVersionInput } from "~/features/events/server/schemas/form";

export type { EventLocation, EventPayments, EventTicketLimits };

export interface PaymentRecord {
  id: string;
  registrationId: string;
  amountMinor: number;
  currency: string;
  method: PaymentMethod;
  confirmedBy: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EventRecord {
  id: string;
  slug: string;
  defaultLocale: string;
  aliases: string[];
  status: EventStatus;
  registrationOpen: boolean;
  startsAt: string | null;
  endsAt: string | null;
  timezone: string;
  title: LocalizedText;
  summary: LocalizedText;
  location: EventLocation;
  payments: EventPayments;
  notes: EventNotes;
  createdAt: string;
  updatedAt: string;
  ticketsTotal: number;
}

/** Adds what only staff see, because counting registrations reads one row for each. */
export type StaffEvent<TEvent extends EventRecord> = TEvent & { registrationCount: number };

export type RegistrationSummary = Omit<RegistrationRecord, "answers">;

export interface TicketTypeRecord extends TicketTypeInput {
  eventId: string;
  ticketsSold: number;
  createdAt: string;
  updatedAt: string;
}

export interface EventWithLimits extends EventRecord {
  limits: EventTicketLimits;
}

export interface EventDetail extends EventWithLimits {
  /** Days an unpaid registration is held, or null for no limit. */
  paymentHoldDays: number | null;
  ticketTypes: TicketTypeRecord[];
}

export type PublicEventSummary = Pick<
  EventRecord,
  | "id"
  | "slug"
  | "defaultLocale"
  | "registrationOpen"
  | "startsAt"
  | "timezone"
  | "title"
  | "summary"
>;

/** Minimal field metadata needed to label a registration's custom answers. */
export interface AnswerFieldView {
  key: string;
  label: LocalizedText;
  /** Choices, so an answer can be shown by its label. */
  options: readonly { value: string; label: LocalizedText }[];
}

/** A spreadsheet file, or a list to print for the door. */
export type AttendeeListFormat = "csv" | "print";

export interface FormVersionRecord {
  eventId: string;
  version: number;
  schema: Record<string, unknown>;
  status: FormVersionStatus;
  createdAt: string;
  publishedAt: string | null;
}

export interface ContactInputBase {
  label: string | null;
  isPrimary: boolean;
  isConfirmation: boolean;
  value: Record<string, unknown>;
}

export interface RegistrationContactBase extends ContactInputBase {
  id: string;
}

export interface RegistrationEmailContact extends RegistrationContactBase {
  kind: typeof CONTACT_KIND.email;
  emailAddress: string;
  phoneNumber: null;
  addressLine1: null;
  addressLine2: null;
  city: null;
  province: null;
  postalCode: null;
  country: null;
}

export interface RegistrationPhoneContact extends RegistrationContactBase {
  kind: typeof CONTACT_KIND.phone;
  emailAddress: null;
  phoneNumber: string;
  addressLine1: null;
  addressLine2: null;
  city: null;
  province: null;
  postalCode: null;
  country: null;
}

export interface RegistrationMailContact extends RegistrationContactBase {
  kind: typeof CONTACT_KIND.mail;
  emailAddress: null;
  phoneNumber: null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  province: string;
  postalCode: string;
  country: string;
}

export type RegistrationContactRecord =
  | RegistrationEmailContact
  | RegistrationPhoneContact
  | RegistrationMailContact;

export interface RegistrationTicketRecord {
  key: string;
  quantity: number;
  unitPriceMinor: number;
  currency: string;
  label: LocalizedText;
}

export interface RegistrationRecord {
  state: RegistrationState;
  paymentDueAt: string | null;
  amountDue: number;
  /** Money received, less refunds. */
  amountPaid: number;
  /** Money to give back after a cancellation or overpayment. */
  refundDue: number;
  id: string;
  eventId: string;
  formVersion: number | null;
  fullName: string;
  createdAt: string;
  metadata: { locale: string; source: "public" | "staff" };
  contacts: RegistrationContactRecord[];
  tickets: RegistrationTicketRecord[];
  answers: Record<string, unknown>;
}

export interface CheckinRecord {
  registrationId: string;
  checkedInAt: string;
}

export interface RegistrationResult {
  id: string;
  eventId: string;
  amountMinor: number;
  ticketsTotal: number;
  statusToken: string;
  locale: string;
}
