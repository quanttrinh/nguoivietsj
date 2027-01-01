import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { css, cx } from "styled-system/css";

import { eventPath } from "~/features/events/domain/event-paths";
import { localized } from "~/features/events/domain/localized";
import type { PublicEventSummary } from "~/features/events/domain/types";
import { apiClient, readApiJson } from "~/platform/client/api/client";
import { useLocale, useT, withI18n } from "~/platform/i18n/preact";
import { badge, layout, text } from "~/platform/ui/recipes";
import { dateTimeFormatter } from "~/platform/utils/format";

const getEvents = apiClient.api.events.$get;

type State =
  | { kind: "loading" }
  | { kind: "empty" }
  | { kind: "ready"; events: PublicEventSummary[] };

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

function formatStart(event: PublicEventSummary, locale: string): string | null {
  if (event.startsAt === null) {
    return null;
  }

  try {
    return dateTimeFormatter(locale, event.timezone).format(new Date(event.startsAt));
  } catch {
    return event.startsAt;
  }
}

/** Tactile card showing the next upcoming published event on the home page. */
function NextEventCard(): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    void (async (): Promise<void> => {
      try {
        const payload = await readApiJson(await getEvents());
        setState(
          payload.data.events.length === 0
            ? { kind: "empty" }
            : { kind: "ready", events: payload.data.events },
        );
      } catch (error: unknown) {
        console.error(error);
        setState({ kind: "empty" });
      }
    })();
  }, []);

  const next = state.kind === "ready" ? state.events[0] : undefined;
  const hasMore = state.kind === "ready" && state.events.length > 1;
  const when = next === undefined ? null : formatStart(next, locale);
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
        {state.kind === "loading" ? <p class={text.muted}>{t("shared.loading")}</p> : null}

        {state.kind === "empty" ? (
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
