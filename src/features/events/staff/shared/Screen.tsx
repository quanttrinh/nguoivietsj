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
  back?: { href: string; label: string };
  actions?: ComponentChildren;
  children: ComponentChildren;
}

/** One staff page: heading and window title. */
export function Screen({
  title,
  intro,
  eventId,
  plain = false,
  back,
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
        <div class={cx(layout.tight, styles.screenOnly)}>
          {back === undefined ? null : (
            <div>
              <qui-button variant="text" size="sm" href={back.href}>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M10 3.5 5.5 8 10 12.5"
                    stroke="currentColor"
                    stroke-width="1.75"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                {back.label}
              </qui-button>
            </div>
          )}
          <PageHeader title={title} {...(intro === undefined ? {} : { intro })}>
            {actions === undefined ? null : <div class={layout.row}>{actions}</div>}
          </PageHeader>
        </div>
      )}
      {children}
    </section>
  );
}
