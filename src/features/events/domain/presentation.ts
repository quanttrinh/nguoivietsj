// @boundary shared
import { CONTACT_KIND } from "~/features/events/domain/constants";
import { localized } from "~/features/events/domain/localized";
import type { AnswerFieldView, RegistrationContactRecord } from "~/features/events/domain/types";

/** Convert a schema default value to the text used by form controls. */
export function defaultValueText(value: unknown): string {
  if (value == null) {
    return "";
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return JSON.stringify(value);
}

/** An answer in words, using the labels of the choices. */
export function answerText(
  value: unknown,
  field: AnswerFieldView | undefined,
  { defaultLocale, locale, yes }: { defaultLocale: string; locale: string; yes: string },
): string {
  if (value === true) {
    return yes;
  }

  const values: unknown[] = Array.isArray(value) ? value : [value];

  return values
    .map((item) => {
      const option = field?.options.find((candidate) => candidate.value === item);

      return option === undefined
        ? defaultValueText(item)
        : localized(option.label, locale, option.value, defaultLocale);
    })
    .join(", ");
}

export function contactDisplay(contact: RegistrationContactRecord): string {
  if (contact.kind === CONTACT_KIND.email) {
    return contact.emailAddress;
  }

  if (contact.kind === CONTACT_KIND.phone) {
    return contact.phoneNumber;
  }

  return `${contact.city}, ${contact.province}`;
}

/** Compact "key × quantity" summary of a registration's tickets. */
export function ticketSummary(tickets: readonly { key: string; quantity: number }[]): string {
  return tickets.map((ticket) => `${ticket.key} × ${ticket.quantity}`).join(", ");
}

interface PaymentMethodLabels {
  cash: string;
  eTransfer: string;
  other: string;
}

/** Localized label for a payment method. */
export function paymentMethodLabel(method: string, labels: PaymentMethodLabels): string {
  if (method === "cash") {
    return labels.cash;
  }

  return method === "etransfer" ? labels.eTransfer : labels.other;
}

export function indexByRegistrationId<TItem extends { registrationId: string }>(
  records: readonly TItem[],
): Map<string, TItem> {
  return new Map(records.map((record) => [record.registrationId, record]));
}
