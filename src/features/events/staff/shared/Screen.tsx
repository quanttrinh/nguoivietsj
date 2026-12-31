import type { ComponentChildren, JSX } from "preact";
import { useEffect } from "preact/hooks";
import { css, cx } from "styled-system/css";
import { wrap } from "styled-system/patterns";

import { localized } from "~/features/events/domain/localized";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { PageHeader } from "~/platform/ui/PageHeader";
import { layout, text } from "~/platform/ui/recipes";

import { staffQueries } from "./queries";
import { eventsUrl, eventUrl, staffHomeUrl } from "./routes";

const styles = {
  list: wrap({ listStyle: "none", gap: "2", align: "center" }),
  item: css({
    display: "inline-flex",
    gap: "2",
    "&:not(:last-child)::after": { content: '"/"', color: "onSurfaceVariant" },
  }),
  screenOnly: css({ _print: { display: "none" } }),
};

interface Props {
  title: string;
  intro?: string;
  /** Names the event in the page title and in the links back. */
  eventId?: string;
  section?: "events" | "home" | "users";
  /** The content brings its own heading. */
  plain?: boolean;
  actions?: ComponentChildren;
  children: ComponentChildren;
}

/** One staff page: links back, heading and window title. */
export function Screen({
  title,
  intro,
  eventId,
  section = "events",
  plain = false,
  actions,
  children,
}: Props): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const { data } = useQuery(eventId === undefined ? null : staffQueries.eventTitle(eventId));
  const event = data?.event;
  const eventTitle =
    event === undefined
      ? t("shared.event")
      : localized(event.title, locale, event.slug, event.defaultLocale);
  const pageTitle = event === undefined ? title : `${title}: ${eventTitle}`;

  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  const back = [
    ...(section === "home" ? [] : [[staffHomeUrl(locale), t("shared.administration")] as const]),
    ...(section === "events" && (eventId !== undefined || title !== t("shared.eventManagement"))
      ? [[eventsUrl(locale), t("shared.eventManagement")] as const]
      : []),
    ...(eventId === undefined ? [] : [[eventUrl(locale, eventId), eventTitle] as const]),
  ];

  return (
    <section class={layout.page}>
      <div class={cx(layout.stack, styles.screenOnly)}>
        {back.length === 0 ? null : (
          <nav aria-label={t("engineAdmin.breadcrumbs")}>
            <ol class={styles.list}>
              {back.map(([href, label]) => (
                <li key={href} class={styles.item}>
                  <a class={text.link} href={href}>
                    {label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        {plain ? null : (
          <PageHeader title={title} {...(intro === undefined ? {} : { intro })}>
            {actions === undefined ? null : <div class={layout.row}>{actions}</div>}
          </PageHeader>
        )}
      </div>
      {children}
    </section>
  );
}
