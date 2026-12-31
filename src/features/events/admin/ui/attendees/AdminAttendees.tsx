// @boundary client
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { css } from "styled-system/css";
import { adminRefresh } from "~/features/events/admin/ui/shared/queries";
import { tableStyles } from "~/features/events/admin/ui/shared/styles/table";
import { localized } from "~/features/events/domain/localized";
import type { AttendeeListFormat } from "~/features/events/domain/types";
import { usePaymentText } from "~/features/events/registration/ui/shared/use-payment-text";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { downloadText } from "~/platform/client/download";
import { useLocale, useT } from "~/platform/i18n/preact";

import { attendeeCsv, type AttendeeList } from "./attendee-csv";

const listAttendees = apiClient.api.admin.events[":eventId"].attendees.$post;

const styles = {
  actions: css({ display: "flex", flexWrap: "wrap", gap: "3", _print: { display: "none" } }),
  title: css({ textStyle: "title-lg", paddingBlockStart: "6", _print: { paddingBlockStart: "0" } }),
  row: css({ breakInside: "avoid" }),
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
export default function AdminAttendees(): JSX.Element {
  const t = useT();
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
    const eventId = new URLSearchParams(globalThis.location.search).get("event") ?? "";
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

      adminRefresh.afterAttendeeExport(eventId);
    } catch (error_) {
      setError(apiErrorMessage(error_, t("engineAdmin.loadFailed")));
    } finally {
      setLoading(null);
    }
  };

  const expected = list?.attendees.filter(({ state }) => state !== "cancelled") ?? [];

  return (
    <>
      <div class={styles.actions}>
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
      {error === null ? null : (
        <p class={tableStyles.error} role="alert">
          {error}
        </p>
      )}
      {list === null ? null : (
        <>
          <h2 class={styles.title}>
            {localized(list.event.title, locale, list.event.slug, list.event.defaultLocale)} (
            {expected.length})
          </h2>
          <table class={tableStyles.table}>
            <thead>
              <tr>
                <th class={tableStyles.th}>{t("shared.checkIn")}</th>
                <th class={tableStyles.th}>{t("shared.name")}</th>
                <th class={tableStyles.th}>{t("shared.tickets")}</th>
                <th class={tableStyles.th}>{t("shared.payment")}</th>
              </tr>
            </thead>
            <tbody>
              {expected.map((attendee) => (
                <tr key={attendee.id} class={styles.row}>
                  <td class={tableStyles.td}>
                    {attendee.checkedInAt === null ? (
                      <span class={styles.box} />
                    ) : (
                      t("shared.checkedIn")
                    )}
                  </td>
                  <td class={tableStyles.td}>{attendee.fullName}</td>
                  <td class={tableStyles.td}>
                    {list.event.ticketTypes
                      .filter(({ key }) => (attendee.tickets[key] ?? 0) > 0)
                      .map(
                        ({ key, label }) =>
                          `${attendee.tickets[key] ?? 0} × ${localized(label, locale, key, list.event.defaultLocale)}`,
                      )
                      .join(", ")}
                  </td>
                  <td class={tableStyles.td}>{paymentText(attendee)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
