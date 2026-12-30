// @boundary client
import type { JSX } from "preact";

import { ticketFieldName } from "~/features/events/domain/form-schema/refs";
import type {
  ResolvedTicketField,
  ResolvedTicketType,
} from "~/features/events/domain/form-schema/resolve/resolve";
import { MAX_TICKETS_PER_REGISTRATION } from "~/features/events/domain/limits";
import { useLocale, useT } from "~/platform/i18n/preact";
import { formatMoney } from "~/platform/utils/format";
import "~/platform/ui/define-form-controls";

import type { FieldProps } from "./field-types";
import { FieldFrame } from "./FieldPrimitives";

type TicketFieldProps = FieldProps<ResolvedTicketField>;

export function TicketField({ field, error }: TicketFieldProps): JSX.Element {
  const locale = useLocale();
  const t = useT();
  const [remainingBefore = "", remainingAfter = ""] = t.list(
    "engineRegistration.event.remainingParts",
  );

  function ticketHelp(ticket: ResolvedTicketType) {
    const parts = [
      ticket.priceMinor === 0
        ? t("engineRegistration.event.free")
        : formatMoney(ticket.priceMinor, locale, ticket.currency),
    ];

    if (ticket.remaining !== null) {
      parts.push(
        ticket.remaining === 0
          ? t("engineRegistration.event.soldOut")
          : `${remainingBefore}${ticket.remaining}${remainingAfter}`,
      );
    }

    if (ticket.maxPerRegistration !== null) {
      parts.push(String(ticket.maxPerRegistration));
    }

    return parts.join(" · ");
  }

  const ticket = field.ticket;
  const max = Math.min(
    ticket.maxPerRegistration ?? MAX_TICKETS_PER_REGISTRATION,
    ticket.remaining ?? Number.POSITIVE_INFINITY,
  );

  return (
    <FieldFrame
      fieldRef={field.ref}
      label={ticket.label}
      required={false}
      help={ticketHelp(ticket)}
      error={error}
      fallbackError={t("engineRegistration.errors.required")}
    >
      <qui-number-input
        name={ticketFieldName(ticket.key)}
        integer
        min={ticket.minPerRegistration}
        max={max}
        step={1}
        defaultValue={String(ticket.defaultQuantity)}
      />
    </FieldFrame>
  );
}
