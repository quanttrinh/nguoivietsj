// @boundary client
import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { css } from "styled-system/css";
import { vstack } from "styled-system/patterns";
import { adminQueries } from "~/features/events/admin/ui/shared/queries";
import { adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { apiClient, apiErrorMessage } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { QrImage } from "~/platform/ui/QrImage";
import { layout, text } from "~/platform/ui/recipes";

import EventTitle from "../shared/EventTitle";

const getRegistrationQr =
  apiClient.api.admin.events[":eventId"].registrations[":registrationId"].qr.$get;
type QrResponse = InferResponseType<typeof getRegistrationQr, 200>["data"];

const styles = {
  shell: vstack({ alignItems: "center" }),
  card: vstack({
    alignItems: "center",
    gap: "5",
    textAlign: "center",
    maxW: "xl",
    w: "full",
  }),
  body: vstack({ alignItems: "center", gap: "4", w: "full" }),
  qr: css({
    w: "72",
    maxW: "full",
    rounded: "xl",
    bgColor: "white",
    p: "4",
    shadow: "md",
    display: "block",
    h: "auto",
  }),
};

interface ContentInput {
  params: { eventId: string; registrationId: string } | null | undefined;
  data: QrResponse | null;
  error: unknown;
  loading: boolean;
}

function QrContent({ params, data, error, loading }: ContentInput): JSX.Element {
  const t = useT();
  const locale = useLocale();

  if (params === undefined || loading) {
    return <p class={text.muted}>{t("engineAdmin.loading")}</p>;
  }

  if (params === null) {
    return <Notice tone="error">{t("engineCheckin.registrationNotFound")}</Notice>;
  }

  if (error !== null && data === null) {
    return <Notice tone="error">{apiErrorMessage(error, t("engineAdmin.loadFailed"))}</Notice>;
  }

  if (data === null) {
    return <p class={text.muted}>{t("engineAdmin.loading")}</p>;
  }

  return (
    <>
      <div class={styles.body}>
        {data.qrAvailable && data.qrSvg !== null ? (
          <>
            <p class={text.muted}>{t("engineCheckin.qrHelp")}</p>
            <QrImage class={styles.qr} svg={data.qrSvg} />
            <p class={text.title}>{data.registration.fullName}</p>
          </>
        ) : (
          <Notice tone="warning">{t("engineCheckin.paymentPendingQr")}</Notice>
        )}
      </div>
      <div class={layout.row}>
        <qui-button
          variant="filled"
          onClick={() => {
            globalThis.print();
          }}
        >
          {t("engineCheckin.printQr")}
        </qui-button>
        <qui-button
          variant="outlined"
          href={adminEventUrl(locale, {
            view: "checkin",
            eventId: params.eventId,
          })}
        >
          {t("engineCheckin.openScanner")}
        </qui-button>
      </div>
    </>
  );
}

export default function AdminQr(): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const [params, setParams] = useState<
    { eventId: string; registrationId: string } | null | undefined
  >();

  useEffect(() => {
    const search = new URLSearchParams(globalThis.location.search);
    const eventId = search.get("event");
    const registrationId = search.get("registration");
    setParams(eventId === null || registrationId === null ? null : { eventId, registrationId });
  }, []);

  const { data, error, loading } = useQuery(
    params == null ? null : adminQueries.registrationQr(params.eventId, params.registrationId),
  );

  useEffect(() => {
    if (data === null) {
      return;
    }

    document.title = `${t("engineCheckin.qrTitle")}: ${data.registration.fullName}`;
  }, [data, locale, t]);

  return (
    <div class={styles.shell}>
      <div class={styles.card}>
        <EventTitle locale={locale} class={text.heading} />
        <QrContent params={params} data={data} error={error} loading={loading} />
      </div>
    </div>
  );
}
