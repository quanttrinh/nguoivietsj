import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { cx } from "styled-system/css";

import { eventPath } from "~/features/events/domain/event-paths";
import { localized } from "~/features/events/domain/localized";
import type { PublicEventSummary } from "~/features/events/domain/types";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { useLocale, useT, withI18n } from "~/platform/i18n/preact";
import { badge, layout, panel, text } from "~/platform/ui/recipes";
import { dateTimeFormatter } from "~/platform/utils/format";

const getEvents = apiClient.api.events.$get;

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; events: PublicEventSummary[] };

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
    <a class={panel({ link: true })} href={href}>
      <div class={layout.tight}>
        <h2 class={text.title}>
          {localized(event.title, locale, event.slug, event.defaultLocale)}
        </h2>
        {summary.length > 0 ? <p class={text.muted}>{summary}</p> : null}
      </div>
      <div class={cx(layout.row, text.muted)}>
        {when === null ? null : <span>{when}</span>}
        <span class={badge({ tone: event.registrationOpen ? "success" : "neutral" })}>
          {event.registrationOpen ? t("shared.register") : t("engineEvents.registrationClosed")}
        </span>
      </div>
      <span class={text.link}>{t("engineEvents.viewEvent")}</span>
    </a>
  );
}

/** Public event list, loaded from the cached `GET /api/events` endpoint. */
function EventList(): JSX.Element | null {
  const t = useT();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    void (async (): Promise<void> => {
      try {
        const payload = await readApiJson(await getEvents());
        setState({ kind: "ready", events: payload.data.events });
      } catch (error: unknown) {
        console.error(error);
        setState({ kind: "error", message: apiErrorMessage(error, t("engineEvents.unavailable")) });
      }
    })();
  }, [t]);

  if (state.kind === "loading") {
    return <p class={text.muted}>{t("shared.loading")}</p>;
  }

  if (state.kind === "error" || state.events.length === 0) {
    return (
      <output class={text.muted}>
        {state.kind === "error" ? state.message : t("engineEvents.noEvents")}
      </output>
    );
  }

  return (
    <div class={layout.halves}>
      {state.events.map((event) => (
        <EventCard key={event.id} event={event} />
      ))}
    </div>
  );
}

export default withI18n(EventList);
