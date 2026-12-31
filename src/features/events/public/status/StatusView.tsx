import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { css } from "styled-system/css";

import { eventPath } from "~/features/events/domain/event-paths";
import { localized } from "~/features/events/domain/localized";
import {
  RegistrationAnswersCard,
  RegistrationContactCard,
  RegistrationMetadataCard,
  RegistrationOverviewCard,
  RegistrationTicketsCard,
} from "~/features/events/ui/RegistrationOverviewCards";
import { usePaymentText } from "~/features/events/ui/use-payment-text";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { clientLogger } from "~/platform/client/logger";
import { queryStore } from "~/platform/client/query/registry";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT, withI18n } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { QrImage } from "~/platform/ui/QrImage";
import { badge, layout, text } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";
import { dateTimeFormatter, moneyFormatter } from "~/platform/utils/format";

import { ContactEditor } from "./ContactEditor";

const getStatus = apiClient.api.events.status.$get;
const cancelRegistration = apiClient.api.events.status.cancel.$post;
const reportPayment = apiClient.api.events.status["payment-sent"].$post;
type StatusPayload = InferResponseType<typeof getStatus, 200>["data"];

const statusQuery = () =>
  queryStore("status", async () => {
    const { data } = await readApiJson(await getStatus());

    return data;
  });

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
function PaymentPanel({ payload, onChange }: { payload: StatusPayload; onChange: () => void }) {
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
      onChange();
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
      <output class={text.body}>
        {reported ? t("engineRegistrationStatus.paymentSentThanks") : null}
      </output>
      {error === null ? null : <Notice tone="error">{error}</Notice>}
    </>
  );
}

/** Lets people give their tickets back before they pay. */
function CancelButton({ onChange }: { onChange: () => void }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [dialog, confirm] = useConfirm();

  async function cancel() {
    const isSure = await confirm({
      title: t("engineRegistrationStatus.cancel"),
      message: t("engineRegistrationStatus.cancelConfirm"),
    });

    if (!isSure) {
      return;
    }

    setError(null);
    try {
      await readApiJson(await cancelRegistration());
      onChange();
    } catch (error_) {
      clientLogger.error(error_);
      setError(apiErrorMessage(error_, t("engineRegistrationStatus.changeFailed")));
    }
  }

  return (
    <>
      <div class={layout.row}>
        <qui-button
          type="button"
          variant="outlined"
          onClick={() => {
            void cancel();
          }}
        >
          {t("engineRegistrationStatus.cancel")}
        </qui-button>
      </div>
      {error === null ? null : <Notice tone="error">{error}</Notice>}
      {dialog}
    </>
  );
}

function NextStepPanel({
  payload,
  eventUrl,
  onChange,
}: {
  payload: StatusPayload;
  eventUrl: string;
  onChange: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const { qrSvg } = payload;
  const { amountPaid, state } = payload.registration;
  const isCancelled = state === "cancelled";
  const canCancel = amountPaid === 0 && (state === "awaiting_payment" || state === "confirmed");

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
        <PaymentPanel payload={payload} onChange={onChange} />
      )}
      {canCancel ? <CancelButton onChange={onChange} /> : null}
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

function StatusView(): JSX.Element | null {
  const t = useT();
  const locale = useLocale();

  const paymentText = usePaymentText();
  const { data, error, loading, refresh } = useQuery(statusQuery());

  useEffect(() => {
    if (data === null) {
      return;
    }

    const title = localized(data.event.title, locale, "", data.event.defaultLocale);
    document.title = `${t("shared.yourRegistration")}: ${title}`;
  }, [data, locale, t]);

  if (data === null && error !== null && !loading) {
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
  const { registration, payment, checkin, answerFields } = data;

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
        <NextStepPanel payload={data} eventUrl={eventUrl} onChange={refresh} />
      </div>
      <div class={layout.halves}>
        <RegistrationContactCard
          contact={registration}
          actions={
            registration.state === "cancelled" || registration.state === "checked_in" ? null : (
              <ContactEditor contact={registration} onChange={refresh} />
            )
          }
        />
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

export default withI18n(StatusView);
