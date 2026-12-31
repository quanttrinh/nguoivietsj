// @boundary client
import type { JSX } from "preact";

import { css } from "styled-system/css";
import { ticketRef } from "~/features/events/domain/forms/check-registration";
import type { PublicTicket } from "~/features/events/domain/forms/public-form";
import { MAX_TICKETS_PER_REGISTRATION } from "~/features/events/domain/limits";
import { useLocale, useT } from "~/platform/i18n/preact";
import { layout, text as textStyles } from "~/platform/ui/recipes";
import { formatMoney } from "~/platform/utils/format";

import type { QuestionProps } from "./question-props";

const styles = {
  row: css({
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) 8rem",
    columnGap: "4",
    alignItems: "center",
    py: "3",
    borderBlockStartWidth: "thin",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: "outlineVariant",
  }),
};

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
    <fieldset class={layout.group}>
      <legend class={textStyles.strong}>{text(question.label) ?? t("shared.tickets")}</legend>
      <p class={textStyles.muted}>
        {text(question.help) ?? t("engineRegistration.fields.tickets.help")}
      </p>
      <div>
        {tickets.map((ticket) => {
          const name = ticketRef(ticket.key);
          const most = ticket.maxPerRegistration ?? MAX_TICKETS_PER_REGISTRATION;

          return (
            <qui-field key={ticket.key} data-field-ref={name} invalid={errors[name] !== undefined}>
              <div class={styles.row}>
                <div>
                  <qui-field-label>{ticket.label}</qui-field-label>
                  <p class={textStyles.muted}>{details(ticket)}</p>
                </div>
                <qui-number-input
                  name={name}
                  integer
                  min={0}
                  max={Math.min(most, ticket.remaining ?? most)}
                  step={1}
                  defaultValue={String(ticket.defaultQuantity)}
                />
              </div>
              <qui-field-error-text>{errors[name]}</qui-field-error-text>
            </qui-field>
          );
        })}
      </div>
    </fieldset>
  );
}
