// @boundary client
import { navigate } from "astro:transitions/client";
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { adminQueries, adminRefresh } from "~/features/events/admin/ui/shared/queries";
import { adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { apiClient, apiResponseMessage, readApiJson } from "~/platform/client/api/client";
import { clientLogger } from "~/platform/client/logger";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Notice, type Message } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { layout } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";

import {
  TicketTypeFields,
  emptyTicketDraft,
  ticketDraft,
  ticketInput,
  type TicketTypeDraft,
} from "./TicketTypeFields";

const createTicketType = apiClient.api.admin.events[":eventId"]["ticket-types"].$post;
const updateTicketType = apiClient.api.admin.events[":eventId"]["ticket-types"][":key"].$patch;

export function TicketTypeForm({ mode }: { mode: "create" | "edit" }): JSX.Element | null {
  const t = useT();
  const locale = useLocale();
  const [confirmDialog, confirm] = useConfirm();
  const [query, setQuery] = useState<{ eventId: string | null; key: string | null }>({
    eventId: null,
    key: null,
  });
  const [queryReady, setQueryReady] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);
  const [notice, setNotice] = useState<Message | null>(null);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<TicketTypeDraft | null>(
    mode === "create" ? emptyTicketDraft() : null,
  );

  useEffect(() => {
    const params = new URLSearchParams(globalThis.location.search);
    setQuery({ eventId: params.get("event"), key: params.get("key") });
    setQueryReady(true);
  }, []);

  const eventId = query.eventId;
  const { data, error, loading } = useQuery(
    mode === "edit" && eventId !== null ? adminQueries.event(eventId) : null,
  );

  useEffect(() => {
    if (mode !== "edit" || data?.event === undefined || query.key === null) {
      return;
    }

    const ticket = data.event.ticketTypes.find((entry) => entry.key === query.key);

    if (ticket !== undefined) {
      setDraft(ticketDraft(ticket));
    }
  }, [data, mode, query.key]);

  if (!queryReady || (mode === "edit" && loading)) {
    return null;
  }

  if (query.eventId === null || (mode === "edit" && (error !== null || draft === null))) {
    return <Notice tone="error">{t("engineAdmin.loadFailed")}</Notice>;
  }

  const current = draft ?? emptyTicketDraft();
  const detailUrl = adminEventUrl(locale, { eventId: query.eventId });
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

    const ticket = ticketInput(current, mode === "create");

    if (ticket === null) {
      setNotice({ message: t("engineAdmin.invalidPayload"), tone: "error" });
      return;
    }

    setSaving(true);

    void (async (): Promise<void> => {
      try {
        const response =
          mode === "create"
            ? await createTicketType({
                param: { eventId: query.eventId ?? "" },
                json: ticket,
              })
            : await updateTicketType({
                param: { eventId: query.eventId ?? "", key: query.key ?? "" },
                json: ticket,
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

        adminRefresh.afterTicketTypeWrite(query.eventId ?? "");
        await navigate(detailUrl);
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
          param: { eventId: query.eventId ?? "", key: query.key ?? "" },
          json: { active: false },
        }),
      );

      adminRefresh.afterTicketTypeWrite(query.eventId ?? "");
      await navigate(detailUrl);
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

export default TicketTypeForm;
