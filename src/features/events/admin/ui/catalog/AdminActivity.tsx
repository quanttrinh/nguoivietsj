// @boundary client
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { adminQueries } from "~/features/events/admin/ui/shared/queries";
import { AUDIT_ACTION } from "~/features/events/domain/constants";
import { localized } from "~/features/events/domain/localized";
import { apiErrorMessage } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import { DataTable } from "~/platform/ui/DataTable";
import { Notice } from "~/platform/ui/Notice";
import { text } from "~/platform/ui/recipes";
import { dateTimeFormatter } from "~/platform/utils/format";

export default function AdminActivity(): JSX.Element {
  const t = useT();
  const locale = useLocale();

  const actionLabels = new Map<string, string>([
    [AUDIT_ACTION.eventCreate, t("engineAdmin.eventCreateAction")],
    [AUDIT_ACTION.eventUpdate, t("engineAdmin.eventUpdateAction")],
    [AUDIT_ACTION.formSave, t("engineAdmin.formSaveAction")],
    [AUDIT_ACTION.formPublish, t("engineAdmin.formPublishAction")],
    [AUDIT_ACTION.ticketCreate, t("engineAdmin.ticketCreateAction")],
    [AUDIT_ACTION.ticketUpdate, t("engineAdmin.ticketUpdateAction")],
    [AUDIT_ACTION.paymentConfirm, t("engineAdmin.paymentConfirmAction")],
    [AUDIT_ACTION.paymentUpdate, t("engineAdmin.paymentUpdateAction")],
    [AUDIT_ACTION.paymentUnconfirm, t("engineAdmin.paymentUnconfirmAction")],
    [AUDIT_ACTION.paymentRefund, t("engineAdmin.paymentRefundAction")],
    [AUDIT_ACTION.paymentExtend, t("engineAdmin.paymentExtendAction")],
    [AUDIT_ACTION.registrationCancel, t("engineAdmin.registrationCancelAction")],
    [AUDIT_ACTION.registrationOverdue, t("engineAdmin.registrationOverdueAction")],
    [AUDIT_ACTION.registrationRestore, t("engineAdmin.registrationRestoreAction")],
    [AUDIT_ACTION.attendeesExport, t("engineAdmin.attendeesExportAction")],
    [AUDIT_ACTION.checkIn, t("engineAdmin.checkInAction")],
    [AUDIT_ACTION.checkInUndo, t("engineAdmin.checkInUndoAction")],
  ]);
  const actionLabel = (action: string) => actionLabels.get(action) ?? action;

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
    return <p class={text.caption}>{t("engineAdmin.loading")}</p>;
  }

  if (eventId === null) {
    return <Notice tone="error">{t("engineAdmin.eventNotFound")}</Notice>;
  }

  if (error !== null && data === null) {
    return <Notice tone="error">{apiErrorMessage(error, t("engineAdmin.loadFailed"))}</Notice>;
  }

  if (data?.event === undefined) {
    return <Notice tone="error">{t("engineAdmin.eventNotFound")}</Notice>;
  }

  const activity = data.activity;

  if (activity.length === 0) {
    return <p class={text.muted}>{t("engineAdmin.noActivity")}</p>;
  }

  const dateFormatter = dateTimeFormatter(locale, data.event.timezone);

  return (
    <DataTable
      columns={[
        { label: t("engineAdmin.action"), render: ({ action }) => actionLabel(action) },
        {
          label: t("engineAdmin.time"),
          render: ({ createdAt }) => dateFormatter.format(new Date(createdAt)),
        },
        {
          label: t("engineAdmin.actor"),
          render: ({ actorUserId }) => <code class={text.code}>{actorUserId ?? "—"}</code>,
        },
        {
          label: t("engineAdmin.target"),
          render: ({ targetId }) => <code class={text.code}>{targetId ?? "—"}</code>,
        },
        {
          label: t("engineAdmin.metadata"),
          render: ({ metadata }) => (
            <code class={text.code}>{metadata === null ? "—" : JSON.stringify(metadata)}</code>
          ),
        },
      ]}
      rows={activity}
      rowKey={({ action, actorUserId, createdAt, targetId }) =>
        `${createdAt}-${action}-${actorUserId}-${targetId ?? "none"}`
      }
    />
  );
}
