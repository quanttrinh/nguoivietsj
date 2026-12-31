// @boundary client
import type { JSX } from "preact";

import { ticketRef } from "~/features/events/domain/forms/check-registration";
import type { PublicTicket } from "~/features/events/domain/forms/public-form";
import { MAX_TICKETS_PER_REGISTRATION } from "~/features/events/domain/limits";
import { useLocale, useT } from "~/platform/i18n/preact";
import { formatMoney } from "~/platform/utils/format";

import { styles } from "../../shared/registration-styles";
import { FieldFrame } from "./FieldPrimitives";
import type { QuestionProps } from "./question-props";

export function TicketsField({
  question,
  errors,
  text,
  tickets,
}: QuestionProps<"tickets"> & { tickets: readonly PublicTicket[] }): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const [leftBefore = "", leftAfter = ""] = t.list("engineRegistration.event.remainingParts");
  const [maxBefore = "", maxAfter = ""] = t.list("engineRegistration.event.maxParts");

  function details({
    currency,
    description,
    maxPerRegistration,
    priceMinor,
    remaining,
  }: PublicTicket) {
    const price =
      priceMinor === 0
        ? t("engineRegistration.event.free")
        : formatMoney(priceMinor, locale, currency);
    const left =
      remaining === 0
        ? t("engineRegistration.event.soldOut")
        : remaining !== null && `${leftBefore}${remaining}${leftAfter}`;
    const most = maxPerRegistration !== null && `${maxBefore}${maxPerRegistration}${maxAfter}`;

    return [description, price, left, most].filter(Boolean).join(" · ");
  }

  return (
    <fieldset class={styles.group}>
      <legend class={styles.legend}>{text(question.label) ?? t("shared.tickets")}</legend>
      <p class={styles.sectionDescription}>
        {text(question.help) ?? t("engineRegistration.fields.tickets.help")}
      </p>
      <div class={styles.fields}>
        {tickets.map((ticket) => {
          const name = ticketRef(ticket.key);
          const most = ticket.maxPerRegistration ?? MAX_TICKETS_PER_REGISTRATION;

          return (
            <FieldFrame
              key={ticket.key}
              fieldRef={name}
              label={ticket.label}
              required={false}
              help={details(ticket)}
              error={errors[name]}
            >
              <qui-number-input
                name={name}
                integer
                min={0}
                max={Math.min(most, ticket.remaining ?? most)}
                step={1}
                defaultValue={String(ticket.defaultQuantity)}
              />
            </FieldFrame>
          );
        })}
      </div>
    </fieldset>
  );
}
