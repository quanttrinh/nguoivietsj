import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";

import type { apiClient } from "~/platform/client/api/client";
import { useStaffT } from "~/platform/i18n/preact";
import { Detail, DetailList } from "~/platform/ui/DetailList";
import { Panel } from "~/platform/ui/Panel";
import { text } from "~/platform/ui/recipes";

type GetRegistration =
  (typeof apiClient.api.admin.events)[":eventId"]["registrations"][":registrationId"]["$get"];
type Email = InferResponseType<GetRegistration, 200>["data"]["emails"][number];

/** Which emails were sent, so staff know when to contact someone themselves. */
export function RegistrationEmailsCard({
  emails,
  dateTime,
}: {
  emails: readonly Email[];
  dateTime: Intl.DateTimeFormat;
}): JSX.Element {
  const t = useStaffT();
  const kinds: Record<Email["kind"], string> = {
    registration_received: t("engineAdmin.emailReceived"),
    payment_reminder: t("engineAdmin.emailReminder"),
    payment_confirmed: t("engineAdmin.emailConfirmed"),
    cancelled: t("engineAdmin.emailCancelled"),
    event_reminder: t("engineAdmin.emailEventReminder"),
    message: t("engineAdmin.emailMessage"),
  };
  const statuses: Record<Email["status"], string> = {
    pending: t("engineAdmin.emailWaiting"),
    sent: t("engineAdmin.emailSent"),
    failed: t("engineAdmin.emailFailed"),
  };

  return (
    <Panel title={t("engineAdmin.emails")} count={emails.length}>
      {emails.length === 0 ? (
        <p class={text.muted}>—</p>
      ) : (
        <DetailList>
          {emails.map(({ id, kind, sentAt, status, subject }) => (
            <Detail key={id} term={subject === null ? kinds[kind] : `${kinds[kind]}: ${subject}`}>
              {statuses[status]}
              {sentAt === null ? null : ` · ${dateTime.format(new Date(sentAt))}`}
            </Detail>
          ))}
        </DetailList>
      )}
    </Panel>
  );
}
