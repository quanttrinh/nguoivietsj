// @boundary client
import { navigate } from "astro:transitions/client";
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { can } from "~/features/auth/permissions";
import { adminQueries, adminRefresh } from "~/features/events/admin/ui/shared/queries";
import { adminCatalogUrl } from "~/features/events/admin/ui/shared/routes";
import { localized } from "~/features/events/domain/localized";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { layout } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";

import { EventDetailHeader } from "./EventDetailHeader";
import { TicketTypesPanel } from "./TicketTypesPanel";

export default function AdminEventDetail(): JSX.Element | null {
  const t = useT();
  const locale = useLocale();
  const [eventId, setEventId] = useState<string | null | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDialog, confirm] = useConfirm();

  useEffect(() => {
    document.querySelector("#engine-admin-detail-placeholder")?.remove();
    setEventId(new URLSearchParams(globalThis.location.search).get("event"));
  }, []);

  const {
    data,
    error: queryError,
    loading,
  } = useQuery(eventId == null ? null : adminQueries.overview(eventId));
  const role = data?.role ?? null;
  const current = data?.event ?? null;
  const canReadTickets = can(role, "eventTicket:read");
  let error: string | null = null;

  if (eventId === null) {
    error = t("engineAdmin.eventNotFound");
  } else if (queryError !== null) {
    error = apiErrorMessage(queryError, t("engineAdmin.loadFailed"));
  }

  useEffect(() => {
    if (current === null) {
      return;
    }

    document.title = `${t("shared.event")}: ${localized(current.title, locale, current.slug)}`;
  }, [current, locale, t]);

  async function archiveEvent(): Promise<void> {
    if (
      current === null ||
      !(await confirm({
        title: t("engineAdmin.archiveEvent"),
        message: t("engineAdmin.archiveEventConfirm"),
      }))
    ) {
      return;
    }

    setNotice(null);
    try {
      await readApiJson(
        await apiClient.api.admin.events[":eventId"].$patch({
          param: { eventId: current.id },
          json: {
            status: "archived",
            registrationOpen: false,
          },
        }),
      );
      adminRefresh.afterArchive(current.id);
      await navigate(adminCatalogUrl(locale));
    } catch (archiveError) {
      setNotice(apiErrorMessage(archiveError, t("engineAdmin.archiveEventFailed")));
    }
  }
  if (eventId === undefined || loading) {
    return null;
  }

  return (
    <section class={layout.page}>
      {error === null && current !== null ? (
        <>
          <EventDetailHeader
            current={current}
            emails={data?.emails ?? { waiting: 0, failed: 0 }}
            role={role}
            notice={notice}
            onArchive={() => void archiveEvent()}
          />
          {canReadTickets ? <TicketTypesPanel current={current} /> : null}
        </>
      ) : null}
      {error === null ? null : <Notice tone="error">{error}</Notice>}
      {confirmDialog}
    </section>
  );
}
