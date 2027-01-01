import type { JSX } from "preact";
import { useLocation } from "preact-iso";
import { useState } from "preact/hooks";

import type { EventDetail } from "~/features/events/domain/types";
import { staffQueries, refreshEvent } from "~/features/events/staff/shared/queries";
import { eventsUrl, eventUrl } from "~/features/events/staff/shared/routes";
import { apiClient, apiFieldsMessage, readApiJson } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useAction } from "~/platform/client/use-action";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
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
  RegistrationModePanel,
  type EventFormMode,
  type RegistrationModeChoice,
} from "./EventPanels";
import { eventNotes, noteDrafts, NotesPanel } from "./NotesPanel";
import { SchedulePanel } from "./SchedulePanel";
import { toSlug } from "./slug";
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

function newTicket(draft: TicketTypeDraft): TicketState {
  return { id: crypto.randomUUID(), draft };
}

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
  const { notice, pending: saving, run, setNotice } = useAction();
  const [slug, setSlug] = useState(() => (source === null ? "" : `${source.slug}-copy`));
  const [slugTouched, setSlugTouched] = useState(() => mode !== "create");
  const [tickets, setTickets] = useState(() =>
    (source?.ticketTypes.map((ticket) => ticketDraft(ticket)) ?? [emptyTicketDraft()]).map(
      (draft) => newTicket(draft),
    ),
  );
  const [notes, setNotes] = useState(() => noteDrafts(source?.notes ?? {}));
  const [registrationMode, setRegistrationMode] = useState<RegistrationModeChoice>(
    () => source?.externalRegistration?.mode ?? "builtin",
  );
  const [externalUrl, setExternalUrl] = useState(() => source?.externalRegistration?.url ?? "");
  const isBuiltin = registrationMode === "builtin";

  const words = {
    create: { intro: t("engineAdmin.createEventIntro"), submit: t("engineAdmin.createEvent") },
    clone: { intro: t("engineAdmin.cloneEventIntro"), submit: t("shared.cloneEvent") },
    edit: { intro: t("engineAdmin.editEventIntro"), submit: t("engineAdmin.saveEvent") },
  }[mode];

  function readPayload(form: HTMLFormElement): EventPayload | null {
    const trimmedUrl = externalUrl.trim();

    if (!isBuiltin && trimmedUrl === "") {
      return null;
    }

    // Ticket types of an existing event have their own screen.
    const ticketTypes = isBuiltin
      ? (editing?.ticketTypes ??
        tickets.map(({ draft }) => ticketInput(draft, true)).filter((ticket) => ticket !== null))
      : (editing?.ticketTypes ?? []);

    if (isBuiltin && editing === null && ticketTypes.length !== tickets.length) {
      return null;
    }

    return readEventForm(form, {
      slug: editing?.slug ?? null,
      source,
      notes: eventNotes(notes),
      ticketTypes,
      externalRegistration: isBuiltin ? null : { mode: registrationMode, url: trimmedUrl },
    });
  }

  function save(json: EventPayload) {
    return run(
      async () => {
        const { data } = await readApiJson(
          editing === null
            ? await createEvent({ json })
            : await updateEvent({ param: { eventId: editing.id }, json }),
        );
        refreshEvent(data.event.id);

        if (editing === null) {
          route(eventUrl(locale, data.event.id));
        }
      },
      {
        ...(editing === null ? {} : { done: t("engineAdmin.saved") }),
        failed: t("engineAdmin.saveFailed"),
        describe: apiFieldsMessage,
      },
    );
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

      <ContentPanel
        source={source}
        intro={words.intro}
        onDefaultTitleChange={(title) => {
          if (!slugTouched) {
            setSlug(toSlug(title));
          }
        }}
      />
      <IdentityPanel
        source={source}
        mode={mode}
        slug={slug}
        onSlugChange={(next) => {
          setSlugTouched(true);
          setSlug(next);
        }}
      />
      <RegistrationModePanel
        mode={registrationMode}
        url={externalUrl}
        onModeChange={setRegistrationMode}
        onUrlChange={setExternalUrl}
      />
      <SchedulePanel source={source} />
      <LocationPanel source={source} />
      {isBuiltin ? <LimitsPanel source={source} /> : null}
      {isBuiltin ? <PaymentPanel source={source} /> : null}
      <NotesPanel drafts={notes} onChange={setNotes} />
      {isBuiltin && editing === null ? (
        <TicketsPanel tickets={tickets} onChange={setTickets} />
      ) : null}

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
  const locale = useLocale();
  const query = useQuery(mode === "create" ? null : staffQueries.event(eventId));

  if (mode === "create") {
    return (
      <Screen
        title={t("shared.newEvent")}
        back={{ href: eventsUrl(locale), label: t("shared.backToEvents") }}
      >
        <EventFormBody mode={mode} source={null} />
      </Screen>
    );
  }

  return (
    <Screen
      eventId={eventId}
      title={mode === "edit" ? t("shared.editEvent") : t("shared.cloneEvent")}
      back={{ href: eventUrl(locale, eventId), label: t("shared.backToEvent") }}
    >
      <Loaded query={query} fresh>
        {({ event }) => <EventFormBody mode={mode} source={event} />}
      </Loaded>
    </Screen>
  );
}
