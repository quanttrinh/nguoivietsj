import type { JSX } from "preact";
import { useLocation } from "preact-iso";

import { useCan } from "~/features/auth/client/session";
import { localized } from "~/features/events/domain/localized";
import { refreshEvent, staffQueries } from "~/features/events/staff/shared/queries";
import { eventsUrl } from "~/features/events/staff/shared/routes";
import { useLiveEvent } from "~/features/events/staff/shared/use-live-event";
import { apiClient, readApiJson } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useAction } from "~/platform/client/use-action";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { useConfirm } from "~/platform/ui/use-confirm";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";
import { EventDetailHeader } from "./EventDetailHeader";
import { TicketTypesPanel } from "./TicketTypesPanel";

export default function AdminEventDetail({ eventId }: { eventId: string }): JSX.Element {
  useLiveEvent(eventId);
  const t = useStaffT();
  const locale = useLocale();
  const can = useCan();
  const { route } = useLocation();
  const { notice, pending, run } = useAction();
  const [confirmDialog, confirm] = useConfirm();
  const overview = useQuery(staffQueries.overview(eventId));
  const event = overview.data?.event;

  async function archiveEvent(): Promise<void> {
    if (
      pending ||
      !(await confirm({
        title: t("engineAdmin.archiveEvent"),
        message: t("engineAdmin.archiveEventConfirm"),
      }))
    ) {
      return;
    }

    await run(
      async () => {
        await readApiJson(
          await apiClient.api.admin.events[":eventId"].$patch({
            param: { eventId },
            json: { status: "archived", registrationOpen: false },
          }),
        );
        refreshEvent(eventId);
        route(eventsUrl(locale));
      },
      { failed: t("engineAdmin.archiveEventFailed") },
    );
  }

  return (
    <Screen
      eventId={eventId}
      title={
        event === undefined
          ? t("shared.event")
          : localized(event.title, locale, event.slug, event.defaultLocale)
      }
    >
      <Loaded query={overview}>
        {(data) => (
          <>
            <EventDetailHeader
              current={data.event}
              emails={data.emails}
              notice={notice?.message ?? null}
              onArchive={() => void archiveEvent()}
            />
            {can("events") &&
            (data.event.externalRegistration === null || data.event.ticketTypes.length > 0) ? (
              <TicketTypesPanel current={data.event} />
            ) : null}
          </>
        )}
      </Loaded>
      {confirmDialog}
    </Screen>
  );
}
