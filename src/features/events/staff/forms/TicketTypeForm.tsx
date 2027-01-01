import type { JSX } from "preact";
import { useLocation } from "preact-iso";
import { useState } from "preact/hooks";

import type { EventDetail } from "~/features/events/domain/types";
import { refreshEvent, staffQueries } from "~/features/events/staff/shared/queries";
import { eventUrl } from "~/features/events/staff/shared/routes";
import { apiClient, apiFieldsMessage, readApiJson } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useAction } from "~/platform/client/use-action";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { layout } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";
import {
  TicketTypeFields,
  emptyTicketDraft,
  ticketDraft,
  ticketInput,
  type TicketTypeDraft,
} from "./TicketTypeFields";

const createTicketType = apiClient.api.admin.events[":eventId"]["ticket-types"].$post;
const updateTicketType = apiClient.api.admin.events[":eventId"]["ticket-types"][":key"].$patch;

type TicketType = EventDetail["ticketTypes"][number];

function TicketTypeFormBody({
  eventId,
  ticket,
}: {
  eventId: string;
  /** Null for a new ticket type. */
  ticket: TicketType | null;
}): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const { route } = useLocation();
  const [confirmDialog, confirm] = useConfirm();
  const { notice, pending: saving, run, setNotice } = useAction();
  const [current, setDraft] = useState<TicketTypeDraft>(() =>
    ticket === null ? emptyTicketDraft() : ticketDraft(ticket),
  );
  const mode = ticket === null ? "create" : "edit";
  const key = ticket?.key ?? "";
  const detailUrl = eventUrl(locale, eventId);

  /** Save, then go back to the event. */
  function save(send: () => Promise<unknown>, failed: string) {
    return run(
      async () => {
        await send();
        refreshEvent(eventId);
        route(detailUrl);
      },
      { failed, describe: apiFieldsMessage },
    );
  }

  function submit(form: HTMLFormElement) {
    if (saving) {
      return;
    }

    setNotice(null);

    if (!form.reportValidity()) {
      return;
    }

    const json = ticketInput(current, mode === "create");

    if (json === null) {
      setNotice({ message: t("engineAdmin.invalidPayload"), tone: "error" });
      return;
    }

    void save(
      async () =>
        readApiJson(
          mode === "create"
            ? await createTicketType({ param: { eventId }, json })
            : await updateTicketType({ param: { eventId, key }, json }),
        ),
      t("engineAdmin.ticketSaveFailed"),
    );
  }

  async function archive() {
    const confirmed = await confirm({
      title: t("engineAdmin.archiveTicketType"),
      message: t("engineAdmin.archiveTicketConfirm"),
    });

    if (confirmed) {
      await save(
        async () =>
          readApiJson(await updateTicketType({ param: { eventId, key }, json: { active: false } })),
        t("engineAdmin.saveFailed"),
      );
    }
  }

  function submitLabel(): string {
    if (saving) {
      return t("shared.saving");
    }

    return mode === "create" ? t("engineAdmin.addTicketType") : t("engineAdmin.save");
  }

  return (
    <>
      <form
        id="engine-ticket-type-form"
        class={layout.stack}
        novalidate
        onSubmit={(event) => {
          event.preventDefault();
          submit(event.currentTarget);
        }}
      >
        {notice === null ? null : (
          <Notice tone={notice.tone} focusOn={notice}>
            {notice.message}
          </Notice>
        )}

        <Panel
          title={mode === "create" ? t("shared.newTicketType") : t("shared.editTicketType")}
          description={t("engineAdmin.ticketTypeIntro")}
        >
          <TicketTypeFields draft={current} keyReadOnly={mode === "edit"} onChange={setDraft} />
        </Panel>

        <div class={layout.row}>
          <qui-button type="submit" variant="filled" disabled={saving}>
            {submitLabel()}
          </qui-button>
          {mode === "edit" && current.active ? (
            <qui-button variant="outlined" disabled={saving} onClick={() => void archive()}>
              {t("engineAdmin.archiveTicketType")}
            </qui-button>
          ) : null}
          <qui-button href={detailUrl} variant="outlined">
            {t("shared.cancel")}
          </qui-button>
        </div>
      </form>
      {confirmDialog}
    </>
  );
}

interface Props {
  eventId: string;
  ticketKey: string;
  mode: "create" | "edit";
}

export default function TicketTypeForm({ eventId, ticketKey, mode }: Props): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const query = useQuery(staffQueries.event(eventId));

  return (
    <Screen
      eventId={eventId}
      title={mode === "create" ? t("shared.newTicketType") : t("shared.editTicketType")}
      back={{ href: eventUrl(locale, eventId), label: t("shared.backToEvent") }}
    >
      {mode === "create" ? (
        <TicketTypeFormBody eventId={eventId} ticket={null} />
      ) : (
        <Loaded query={query} fresh>
          {({ event }) => {
            const ticket = event.ticketTypes.find(({ key }) => key === ticketKey);

            return ticket === undefined ? (
              <Notice tone="error">{t("engineAdmin.loadFailed")}</Notice>
            ) : (
              <TicketTypeFormBody eventId={eventId} ticket={ticket} />
            );
          }}
        </Loaded>
      )}
    </Screen>
  );
}
