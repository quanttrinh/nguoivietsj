// @boundary client
import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { css } from "styled-system/css";
import { eventPath } from "~/features/events/domain/event-paths";
import { localized } from "~/features/events/domain/localized";
import {
  RegistrationAnswersCard,
  RegistrationContactsCard,
  RegistrationMetadataCard,
  RegistrationOverviewCard,
  RegistrationTicketsCard,
} from "~/features/events/registration/ui/shared/RegistrationOverviewCards";
import { usePaymentText } from "~/features/events/registration/ui/shared/use-payment-text";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { useApiQuery } from "~/platform/client/api/use-api-query";
import { clientLogger } from "~/platform/client/logger";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { QrImage } from "~/platform/ui/QrImage";
import { badge, layout, text } from "~/platform/ui/recipes";
import { dateTimeFormatter, moneyFormatter } from "~/platform/utils/format";

const getStatus = apiClient.api.events.status.$get;
const reportPayment = apiClient.api.events.status["payment-sent"].$post;
type StatusPayload = InferResponseType<typeof getStatus, 200>["data"];

const styles = {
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

/** Payment details, with a way to say the money was sent. */
function PaymentPanel({ payload, onReported }: { payload: StatusPayload; onReported: () => void }) {
  const t = useT();
  const locale = useLocale();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { cash, etransfer } = payload.event.payments;
  const { amountDue, amountPaid, paymentDueAt, state } = payload.registration;
  const reported = state === "payment_reported";
  const money = moneyFormatter(locale, payload.currency);
  const dateTime = dateTimeFormatter(locale, payload.event.timezone);

  async function report() {
    setPending(true);
    setError(null);
    try {
      await readApiJson(await reportPayment());
      onReported();
    } catch (error_) {
      clientLogger.error(error_);
      setError(apiErrorMessage(error_, t("engineRegistrationStatus.paymentSentFailed")));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <p class={text.body}>{t("engineRegistrationStatus.qrPending")}</p>
      <p class={text.body}>
        {t("engineRegistrationStatus.leftToPay")}{" "}
        <strong>{money.format((amountDue - amountPaid) / 100)}</strong>
      </p>
      {paymentDueAt === null || reported ? null : (
        <p class={text.body}>
          {t("engineRegistrationStatus.payByHelp")}{" "}
          <strong>{dateTime.format(new Date(paymentDueAt))}</strong>
        </p>
      )}
      {etransfer.enabled && etransfer.email !== null ? (
        <p class={text.body}>
          {t("engineRegistrationStatus.etransferInstruction")}{" "}
          <a class={text.link} href={`mailto:${etransfer.email}`}>
            {etransfer.email}
          </a>
        </p>
      ) : null}
      {cash.enabled && cash.address !== null ? (
        <p class={text.body}>
          {t("shared.payInPersonAt")} {cash.address}
        </p>
      ) : null}
      {!etransfer.enabled && !cash.enabled ? (
        <p class={text.body}>{t("engineRegistrationStatus.noPaymentInstructions")}</p>
      ) : null}
      {state === "awaiting_payment" ? (
        <qui-button
          type="button"
          variant="filled"
          disabled={pending}
          onClick={() => {
            void report();
          }}
        >
          {t("engineRegistrationStatus.paymentSent")}
        </qui-button>
      ) : null}
      <p class={text.body} role="status">
        {reported ? t("engineRegistrationStatus.paymentSentThanks") : null}
      </p>
      {error === null ? null : <Notice tone="error">{error}</Notice>}
    </>
  );
}

function NextStepPanel({
  payload,
  eventUrl,
  onReported,
}: {
  payload: StatusPayload;
  eventUrl: string;
  onReported: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { qrSvg } = payload;
  const isCancelled = payload.registration.state === "cancelled";

  function heading() {
    if (isCancelled) {
      return t("shared.registrationCancelled");
    }

    return qrSvg === null
      ? t("engineRegistrationStatus.paymentInstructions")
      : t("engineRegistrationStatus.qrTitle");
  }

  return (
    <Panel title={heading()}>
      {isCancelled ? <p class={text.body}>{t("engineRegistrationStatus.cancelledHelp")}</p> : null}
      {qrSvg === null ? null : (
        <>
          <QrImage class={styles.qr} svg={qrSvg} />
          <p class={text.body}>{t("engineRegistrationStatus.qrHelp")}</p>
        </>
      )}
      {isCancelled || qrSvg !== null ? null : (
        <PaymentPanel payload={payload} onReported={onReported} />
      )}
      <div class={layout.row}>
        <a class={text.link} href={eventUrl}>
          {t("shared.backToEvent")}
        </a>
        <a class={text.link} href={`/${locale}/events/status`}>
          {t("engineRegistrationStatus.findAnother")}
        </a>
      </div>
    </Panel>
  );
}

export default function StatusView(): JSX.Element | null {
  const t = useT();
  const locale = useLocale();

  const paymentText = usePaymentText();
  const [reported, setReported] = useState(false);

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
      <section class={layout.guard} role="alert">
        <h1 class={text.display}>{t("engineRegistrationStatus.linkInvalidTitle")}</h1>
        <p class={text.intro}>{t("engineRegistrationStatus.linkInvalid")}</p>
        <qui-button href={`/${locale}/events/status`} variant="filled">
          {t("engineRegistrationStatus.findAnother")}
        </qui-button>
      </section>
    );
  }

  if (data === null) {
    return null;
  }

  const title = localized(data.event.title, locale, "", data.event.defaultLocale);
  const money = moneyFormatter(locale, data.currency);
  const dateTime = dateTimeFormatter(locale, data.event.timezone);
  const eventUrl = eventPath(locale, data.event.slug);
  const { payment, checkin, answerFields } = data;
  const registration = reported
    ? { ...data.registration, state: "payment_reported" as const }
    : data.registration;

  return (
    <section class={layout.page}>
      <div class={layout.stack}>
        <h1 class={text.display}>{t("shared.yourRegistration")}</h1>
        <p class={text.intro}>{t("engineRegistrationStatus.intro")}</p>
        <span class={badge({ tone: registration.state === "cancelled" ? "neutral" : "success" })}>
          {paymentText(registration)}
        </span>
      </div>
      <div class={layout.halves}>
        <RegistrationOverviewCard
          title={t("shared.yourRegistration")}
          eventTitle={title}
          registration={registration}
          payment={payment}
          checkinStatusText={
            checkin === null
              ? t("shared.notCheckedIn")
              : `${t("shared.checkedIn")} · ${dateTime.format(new Date(checkin.checkedInAt))}`
          }
          money={money}
          dateTime={dateTime}
        />
        <NextStepPanel
          payload={{ ...data, registration }}
          eventUrl={eventUrl}
          onReported={() => {
            setReported(true);
          }}
        />
      </div>
      <div class={layout.halves}>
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
