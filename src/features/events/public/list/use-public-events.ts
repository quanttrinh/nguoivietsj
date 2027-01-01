import { useEffect, useState } from "preact/hooks";

import type { PublicEventSummary } from "~/features/events/domain/types";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { useT } from "~/platform/i18n/preact";
import { dateTimeFormatter } from "~/platform/utils/format";

const getEvents = apiClient.api.events.$get;

type PublicEventsState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; events: PublicEventSummary[] };

export function formatEventStart(event: PublicEventSummary, locale: string): string | null {
  if (event.startsAt === null) {
    return null;
  }

  try {
    return dateTimeFormatter(locale, event.timezone).format(new Date(event.startsAt));
  } catch {
    return event.startsAt;
  }
}

/** Load public upcoming events with unmount abort cleanup. */
export function usePublicEvents(): PublicEventsState {
  const t = useT();
  const [state, setState] = useState<PublicEventsState>({ kind: "loading" });

  useEffect(() => {
    const abort = new AbortController();

    void (async (): Promise<void> => {
      try {
        const payload = await readApiJson(
          await getEvents(undefined, { init: { signal: abort.signal } }),
        );

        if (!abort.signal.aborted) {
          setState({ kind: "ready", events: payload.data.events });
        }
      } catch (error: unknown) {
        if (!abort.signal.aborted) {
          console.error(error);
          setState({
            kind: "error",
            message: apiErrorMessage(error, t("engineEvents.unavailable")),
          });
        }
      }
    })();

    return () => {
      abort.abort();
    };
  }, [t]);

  return state;
}
