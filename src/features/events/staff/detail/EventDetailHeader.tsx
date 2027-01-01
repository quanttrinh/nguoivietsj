import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { css } from "styled-system/css";

import { useCan } from "~/features/auth/client/session";
import { eventPath } from "~/features/events/domain/event-paths";
import { eventStatusLabel } from "~/features/events/domain/event-status-label";
import { safeHttpsUrl } from "~/features/events/domain/url";
import { eventUrl } from "~/features/events/staff/shared/routes";
import { apiClient } from "~/platform/client/api/client";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Detail, DetailList } from "~/platform/ui/DetailList";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { badge, layout, panel, text } from "~/platform/ui/recipes";
import { dateTimeFormatter } from "~/platform/utils/format";

const getOverview = apiClient.api.admin.events[":eventId"].overview.$get;
type Overview = InferResponseType<typeof getOverview, 200>["data"];

const styles = {
  danger: css({ "--md-sys-color-primary": "var(--md-sys-color-error)" }),
};

export function EventDetailHeader({
  current,
  emails,
  notice,
  onArchive,
}: {
  current: Overview["event"];
  emails: Overview["emails"];
  notice: string | null;
  onArchive: () => void;
}): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const can = useCan();
  const external = current.externalRegistration;
  const externalUrl = external === null ? null : safeHttpsUrl(external.url);
  const showBuiltInTools = external === null || current.registrationCount > 0;

  return (
    <div class={layout.halves}>
      <section class={panel()}>
        <DetailList>
          <Detail term={t("engineAdmin.status")}>
            <span class={badge()}>{eventStatusLabel(current.status, t)}</span>
          </Detail>
          <Detail term={t("engineAdmin.slug")}>{current.slug}</Detail>
          <Detail term={t("engineAdmin.defaultLocale")}>
            {current.defaultLocale.toUpperCase()}
          </Detail>
          {external === null ? null : (
            <Detail term={t("engineAdmin.registrationMode")}>
              <div class={layout.row}>
                <span class={badge({ tone: "accent" })}>
                  {external.mode === "embed"
                    ? t("engineAdmin.registrationModeEmbed")
                    : t("engineAdmin.registrationModeRedirect")}
                </span>
                {externalUrl === null ? null : (
                  <a class={text.link} href={externalUrl} target="_blank" rel="noopener noreferrer">
                    {externalUrl}
                  </a>
                )}
              </div>
            </Detail>
          )}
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
          {can("events") ? (
            <qui-button href={eventUrl(locale, current.id, "edit")} variant="filled">
              {t("shared.editEvent")}
            </qui-button>
          ) : null}
          {can("events") && showBuiltInTools ? (
            <qui-button href={eventUrl(locale, current.id, "form")} variant="outlined">
              {t("shared.newFormVersion")}
            </qui-button>
          ) : null}
          {can("checkIn") && showBuiltInTools ? (
            <qui-button href={eventUrl(locale, current.id, "check-in")} variant="outlined">
              {t("shared.checkIn")}
            </qui-button>
          ) : null}
          {can("registrations") && showBuiltInTools ? (
            <qui-button href={eventUrl(locale, current.id, "registrations")} variant="outlined">
              {t("engineAdmin.supportLink")}
            </qui-button>
          ) : null}
          {can("attendeeExport") && showBuiltInTools ? (
            <qui-button href={eventUrl(locale, current.id, "attendees")} variant="outlined">
              {t("engineAdmin.attendeeList")}
            </qui-button>
          ) : null}
          {can("messages") && showBuiltInTools ? (
            <qui-button href={eventUrl(locale, current.id, "messages")} variant="outlined">
              {t("engineAdmin.messages")}
            </qui-button>
          ) : null}
          {can("registrations") ? (
            <qui-button href={eventUrl(locale, current.id, "activity")} variant="outlined">
              {t("shared.activity")}
            </qui-button>
          ) : null}
          {can("events") ? (
            <qui-button href={eventUrl(locale, current.id, "clone")} variant="outlined">
              {t("shared.cloneEvent")}
            </qui-button>
          ) : null}
          {current.status === "published" ? (
            <qui-button href={eventPath(locale, current.slug)} variant="outlined">
              {t("engineAdmin.viewPublicPage")}
            </qui-button>
          ) : null}
          {can("events") && current.status !== "archived" ? (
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
