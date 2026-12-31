import type { ComponentChildren, JSX } from "preact";

import { localized } from "~/features/events/domain/localized";
import {
  answerText,
  defaultValueText,
  paymentMethodLabel,
} from "~/features/events/domain/presentation";
import type {
  AnswerFieldView,
  PaymentRecord,
  Contact,
  RegistrationRecord,
  RegistrationTicketRecord,
} from "~/features/events/domain/types";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Detail, DetailList } from "~/platform/ui/DetailList";
import { Panel } from "~/platform/ui/Panel";
import { layout, text } from "~/platform/ui/recipes";

import { usePaymentText } from "./use-payment-text";

export function RegistrationOverviewCard({
  eventTitle,
  registration,
  payment,
  checkinStatusText,
  money,
  dateTime,
  title,
  actions,
}: {
  eventTitle: string;
  registration: Pick<
    RegistrationRecord,
    | "id"
    | "fullName"
    | "formVersion"
    | "createdAt"
    | "state"
    | "paymentDueAt"
    | "amountDue"
    | "amountPaid"
    | "refundDue"
  >;
  /** The note is only sent to staff. */
  payment: (Pick<PaymentRecord, "method" | "updatedAt"> & { note?: string | null }) | null;
  checkinStatusText: string;
  money: Intl.NumberFormat;
  dateTime: Intl.DateTimeFormat;
  title?: string;
  actions?: ComponentChildren;
}): JSX.Element {
  const t = useT();
  const paymentText = usePaymentText();
  const { amountDue, amountPaid, paymentDueAt, refundDue, state } = registration;
  const showsPayBy = state === "awaiting_payment" || state === "partly_paid";

  return (
    <Panel title={title ?? t("shared.name")}>
      <DetailList>
        <Detail term={t("shared.event")}>{eventTitle}</Detail>
        <Detail term={t("shared.name")}>{registration.fullName}</Detail>
        <Detail term={t("shared.registrationId")}>
          <code class={text.code}>{registration.id}</code>
        </Detail>
        <Detail term={t("shared.created")}>
          {dateTime.format(new Date(registration.createdAt))}
        </Detail>
        <Detail term={t("shared.formVersion")}>
          {registration.formVersion === null ? "—" : String(registration.formVersion)}
        </Detail>
        <Detail term={t("shared.amountDue")}>{money.format(amountDue / 100)}</Detail>
        <Detail term={t("shared.payment")}>{paymentText(registration)}</Detail>
        {showsPayBy && paymentDueAt !== null ? (
          <Detail term={t("shared.payBy")}>{dateTime.format(new Date(paymentDueAt))}</Detail>
        ) : null}
        {refundDue === 0 ? null : (
          <Detail term={t("shared.refundDue")}>{money.format(refundDue / 100)}</Detail>
        )}
        <Detail term={t("shared.checkedIn")}>{checkinStatusText}</Detail>
        {payment === null ? null : (
          <>
            <Detail term={t("shared.amountPaid")}>{money.format(amountPaid / 100)}</Detail>
            <Detail term={t("shared.paymentMethod")}>
              {paymentMethodLabel(payment.method, {
                cash: t("shared.cash"),
                eTransfer: t("shared.eTransfer"),
                other: t("shared.other"),
              })}
            </Detail>
            <Detail term={t("shared.paymentConfirmedAt")}>
              {dateTime.format(new Date(payment.updatedAt))}
            </Detail>
            {(payment.note ?? "") === "" ? null : (
              <Detail term={t("shared.paymentNote")}>{payment.note}</Detail>
            )}
          </>
        )}
      </DetailList>
      {actions === undefined ? null : <div class={layout.row}>{actions}</div>}
    </Panel>
  );
}

export function RegistrationContactCard({
  contact: { address, email, phone },
  actions,
}: {
  contact: Contact;
  actions?: ComponentChildren;
}): JSX.Element {
  const t = useT();
  const fields = [
    [t("shared.email"), email],
    [t("shared.phone"), phone],
    [t("shared.addressLine1"), address?.line1],
    [t("shared.addressLine2"), address?.line2],
    [t("shared.city"), address?.city],
    [t("shared.province"), address?.province],
    [t("shared.postalCode"), address?.postalCode],
    [t("shared.country"), address?.country],
  ].filter(([, value]) => value != null);

  return (
    <Panel title={t("shared.contacts")}>
      {fields.length === 0 ? (
        <p class={text.muted}>{t("shared.noContacts")}</p>
      ) : (
        <DetailList>
          {fields.map(([term, value]) => (
            <Detail key={term} term={term ?? ""}>
              {value}
            </Detail>
          ))}
        </DetailList>
      )}
      {actions}
    </Panel>
  );
}

export function RegistrationTicketsCard({
  tickets,
  defaultLocale,
  money,
}: {
  tickets: RegistrationTicketRecord[];
  defaultLocale: string;
  money: Intl.NumberFormat;
}): JSX.Element {
  const t = useT();
  const locale = useLocale();
  return (
    <Panel title={t("shared.tickets")} count={tickets.length}>
      {tickets.length === 0 ? (
        <p class={text.muted}>—</p>
      ) : (
        <DetailList>
          {tickets.map(({ key, label, quantity, unitPriceMinor }) => (
            <Detail key={key} term={localized(label, locale, key, defaultLocale)}>
              {quantity} × {money.format(unitPriceMinor / 100)}
            </Detail>
          ))}
        </DetailList>
      )}
    </Panel>
  );
}

export function RegistrationAnswersCard({
  answers,
  answerFields,
  defaultLocale,
}: {
  answers: Record<string, unknown>;
  answerFields: readonly AnswerFieldView[];
  defaultLocale: string;
}): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const entries = Object.entries(answers);
  const fields = new Map(answerFields.map((field) => [field.key, field]));

  return (
    <Panel title={t("shared.customAnswers")} count={entries.length}>
      {entries.length === 0 ? (
        <p class={text.muted}>{t("shared.noAnswers")}</p>
      ) : (
        <DetailList>
          {entries.map(([key, value]) => {
            const field = fields.get(key);

            return (
              <Detail
                key={key}
                term={
                  field === undefined ? key : localized(field.label, locale, key, defaultLocale)
                }
              >
                {answerText(value, field, { locale, defaultLocale, yes: t("shared.yes") })}
              </Detail>
            );
          })}
        </DetailList>
      )}
    </Panel>
  );
}

export function RegistrationMetadataCard({
  metadata,
}: {
  metadata: Record<string, unknown>;
}): JSX.Element {
  const t = useT();
  const entries = Object.entries(metadata);

  return (
    <Panel title={t("shared.metadata")} count={entries.length}>
      {entries.length === 0 ? (
        <p class={text.muted}>—</p>
      ) : (
        <DetailList>
          {entries.map(([key, value]) => (
            <Detail key={key} term={key}>
              {defaultValueText(value)}
            </Detail>
          ))}
        </DetailList>
      )}
    </Panel>
  );
}
