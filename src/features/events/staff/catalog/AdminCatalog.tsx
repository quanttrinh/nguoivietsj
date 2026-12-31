import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { css, cx } from "styled-system/css";
import { wrap } from "styled-system/patterns";

import { useSession } from "~/features/auth/client/session";
import { can } from "~/features/auth/permissions";
import { eventStatusLabel } from "~/features/events/domain/event-status-label";
import { localized } from "~/features/events/domain/localized";
import { staffQueries } from "~/features/events/staff/shared/queries";
import { eventUrl, newEventUrl } from "~/features/events/staff/shared/routes";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Pager } from "~/platform/ui/Pager";
import { badge, panel, text } from "~/platform/ui/recipes";
import { dateFormatter } from "~/platform/utils/format";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";

const styles = {
  row: css({
    display: "flex",
    flexDir: { base: "column", md: "row" },
    alignItems: { base: "stretch", md: "center" },
    justifyContent: "space-between",
    gap: "3",
  }),
  meta: wrap({ gap: "2", alignItems: "center", textStyle: "body", color: "onSurfaceVariant" }),
};

export default function AdminCatalog(): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();

  const role = useSession().data?.user?.role;
  const canCreate = can(role, "event:create");
  const [page, setPage] = useState(1);
  const query = useQuery(staffQueries.events(page));

  return (
    <Screen
      title={t("shared.eventManagement")}
      intro={canCreate ? t("engineAdmin.intro") : t("engineAdmin.staffIntro")}
      actions={
        canCreate ? (
          <qui-button href={newEventUrl(locale)} variant="filled">
            {t("shared.newEvent")}
          </qui-button>
        ) : undefined
      }
    >
      <Loaded query={query}>
        {({ events, totalPages }) => (
          <>
            {events.length === 0 ? <p class={text.muted}>{t("engineAdmin.noEvents")}</p> : null}
            {events.map((event) => (
              <a
                key={event.id}
                class={cx(panel({ size: "sm", link: true }), styles.row)}
                href={eventUrl(locale, event.id)}
              >
                <h2 class={text.subtitle}>{localized(event.title, locale, event.slug)}</h2>
                <div class={styles.meta}>
                  <span class={badge()}>{eventStatusLabel(event.status, t)}</span>
                  <span>{event.slug}</span>
                  <span>
                    {t("engineAdmin.registrationCount")}: {event.registrationCount}
                  </span>
                  <span>
                    {t("engineAdmin.ticketsTotal")}: {event.ticketsTotal}
                  </span>
                  {event.startsAt === null ? null : (
                    <span>
                      {dateFormatter(locale, event.timezone).format(new Date(event.startsAt))}
                    </span>
                  )}
                </div>
              </a>
            ))}
            <Pager
              page={page}
              totalPages={totalPages}
              disabled={query.loading}
              onChange={setPage}
            />
          </>
        )}
      </Loaded>
    </Screen>
  );
}
