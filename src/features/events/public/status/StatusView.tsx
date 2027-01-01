import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useEffect } from "preact/hooks";
import { css, cva, cx } from "styled-system/css";
import { grid, vstack } from "styled-system/patterns";

import { eventPath } from "~/features/events/domain/event-paths";
import { localized } from "~/features/events/domain/localized";
import {
  RegistrationAnswersCard,
  RegistrationContactCard,
  RegistrationOverviewCard,
  RegistrationTicketsCard,
} from "~/features/events/ui/RegistrationOverviewCards";
import { useLive } from "~/features/events/ui/use-live";
import { usePaymentText } from "~/features/events/ui/use-payment-text";
import { apiClient, readApiJson } from "~/platform/client/api/client";
import { queryStore } from "~/platform/client/query/registry";
import { useQuery } from "~/platform/client/query/use-query";
import { useAction } from "~/platform/client/use-action";
import { useLocale, useT, withI18n } from "~/platform/i18n/preact";
import { CopyButton } from "~/platform/ui/CopyButton";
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
type RegistrationState = StatusPayload["registration"]["state"];

const statusQuery = () =>
  queryStore("status", async () => {
    const { data } = await readApiJson(await getStatus());

    return data;
  });

const styles = {
  header: grid({
    gridTemplateColumns: { base: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" },
    gap: { base: "4", md: "6" },
    alignItems: "end",
  }),
  headerMeta: vstack({
    alignItems: { base: "stretch", md: "flex-end" },
    gap: "3",
  }),
  steps: css({
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: "2",
    listStyle: "none",
    p: "0",
    w: "full",
  }),
  pass: css({
    display: "grid",
    overflow: "hidden",
    rounded: "2xl",
    borderWidth: "thin",
    borderStyle: "solid",
    borderColor: "outlineVariant",
    bgColor: "surfaceContainerLowest",
  }),
  passHeader: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "3",
    bgColor: "primary",
    color: "onPrimary",
    px: "5",
    py: "4",
  }),
  passTitle: css({ textStyle: "title", color: "onPrimary" }),
  passBody: css({
    display: "grid",
    justifyItems: "center",
    gap: "4",
    p: "6",
    borderBlockStartWidth: "thick",
    borderBlockStartStyle: "dashed",
    borderColor: "outlineVariant",
    textAlign: "center",
  }),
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
  amountBox: css({
    display: "grid",
    gap: "1",
    rounded: "xl",
    borderWidth: "thin",
    borderStyle: "solid",
    borderColor: "gold.400",
    bgColor: "gold.100",
    color: "gold.900",
    px: "4",
    py: "3",
  }),
  copyRow: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "3",
    rounded: "lg",
    borderWidth: "thin",
    borderStyle: "solid",
    borderColor: "outlineVariant",
    bgColor: "surfaceContainerLow",
    px: "4",
    py: "3",
  }),
  fullButton: css({ display: "block", "&::part(button)": { w: "full" } }),
} as const;

const stepItem = cva({
  base: {
    textStyle: "captionStrong",
    display: "grid",
    gap: "1",
    paddingBlockStart: "2",
    borderBlockStartWidth: "thick",
    borderBlockStartStyle: "solid",
  },
  variants: {
    status: {
      done: { borderColor: "tertiary", color: "tertiary" },
      current: { borderColor: "primary", color: "onSurface" },
      upcoming: { borderColor: "outlineVariant", color: "onSurfaceVariant" },
    },
  },
});

const refresh = () => {
  statusQuery().revalidate();
};

function statusTone(state: RegistrationState): "neutral" | "success" | "warning" {
  if (state === "cancelled") {
    return "neutral";
  }

  return state === "confirmed" || state === "checked_in" ? "success" : "warning";
}

function ProgressSteps({ state }: { state: RegistrationState }) {
  const t = useT();

  if (state === "cancelled") {
    return null;
  }

  const paid = state === "confirmed" || state === "checked_in";
  const checkedIn = state === "checked_in";

  return (
    <ol class={styles.steps}>
      <li class={stepItem({ status: "done" })}>{t("shared.registered")}</li>
      <li class={stepItem({ status: paid ? "done" : "current" })}>{t("shared.paid")}</li>
      <li
        class={stepItem({
          status: checkedIn ? "done" : paid ? "current" : "upcoming",
        })}
      >
        {t("shared.checkedIn")}
      </li>
    </ol>
  );
}

/** Payment details, with one-tap copy controls and a way to say the money was sent. */
function PaymentPanel({ payload }: { payload: StatusPayload }) {
  const t = useT();
  const locale = useLocale();
  const { notice, pending, run } = useAction();
  const { cash, etransfer } = payload.event.payments;
  const { amountDue, amountPaid, id, paymentDueAt, state } = payload.registration;
  const reported = state === "payment_reported";
  const money = moneyFormatter(locale, payload.currency);
  const dateTime = dateTimeFormatter(locale, payload.event.timezone);

  const report = () =>
    run(
      async () => {
        await readApiJson(await reportPayment());
        refresh();
      },
      { failed: t("engineRegistrationStatus.paymentSentFailed") },
    );

  return (
    <>
      <div class={styles.amountBox}>
        <span class={text.caption}>{t("engineRegistrationStatus.leftToPay")}</span>
        <strong class={cx(text.heading, text.tabular)}>
          {money.format((amountDue - amountPaid) / 100)}
        </strong>
        {paymentDueAt === null || reported ? null : (
          <span class={text.caption}>
            {t("engineRegistrationStatus.payByHelp")} {dateTime.format(new Date(paymentDueAt))}
          </span>
        )}
      </div>

      {etransfer.enabled && etransfer.email !== null ? (
        <div class={styles.copyRow}>
          <div class={layout.tight}>
            <span class={text.caption}>{t("engineRegistrationStatus.etransferInstruction")}</span>
            <strong class={text.strong}>{etransfer.email}</strong>
          </div>
          <CopyButton value={etransfer.email} />
        </div>
      ) : null}

      <div class={styles.copyRow}>
        <div class={layout.tight}>
          <span class={text.caption}>{t("shared.registrationId")}</span>
          <code class={text.code}>{id}</code>
        </div>
        <CopyButton value={id} />
      </div>

      {cash.enabled && cash.address !== null ? (
        <p class={text.body}>
          {t("shared.payInPersonAt")} <strong>{cash.address}</strong>
        </p>
      ) : null}

      {!etransfer.enabled && !cash.enabled ? (
        <p class={text.body}>{t("engineRegistrationStatus.noPaymentInstructions")}</p>
      ) : null}

      <p class={text.muted}>{t("engineRegistrationStatus.qrPending")}</p>

      {state === "awaiting_payment" ? (
        <qui-button
          class={styles.fullButton}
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
      {notice === null ? null : <Notice tone={notice.tone}>{notice.message}</Notice>}
    </>
  );
}

/** Lets people give their tickets back before they pay. */
function CancelButton() {
  const t = useT();
  const { notice, pending, run } = useAction();
  const [dialog, confirm] = useConfirm();

  async function cancel() {
    const isSure = await confirm({
      title: t("engineRegistrationStatus.cancel"),
      message: t("engineRegistrationStatus.cancelConfirm"),
    });

    if (isSure) {
      await run(
        async () => {
          await readApiJson(await cancelRegistration());
          refresh();
        },
        { failed: t("engineRegistrationStatus.changeFailed") },
      );
    }
  }

  return (
    <>
      <div class={layout.row}>
        <qui-button
          type="button"
          variant="outlined"
          disabled={pending}
          onClick={() => {
            void cancel();
          }}
        >
          {t("engineRegistrationStatus.cancel")}
        </qui-button>
      </div>
      {notice === null ? null : <Notice tone={notice.tone}>{notice.message}</Notice>}
      {dialog}
    </>
  );
}

function NextStepPanel({
  payload,
  eventTitle,
  statusLabel,
}: {
  payload: StatusPayload;
  eventTitle: string;
  statusLabel: string;
}) {
  const t = useT();
  const locale = useLocale();
  const { qrSvg } = payload;
  const { fullName, state, tickets } = payload.registration;
  const isCancelled = state === "cancelled";
  const ticketSummary = tickets
    .map(
      ({ key, label, quantity }) =>
        `${quantity} × ${localized(label, locale, key, payload.event.defaultLocale)}`,
    )
    .join(", ");

  if (!isCancelled && qrSvg !== null) {
    return (
      <div class={styles.pass}>
        <div class={styles.passHeader}>
          <h2 class={styles.passTitle}>{eventTitle}</h2>
          <span class={badge({ tone: "success" })}>{statusLabel}</span>
        </div>
        <div class={styles.passBody}>
          <QrImage class={styles.qr} svg={qrSvg} />
          <div class={layout.tight}>
            <p class={text.title}>{fullName}</p>
            <p class={text.muted}>{ticketSummary}</p>
          </div>
          <p class={text.caption}>{t("engineRegistrationStatus.qrHelp")}</p>
        </div>
      </div>
    );
  }

  return (
    <Panel
      title={
        isCancelled
          ? t("shared.registrationCancelled")
          : t("engineRegistrationStatus.paymentInstructions")
      }
    >
      {isCancelled ? (
        <p class={text.body}>{t("engineRegistrationStatus.cancelledHelp")}</p>
      ) : (
        <PaymentPanel payload={payload} />
      )}
    </Panel>
  );
}

function StatusView(): JSX.Element {
  const t = useT();
  const locale = useLocale();

  const paymentText = usePaymentText();
  const { data, error, loading } = useQuery(statusQuery());

  useLive(data === null ? null : "/api/events/status/live", refresh);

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
    return (
      <section class={layout.page}>
        <p class={text.muted}>{t("shared.loading")}</p>
      </section>
    );
  }

  const title = localized(data.event.title, locale, "", data.event.defaultLocale);
  const money = moneyFormatter(locale, data.currency);
  const dateTime = dateTimeFormatter(locale, data.event.timezone);
  const eventUrl = eventPath(locale, data.event.slug);
  const { registration, payment, checkin, answerFields } = data;
  const statusLabel = paymentText(registration);
  const canCancel =
    registration.amountPaid === 0 &&
    (registration.state === "awaiting_payment" || registration.state === "confirmed");

  return (
    <section class={layout.page}>
      <div class={styles.header}>
        <div class={layout.tight}>
          <div class={layout.row}>
            <h1 class={text.display}>{t("shared.yourRegistration")}</h1>
            <span class={badge({ tone: statusTone(registration.state) })}>{statusLabel}</span>
          </div>
          <p class={text.intro}>{t("engineRegistrationStatus.intro")}</p>
        </div>
        <div class={styles.headerMeta}>
          <ProgressSteps state={registration.state} />
          <div class={layout.row}>
            <a class={text.link} href={eventUrl}>
              {t("shared.backToEvent")}
            </a>
            <a class={text.link} href={`/${locale}/events/status`}>
              {t("engineRegistrationStatus.findAnother")}
            </a>
          </div>
        </div>
      </div>
      <div class={layout.halves}>
        <NextStepPanel payload={data} eventTitle={title} statusLabel={statusLabel} />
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
          actions={canCancel ? <CancelButton /> : null}
        />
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
      </div>
    </section>
  );
}

export default withI18n(StatusView);
