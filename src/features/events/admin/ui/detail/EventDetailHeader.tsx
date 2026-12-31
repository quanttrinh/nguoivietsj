// @boundary client
import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";

import { can } from "~/features/auth/permissions";
import { adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { eventPath } from "~/features/events/domain/event-paths";
import { eventStatusLabel } from "~/features/events/domain/event-status-label";
import { localized } from "~/features/events/domain/localized";
import { apiClient } from "~/platform/client/api/client";
import { useLocale, useT } from "~/platform/i18n/preact";
import { dateTimeFormatter } from "~/platform/utils/format";

import EventTitle from "../shared/EventTitle";
import { styles } from "./admin-detail-styles";

const getOverview = apiClient.api.admin.events[":eventId"].overview.$get;
type Overview = InferResponseType<typeof getOverview, 200>["data"];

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
    <div class={styles.topGrid}>
      <section class={`${styles.panel} ${styles.metaCard}`}>
        <EventTitle
          locale={locale}
          class={styles.title}
          fallback={localized(current.title, locale, current.slug)}
        />
        <div class={styles.metaList}>
          <div class={styles.metaRow}>
            <span class={styles.metaLabel}>{t("engineAdmin.status")}</span>
            <span class={styles.badge}>{eventStatusLabel(current.status, t)}</span>
          </div>
          <div class={styles.metaRow}>
            <span class={styles.metaLabel}>{t("engineAdmin.slug")}</span>
            <span>{current.slug}</span>
          </div>
          <div class={styles.metaRow}>
            <span class={styles.metaLabel}>{t("engineAdmin.defaultLocale")}</span>
            <span>{current.defaultLocale.toUpperCase()}</span>
          </div>
          <div class={styles.metaRow}>
            <span class={styles.metaLabel}>{t("engineAdmin.registrationCount")}</span>
            <span>{current.registrationCount}</span>
          </div>
          <div class={styles.metaRow}>
            <span class={styles.metaLabel}>{t("engineAdmin.ticketsTotal")}</span>
            <span>{current.ticketsTotal}</span>
          </div>
          {emails.waiting === 0 ? null : (
            <div class={styles.metaRow}>
              <span class={styles.metaLabel}>{t("engineAdmin.emailsWaiting")}</span>
              <span>{emails.waiting}</span>
            </div>
          )}
          {emails.failed === 0 ? null : (
            <div class={styles.metaRow}>
              <span class={styles.metaLabel}>{t("engineAdmin.emailsFailed")}</span>
              <span>{emails.failed}</span>
            </div>
          )}
          {current.startsAt === null ? null : (
            <div class={styles.metaRow}>
              <span class={styles.metaLabel}>{t("engineAdmin.eventDate")}</span>
              <span>
                {dateTimeFormatter(locale, current.timezone).format(new Date(current.startsAt))}
              </span>
            </div>
          )}
        </div>
      </section>

      <section class={`${styles.panel} ${styles.actionsCard}`}>
        <h2 class={styles.cardTitle}>{t("engineAdmin.actions")}</h2>
        <div class={styles.actions}>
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
            <qui-button class={styles.dangerButton} variant="text" onClick={onArchive}>
              {t("engineAdmin.archiveEvent")}
            </qui-button>
          ) : null}
        </div>
        {notice === null ? null : (
          <p class={styles.error} role="alert">
            {notice}
          </p>
        )}
      </section>
    </div>
  );
}
