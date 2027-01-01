import type { ComponentChildren, JSX } from "preact";
import { useEffect } from "preact/hooks";
import { css, cx } from "styled-system/css";

import { localized } from "~/features/events/domain/localized";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { PageHeader } from "~/platform/ui/PageHeader";
import { layout } from "~/platform/ui/recipes";

import { staffQueries } from "./queries";

const styles = {
  screenOnly: css({ _print: { display: "none" } }),
};

interface Props {
  title: string;
  intro?: string;
  /** Names the event in the page title. */
  eventId?: string;
  section?: "events" | "home" | "users";
  /** The content brings its own heading. */
  plain?: boolean;
  actions?: ComponentChildren;
  children: ComponentChildren;
}

/** One staff page: heading and window title. */
export function Screen({
  title,
  intro,
  eventId,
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
  const pageTitle = event === undefined || title === eventTitle ? title : `${title}: ${eventTitle}`;

  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  return (
    <section class={layout.page}>
      {plain ? null : (
        <div class={cx(layout.stack, styles.screenOnly)}>
          <PageHeader title={title} {...(intro === undefined ? {} : { intro })}>
            {actions === undefined ? null : <div class={layout.row}>{actions}</div>}
          </PageHeader>
        </div>
      )}
      {children}
    </section>
  );
}
