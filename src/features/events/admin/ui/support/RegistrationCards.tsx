// @boundary client
import type { JSX } from "preact";

import { adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { tableStyles } from "~/features/events/admin/ui/shared/styles/table";
import {
  contactDisplay,
  indexByRegistrationId,
  ticketSummary,
} from "~/features/events/domain/presentation";
import type { CheckinRecord, PaymentRecord } from "~/features/events/domain/types";
import { usePaymentText } from "~/features/events/registration/ui/shared/use-payment-text";
import { useLocale, useT } from "~/platform/i18n/preact";

import type { SupportData } from "./AdminSupport";

export default function RegistrationCards({
  data,
  money,
  dateTime,
  eventId,
  onEdit,
}: {
  data: SupportData;
  money: Intl.NumberFormat;
  dateTime: Intl.DateTimeFormat;
  eventId: string;
  onEdit: (registrationId: string) => void;
}): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const paymentText = usePaymentText();
  const paymentsById = indexByRegistrationId<PaymentRecord>(data.payments);
  const checkinsById = indexByRegistrationId<CheckinRecord>(data.checkins);

  return (
    <div class={tableStyles.mobileCards}>
      {data.registrations.map((registration) => {
        const due = registration.amountDue;
        const payment = paymentsById.get(registration.id) ?? null;
        const checkin = checkinsById.get(registration.id) ?? null;

        return (
          <div class={tableStyles.mobileCard} key={registration.id}>
            <div class={tableStyles.mobileCardHeading}>
              <a
                class={tableStyles.link}
                href={adminEventUrl(locale, {
                  view: "registration",
                  eventId,
                  params: new URLSearchParams({ registration: registration.id }),
                })}
              >
                <strong>{registration.fullName}</strong>
              </a>
              <a
                class={tableStyles.link}
                href={adminEventUrl(locale, {
                  view: "qr",
                  eventId,
                  params: new URLSearchParams({ registration: registration.id }),
                })}
              >
                {t("shared.qRCode")}
              </a>
            </div>
            <p class={tableStyles.note}>
              <code class={tableStyles.code}>{registration.id}</code>
            </p>
            <div class={tableStyles.mobileCardGrid}>
              <div>
                <span class={tableStyles.mobileCardLabel}>{t("engineAdmin.contact")}</span>
                <span class={tableStyles.mobileCardValue}>
                  {registration.contacts.map((contact) => contactDisplay(contact)).join("; ")}
                </span>
              </div>
              <div>
                <span class={tableStyles.mobileCardLabel}>{t("engineAdmin.ticketsTotal")}</span>
                <span class={tableStyles.mobileCardValue}>
                  {ticketSummary(registration.tickets)}
                </span>
              </div>
              <div>
                <span class={tableStyles.mobileCardLabel}>{t("shared.amountDue")}</span>
                <span class={tableStyles.mobileCardValue}>{money.format(due / 100)}</span>
              </div>
              <div>
                <span class={tableStyles.mobileCardLabel}>{t("shared.payment")}</span>
                <span class={tableStyles.mobileCardValue}>{paymentText(registration)}</span>
              </div>
              <div>
                <span class={tableStyles.mobileCardLabel}>{t("engineAdmin.checkinFilter")}</span>
                <span class={tableStyles.mobileCardValue}>
                  {checkin === null
                    ? t("engineAdmin.notAvailable")
                    : dateTime.format(new Date(checkin.checkedInAt))}
                </span>
              </div>
              <div>
                <span class={tableStyles.mobileCardLabel}>{t("shared.created")}</span>
                <span class={tableStyles.mobileCardValue}>
                  {dateTime.format(new Date(registration.createdAt))}
                </span>
              </div>
            </div>
            {due === 0 && payment === null ? null : (
              <p class={tableStyles.note}>
                <button
                  type="button"
                  class={tableStyles.link}
                  onClick={() => {
                    onEdit(registration.id);
                  }}
                >
                  {payment === null
                    ? t("engineAdmin.confirmPayment")
                    : t("engineAdmin.updatePayment")}
                </button>
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
