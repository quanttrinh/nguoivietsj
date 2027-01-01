import type { JSX } from "preact";
import { cx } from "styled-system/css";

import { eventPath } from "~/features/events/domain/event-paths";
import { localized } from "~/features/events/domain/localized";
import type { PublicEventSummary } from "~/features/events/domain/types";
import { apiErrorMessage } from "~/platform/client/api/client";
import { useLocale, useT, withI18n } from "~/platform/i18n/preact";
import { badge, layout, panel, text } from "~/platform/ui/recipes";

import { formatEventStart, usePublicEvents } from "./use-public-events";

function EventCard({ event }: { event: PublicEventSummary }) {
  const t = useT();
  const locale = useLocale();
  const when = formatEventStart(event, locale);
  const summary = localized(event.summary, locale, "", event.defaultLocale);
  const href = eventPath(locale, event.slug);
  const redirectsExternally =
    event.registrationOpen && event.externalRegistration?.mode === "redirect";

  return (
    <a
      class={panel({ link: true })}
      href={href}
      data-astro-prefetch={redirectsExternally ? "false" : undefined}
    >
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
  const { data: events, error, loading } = usePublicEvents();

  if (loading) {
    return <p class={text.muted}>{t("shared.loading")}</p>;
  }

  if (error !== null || events === null || events.length === 0) {
    return (
      <output class={text.muted}>
        {error === null
          ? t("engineEvents.noEvents")
          : apiErrorMessage(error, t("engineEvents.unavailable"))}
      </output>
    );
  }

  return (
    <div class={layout.halves}>
      {events.map((event) => (
        <EventCard key={event.id} event={event} />
      ))}
    </div>
  );
}

export default withI18n(EventList);
