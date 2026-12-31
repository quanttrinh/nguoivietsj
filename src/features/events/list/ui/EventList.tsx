// @boundary client
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { css } from "styled-system/css";
import { grid, vstack, wrap } from "styled-system/patterns";
import { eventPath } from "~/features/events/domain/event-paths";
import { localized } from "~/features/events/domain/localized";
import type { PublicEventSummary } from "~/features/events/domain/types";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { clientLogger } from "~/platform/client/logger";
import { useLocale, useT } from "~/platform/i18n/preact";
import { dateTimeFormatter } from "~/platform/utils/format";

const getEvents = apiClient.api.events.$get;

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; events: PublicEventSummary[] };

const styles = {
  list: grid({ gap: "4", gridTemplateColumns: { base: "1fr", md: "1fr 1fr" } }),
  card: vstack({
    alignItems: "stretch",
    gap: "4",
    rounded: "xl",
    borderWidth: "thin",
    borderStyle: "solid",
    borderColor: "outlineVariant",
    bgColor: "surfaceContainerLowest",
    p: "5",
    color: "inherit",
    textDecoration: "none",
    _hover: { borderColor: "primary", bgColor: "surfaceContainerLow" },
    _focusVisible: {
      ringWidth: "thick",
      outlineStyle: "solid",
      ringColor: "primary",
      ringOffset: "1",
    },
  }),
  header: vstack({ alignItems: "stretch", gap: "2" }),
  cardTitle: css({ textStyle: "name-lg" }),
  summary: css({ textStyle: "body-md", color: "onSurfaceVariant" }),
  meta: wrap({ gap: "2", textStyle: "body-md", color: "onSurfaceVariant" }),
  badge: css({
    rounded: "full",
    bgColor: "surfaceContainerHigh",
    px: "2.5",
    py: "0.5",
    textStyle: "caption-strong",
  }),
  cta: css({
    textStyle: "link-strong",
    fontSize: "sm",
    color: "primary",
    textUnderlineOffset: "0.5",
  }),
  message: css({ textStyle: "body-md", color: "onSurfaceVariant" }),
};

function formatStart(event: PublicEventSummary, locale: string) {
  if (event.startsAt === null) {
    return null;
  }

  try {
    return dateTimeFormatter(locale, event.timezone).format(new Date(event.startsAt));
  } catch {
    return event.startsAt;
  }
}

function EventCard({ event }: { event: PublicEventSummary }) {
  const t = useT();
  const locale = useLocale();
  const when = formatStart(event, locale);
  const summary = localized(event.summary, locale, "", event.defaultLocale);
  const href = eventPath(locale, event.slug);

  return (
    <a class={styles.card} href={href}>
      <div class={styles.header}>
        <h2 class={styles.cardTitle}>
          {localized(event.title, locale, event.slug, event.defaultLocale)}
        </h2>
        {summary.length > 0 ? <p class={styles.summary}>{summary}</p> : null}
      </div>
      <div class={styles.meta}>
        {when === null ? null : <span>{when}</span>}
        <span class={styles.badge}>
          {event.registrationOpen ? t("shared.register") : t("engineEvents.registrationClosed")}
        </span>
      </div>
      <span class={styles.cta}>{t("engineEvents.viewEvent")}</span>
    </a>
  );
}

/** Public event list, loaded from the cached `GET /api/events` endpoint. */
export default function EventList(): JSX.Element | null {
  const t = useT();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    void (async (): Promise<void> => {
      try {
        const payload = await readApiJson(await getEvents());
        setState({ kind: "ready", events: payload.data.events });
      } catch (error: unknown) {
        clientLogger.error(error);
        setState({ kind: "error", message: apiErrorMessage(error, t("engineEvents.unavailable")) });
      }
    })();
  }, [t]);

  if (state.kind === "loading") {
    return null;
  }

  if (state.kind === "error" || state.events.length === 0) {
    return (
      <p class={styles.message} role="status">
        {state.kind === "error" ? state.message : t("engineEvents.noEvents")}
      </p>
    );
  }

  return (
    <div class={styles.list}>
      {state.events.map((event) => (
        <EventCard key={event.id} event={event} />
      ))}
    </div>
  );
}
