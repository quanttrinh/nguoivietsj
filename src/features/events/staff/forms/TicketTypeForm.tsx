import type { JSX } from "preact";
import { useLocation } from "preact-iso";
import { useRef, useState } from "preact/hooks";

import type { EventDetail } from "~/features/events/domain/types";
import { refreshEvent, staffQueries } from "~/features/events/staff/shared/queries";
import { eventUrl } from "~/features/events/staff/shared/routes";
import { apiClient, apiResponseMessage, readApiJson } from "~/platform/client/api/client";
import { clientLogger } from "~/platform/client/logger";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Notice, type Message } from "~/platform/ui/Notice";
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
  const formRef = useRef<HTMLFormElement | null>(null);
  const [notice, setNotice] = useState<Message | null>(null);
  const [saving, setSaving] = useState(false);
  const [current, setDraft] = useState<TicketTypeDraft>(() =>
    ticket === null ? emptyTicketDraft() : ticketDraft(ticket),
  );
  const mode = ticket === null ? "create" : "edit";
  const key = ticket?.key ?? "";
  const detailUrl = eventUrl(locale, eventId);
  const submit = (event: Event): void => {
    event.preventDefault();
    const form = formRef.current;

    if (form === null || saving) {
      return;
    }

    setNotice(null);

    if (!form.reportValidity()) {
      return;
    }

    const values = ticketInput(current, mode === "create");

    if (values === null) {
      setNotice({ message: t("engineAdmin.invalidPayload"), tone: "error" });
      return;
    }

    setSaving(true);

    void (async (): Promise<void> => {
      try {
        const response =
          mode === "create"
            ? await createTicketType({
                param: { eventId },
                json: values,
              })
            : await updateTicketType({
                param: { eventId, key },
                json: values,
              });
        if (!response.ok) {
          const body = await response.json();
          const errorBody = "error" in body && typeof body.error === "object" ? body.error : null;
          const fields =
            errorBody !== null && "fields" in errorBody && Array.isArray(errorBody.fields)
              ? errorBody.fields.filter(
                  (field: unknown): field is string => typeof field === "string",
                )
              : [];
          const fieldSuffix = fields.length > 0 ? ` (${fields.join(", ")})` : "";
          setNotice({
            message: `${apiResponseMessage(body, t("engineAdmin.ticketSaveFailed"))}${fieldSuffix}`,
            tone: "error",
          });
          return;
        }

        refreshEvent(eventId);
        route(detailUrl);
      } catch (error_) {
        clientLogger.error(error_);
        setNotice({ message: t("engineAdmin.ticketSaveFailed"), tone: "error" });
      } finally {
        setSaving(false);
      }
    })();
  };

  const archive = async (): Promise<void> => {
    if (
      !(await confirm({
        title: t("engineAdmin.archiveTicketType"),
        message: t("engineAdmin.archiveTicketConfirm"),
      }))
    ) {
      return;
    }

    setSaving(true);

    try {
      await readApiJson(
        await updateTicketType({
          param: { eventId, key },
          json: { active: false },
        }),
      );

      refreshEvent(eventId);
      route(detailUrl);
    } catch (error_) {
      clientLogger.error(error_);
      setNotice({ message: t("engineAdmin.saveFailed"), tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  const submitLabel = (): string => {
    if (saving) {
      return t("shared.saving");
    }

    return mode === "create" ? t("engineAdmin.addTicketType") : t("engineAdmin.save");
  };

  return (
    <>
      <form
        id="engine-ticket-type-form"
        ref={formRef}
        class={layout.stack}
        novalidate
        onSubmit={submit}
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
  const query = useQuery(staffQueries.event(eventId));

  return (
    <Screen
      eventId={eventId}
      title={mode === "create" ? t("shared.newTicketType") : t("shared.editTicketType")}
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
