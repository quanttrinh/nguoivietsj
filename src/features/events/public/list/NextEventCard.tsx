import type { JSX } from "preact";
import { css, cx } from "styled-system/css";

import { eventPath } from "~/features/events/domain/event-paths";
import { localized } from "~/features/events/domain/localized";
import { useLocale, useT, withI18n } from "~/platform/i18n/preact";
import { badge, layout, text } from "~/platform/ui/recipes";

import { formatEventStart, usePublicEvents } from "./use-public-events";

const styles = {
  card: css({
    display: "grid",
    overflow: "hidden",
    rounded: "2xl",
    borderWidth: "thin",
    borderStyle: "solid",
    borderColor: "outlineVariant",
    bgColor: "surfaceContainerLowest",
  }),
  header: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "3",
    bgColor: "primary",
    color: "onPrimary",
    px: "6",
    py: "4",
  }),
  headerTitle: css({ textStyle: "subtitle", color: "onPrimary" }),
  body: css({
    display: "grid",
    gap: "4",
    p: "6",
    borderBlockStartWidth: "thick",
    borderBlockStartStyle: "dashed",
    borderColor: "outlineVariant",
  }),
  fullButton: css({ display: "block", "&::part(button)": { w: "full" } }),
};

/** Tactile card showing the next upcoming published event on the home page. */
function NextEventCard(): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const { data: events, error, loading } = usePublicEvents();

  const next = events?.[0];
  const hasMore = (events?.length ?? 0) > 1;
  const isEmpty = !loading && (error !== null || next === undefined);
  const when = next === undefined ? null : formatEventStart(next, locale);
  const summary = next === undefined ? "" : localized(next.summary, locale, "", next.defaultLocale);

  return (
    <div class={styles.card}>
      <div class={styles.header}>
        <h2 class={styles.headerTitle}>{t("engineEvents.nextEvent")}</h2>
        {next === undefined ? null : (
          <span class={badge({ tone: next.registrationOpen ? "success" : "neutral" })}>
            {next.registrationOpen ? t("shared.register") : t("engineEvents.registrationClosed")}
          </span>
        )}
      </div>

      <div class={styles.body}>
        {loading ? <p class={text.muted}>{t("shared.loading")}</p> : null}

        {isEmpty ? (
          <>
            <p class={text.muted}>{t("engineEvents.noEvents")}</p>
            <div class={layout.row}>
              <a class={text.link} href={`/${locale}/events/status`}>
                {t("shared.myRegistration")}
              </a>
            </div>
          </>
        ) : null}

        {next === undefined ? null : (
          <>
            <div class={layout.tight}>
              <h3 class={text.heading}>
                {localized(next.title, locale, next.slug, next.defaultLocale)}
              </h3>
              {when === null ? null : <p class={cx(text.strong, text.tabular)}>{when}</p>}
              {summary.length > 0 ? <p class={text.muted}>{summary}</p> : null}
            </div>
            <qui-button
              class={styles.fullButton}
              variant="filled"
              href={eventPath(locale, next.slug)}
              data-astro-prefetch={
                next.registrationOpen && next.externalRegistration?.mode === "redirect"
                  ? "false"
                  : undefined
              }
            >
              {next.registrationOpen ? t("shared.register") : t("engineEvents.viewEvent")}
            </qui-button>
            {hasMore ? (
              <a class={text.link} href={`/${locale}/events`}>
                {t("engineEvents.allEvents")}
              </a>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

export default withI18n(NextEventCard);
