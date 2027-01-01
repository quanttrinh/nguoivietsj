import type { InferRequestType } from "hono/client";

import { EVENT_STATUS } from "~/features/events/domain/constants";
import { DEFAULT_CURRENCY } from "~/features/events/domain/defaults";
import { DEFAULT_PAYMENT_HOLD_DAYS } from "~/features/events/domain/limits";
import type {
  EventDetail,
  EventNotes,
  ExternalRegistration,
  TicketTypeInput,
} from "~/features/events/domain/types";
import type { apiClient } from "~/platform/client/api/client";
import { readFormChecked, readFormValue } from "~/platform/client/form-controls";
import { isLocale, locales } from "~/platform/i18n";

import { fromEventLocal } from "./event-date-time";

export type EventPayload = InferRequestType<typeof apiClient.api.admin.events.$post>["json"];

function orNull(value: string): string | null {
  return value === "" ? null : value;
}

function numberOrNull(value: string): number | null {
  return value === "" ? null : Number(value);
}

/** The event in the form, or null when a value can't be used. */
export function readEventForm(
  form: HTMLFormElement,
  parts: {
    slug: string | null;
    source: EventDetail | null;
    notes: EventNotes;
    ticketTypes: TicketTypeInput[];
    externalRegistration: ExternalRegistration | null;
  },
): EventPayload | null {
  const data = new FormData(form);
  function value(name: string): string {
    return readFormValue(data, name).trim();
  }
  function checked(name: string): boolean {
    return readFormChecked(data, name);
  }
  function translations(name: string): Record<string, string> {
    return Object.fromEntries(
      locales
        .map((language) => [language, value(`${name}-${language}`)] as const)
        .filter(([, translation]) => translation !== ""),
    );
  }
  const timezone = value("timezone");
  function dateTime(name: string): string | null {
    return fromEventLocal({ date: value(`${name}-date`), time: value(`${name}-time`) }, timezone);
  }

  const title = translations("title");
  const status = Object.values(EVENT_STATUS).find((option) => option === value("status"));
  const defaultLocale = value("defaultLocale");

  if (Object.keys(title).length === 0 || status === undefined || !isLocale(defaultLocale)) {
    return null;
  }

  const isExternal = parts.externalRegistration !== null;
  const fallbackLimits = parts.source?.limits ?? {
    currency: DEFAULT_CURRENCY,
    maxTicketsPerRegistration: null,
    maxTotalTickets: null,
  };
  const fallbackPayments = parts.source?.payments ?? {
    etransfer: { enabled: false, email: null },
    cash: { enabled: false, address: null, mapUrl: null, mapEmbedUrl: null },
  };
  const fallbackHoldDays =
    parts.source === null ? DEFAULT_PAYMENT_HOLD_DAYS : parts.source.paymentHoldDays;

  try {
    return {
      slug: parts.slug ?? value("slug"),
      ticketTypes: parts.ticketTypes,
      defaultLocale,
      aliases: value("aliases")
        .split(/[\n,]+/u)
        .map((alias) => alias.trim().toLowerCase())
        .filter((alias) => alias !== ""),
      title,
      summary: translations("summary"),
      startsAt: dateTime("startsAt"),
      endsAt: dateTime("endsAt"),
      timezone,
      status,
      registrationOpen: checked("registrationOpen"),
      externalRegistration: parts.externalRegistration,
      limits: isExternal
        ? fallbackLimits
        : {
            currency: value("currency").toUpperCase(),
            maxTicketsPerRegistration: numberOrNull(value("maxTicketsPerRegistration")),
            maxTotalTickets: numberOrNull(value("maxTotalTickets")),
          },
      paymentHoldDays: isExternal ? fallbackHoldDays : numberOrNull(value("paymentHoldDays")),
      location: {
        name: value("locationName"),
        address: value("locationAddress"),
        mapUrl: orNull(value("locationMapUrl")),
        mapEmbedUrl: orNull(value("locationMapEmbedUrl")),
      },
      payments: isExternal
        ? fallbackPayments
        : {
            etransfer: {
              enabled: checked("etransferEnabled"),
              email: orNull(value("etransferEmail")),
            },
            cash: {
              enabled: checked("cashEnabled"),
              address: orNull(value("cashAddress")),
              mapUrl: orNull(value("cashMapUrl")),
              mapEmbedUrl: orNull(value("cashMapEmbedUrl")),
            },
          },
      notes: parts.notes,
    };
  } catch (error) {
    // The date library throws this for a time zone it doesn't know.
    if (error instanceof RangeError) {
      return null;
    }

    throw error;
  }
}
