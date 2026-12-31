// @boundary client
import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";

import { registrationViewStyles as styles } from "~/features/events/registration/ui/shared/registration-overview-styles";
import {
  Card,
  DetailRow,
} from "~/features/events/registration/ui/shared/RegistrationOverviewCards";
import type { apiClient } from "~/platform/client/api/client";
import { useT } from "~/platform/i18n/preact";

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
  const t = useT();
  const kinds: Record<Email["kind"], string> = {
    registration_received: t("engineAdmin.emailReceived"),
    payment_reminder: t("engineAdmin.emailReminder"),
    payment_confirmed: t("engineAdmin.emailConfirmed"),
    cancelled: t("engineAdmin.emailCancelled"),
  };
  const statuses: Record<Email["status"], string> = {
    pending: t("engineAdmin.emailWaiting"),
    sent: t("engineAdmin.emailSent"),
    failed: t("engineAdmin.emailFailed"),
  };

  return (
    <Card title={t("engineAdmin.emails")} count={emails.length}>
      {emails.length === 0 ? (
        <p class={styles.empty}>—</p>
      ) : (
        <dl class={styles.details}>
          {emails.map(({ id, kind, sentAt, status }) => (
            <DetailRow key={id} term={kinds[kind]}>
              {statuses[status]}
              {sentAt === null ? null : ` · ${dateTime.format(new Date(sentAt))}`}
            </DetailRow>
          ))}
        </dl>
      )}
    </Card>
  );
}
