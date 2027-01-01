import type { PublicEventSummary } from "~/features/events/domain/types";
import { apiClient, readApiJson } from "~/platform/client/api/client";
import { queryStore } from "~/platform/client/query/registry";
import { useQuery, type QueryState } from "~/platform/client/query/use-query";
import { dateTimeFormatter } from "~/platform/utils/format";

const getEvents = apiClient.api.events.$get;

function publicEventsQuery() {
  return queryStore("public-events", async () => {
    const { data } = await readApiJson(await getEvents());

    return data.events;
  });
}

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

/** Load public upcoming events through the shared query cache. */
export function usePublicEvents(): QueryState<PublicEventSummary[]> {
  return useQuery(publicEventsQuery());
}
