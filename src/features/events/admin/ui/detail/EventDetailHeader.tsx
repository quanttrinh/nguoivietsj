// @boundary client
import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";

import { css } from "styled-system/css";
import { can } from "~/features/auth/permissions";
import { adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { eventPath } from "~/features/events/domain/event-paths";
import { eventStatusLabel } from "~/features/events/domain/event-status-label";
import { localized } from "~/features/events/domain/localized";
import { apiClient } from "~/platform/client/api/client";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Detail, DetailList } from "~/platform/ui/DetailList";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { badge, layout, panel, text } from "~/platform/ui/recipes";
import { dateTimeFormatter } from "~/platform/utils/format";

import EventTitle from "../shared/EventTitle";

const getOverview = apiClient.api.admin.events[":eventId"].overview.$get;
type Overview = InferResponseType<typeof getOverview, 200>["data"];

const styles = {
  danger: css({ "--md-sys-color-primary": "var(--md-sys-color-error)" }),
};

export function EventDetailHeader({
  current,
  emails,
  role,
  notice,
  onArchive,
}: {
  current: Overview["event"];
  emails: Overview["emails"];
  role: string | null;
  notice: string | null;
  onArchive: () => void;
}): JSX.Element {
  const t = useT();
  const locale = useLocale();

  const canCreateEvent = can(role, "event:create");
  const canEditEvent = can(role, "event:update");
  const canReadForm = can(role, "eventForm:read");
  const canReadCheckin = can(role, "eventCheckin:read");
  const canReadSupport = can(role, "eventSupport:read");
  const canExport = can(role, "eventRegistration:export");
  const canReadActivity = can(role, "eventActivity:read");

  return (
    <div class={layout.halves}>
      <section class={panel()}>
        <EventTitle
          locale={locale}
          class={text.heading}
          fallback={localized(current.title, locale, current.slug)}
        />
        <DetailList>
          <Detail term={t("engineAdmin.status")}>
            <span class={badge()}>{eventStatusLabel(current.status, t)}</span>
          </Detail>
          <Detail term={t("engineAdmin.slug")}>{current.slug}</Detail>
          <Detail term={t("engineAdmin.defaultLocale")}>
            {current.defaultLocale.toUpperCase()}
          </Detail>
          <Detail term={t("engineAdmin.registrationCount")}>{current.registrationCount}</Detail>
          <Detail term={t("engineAdmin.ticketsTotal")}>{current.ticketsTotal}</Detail>
          {emails.waiting === 0 ? null : (
            <Detail term={t("engineAdmin.emailsWaiting")}>{emails.waiting}</Detail>
          )}
          {emails.failed === 0 ? null : (
            <Detail term={t("engineAdmin.emailsFailed")}>{emails.failed}</Detail>
          )}
          {current.startsAt === null ? null : (
            <Detail term={t("engineAdmin.eventDate")}>
              {dateTimeFormatter(locale, current.timezone).format(new Date(current.startsAt))}
            </Detail>
          )}
        </DetailList>
      </section>

      <Panel title={t("engineAdmin.actions")}>
        <div class={layout.row}>
          {canEditEvent ? (
            <qui-button
              href={adminEventUrl(locale, {
                view: "edit",
                eventId: current.id,
              })}
              variant="filled"
            >
              {t("shared.editEvent")}
            </qui-button>
          ) : null}
          {canReadForm ? (
            <qui-button
              href={adminEventUrl(locale, {
                view: "form",
                eventId: current.id,
              })}
              variant="outlined"
            >
              {t("shared.newFormVersion")}
            </qui-button>
          ) : null}
          {canReadCheckin ? (
            <qui-button
              href={adminEventUrl(locale, {
                view: "checkin",
                eventId: current.id,
              })}
              variant="outlined"
            >
              {t("shared.checkIn")}
            </qui-button>
          ) : null}
          {canReadSupport ? (
            <qui-button
              href={adminEventUrl(locale, {
                view: "support",
                eventId: current.id,
              })}
              variant="outlined"
            >
              {t("engineAdmin.supportLink")}
            </qui-button>
          ) : null}
          {canExport ? (
            <qui-button
              href={adminEventUrl(locale, { view: "attendees", eventId: current.id })}
              variant="outlined"
            >
              {t("engineAdmin.attendeeList")}
            </qui-button>
          ) : null}
          {canReadActivity ? (
            <qui-button
              href={adminEventUrl(locale, {
                view: "activity",
                eventId: current.id,
              })}
              variant="outlined"
            >
              {t("shared.activity")}
            </qui-button>
          ) : null}
          {canCreateEvent ? (
            <qui-button
              href={adminEventUrl(locale, {
                view: "clone",
                eventId: current.id,
              })}
              variant="outlined"
            >
              {t("shared.cloneEvent")}
            </qui-button>
          ) : null}
          {current.status === "published" ? (
            <qui-button href={eventPath(locale, current.slug)} variant="outlined">
              {t("engineAdmin.viewPublicPage")}
            </qui-button>
          ) : null}
          {canEditEvent && current.status !== "archived" ? (
            <qui-button class={styles.danger} variant="text" onClick={onArchive}>
              {t("engineAdmin.archiveEvent")}
            </qui-button>
          ) : null}
        </div>
        {notice === null ? null : <Notice tone="error">{notice}</Notice>}
      </Panel>
    </div>
  );
}
