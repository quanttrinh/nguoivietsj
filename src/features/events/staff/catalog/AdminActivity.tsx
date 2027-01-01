import type { JSX } from "preact";

import { AUDIT_ACTION } from "~/features/events/domain/constants";
import { staffQueries } from "~/features/events/staff/shared/queries";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { DataTable } from "~/platform/ui/DataTable";
import { text } from "~/platform/ui/recipes";
import { dateTimeFormatter } from "~/platform/utils/format";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";

export default function AdminActivity({ eventId }: { eventId: string }): JSX.Element {
  const t = useStaffT();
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
    [AUDIT_ACTION.registrationCancelSelf, t("engineAdmin.registrationCancelSelfAction")],
    [AUDIT_ACTION.registrationContact, t("engineAdmin.registrationContactAction")],
    [AUDIT_ACTION.registrationOverdue, t("engineAdmin.registrationOverdueAction")],
    [AUDIT_ACTION.registrationRestore, t("engineAdmin.registrationRestoreAction")],
    [AUDIT_ACTION.registrationEmail, t("engineAdmin.registrationEmailAction")],
    [AUDIT_ACTION.attendeesExport, t("engineAdmin.attendeesExportAction")],
    [AUDIT_ACTION.messageSend, t("engineAdmin.messageSendAction")],
    [AUDIT_ACTION.checkIn, t("engineAdmin.checkInAction")],
    [AUDIT_ACTION.checkInUndo, t("engineAdmin.checkInUndoAction")],
  ]);
  function actionLabel(action: string) {
    return actionLabels.get(action) ?? action;
  }

  const activity = useQuery(staffQueries.activity(eventId));

  return (
    <Screen eventId={eventId} title={t("shared.activity")} intro={t("engineAdmin.activityIntro")}>
      <Loaded query={activity}>
        {({ activity: rows, event }) => {
          if (rows.length === 0) {
            return <p class={text.muted}>{t("engineAdmin.noActivity")}</p>;
          }

          const dateFormatter = dateTimeFormatter(locale, event.timezone);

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
                  label: t("shared.metadata"),
                  render: ({ metadata }) => (
                    <code class={text.code}>
                      {metadata === null ? "—" : JSON.stringify(metadata)}
                    </code>
                  ),
                },
              ]}
              rows={rows}
              rowKey={({ action, actorUserId, createdAt, targetId }) =>
                `${createdAt}-${action}-${actorUserId}-${targetId ?? "none"}`
              }
            />
          );
        }}
      </Loaded>
    </Screen>
  );
}
