// @boundary client
import type { ComponentChildren, JSX } from "preact";

import { CONTACT_KIND } from "~/features/events/domain/constants";
import { localized } from "~/features/events/domain/localized";
import { defaultValueText, paymentMethodLabel } from "~/features/events/domain/presentation";
import type {
  LocalizedText,
  PaymentRecord,
  RegistrationContactRecord,
  RegistrationRecord,
  RegistrationTicketRecord,
} from "~/features/events/domain/types";
import { useLocale, useT } from "~/platform/i18n/preact";

import { registrationViewStyles as styles } from "./registration-overview-styles";
import { usePaymentText } from "./use-payment-text";

interface AnswerFieldView {
  key: string;
  label: LocalizedText;
  options: readonly { value: string; label: LocalizedText }[];
}

export function Card({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ComponentChildren;
}) {
  return (
    <section class={styles.card}>
      <div class={styles.cardHeader}>
        <h2 class={styles.cardTitle}>{title}</h2>
        {count === undefined ? null : <span class={styles.count}>{count}</span>}
      </div>
      {children}
    </section>
  );
}

export function DetailRow({ term, children }: { term: string; children: ComponentChildren }) {
  return (
    <div class={styles.row}>
      <dt class={styles.term}>{term}</dt>
      <dd class={styles.value}>{children}</dd>
    </div>
  );
}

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
  payment: PaymentRecord | null;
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
    <Card title={title ?? t("shared.name")}>
      <dl class={styles.details}>
        <DetailRow term={t("shared.event")}>{eventTitle}</DetailRow>
        <DetailRow term={t("shared.name")}>{registration.fullName}</DetailRow>
        <DetailRow term={t("engineAdmin.registrationId")}>
          <code class={styles.code}>{registration.id}</code>
        </DetailRow>
        <DetailRow term={t("shared.created")}>
          {dateTime.format(new Date(registration.createdAt))}
        </DetailRow>
        <DetailRow term={t("engineAdmin.formVersion")}>
          {registration.formVersion === null ? "—" : String(registration.formVersion)}
        </DetailRow>
        <DetailRow term={t("shared.amountDue")}>{money.format(amountDue / 100)}</DetailRow>
        <DetailRow term={t("shared.payment")}>{paymentText(registration)}</DetailRow>
        {showsPayBy && paymentDueAt !== null ? (
          <DetailRow term={t("shared.payBy")}>{dateTime.format(new Date(paymentDueAt))}</DetailRow>
        ) : null}
        {refundDue === 0 ? null : (
          <DetailRow term={t("shared.refundDue")}>{money.format(refundDue / 100)}</DetailRow>
        )}
        <DetailRow term={t("shared.checkedIn")}>{checkinStatusText}</DetailRow>
        {payment === null ? null : (
          <>
            <DetailRow term={t("shared.amountPaid")}>{money.format(amountPaid / 100)}</DetailRow>
            <DetailRow term={t("engineAdmin.paymentMethod")}>
              {paymentMethodLabel(payment.method, {
                cash: t("shared.cash"),
                eTransfer: t("shared.eTransfer"),
                other: t("shared.other"),
              })}
            </DetailRow>
            <DetailRow term={t("engineAdmin.paymentConfirmedAt")}>
              {dateTime.format(new Date(payment.updatedAt))}
            </DetailRow>
            {payment.note === null || payment.note.length === 0 ? null : (
              <DetailRow term={t("engineAdmin.paymentNote")}>{payment.note}</DetailRow>
            )}
          </>
        )}
      </dl>
      <div class={styles.badgeRow}>{actions}</div>
    </Card>
  );
}

export function RegistrationContactsCard({
  contacts,
}: {
  contacts: RegistrationContactRecord[];
}): JSX.Element {
  const t = useT();

  function contactFields(contact: RegistrationContactRecord): [string, string][] {
    const fields: [string, string][] = [];

    if (contact.emailAddress !== null) {
      fields.push([t("shared.email"), contact.emailAddress]);
    }
    if (contact.phoneNumber !== null) {
      fields.push([t("engineAdmin.phone"), contact.phoneNumber]);
    }
    if ((contact.addressLine1 ?? "").length > 0) {
      fields.push([t("engineAdmin.addressLine1"), contact.addressLine1 ?? ""]);
    }
    if (contact.addressLine2 !== null) {
      fields.push([t("engineAdmin.addressLine2"), contact.addressLine2]);
    }
    if ((contact.city ?? "").length > 0) {
      fields.push([t("shared.city"), contact.city ?? ""]);
    }
    if ((contact.province ?? "").length > 0) {
      fields.push([t("engineAdmin.province"), contact.province ?? ""]);
    }
    if ((contact.postalCode ?? "").length > 0) {
      fields.push([t("engineAdmin.postalCode"), contact.postalCode ?? ""]);
    }
    if ((contact.country ?? "").length > 0) {
      fields.push([t("shared.country"), contact.country ?? ""]);
    }
    if (contact.label !== null) {
      fields.push([t("engineAdmin.contactLabel"), contact.label]);
    }

    for (const [key, value] of Object.entries(contact.value)) {
      fields.push([key, defaultValueText(value)]);
    }

    return fields;
  }

  function contactKindLabel(kind: string) {
    if (kind === CONTACT_KIND.email) {
      return t("shared.email");
    }
    if (kind === CONTACT_KIND.phone) {
      return t("engineAdmin.phone");
    }
    return t("engineAdmin.mail");
  }

  return (
    <Card title={t("engineAdmin.contacts")} count={contacts.length}>
      {contacts.length === 0 ? (
        <p class={styles.empty}>{t("engineAdmin.noContacts")}</p>
      ) : (
        <div class={styles.section}>
          {contacts.map((contact) => {
            const kind = contactKindLabel(contact.kind);

            return (
              <div key={contact.id}>
                <div class={styles.badgeRow}>
                  <span class={styles.badgeAccent}>{kind}</span>
                  {contact.isPrimary ? (
                    <span class={styles.badge}>{t("engineAdmin.primaryContact")}</span>
                  ) : null}
                  {contact.isConfirmation ? (
                    <span class={styles.badge}>{t("engineAdmin.confirmationContact")}</span>
                  ) : null}
                </div>
                <dl class={styles.details}>
                  {contactFields(contact).map(([term, value]) => (
                    <DetailRow key={`${term}-${value}`} term={term}>
                      {value}
                    </DetailRow>
                  ))}
                </dl>
              </div>
            );
          })}
        </div>
      )}
    </Card>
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
    <Card title={t("shared.tickets")} count={tickets.length}>
      {tickets.length === 0 ? (
        <p class={styles.empty}>—</p>
      ) : (
        <table class={styles.table}>
          <thead>
            <tr>
              <th class={styles.th}>{t("shared.tickets")}</th>
              <th class={styles.th}>{t("engineAdmin.quantity")}</th>
              <th class={styles.th}>{t("engineAdmin.unitPrice")}</th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((ticket) => (
              <tr key={ticket.key}>
                <td class={styles.td}>
                  {localized(ticket.label, locale, ticket.key, defaultLocale)}
                  <p class={styles.note}>
                    <code class={styles.code}>{ticket.key}</code>
                  </p>
                </td>
                <td class={styles.td}>{ticket.quantity}</td>
                <td class={styles.td}>{money.format(ticket.unitPriceMinor / 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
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

  function answerText(value: unknown, field: AnswerFieldView | undefined): string {
    if (value === true) {
      return t("shared.yes");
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

  return (
    <Card title={t("engineAdmin.customAnswers")} count={entries.length}>
      {entries.length === 0 ? (
        <p class={styles.empty}>{t("engineAdmin.noAnswers")}</p>
      ) : (
        <table class={styles.table}>
          <thead>
            <tr>
              <th class={styles.th}>{t("engineAdmin.answerKey")}</th>
              <th class={styles.th}>{t("engineAdmin.answerValue")}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map(([key, value]) => {
              const field = fields.get(key);
              const label =
                field === undefined ? key : localized(field.label, locale, key, defaultLocale);

              return (
                <tr key={key}>
                  <td class={styles.td}>
                    <strong>{label}</strong>
                    {label === key ? null : (
                      <p class={styles.note}>
                        <code class={styles.code}>{key}</code>
                      </p>
                    )}
                  </td>
                  <td class={styles.td}>{answerText(value, field)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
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
    <Card title={t("engineAdmin.metadata")} count={entries.length}>
      {entries.length === 0 ? (
        <p class={styles.empty}>—</p>
      ) : (
        <dl class={styles.details}>
          {entries.map(([key, value]) => (
            <DetailRow key={key} term={key}>
              {defaultValueText(value)}
            </DetailRow>
          ))}
        </dl>
      )}
    </Card>
  );
}
