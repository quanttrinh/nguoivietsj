import { SUPPORTED_CURRENCY_CODES } from "~/features/events/domain/defaults";
import { isReservedSlug } from "~/features/events/domain/event-paths";
import type { LocalizedText } from "~/features/events/domain/types";
import { safeHttpsUrl } from "~/features/events/domain/url";

import type { EventLocation, EventPayments, ExternalRegistration } from "./schemas/event";
import type { EventNotes } from "./schemas/notes";
import type { TicketTypeInput } from "./schemas/tickets";

/** Rules between ticket fields. Returns the fields that break one. */
export function validateTicketTypes(ticketTypes: readonly TicketTypeInput[]): string[] {
  const keys = new Set<string>();

  return ticketTypes.flatMap((ticket, index) => {
    const { minPerRegistration: min, defaultQuantity } = ticket;
    const max = ticket.maxPerRegistration ?? Infinity;
    const repeated = keys.has(ticket.key);
    keys.add(ticket.key);

    return [
      ...(repeated ? ["key"] : []),
      ...(max < min ? ["maxPerRegistration"] : []),
      ...(defaultQuantity < min || defaultQuantity > max ? ["defaultQuantity"] : []),
    ].map((field) => `ticketTypes/${index}/${field}`);
  });
}

const WEB_PROTOCOLS = new Set(["http:", "https:"]);

/** Links are shown to visitors, so other schemes such as `javascript:` are refused. */
function isWebUrl(value: string | null) {
  return value === null || WEB_PROTOCOLS.has(URL.parse(value)?.protocol ?? "");
}

/** Unlike `Intl.supportedValuesOf`, the formatter also accepts older names for a timezone. */
function isTimezone(timeZone: string) {
  try {
    return new Intl.DateTimeFormat(undefined, { timeZone }).resolvedOptions().timeZone !== "";
  } catch {
    return false;
  }
}

interface EventRules {
  slug: string;
  defaultLocale: string;
  title: LocalizedText;
  aliases: readonly string[];
  startsAt: string | null;
  endsAt: string | null;
  timezone: string;
  limits: { currency: string };
}

interface EventDetails {
  location?: EventLocation | undefined;
  payments?: EventPayments | undefined;
  notes?: EventNotes | undefined;
  externalRegistration?: ExternalRegistration | null | undefined;
}

/**
 * Rules between event fields, for the event as it will be saved. `details` are only checked when
 * they are being changed. Returns the fields that break a rule.
 */
export function validateEvent(event: EventRules, details: EventDetails): string[] {
  const { startsAt, endsAt, aliases, slug } = event;
  const { location, payments, notes = {}, externalRegistration } = details;
  const cash = payments?.cash;
  const etransfer = payments?.etransfer;

  const endsFirst =
    startsAt !== null && endsAt !== null && Date.parse(endsAt) < Date.parse(startsAt);

  const broken = {
    startsAt: endsFirst,
    endsAt: endsFirst,
    timezone: !isTimezone(event.timezone),
    "limits.currency": !SUPPORTED_CURRENCY_CODES.has(event.limits.currency),
    "location.mapUrl": !isWebUrl(location?.mapUrl ?? null),
    "location.mapEmbedUrl": !isWebUrl(location?.mapEmbedUrl ?? null),
    "payments.etransfer.email": etransfer?.enabled === true && (etransfer.email ?? "") === "",
    "payments.cash.address": cash?.enabled === true && (cash.address ?? "") === "",
    "payments.cash.mapUrl": !isWebUrl(cash?.mapUrl ?? null),
    "payments.cash.mapEmbedUrl": !isWebUrl(cash?.mapEmbedUrl ?? null),
    "externalRegistration.url":
      externalRegistration != null && safeHttpsUrl(externalRegistration.url) === null,
    slug: isReservedSlug(slug),
    title: (event.title[event.defaultLocale] ?? "").trim() === "",
  };

  return [
    ...Object.entries(broken).flatMap(([field, isBroken]) => (isBroken ? [field] : [])),
    ...aliases.flatMap((alias, index) =>
      alias === slug || aliases.indexOf(alias) < index || isReservedSlug(alias)
        ? [`aliases/${index}`]
        : [],
    ),
    ...Object.entries(notes).flatMap(([locale, blocks]) =>
      blocks.flatMap((block, index) =>
        block.type === "link" && !isWebUrl(block.href) ? [`notes.${locale}.${index}.href`] : [],
      ),
    ),
  ];
}
