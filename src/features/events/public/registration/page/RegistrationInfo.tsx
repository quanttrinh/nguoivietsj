import type { ComponentChildren, JSX } from "preact";
import { css } from "styled-system/css";
import { vstack } from "styled-system/patterns";

import type { PublicEventView, PublicTicket } from "~/features/events/domain/forms/public-form";
import { safeExternalUrl } from "~/features/events/domain/url";
import { downloadText } from "~/platform/client/download";
import { useLocale, useT } from "~/platform/i18n/preact";
import { layout, text } from "~/platform/ui/recipes";
import { disjunctionFormatter, eventTimeFormatter } from "~/platform/utils/format";

import { calendarFile } from "./calendar-file";

const ICONS = {
  calendar:
    "M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
  place: "M12 22s8-6.5 8-12a8 8 0 1 0-16 0c0 5.500 8 12 8 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  payment: "M3 10h18M7 15h3M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z",
};

const styles = {
  fact: css({ display: "flex", gap: "3" }),
  icon: css({ flexShrink: "0", boxSize: "5", color: "primary" }),
  notes: vstack({ alignItems: "stretch", gap: "3", whiteSpace: "pre-line" }),
  list: css({
    textStyle: "body",
    ps: "5",
    listStyleType: "disc",
    "&::marker": { color: "primary" },
  }),
};

function Fact({
  icon,
  title,
  children,
}: {
  icon: keyof typeof ICONS;
  title: string;
  children?: ComponentChildren;
}) {
  return (
    <div class={styles.fact}>
      <svg
        class={styles.icon}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.75"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d={ICONS[icon]} />
      </svg>
      <div>
        <h3 class={text.strong}>{title}</h3>
        <div class={text.muted}>{children}</div>
      </div>
    </div>
  );
}

function When({ event }: { event: PublicEventView }) {
  const t = useT();
  const locale = useLocale();
  const { endsAt, startsAt, timezone } = event;

  if (startsAt === null) {
    return null;
  }

  return (
    <Fact
      icon="calendar"
      title={eventTimeFormatter(locale, timezone).formatRange(
        new Date(startsAt),
        new Date(endsAt ?? startsAt),
      )}
    >
      <button
        type="button"
        class={text.link}
        onClick={() => {
          downloadText(
            `${event.slug}.ics`,
            calendarFile(event, startsAt, globalThis.location.href),
            "text/calendar",
          );
        }}
      >
        {t("engineRegistration.info.addToCalendar")}
      </button>
    </Fact>
  );
}

function Where({ location }: { location: PublicEventView["location"] }) {
  const t = useT();
  const { address, name } = location;
  const map = safeExternalUrl(location.mapUrl ?? "");

  return (
    <Fact icon="place" title={name || address || t("engineRegistration.info.venueTba")}>
      {name.length > 0 ? <p>{address}</p> : null}
      {map === null ? null : (
        <a class={text.link} href={map} rel="noopener noreferrer">
          {t("engineRegistration.info.viewMap")}
        </a>
      )}
    </Fact>
  );
}

function Payment({ event, tickets }: { event: PublicEventView; tickets: readonly PublicTicket[] }) {
  const t = useT();
  const locale = useLocale();
  const { cash, etransfer } = event.payments;
  const [before = "", after = ""] = t.list("engineRegistration.info.payWithinParts");
  const methods = [
    ...(etransfer ? [t("shared.eTransfer")] : []),
    ...(cash ? [t("shared.cash")] : []),
  ];

  if (tickets.every(({ priceMinor }) => priceMinor === 0)) {
    return null;
  }

  return (
    <Fact
      icon="payment"
      title={
        disjunctionFormatter(locale).format(methods) ||
        t("engineRegistration.info.paymentNotConfigured")
      }
    >
      {event.paymentHoldDays === null ? null : `${before}${event.paymentHoldDays}${after}`}
    </Fact>
  );
}

function Notes({ notes }: { notes: PublicEventView["notes"] }) {
  return (
    <div class={styles.notes}>
      {notes.map((note) => {
        if (note.type === "paragraph") {
          return (
            <p key={`paragraph-${note.text}`} class={text.body}>
              {note.text}
            </p>
          );
        }

        if (note.type === "bullets") {
          return (
            <ul key={`bullets-${note.items.join("|")}`} class={styles.list}>
              {note.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          );
        }

        const href = safeExternalUrl(note.href);

        return (
          <p key={`link-${note.href}`} class={text.body}>
            {href === null ? (
              note.label
            ) : (
              <a class={text.link} href={href} rel="noopener noreferrer">
                {note.label}
              </a>
            )}
          </p>
        );
      })}
    </div>
  );
}

const NO_TICKETS: readonly PublicTicket[] = [];

/** When, where and how to pay, then the organizers' own notes. */
export function RegistrationInfo({
  event,
  tickets = NO_TICKETS,
}: {
  event: PublicEventView;
  tickets?: readonly PublicTicket[];
}): JSX.Element {
  const t = useT();

  return (
    <div class={layout.page}>
      <section class={layout.stack}>
        <h2 class={text.heading}>{t("engineRegistration.info.title")}</h2>
        <When event={event} />
        <Where location={event.location} />
        <Payment event={event} tickets={tickets} />
      </section>
      {event.notes.length > 0 ? (
        <section class={layout.stack}>
          <h2 class={text.heading}>{t("engineRegistration.info.notes")}</h2>
          <Notes notes={event.notes} />
        </section>
      ) : null}
    </div>
  );
}
