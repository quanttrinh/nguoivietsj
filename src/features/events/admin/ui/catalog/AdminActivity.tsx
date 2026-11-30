// @boundary client
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { adminQueries } from "~/features/events/admin/ui/shared/queries";
import { tableStyles } from "~/features/events/admin/ui/shared/styles/table";
import { localized } from "~/features/events/domain/localized";
import { apiErrorMessage } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import { dateTimeFormatter } from "~/platform/utils/format";

export default function AdminActivity(): JSX.Element {
  const t = useT();
  const locale = useLocale();

  function actionLabel(action: string) {
    if (action === "payment.confirm") {
      return t("engineAdmin.paymentConfirmAction");
    }
    if (action === "payment.update") {
      return t("engineAdmin.paymentUpdateAction");
    }
    if (action === "payment.unconfirm") {
      return t("engineAdmin.paymentUnconfirmAction");
    }
    return action;
  }

  const [eventId, setEventId] = useState<string | null | undefined>();

  useEffect(() => {
    setEventId(new URLSearchParams(globalThis.location.search).get("event"));
  }, []);

  const { data, error, loading } = useQuery(
    eventId == null ? null : adminQueries.activity(eventId),
  );

  useEffect(() => {
    if (data?.event === undefined) {
      return;
    }

    const title = localized(data.event.title, locale, data.event.slug, data.event.defaultLocale);

    document.title = `${t("shared.activity")}: ${title}`;
  }, [data, locale, t]);

  if (eventId === undefined || loading) {
    return <p class={tableStyles.note}>{t("engineAdmin.loading")}</p>;
  }

  if (eventId === null) {
    return <p class={tableStyles.error}>{t("engineAdmin.eventNotFound")}</p>;
  }

  if (error !== null && data === null) {
    return <p class={tableStyles.error}>{apiErrorMessage(error, t("engineAdmin.loadFailed"))}</p>;
  }

  if (data?.event === undefined) {
    return <p class={tableStyles.error}>{t("engineAdmin.eventNotFound")}</p>;
  }

  const activity = data.activity;

  if (activity.length === 0) {
    return <p class={tableStyles.empty}>{t("engineAdmin.noActivity")}</p>;
  }

  const dateFormatter = dateTimeFormatter(locale, data.event.timezone);

  return (
    <>
      <table class={tableStyles.responsiveTable}>
        <thead>
          <tr>
            <th class={tableStyles.th}>{t("engineAdmin.time")}</th>
            <th class={tableStyles.th}>{t("engineAdmin.action")}</th>
            <th class={tableStyles.th}>{t("engineAdmin.actor")}</th>
            <th class={tableStyles.th}>{t("engineAdmin.target")}</th>
            <th class={tableStyles.th}>{t("engineAdmin.metadata")}</th>
          </tr>
        </thead>
        <tbody>
          {activity.map((item) => (
            <tr
              key={`${item.createdAt}-${item.action}-${item.actorUserId}-${item.targetId ?? "none"}`}
            >
              <td class={tableStyles.td}>{dateFormatter.format(new Date(item.createdAt))}</td>
              <td class={tableStyles.td}>{actionLabel(item.action)}</td>
              <td class={tableStyles.td}>
                <code class={tableStyles.code}>{item.actorUserId}</code>
              </td>
              <td class={tableStyles.td}>
                {item.targetId === null ? (
                  "—"
                ) : (
                  <code class={tableStyles.code}>{item.targetId}</code>
                )}
              </td>
              <td class={tableStyles.td}>
                {item.metadata === null ? (
                  "—"
                ) : (
                  <code class={tableStyles.code}>{JSON.stringify(item.metadata)}</code>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div class={tableStyles.mobileCards}>
        {activity.map((item) => (
          <div
            class={tableStyles.mobileCard}
            key={`${item.createdAt}-${item.action}-${item.actorUserId}-${item.targetId ?? "none"}`}
          >
            <div class={tableStyles.mobileCardHeading}>
              <strong class={tableStyles.mobileCardValue}>{actionLabel(item.action)}</strong>
              <span class={tableStyles.note}>{dateFormatter.format(new Date(item.createdAt))}</span>
            </div>
            <div class={tableStyles.mobileCardGrid}>
              <div>
                <span class={tableStyles.mobileCardLabel}>{t("engineAdmin.actor")}</span>
                <code class={tableStyles.code}>{item.actorUserId}</code>
              </div>
              <div>
                <span class={tableStyles.mobileCardLabel}>{t("engineAdmin.target")}</span>
                {item.targetId === null ? (
                  <span class={tableStyles.mobileCardValue}>—</span>
                ) : (
                  <code class={tableStyles.code}>{item.targetId}</code>
                )}
              </div>
              <div>
                <span class={tableStyles.mobileCardLabel}>{t("engineAdmin.metadata")}</span>
                {item.metadata === null ? (
                  <span class={tableStyles.mobileCardValue}>—</span>
                ) : (
                  <code class={tableStyles.code}>{JSON.stringify(item.metadata)}</code>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
