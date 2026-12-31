import type { JSX } from "preact";
import { useLocation } from "preact-iso";
import { useState } from "preact/hooks";

import type { EventDetail } from "~/features/events/domain/types";
import { staffQueries, refreshEvent } from "~/features/events/staff/shared/queries";
import { eventsUrl, eventUrl } from "~/features/events/staff/shared/routes";
import { apiClient, apiResponseMessage } from "~/platform/client/api/client";
import { clientLogger } from "~/platform/client/logger";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Notice, type Message } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { layout } from "~/platform/ui/recipes";
import "~/platform/ui/define-form-controls";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";
import { readEventForm, type EventPayload } from "./event-payload";
import {
  ContentPanel,
  IdentityPanel,
  LimitsPanel,
  LocationPanel,
  PaymentPanel,
  type EventFormMode,
} from "./EventPanels";
import { eventNotes, noteDrafts, NotesPanel } from "./NotesPanel";
import { SchedulePanel } from "./SchedulePanel";
import {
  TicketTypeFields,
  emptyTicketDraft,
  ticketDraft,
  ticketInput,
  type TicketTypeDraft,
} from "./TicketTypeFields";

const createEvent = apiClient.api.admin.events.$post;
const updateEvent = apiClient.api.admin.events[":eventId"].$patch;

interface TicketState {
  /** Follows a ticket when others are removed. */
  id: string;
  draft: TicketTypeDraft;
}

const newTicket = (draft: TicketTypeDraft): TicketState => ({ id: crypto.randomUUID(), draft });

function TicketsPanel({
  tickets,
  onChange,
}: {
  tickets: TicketState[];
  onChange: (tickets: TicketState[]) => void;
}): JSX.Element {
  const t = useStaffT();

  return (
    <Panel title={t("engineAdmin.initialTicketTypes")}>
      {tickets.map(({ id, draft }) => (
        <TicketTypeFields
          key={id}
          draft={draft}
          removable={tickets.length > 1}
          onChange={(next) => {
            onChange(tickets.map((ticket) => (ticket.id === id ? { id, draft: next } : ticket)));
          }}
          onRemove={() => {
            onChange(tickets.filter((ticket) => ticket.id !== id));
          }}
        />
      ))}
      <div class={layout.row}>
        <qui-button
          variant="outlined"
          size="sm"
          onClick={() => {
            onChange([...tickets, newTicket(emptyTicketDraft())]);
          }}
        >
          {t("engineAdmin.addTicketType")}
        </qui-button>
      </div>
    </Panel>
  );
}

/** The server's message, with the names of the fields it rejected. */
function failureMessage(body: unknown, fallback: string): string {
  const message = apiResponseMessage(body, fallback);
  const error =
    typeof body === "object" && body !== null && "error" in body ? body.error : undefined;
  const fields =
    typeof error === "object" && error !== null && "fields" in error ? error.fields : undefined;

  return Array.isArray(fields) && fields.length > 0 ? `${message} (${fields.join(", ")})` : message;
}

function EventFormBody({
  mode,
  source,
}: {
  mode: EventFormMode;
  source: EventDetail | null;
}): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const { route } = useLocation();
  const editing = mode === "edit" ? source : null;
  const [notice, setNotice] = useState<Message | null>(null);
  const [saving, setSaving] = useState(false);
  const [tickets, setTickets] = useState(() =>
    (source?.ticketTypes.map((ticket) => ticketDraft(ticket)) ?? [emptyTicketDraft()]).map(
      (draft) => newTicket(draft),
    ),
  );
  const [notes, setNotes] = useState(() => noteDrafts(source?.notes ?? {}));

  const words = {
    create: { intro: t("engineAdmin.createEventIntro"), submit: t("engineAdmin.createEvent") },
    clone: { intro: t("engineAdmin.cloneEventIntro"), submit: t("shared.cloneEvent") },
    edit: { intro: t("engineAdmin.editEventIntro"), submit: t("engineAdmin.saveEvent") },
  }[mode];

  function readPayload(form: HTMLFormElement): EventPayload | null {
    // Ticket types of an existing event have their own screen.
    const ticketTypes =
      editing?.ticketTypes ??
      tickets.map(({ draft }) => ticketInput(draft, true)).filter((ticket) => ticket !== null);

    if (editing === null && ticketTypes.length !== tickets.length) {
      return null;
    }

    return readEventForm(form, {
      slug: editing?.slug ?? null,
      notes: eventNotes(notes),
      ticketTypes,
    });
  }

  async function save(json: EventPayload): Promise<void> {
    setSaving(true);

    try {
      const response =
        editing === null
          ? await createEvent({ json })
          : await updateEvent({ param: { eventId: editing.id }, json });

      if (!response.ok) {
        setNotice({
          message: failureMessage(await response.json(), t("engineAdmin.saveFailed")),
          tone: "error",
        });
        return;
      }

      const { data } = await response.json();
      refreshEvent(data.event.id);

      if (editing === null) {
        route(eventUrl(locale, data.event.id));
        return;
      }

      setNotice({ message: t("engineAdmin.saved"), tone: "success" });
    } catch (error) {
      clientLogger.error(error);
      setNotice({ message: t("engineAdmin.saveFailed"), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      id="engine-event-form"
      class={layout.stack}
      novalidate
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setNotice(null);

        if (saving || !form.reportValidity()) {
          return;
        }

        const payload = readPayload(form);

        if (payload === null) {
          setNotice({ message: t("engineAdmin.invalidPayload"), tone: "error" });
          return;
        }

        void save(payload);
      }}
    >
      {notice === null ? null : (
        <Notice tone={notice.tone} focusOn={notice}>
          {notice.message}
        </Notice>
      )}

      <IdentityPanel source={source} mode={mode} intro={words.intro} />
      <ContentPanel source={source} />
      <SchedulePanel source={source} />
      <LocationPanel source={source} />
      <LimitsPanel source={source} />
      <PaymentPanel source={source} />
      <NotesPanel drafts={notes} onChange={setNotes} />
      {editing === null ? <TicketsPanel tickets={tickets} onChange={setTickets} /> : null}

      <div class={layout.row}>
        <qui-button type="submit" variant="filled" disabled={saving}>
          {saving ? t("shared.saving") : words.submit}
        </qui-button>
        <qui-button
          href={source === null ? eventsUrl(locale) : eventUrl(locale, source.id)}
          variant="outlined"
        >
          {t("shared.cancel")}
        </qui-button>
      </div>
    </form>
  );
}

export default function EventForm({
  eventId,
  mode,
}: {
  eventId: string;
  mode: EventFormMode;
}): JSX.Element {
  const t = useStaffT();
  const query = useQuery(mode === "create" ? null : staffQueries.event(eventId));

  if (mode === "create") {
    return (
      <Screen title={t("shared.newEvent")}>
        <EventFormBody mode={mode} source={null} />
      </Screen>
    );
  }

  return (
    <Screen
      eventId={eventId}
      title={mode === "edit" ? t("shared.editEvent") : t("shared.cloneEvent")}
    >
      <Loaded query={query} fresh>
        {({ event }) => <EventFormBody mode={mode} source={event} />}
      </Loaded>
    </Screen>
  );
}
