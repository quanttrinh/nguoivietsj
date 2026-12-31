import type { InferResponseType } from "hono/client";

import { localized } from "~/features/events/domain/localized";
import { answerText, paymentMethodLabel } from "~/features/events/domain/presentation";
import type { apiClient } from "~/platform/client/api/client";
import type { TranslationKey } from "~/platform/i18n/keys";
import type { Translator } from "~/platform/i18n/translate";
import { type CsvCell, toCsv } from "~/platform/utils/csv";

type ListAttendees = (typeof apiClient.api.admin.events)[":eventId"]["attendees"]["$post"];
export type AttendeeList = InferResponseType<ListAttendees, 200>["data"];
export type Attendee = AttendeeList["attendees"][number];

/** A spreadsheet can't sort localized dates, so use `2027-06-01 18:30` in the event's time zone. */
function dateFormatter(timeZone: string) {
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    dateStyle: "short",
    timeStyle: "short",
  });

  return (value: string | null) => (value === null ? null : format.format(new Date(value)));
}

/** One row for each registration, with a column for each ticket type and question. */
export function attendeeCsv(
  { answerFields, attendees, event }: AttendeeList,
  {
    locale,
    paymentText,
    t,
  }: {
    locale: string;
    paymentText: (attendee: Attendee) => string;
    t: Translator<TranslationKey>;
  },
): string {
  const date = dateFormatter(event.timezone);
  const text = (value: Record<string, string>, fallback: string) =>
    localized(value, locale, fallback, event.defaultLocale);
  const methods = {
    cash: t("shared.cash"),
    eTransfer: t("shared.eTransfer"),
    other: t("shared.other"),
  };
  const header = [
    t("shared.name"),
    t("shared.email"),
    t("shared.phone"),
    t("shared.addressLine1"),
    ...event.ticketTypes.map((ticket) => text(ticket.label, ticket.key)),
    t("shared.payment"),
    t("shared.amountDue"),
    t("shared.amountPaid"),
    t("shared.paymentMethod"),
    t("shared.checkedIn"),
    t("shared.created"),
    ...answerFields.map((field) => text(field.label, field.key)),
    t("shared.registrationID"),
  ];
  const rows = attendees.map((attendee): CsvCell[] => {
    const { address, paymentMethod } = attendee;
    const place = [
      address?.line1,
      address?.line2,
      address?.city,
      address?.province,
      address?.postalCode,
      address?.country,
    ];

    return [
      attendee.fullName,
      attendee.email,
      attendee.phone,
      place.filter((part) => part != null && part !== "").join(", "),
      ...event.ticketTypes.map((ticket) => attendee.tickets[ticket.key] ?? 0),
      paymentText(attendee),
      (attendee.amountDue / 100).toFixed(2),
      (attendee.amountPaid / 100).toFixed(2),
      paymentMethod === null ? null : paymentMethodLabel(paymentMethod, methods),
      date(attendee.checkedInAt),
      date(attendee.createdAt),
      ...answerFields.map((field) =>
        answerText(attendee.answers[field.key], field, {
          locale,
          defaultLocale: event.defaultLocale,
          yes: t("shared.yes"),
        }),
      ),
      attendee.id,
    ];
  });

  return toCsv([header, ...rows]);
}
