import type { JSX } from "preact";
import { css } from "styled-system/css";
import { vstack } from "styled-system/patterns";

import { staffQueries } from "~/features/events/staff/shared/queries";
import { eventUrl } from "~/features/events/staff/shared/routes";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { QrImage } from "~/platform/ui/QrImage";
import { text } from "~/platform/ui/recipes";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";

const styles = {
  card: vstack({ alignItems: "center", gap: "4", textAlign: "center" }),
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

export default function AdminQr({
  eventId,
  registrationId,
}: {
  eventId: string;
  registrationId: string;
}): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const query = useQuery(staffQueries.registrationQr(eventId, registrationId));

  return (
    <Screen
      eventId={eventId}
      title={t("engineCheckin.qrTitle")}
      intro={t("engineCheckin.qrHelp")}
      back={{
        href: eventUrl(locale, eventId, `registrations/${registrationId}`),
        label: t("engineAdmin.backToRegistration"),
      }}
      actions={
        <>
          <qui-button
            variant="filled"
            onClick={() => {
              globalThis.print();
            }}
          >
            {t("engineCheckin.printQr")}
          </qui-button>
          <qui-button variant="outlined" href={eventUrl(locale, eventId, "check-in")}>
            {t("engineCheckin.openScanner")}
          </qui-button>
        </>
      }
    >
      <Loaded query={query}>
        {({ qrAvailable, qrSvg, registration }) =>
          qrAvailable && qrSvg !== null ? (
            <div class={styles.card}>
              <QrImage class={styles.qr} svg={qrSvg} />
              <p class={text.title}>{registration.fullName}</p>
            </div>
          ) : (
            <Notice tone="warning">{t("engineCheckin.paymentPendingQr")}</Notice>
          )
        }
      </Loaded>
    </Screen>
  );
}
