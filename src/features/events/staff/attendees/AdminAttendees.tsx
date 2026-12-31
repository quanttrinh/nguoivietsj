import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { css, cx } from "styled-system/css";

import { localized } from "~/features/events/domain/localized";
import type { AttendeeListFormat } from "~/features/events/domain/types";
import { refreshEvent } from "~/features/events/staff/shared/queries";
import { usePaymentText } from "~/features/events/ui/use-payment-text";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { downloadText } from "~/platform/client/download";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { DataTable } from "~/platform/ui/DataTable";
import { Notice } from "~/platform/ui/Notice";
import { layout, text } from "~/platform/ui/recipes";

import { Screen } from "../shared/Screen";
import { attendeeCsv, type AttendeeList } from "./attendee-csv";

const listAttendees = apiClient.api.admin.events[":eventId"].attendees.$post;

const styles = {
  screenOnly: css({ _print: { display: "none" } }),
  box: css({
    display: "inline-block",
    boxSize: "4",
    borderWidth: "thin",
    borderStyle: "solid",
    borderColor: "outline",
    rounded: "xs",
  }),
};

/** Download everyone registered, or print a list for the door in case the internet fails. */
export default function AdminAttendees({ eventId }: { eventId: string }): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const paymentText = usePaymentText();
  const [list, setList] = useState<AttendeeList | null>(null);
  const [loading, setLoading] = useState<AttendeeListFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Print after the list is on the page.
  useEffect(() => {
    if (list !== null) {
      globalThis.print();
    }
  }, [list]);

  const open = async (format: AttendeeListFormat): Promise<void> => {
    setLoading(format);
    setError(null);

    try {
      const { data } = await readApiJson(
        await listAttendees({ param: { eventId }, json: { format } }),
      );

      if (format === "csv") {
        downloadText(
          `${data.event.slug}.csv`,
          attendeeCsv(data, { locale, paymentText, t }),
          "text/csv",
        );
      } else {
        setList(data);
      }

      refreshEvent(eventId);
    } catch (error_) {
      setError(apiErrorMessage(error_, t("engineAdmin.loadFailed")));
    } finally {
      setLoading(null);
    }
  };

  const expected = list?.attendees.filter(({ state }) => state !== "cancelled") ?? [];

  return (
    <Screen
      eventId={eventId}
      title={t("engineAdmin.attendeeList")}
      intro={t("engineAdmin.attendeeListIntro")}
    >
      <div class={cx(layout.row, styles.screenOnly)}>
        <qui-button variant="filled" disabled={loading !== null} onClick={() => void open("csv")}>
          {t("engineAdmin.downloadCsv")}
        </qui-button>
        <qui-button
          variant="outlined"
          disabled={loading !== null}
          onClick={() => void open("print")}
        >
          {t("engineAdmin.printCheckinList")}
        </qui-button>
      </div>
      {error === null ? null : <Notice tone="error">{error}</Notice>}
      {list === null ? null : (
        <>
          <h2 class={text.title}>
            {localized(list.event.title, locale, list.event.slug, list.event.defaultLocale)} (
            {expected.length})
          </h2>
          <DataTable
            columns={[
              { label: t("shared.name"), render: ({ fullName }) => fullName },
              {
                label: t("shared.checkIn"),
                render: ({ checkedInAt }) =>
                  checkedInAt === null ? <span class={styles.box} /> : t("shared.checkedIn"),
              },
              {
                label: t("shared.tickets"),
                render: ({ tickets }) =>
                  list.event.ticketTypes
                    .filter(({ key }) => (tickets[key] ?? 0) > 0)
                    .map(
                      ({ key, label }) =>
                        `${tickets[key] ?? 0} × ${localized(label, locale, key, list.event.defaultLocale)}`,
                    )
                    .join(", "),
              },
              { label: t("shared.payment"), render: (attendee) => paymentText(attendee) },
            ]}
            rows={expected}
            rowKey={({ id }) => id}
          />
        </>
      )}
    </Screen>
  );
}
