// @boundary client
import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useEffect } from "preact/hooks";

import { css } from "styled-system/css";
import { vstack, wrap } from "styled-system/patterns";
import { localized } from "~/features/events/domain/localized";
import { registrationViewStyles } from "~/features/events/registration/ui/shared/registration-overview-styles";
import {
  RegistrationAnswersCard,
  RegistrationContactsCard,
  RegistrationMetadataCard,
  RegistrationOverviewCard,
  RegistrationTicketsCard,
} from "~/features/events/registration/ui/shared/RegistrationOverviewCards";
import { apiClient, readApiJson } from "~/platform/client/api/client";
import { useApiQuery } from "~/platform/client/api/use-api-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import { guardPageStyles } from "~/platform/ui/guard-page-styles";
import { QrImage } from "~/platform/ui/QrImage";
import { dateTimeFormatter, moneyFormatter } from "~/platform/utils/format";

const getStatus = apiClient.api.events.status.$get;
type StatusPayload = InferResponseType<typeof getStatus, 200>["data"];

const styles = {
  section: vstack({ alignItems: "stretch", gap: "6", paddingBlockStart: { base: "2", md: "3" } }),
  top: vstack({ alignItems: "stretch", gap: "3" }),
  title: css({ textStyle: { base: "headline-md", md: "headline-lg" } }),
  intro: css({ fontSize: "md", color: "onSurfaceVariant" }),
  badge: css({
    textStyle: "body-md-strong",
    display: "inline-flex",
    w: "fit-content",
    rounded: "full",
    bgColor: "tertiaryContainer",
    color: "onTertiaryContainer",
    px: "3",
    py: "1",
  }),
  grid: registrationViewStyles.grid,
  panel: registrationViewStyles.card,
  cardTitle: registrationViewStyles.cardTitle,
  value: registrationViewStyles.value,
  link: registrationViewStyles.link,
  actions: wrap({ gap: "3" }),
  note: registrationViewStyles.note,
  qr: css({
    w: "64",
    maxW: "full",
    rounded: "xl",
    borderWidth: "thin",
    borderStyle: "solid",
    borderColor: "outlineVariant",
    bgColor: "white",
    p: "3",
    display: "block",
    h: "auto",
  }),
} as const;

function QrPanel({ payload, eventUrl }: { payload: StatusPayload; eventUrl: string }) {
  const t = useT();
  const locale = useLocale();
  const qrSvg = payload.paid ? payload.qrSvg : null;
  const paidWithQr = qrSvg !== null;

  return (
    <div class={styles.panel}>
      <div class={registrationViewStyles.cardHeader}>
        <h2 class={styles.cardTitle}>
          {paidWithQr
            ? t("engineRegistrationStatus.qrTitle")
            : t("engineRegistrationStatus.paymentInstructions")}
        </h2>
      </div>
      {paidWithQr ? (
        <>
          <QrImage class={styles.qr} svg={qrSvg} />
          <p class={styles.intro}>{t("engineRegistrationStatus.qrHelp")}</p>
        </>
      ) : (
        <>
          <p class={styles.intro}>{t("engineRegistrationStatus.qrPending")}</p>
          {payload.event.payments.etransfer.enabled &&
          payload.event.payments.etransfer.email !== null ? (
            <p class={styles.value}>
              {t("engineRegistrationStatus.etransferInstruction")}{" "}
              <a class={styles.link} href={`mailto:${payload.event.payments.etransfer.email}`}>
                {payload.event.payments.etransfer.email}
              </a>
            </p>
          ) : null}
          {payload.event.payments.cash.enabled && payload.event.payments.cash.address !== null ? (
            <p class={styles.value}>
              {t("shared.payInPersonAt")} {payload.event.payments.cash.address}
            </p>
          ) : null}
          {!payload.event.payments.etransfer.enabled && !payload.event.payments.cash.enabled ? (
            <p class={styles.value}>{t("engineRegistrationStatus.noPaymentInstructions")}</p>
          ) : null}
        </>
      )}
      <div class={styles.actions}>
        <a class={styles.link} href={eventUrl}>
          {t("shared.backToEvent")}
        </a>
        <a class={styles.link} href={`/${locale}/events/status`}>
          {t("engineRegistrationStatus.findAnother")}
        </a>
      </div>
    </div>
  );
}

export default function StatusView(): JSX.Element | null {
  const t = useT();
  const locale = useLocale();

  function paymentBadgeText(payload: StatusPayload) {
    if (!payload.paid) {
      return t("shared.paymentPending");
    }
    return payload.payment === null ? t("shared.noPaymentRequired") : t("shared.paymentConfirmed");
  }

  const { data, error, loading } = useApiQuery("status", async () => {
    const payload = await readApiJson(await getStatus());

    return payload.data;
  });

  useEffect(() => {
    if (data === null) {
      return;
    }

    const title = localized(data.event.title, locale, "", data.event.defaultLocale);
    document.title = `${t("shared.yourRegistration")}: ${title}`;
  }, [data, locale, t]);

  if (loading) {
    return null;
  }

  if (data === null && error !== null) {
    return (
      <section class={guardPageStyles.section}>
        <div class={guardPageStyles.panel} role="alert">
          <h1 class={guardPageStyles.title}>{t("engineRegistrationStatus.linkInvalidTitle")}</h1>
          <p class={guardPageStyles.message}>{t("engineRegistrationStatus.linkInvalid")}</p>
          <qui-button href={`/${locale}/events/status`} variant="filled">
            {t("engineRegistrationStatus.findAnother")}
          </qui-button>
        </div>
      </section>
    );
  }

  if (data === null) {
    return null;
  }

  const title = localized(data.event.title, locale, "", data.event.defaultLocale);
  const money = moneyFormatter(locale, data.currency);
  const dateTime = dateTimeFormatter(locale, data.event.timezone);
  const eventUrl = `/${locale}/events/registration?slug=${encodeURIComponent(data.event.slug)}`;
  const { registration, payment, checkin, answerFields } = data;

  return (
    <section class={styles.section}>
      <div class={styles.top}>
        <h1 class={styles.title}>{t("shared.yourRegistration")}</h1>
        <p class={styles.intro}>{t("engineRegistrationStatus.intro")}</p>
        <span class={styles.badge}>{paymentBadgeText(data)}</span>
      </div>
      <div class={styles.grid}>
        <RegistrationOverviewCard
          title={t("shared.yourRegistration")}
          eventTitle={title}
          registration={registration}
          payment={payment}
          amountDue={data.amountDue}
          paymentStatusText={paymentBadgeText(data)}
          checkinStatusText={
            checkin === null
              ? t("shared.notCheckedIn")
              : `${t("shared.checkedIn")} · ${dateTime.format(new Date(checkin.checkedInAt))}`
          }
          money={money}
          dateTime={dateTime}
        />
        <QrPanel payload={data} eventUrl={eventUrl} />
      </div>
      <div class={styles.grid}>
        <RegistrationContactsCard contacts={registration.contacts} />
        <RegistrationTicketsCard
          tickets={registration.tickets}
          defaultLocale={data.event.defaultLocale}
          money={money}
        />
        <RegistrationAnswersCard
          answers={registration.answers}
          answerFields={answerFields}
          defaultLocale={data.event.defaultLocale}
        />
        <RegistrationMetadataCard metadata={registration.metadata} />
      </div>
    </section>
  );
}
