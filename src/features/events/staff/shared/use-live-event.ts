import { useCallback } from "preact/hooks";

import { useLive } from "~/features/events/ui/use-live";

import { refreshEvent } from "./queries";

/** Keep a page up to date with what other staff and attendees change. */
export function useLiveEvent(eventId: string): void {
  useLive(
    `/api/admin/events/${eventId}/live`,
    useCallback(() => {
      refreshEvent(eventId);
    }, [eventId]),
  );
}
