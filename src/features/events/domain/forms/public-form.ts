import { localized, nullableLocalized } from "~/features/events/domain/localized";
import type { EventDetail, FormVersionRecord } from "~/features/events/domain/types";

import { parseForm } from "./check-form";

/** Public-safe event details in one language, shared by built-in and external registration pages. */
function publicEventView(event: EventDetail, locale: string) {
  const { defaultLocale } = event;

  return {
    id: event.id,
    slug: event.slug,
    defaultLocale,
    title: localized(event.title, locale, event.slug, defaultLocale),
    summary: localized(event.summary, locale, "", defaultLocale),
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    timezone: event.timezone,
    location: event.location,
    // Where to pay is only shown to people who registered.
    payments: {
      cash: event.payments.cash.enabled,
      etransfer: event.payments.etransfer.enabled,
    },
    paymentHoldDays: event.paymentHoldDays,
    notes: event.notes[locale] ?? event.notes[defaultLocale] ?? Object.values(event.notes)[0] ?? [],
    registrationOpen: event.registrationOpen,
    externalRegistration: event.externalRegistration,
  };
}

export type PublicEventView = ReturnType<typeof publicEventView>;

/** External registration details for events handled outside the built-in form. */
export function publicExternalEvent(event: EventDetail, locale: string) {
  if (event.externalRegistration === null) {
    return null;
  }

  return {
    event: publicEventView(event, locale),
    locale,
    mode: event.externalRegistration.mode,
    url: event.externalRegistration.url,
  };
}

export type PublicExternalEvent = NonNullable<ReturnType<typeof publicExternalEvent>>;

/** An event with its form and tickets, in one language, as the registration page needs it. */
export function publicForm(
  event: EventDetail,
  version: Pick<FormVersionRecord, "schema" | "version">,
  locale: string,
) {
  const parsed = parseForm(version.schema);

  if ("problems" in parsed) {
    return null;
  }

  const { defaultLocale, limits } = event;

  return {
    event: publicEventView(event, locale),
    formVersion: version.version,
    locale,
    form: parsed.form,
    tickets: event.ticketTypes
      .filter((ticket) => ticket.active)
      .toSorted(
        (left, right) => left.sortOrder - right.sortOrder || left.key.localeCompare(right.key),
      )
      .map((ticket) => ({
        key: ticket.key,
        label: localized(ticket.label, locale, ticket.key, defaultLocale),
        description: nullableLocalized(ticket.description ?? undefined, locale, defaultLocale),
        priceMinor: ticket.priceMinor,
        currency: limits.currency,
        minPerRegistration: ticket.minPerRegistration,
        maxPerRegistration: ticket.maxPerRegistration,
        defaultQuantity: ticket.defaultQuantity,
        remaining:
          ticket.capacity === null ? null : Math.max(ticket.capacity - ticket.ticketsSold, 0),
      })),
  };
}

export type PublicForm = NonNullable<ReturnType<typeof publicForm>>;
export type PublicTicket = PublicForm["tickets"][number];
