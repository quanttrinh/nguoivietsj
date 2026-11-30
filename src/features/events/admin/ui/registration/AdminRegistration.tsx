// @boundary client
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { css } from "styled-system/css";
import { adminQueries } from "~/features/events/admin/ui/shared/queries";
import { adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { localized } from "~/features/events/domain/localized";
import { registrationPaymentStatusText } from "~/features/events/domain/presentation";
import { registrationViewStyles as styles } from "~/features/events/registration/ui/shared/registration-overview-styles";
import {
  RegistrationAnswersCard,
  RegistrationContactsCard,
  RegistrationMetadataCard,
  RegistrationOverviewCard,
  RegistrationTicketsCard,
} from "~/features/events/registration/ui/shared/RegistrationOverviewCards";
import { apiErrorMessage } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import { dateTimeFormatter, moneyFormatter } from "~/platform/utils/format";

import EventTitle from "../shared/EventTitle";

export default function AdminRegistration(): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const [params, setParams] = useState<{ eventId: string; registrationId: string } | null>();

  useEffect(() => {
    const query = new URLSearchParams(globalThis.location.search);
    const eventId = query.get("event");
    const registrationId = query.get("registration");

    setParams(eventId === null || registrationId === null ? null : { eventId, registrationId });
  }, []);

  const { data, error, loading } = useQuery(
    params === null || params === undefined
      ? null
      : adminQueries.registration(params.eventId, params.registrationId),
  );
  const payload = data?.data ?? null;

  useEffect(() => {
    if (payload === null) {
      return;
    }

    const title = localized(payload.event.title, locale, "", payload.event.defaultLocale);

    document.title = `${t("shared.registrationDetails")}: ${title}`;
  }, [payload, locale, t]);

  if (params === undefined || loading) {
    return <p class={styles.note}>{t("engineAdmin.loading")}</p>;
  }
  if (params === null) {
    return <p class={styles.error}>{t("engineAdmin.registrationNotFound")}</p>;
  }
  if (error !== null && payload === null) {
    return <p class={styles.error}>{apiErrorMessage(error, t("engineAdmin.loadFailed"))}</p>;
  }
  if (payload === null) {
    return <p class={styles.note}>{t("engineAdmin.loading")}</p>;
  }

  const { registration, payment, checkin, answerFields } = payload;
  const eventTitle = localized(payload.event.title, locale, "", payload.event.defaultLocale);
  const money = moneyFormatter(locale, payload.currency);
  const dateTime = dateTimeFormatter(locale, payload.event.timezone);

  return (
    <div class={styles.section}>
      <EventTitle
        locale={locale}
        id="engine-registration-title"
        class={css({ textStyle: { base: "headline-sm", md: "headline-md" } })}
      />
      <RegistrationOverviewCard
        title={t("shared.registrationDetails")}
        eventTitle={eventTitle}
        registration={registration}
        payment={payment}
        amountDue={payload.amountDue}
        paymentStatusText={registrationPaymentStatusText(payment, payload.amountDue, {
          paid: t("engineAdmin.paid"),
          unpaid: t("engineAdmin.unpaid"),
          noPaymentRequired: t("shared.noPaymentRequired"),
        })}
        checkinStatusText={
          checkin === null
            ? t("shared.notCheckedIn")
            : `${t("shared.checkedIn")} · ${dateTime.format(new Date(checkin.checkedInAt))}`
        }
        money={money}
        dateTime={dateTime}
        actions={
          <>
            <a
              class={styles.link}
              href={adminEventUrl(locale, {
                view: "qr",
                eventId: payload.event.id,
                params: new URLSearchParams({ registration: registration.id }),
              })}
            >
              {t("shared.qRCode")}
            </a>
            <a
              class={styles.link}
              href={adminEventUrl(locale, {
                view: "support",
                eventId: payload.event.id,
              })}
            >
              {t("engineAdmin.supportLink")}
            </a>
          </>
        }
      />
      <div class={styles.grid}>
        <RegistrationContactsCard contacts={registration.contacts} />
        <RegistrationTicketsCard
          tickets={registration.tickets}
          defaultLocale={payload.event.defaultLocale}
          money={money}
        />
        <RegistrationAnswersCard
          answers={registration.answers}
          answerFields={answerFields}
          defaultLocale={payload.event.defaultLocale}
        />
        <RegistrationMetadataCard metadata={registration.metadata} />
      </div>
    </div>
  );
}
