// @boundary client
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { css, cx } from "styled-system/css";
import { wrap } from "styled-system/patterns";
import { can } from "~/features/auth/permissions";
import { adminQueries } from "~/features/events/admin/ui/shared/queries";
import { adminEventUrl, adminNewEventUrl } from "~/features/events/admin/ui/shared/routes";
import { eventStatusLabel } from "~/features/events/domain/event-status-label";
import { localized } from "~/features/events/domain/localized";
import { apiErrorMessage } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { PageHeader } from "~/platform/ui/PageHeader";
import { Pager } from "~/platform/ui/Pager";
import { badge, layout, panel, text } from "~/platform/ui/recipes";
import { dateFormatter } from "~/platform/utils/format";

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
  const t = useT();
  const locale = useLocale();

  const [page, setPage] = useState(1);
  const { data, error, loading } = useQuery(adminQueries.events(page));
  const canCreate = can(data?.role, "event:create");
  const events = data?.events ?? [];
  const totalPages = data?.totalPages ?? 1;
  const title = data === null || canCreate ? t("engineAdmin.title") : t("engineAdmin.staffTitle");
  const intro = data === null || canCreate ? t("engineAdmin.intro") : t("engineAdmin.staffIntro");

  useEffect(() => {
    if (data?.role !== undefined) {
      document.title = title;
    }
  }, [data, title]);

  useEffect(() => {
    if (data !== null && page > data.totalPages) {
      setPage(data.totalPages);
    }
  }, [data, page]);

  return (
    <section class={layout.page}>
      <PageHeader title={title} intro={intro}>
        {canCreate ? (
          <div class={layout.row}>
            <qui-button href={adminNewEventUrl(locale)} variant="filled">
              {t("shared.newEvent")}
            </qui-button>
          </div>
        ) : null}
      </PageHeader>

      {error !== null && !loading ? (
        <Notice tone="error">{apiErrorMessage(error, t("engineAdmin.loadFailed"))}</Notice>
      ) : null}
      {!loading && error === null && events.length === 0 ? (
        <p class={text.muted}>{t("engineAdmin.noEvents")}</p>
      ) : null}
      {events.length > 0 ? (
        <div class={layout.stack}>
          {events.map((event) => (
            <a
              key={event.id}
              class={cx(panel({ size: "sm", link: true }), styles.row)}
              href={adminEventUrl(locale, { eventId: event.id })}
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
        </div>
      ) : null}
      <Pager page={page} totalPages={totalPages} disabled={loading} onChange={setPage} />
    </section>
  );
}
