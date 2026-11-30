// @boundary client
/* oxlint-disable eslint/complexity, import/max-dependencies, eslint/max-lines, eslint/max-lines-per-function, eslint/no-negated-condition, eslint/no-nested-ternary, eslint/no-plusplus, oxc/no-map-spread, react/no-array-index-key, react/purity, unicorn/no-negated-condition, unicorn/no-nested-ternary -- Admin forms keep related editable sections together and copy nested note blocks before mutating state. */
import { navigate } from "astro:transitions/client";
import type { InferRequestType } from "hono/client";
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { rememberEventTitle } from "~/features/events/admin/ui/shared/event-titles";
import { adminQueries, adminRefresh } from "~/features/events/admin/ui/shared/queries";
import { adminCatalogUrl, adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { adminStyles as styles } from "~/features/events/admin/ui/shared/styles/admin-styles";
import { EVENT_STATUS } from "~/features/events/domain/constants";
import { toIsoDateTime, toLocalDateTime } from "~/features/events/domain/datetime";
import { DEFAULT_CURRENCY, DEFAULT_TIMEZONE } from "~/features/events/domain/defaults";
import { eventStatusLabel } from "~/features/events/domain/event-status-label";
import {
  MAX_CURRENCY_CODE_LENGTH,
  MAX_EVENT_ALIASES_TEXT_LENGTH,
  MAX_EVENT_CASH_ADDRESS_LENGTH,
  MAX_EVENT_LOCATION_ADDRESS_LENGTH,
  MAX_EVENT_SLUG_LENGTH,
  MAX_EVENT_SUMMARY_LENGTH,
  MAX_EVENT_TYPE_LENGTH,
} from "~/features/events/domain/limits";
import type {
  EventDetail,
  EventNoteBlock,
  EventNotes,
  EventStatus,
  TicketTypeInput,
} from "~/features/events/domain/types";
import { EMAIL_PATTERN } from "~/features/events/registration/ui/shared/contact-patterns";
import { apiClient, apiResponseMessage } from "~/platform/client/api/client";
import { readFormChecked, readFormValue } from "~/platform/client/form-controls";
import { clientLogger } from "~/platform/client/logger";
import { useQuery } from "~/platform/client/query/use-query";
import { defaultLocale, locales } from "~/platform/i18n";
import { useLocale, useT } from "~/platform/i18n/preact";

import { NoteBlockFields } from "./NoteBlockFields";
import {
  TicketTypeFields,
  emptyTicketDraft,
  ticketDraft,
  ticketInput,
  type TicketTypeDraft,
} from "./TicketTypeFields";

const LANGUAGES = locales;
const EVENT_STATUSES = Object.values(EVENT_STATUS);

const createEvent = apiClient.api.admin.events.$post;
const updateEvent = apiClient.api.admin.events[":eventId"].$patch;
type EventCreateJson = InferRequestType<typeof createEvent>["json"];

interface Notice {
  message: string;
  tone: "success" | "error";
}

interface TicketDraftState {
  id: number;
  draft: TicketTypeDraft;
}

let nextTicketId = 1;

function newTicket(draft: TicketTypeDraft): TicketDraftState {
  return { id: nextTicketId++, draft };
}

function nullableText(value: string) {
  return value.length > 0 ? value : null;
}

function nullableInteger(value: string) {
  if (value.length === 0) {
    return null;
  }

  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

function aliasValues(value: string): string[] {
  return value
    .split(/[\n,]+/u)
    .map((alias) => alias.trim().toLowerCase())
    .filter((alias) => alias.length > 0);
}

function selectedEventStatus(value: string): EventStatus | null {
  return Object.values(EVENT_STATUS).find((status) => status === value) ?? null;
}

function selectedLocale(value: string): NonNullable<EventCreateJson["defaultLocale"]> | null {
  return locales.find((locale) => locale === value) ?? null;
}

function localizedValues(
  value: (name: string) => string,
  prefix: "title" | "summary",
): Record<string, string> {
  const values: Record<string, string> = {};

  for (const language of LANGUAGES) {
    const text = value(`${prefix}-${language}`).trim();

    if (text.length > 0) {
      values[language] = text;
    }
  }

  return values;
}

function cleanNotes(notes: EventNotes): EventNotes {
  const result: EventNotes = {};

  for (const [language, blocks] of Object.entries(notes)) {
    const cleaned: EventNoteBlock[] = [];

    for (const block of blocks) {
      if (block.type === "paragraph") {
        const text = block.text.trim();

        if (text.length > 0) {
          cleaned.push({ type: "paragraph", text });
        }
      } else if (block.type === "bullets") {
        const items = block.items.map((item) => item.trim()).filter((item) => item.length > 0);

        if (items.length > 0) {
          cleaned.push({ type: "bullets", items });
        }
      } else {
        const label = block.label.trim();
        const href = block.href.trim();

        if (label.length > 0 && href.length > 0) {
          cleaned.push({ type: "link", label, href });
        }
      }
    }

    if (cleaned.length > 0) {
      result[language] = cleaned;
    }
  }

  return result;
}

function defaultNoteBlock(type: "paragraph" | "bullets" | "link"): EventNoteBlock {
  if (type === "paragraph") {
    return { type, text: "" };
  }

  if (type === "bullets") {
    return { type, items: [""] };
  }

  return { type, label: "", href: "" };
}

function EventFormBody({
  mode,
  event,
}: {
  mode: "create" | "edit" | "clone";
  event: EventDetail | null;
}) {
  const t = useT();
  const locale = useLocale();

  const clone = mode === "clone";
  const source = event;
  const defaultEventLocale = source?.defaultLocale ?? defaultLocale;
  const notes = source?.notes ?? {};
  const formRef = useRef<HTMLFormElement | null>(null);
  const noticeRef = useRef<HTMLDivElement | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(false);
  const [ticketStates, setTicketStates] = useState<TicketDraftState[]>(() => {
    if (mode === "edit") {
      return [];
    }

    return source === null
      ? [newTicket(emptyTicketDraft())]
      : source.ticketTypes.map((ticket) => newTicket(ticketDraft(ticket)));
  });
  const [noteState, setNoteState] = useState<EventNotes>(() => {
    const initial: EventNotes = {};

    for (const language of LANGUAGES) {
      initial[language] = [...(notes[language] ?? [])].map((block) => ({
        ...block,
      }));
    }

    return initial;
  });

  useEffect(() => {
    if (notice !== null) {
      noticeRef.current?.focus();
    }
  }, [notice]);

  const value = (name: string) =>
    formRef.current === null ? "" : readFormValue(formRef.current, name).trim();
  const checked = (name: string) =>
    formRef.current !== null && readFormChecked(formRef.current, name);

  const updateNote = (language: string, index: number, block: EventNoteBlock) => {
    setNoteState((current) => {
      const blocks = [...(current[language] ?? [])];
      blocks[index] = block;
      return { ...current, [language]: blocks };
    });
  };

  const moveNote = (language: string, index: number, direction: -1 | 1) => {
    setNoteState((current) => {
      const blocks = [...(current[language] ?? [])];
      const target = index + direction;

      if (target < 0 || target >= blocks.length) {
        return current;
      }

      const currentBlock = blocks[index];
      const targetBlock = blocks[target];

      if (currentBlock === undefined || targetBlock === undefined) {
        return current;
      }

      [blocks[index], blocks[target]] = [targetBlock, currentBlock];
      return { ...current, [language]: blocks };
    });
  };

  const removeNote = (language: string, index: number) => {
    setNoteState((current) => ({
      ...current,
      [language]: (current[language] ?? []).filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const addNote = (language: string, type: "paragraph" | "bullets" | "link") => {
    setNoteState((current) => ({
      ...current,
      [language]: [...(current[language] ?? []), defaultNoteBlock(type)],
    }));
  };

  const updateTicket = (index: number, next: TicketTypeDraft) => {
    setTicketStates((current) =>
      current.map((ticket, itemIndex) =>
        itemIndex === index ? { ...ticket, draft: next } : ticket,
      ),
    );
  };

  const submit = (submitEvent: Event) => {
    submitEvent.preventDefault();
    const form = formRef.current;

    if (form === null || saving) {
      return;
    }

    setNotice(null);

    if (!form.reportValidity()) {
      return;
    }

    const title = localizedValues(value, "title");
    const summary = localizedValues(value, "summary");
    const startsAtRaw = value("startsAt");
    const endsAtRaw = value("endsAt");
    const startsAt = toIsoDateTime(startsAtRaw);
    const endsAt = toIsoDateTime(endsAtRaw);

    if (
      Object.keys(title).length === 0 ||
      (startsAtRaw.length > 0 && startsAt === null) ||
      (endsAtRaw.length > 0 && endsAt === null)
    ) {
      setNotice({ message: t("engineAdmin.invalidPayload"), tone: "error" });
      return;
    }

    const ticketInputs =
      mode === "edit" ? [] : ticketStates.map((state) => ticketInput(state.draft, true));
    const invalidTickets =
      mode !== "edit" &&
      (ticketInputs.length === 0 || ticketInputs.some((ticket) => ticket === null));

    if (invalidTickets) {
      setNotice({ message: t("engineAdmin.invalidPayload"), tone: "error" });
      return;
    }

    const status = selectedEventStatus(value("status"));
    const selectedDefaultLocale = selectedLocale(value("defaultLocale"));

    if (status === null || selectedDefaultLocale === null) {
      setNotice({ message: t("engineAdmin.invalidPayload"), tone: "error" });
      return;
    }

    const ticketTypes = ticketInputs.filter((ticket): ticket is TicketTypeInput => ticket !== null);

    const payload: EventCreateJson = {
      slug: source?.slug ?? value("slug"),
      eventType: source?.eventType ?? value("eventType"),
      editionYear: source?.editionYear ?? Number(value("editionYear")),
      ticketTypes: mode === "edit" ? (source?.ticketTypes ?? []) : ticketTypes,
      defaultLocale: selectedDefaultLocale,
      aliases: aliasValues(value("aliases")),
      title,
      summary,
      startsAt,
      endsAt,
      timezone: value("timezone") || DEFAULT_TIMEZONE,
      status,
      enabled: checked("enabled"),
      registrationOpen: checked("registrationOpen"),
      limits: {
        currency: value("currency").toUpperCase(),
        maxTicketsPerRegistration: nullableInteger(value("maxTicketsPerRegistration")),
        maxTotalTickets: nullableInteger(value("maxTotalTickets")),
      },
      location: {
        name: value("locationName"),
        address: value("locationAddress"),
        mapUrl: nullableText(value("locationMapUrl")),
        mapEmbedUrl: nullableText(value("locationMapEmbedUrl")),
      },
      payments: {
        etransfer: {
          enabled: checked("etransferEnabled"),
          email: nullableText(value("etransferEmail")),
        },
        cash: {
          enabled: checked("cashEnabled"),
          address: nullableText(value("cashAddress")),
          mapUrl: nullableText(value("cashMapUrl")),
          mapEmbedUrl: nullableText(value("cashMapEmbedUrl")),
        },
      },
      notes: cleanNotes(noteState),
    };

    const eventId = source?.id ?? "";

    setSaving(true);

    void (async () => {
      try {
        const response =
          mode === "edit"
            ? await updateEvent({
                param: { eventId },
                json: payload,
              })
            : await createEvent({ json: payload });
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
            message: `${apiResponseMessage(body, t("engineAdmin.saveFailed"))}${fieldSuffix}`,
            tone: "error",
          });
          return;
        }

        const body = await response.json();

        rememberEventTitle(body.data.event);
        adminRefresh.afterEventWrite(body.data.event.id);

        if (mode !== "edit") {
          await navigate(adminEventUrl(locale, { eventId: body.data.event.id }));
          return;
        }

        setNotice({ message: t("engineAdmin.saved"), tone: "success" });
      } catch (error) {
        clientLogger.error(error);
        setNotice({ message: t("engineAdmin.saveFailed"), tone: "error" });
      } finally {
        setSaving(false);
      }
    })();
  };

  const submitLabel =
    mode === "create"
      ? t("engineAdmin.createEvent")
      : mode === "clone"
        ? t("shared.cloneEvent")
        : t("engineAdmin.saveEvent");
  const intro =
    mode === "create"
      ? t("engineAdmin.createEventIntro")
      : mode === "clone"
        ? t("engineAdmin.cloneEventIntro")
        : t("engineAdmin.editEventIntro");
  const defaultStatus = clone ? EVENT_STATUS.draft : (source?.status ?? EVENT_STATUS.draft);
  const detailHref =
    source === null ? adminCatalogUrl(locale) : adminEventUrl(locale, { eventId: source.id });

  return (
    <form id="engine-event-form" ref={formRef} class={styles.form} novalidate onSubmit={submit}>
      <div
        id="engine-event-notice"
        ref={noticeRef}
        class={styles.notice}
        role={notice?.tone === "error" ? "alert" : "status"}
        tabIndex={-1}
        data-tone={notice?.tone === "error" ? "error" : undefined}
        hidden={notice === null}
      >
        {notice?.message}
      </div>

      <div class={styles.panel}>
        <h2 class={styles.sectionTitle}>{t("engineAdmin.eventIdentity")}</h2>
        <p class={styles.sectionDescription}>{intro}</p>

        <div class={`${styles.fieldGrid} ${styles.sectionBody}`}>
          {mode === "edit" ? (
            <div class={styles.fieldWide}>
              <p class={styles.readOnly}>
                {t("engineAdmin.slug")}: <strong>{source?.slug}</strong> ·{" "}
                {t("engineAdmin.eventType")}: <strong>{source?.eventType}</strong> ·{" "}
                {t("engineAdmin.editionYear")}: <strong>{source?.editionYear}</strong>
              </p>
            </div>
          ) : (
            <>
              <qui-field class={styles.field}>
                <qui-field-label>{t("engineAdmin.slug")}</qui-field-label>
                <qui-input
                  name="slug"
                  inputPattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  maxLength={MAX_EVENT_SLUG_LENGTH}
                  defaultValue={clone ? `${source?.slug ?? ""}-copy` : ""}
                  required
                />
                <qui-field-helper-text>lowercase-with-hyphens</qui-field-helper-text>
              </qui-field>
              <qui-field class={styles.field}>
                <qui-field-label>{t("engineAdmin.eventType")}</qui-field-label>
                <qui-input
                  name="eventType"
                  inputPattern="[a-z][a-z0-9-]*"
                  maxLength={MAX_EVENT_TYPE_LENGTH}
                  defaultValue={source?.eventType ?? ""}
                  required
                />
                <qui-field-helper-text>lowercase-with-hyphens</qui-field-helper-text>
              </qui-field>
              <qui-field class={styles.field}>
                <qui-field-label>{t("engineAdmin.editionYear")}</qui-field-label>
                <qui-input
                  name="editionYear"
                  inputType="number"
                  inputModeHint="numeric"
                  min={2000}
                  max={2100}
                  step={1}
                  defaultValue={String(
                    clone
                      ? (source?.editionYear ?? new Date().getFullYear()) + 1
                      : (source?.editionYear ?? 2027),
                  )}
                  required
                />
              </qui-field>
            </>
          )}

          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.status")}</qui-field-label>
            <qui-select
              name="status"
              defaultValue={[defaultStatus]}
              items={EVENT_STATUSES.map((status) => ({
                value: status,
                label: eventStatusLabel(status, t),
                disabled: false,
              }))}
            />
          </qui-field>

          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.defaultLocale")}</qui-field-label>
            <qui-select
              name="defaultLocale"
              defaultValue={[defaultEventLocale]}
              items={LANGUAGES.map((language) => ({
                value: language,
                label: language.toUpperCase(),
                disabled: false,
              }))}
            />
            <qui-field-helper-text>{t("engineAdmin.defaultLocaleHelp")}</qui-field-helper-text>
          </qui-field>

          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.aliases")}</qui-field-label>
            <qui-textarea
              name="aliases"
              rows={3}
              maxLength={MAX_EVENT_ALIASES_TEXT_LENGTH}
              defaultValue={clone ? "" : (source?.aliases ?? []).join("\n")}
            />
            <qui-field-helper-text>{t("engineAdmin.aliasesHelp")}</qui-field-helper-text>
          </qui-field>

          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.timezone")}</qui-field-label>
            <qui-input
              name="timezone"
              defaultValue={source?.timezone ?? DEFAULT_TIMEZONE}
              required
            />
          </qui-field>

          <div class={styles.fieldWide}>
            <qui-checkbox
              name="enabled"
              defaultChecked={clone ? false : (source?.enabled ?? false)}
            >
              {t("engineAdmin.enabled")}
            </qui-checkbox>
          </div>
          <div class={styles.fieldWide}>
            <qui-checkbox
              name="registrationOpen"
              defaultChecked={clone ? false : (source?.registrationOpen ?? false)}
            >
              {t("engineAdmin.registrationOpen")}
            </qui-checkbox>
          </div>
        </div>
      </div>

      <div class={styles.panel}>
        <h2 class={styles.sectionTitle}>{t("engineAdmin.localizedContent")}</h2>
        <div class={styles.fieldGrid}>
          {LANGUAGES.map((language) => (
            <qui-field key={`title-${language}`} class={styles.field}>
              <qui-field-label>
                {t("engineAdmin.eventTitle")} · {language.toUpperCase()}
              </qui-field-label>
              <qui-input name={`title-${language}`} defaultValue={source?.title[language] ?? ""} />
              {language === defaultEventLocale ? null : (
                <qui-field-helper-text>
                  {t("engineAdmin.optionalTranslation")}
                </qui-field-helper-text>
              )}
            </qui-field>
          ))}
          {LANGUAGES.map((language) => (
            <qui-field key={`summary-${language}`} class={styles.field}>
              <qui-field-label>
                {t("engineAdmin.summary")} · {language.toUpperCase()}
              </qui-field-label>
              <qui-textarea
                name={`summary-${language}`}
                defaultValue={source?.summary[language] ?? ""}
                rows={3}
                maxLength={MAX_EVENT_SUMMARY_LENGTH}
              />
              {language === defaultEventLocale ? null : (
                <qui-field-helper-text>
                  {t("engineAdmin.optionalTranslation")}
                </qui-field-helper-text>
              )}
            </qui-field>
          ))}
          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.startsAt")}</qui-field-label>
            <qui-input
              name="startsAt"
              defaultValue={toLocalDateTime(source?.startsAt ?? null)}
              placeholder="YYYY-MM-DDTHH:mm"
            />
          </qui-field>
          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.endsAt")}</qui-field-label>
            <qui-input
              name="endsAt"
              defaultValue={toLocalDateTime(source?.endsAt ?? null)}
              placeholder="YYYY-MM-DDTHH:mm"
            />
          </qui-field>
        </div>
      </div>

      <div class={styles.panel}>
        <h2 class={styles.sectionTitle}>{t("shared.location")}</h2>
        <p class={styles.sectionDescription}>{t("engineAdmin.optionalUrl")}</p>
        <div class={styles.fieldGrid}>
          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.locationName")}</qui-field-label>
            <qui-input name="locationName" defaultValue={source?.location.name ?? ""} />
          </qui-field>
          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.locationMapUrl")}</qui-field-label>
            <qui-input
              name="locationMapUrl"
              inputModeHint="url"
              defaultValue={source?.location.mapUrl ?? ""}
            />
            <qui-field-helper-text>{t("engineAdmin.optionalUrl")}</qui-field-helper-text>
          </qui-field>
          <qui-field class={`${styles.field} ${styles.fieldWide}`}>
            <qui-field-label>{t("engineAdmin.locationAddress")}</qui-field-label>
            <qui-textarea
              name="locationAddress"
              rows={3}
              maxLength={MAX_EVENT_LOCATION_ADDRESS_LENGTH}
              defaultValue={source?.location.address ?? ""}
            />
          </qui-field>
          <qui-field class={`${styles.field} ${styles.fieldWide}`}>
            <qui-field-label>{t("engineAdmin.locationMapEmbedUrl")}</qui-field-label>
            <qui-input
              name="locationMapEmbedUrl"
              inputModeHint="url"
              defaultValue={source?.location.mapEmbedUrl ?? ""}
            />
            <qui-field-helper-text>{t("engineAdmin.optionalUrl")}</qui-field-helper-text>
          </qui-field>
        </div>
      </div>

      <div class={styles.panel}>
        <h2 class={styles.sectionTitle}>{t("engineAdmin.eventLimits")}</h2>
        <div class={styles.fieldGrid}>
          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.currency")}</qui-field-label>
            <qui-input
              name="currency"
              maxLength={MAX_CURRENCY_CODE_LENGTH}
              inputPattern="[A-Z]{3}"
              defaultValue={source?.limits.currency ?? DEFAULT_CURRENCY}
              required
            />
          </qui-field>
          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.maxTicketsPerRegistration")}</qui-field-label>
            <qui-input
              name="maxTicketsPerRegistration"
              inputType="number"
              inputModeHint="numeric"
              min={0}
              step={1}
              defaultValue={
                source?.limits.maxTicketsPerRegistration == null
                  ? ""
                  : String(source.limits.maxTicketsPerRegistration)
              }
            />
            <qui-field-helper-text>{t("engineAdmin.noLimit")}</qui-field-helper-text>
          </qui-field>
          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.maxTotalTickets")}</qui-field-label>
            <qui-input
              name="maxTotalTickets"
              inputType="number"
              inputModeHint="numeric"
              min={0}
              step={1}
              defaultValue={
                source?.limits.maxTotalTickets == null ? "" : String(source.limits.maxTotalTickets)
              }
            />
            <qui-field-helper-text>{t("engineAdmin.noLimit")}</qui-field-helper-text>
          </qui-field>
        </div>
      </div>

      <div class={styles.panel}>
        <h2 class={styles.sectionTitle}>{t("engineAdmin.paymentMethods")}</h2>
        <div class={styles.fieldGrid}>
          <div class={styles.fieldWide}>
            <qui-checkbox
              name="etransferEnabled"
              defaultChecked={source?.payments.etransfer.enabled ?? false}
            >
              {t("shared.eTransfer")}
            </qui-checkbox>
          </div>
          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.etransferEmail")}</qui-field-label>
            <qui-input
              name="etransferEmail"
              inputType="text"
              inputModeHint="email"
              inputPattern={EMAIL_PATTERN}
              autocomplete="email"
              defaultValue={source?.payments.etransfer.email ?? ""}
            />
          </qui-field>
          <div class={styles.fieldWide}>
            <qui-checkbox
              name="cashEnabled"
              defaultChecked={source?.payments.cash.enabled ?? false}
            >
              {t("shared.cash")}
            </qui-checkbox>
          </div>
          <qui-field class={`${styles.field} ${styles.fieldWide}`}>
            <qui-field-label>{t("engineAdmin.cashAddress")}</qui-field-label>
            <qui-textarea
              name="cashAddress"
              rows={3}
              maxLength={MAX_EVENT_CASH_ADDRESS_LENGTH}
              defaultValue={source?.payments.cash.address ?? ""}
            />
          </qui-field>
          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.cashMapUrl")}</qui-field-label>
            <qui-input
              name="cashMapUrl"
              inputModeHint="url"
              defaultValue={source?.payments.cash.mapUrl ?? ""}
            />
            <qui-field-helper-text>{t("engineAdmin.optionalUrl")}</qui-field-helper-text>
          </qui-field>
          <qui-field class={styles.field}>
            <qui-field-label>{t("engineAdmin.cashMapEmbedUrl")}</qui-field-label>
            <qui-input
              name="cashMapEmbedUrl"
              inputModeHint="url"
              defaultValue={source?.payments.cash.mapEmbedUrl ?? ""}
            />
            <qui-field-helper-text>{t("engineAdmin.optionalUrl")}</qui-field-helper-text>
          </qui-field>
        </div>
      </div>

      <div class={styles.panel}>
        <h2 class={styles.sectionTitle}>{t("engineAdmin.notesSection")}</h2>
        <p class={styles.sectionDescription}>{t("engineAdmin.notesHelp")}</p>
        <qui-accordion multiple>
          {LANGUAGES.map((language) => (
            <qui-accordion-item key={language} value={language}>
              <qui-accordion-trigger>
                {t("engineAdmin.notesSection")} · {language.toUpperCase()}
              </qui-accordion-trigger>
              <qui-accordion-content>
                <div class={styles.noteEditor}>
                  {(noteState[language] ?? []).map((block, index) => (
                    <NoteBlockFields
                      key={`${language}-${index}-${block.type}`}
                      block={block}
                      onChange={(next) => {
                        updateNote(language, index, next);
                      }}
                      onMoveUp={() => {
                        moveNote(language, index, -1);
                      }}
                      onMoveDown={() => {
                        moveNote(language, index, 1);
                      }}
                      onRemove={() => {
                        removeNote(language, index);
                      }}
                    />
                  ))}
                  <div class={styles.actions}>
                    <qui-button
                      variant="outlined"
                      size="sm"
                      onClick={() => {
                        addNote(language, "paragraph");
                      }}
                    >
                      {t("engineAdmin.addParagraph")}
                    </qui-button>
                    <qui-button
                      variant="outlined"
                      size="sm"
                      onClick={() => {
                        addNote(language, "bullets");
                      }}
                    >
                      {t("engineAdmin.addBulletList")}
                    </qui-button>
                    <qui-button
                      variant="outlined"
                      size="sm"
                      onClick={() => {
                        addNote(language, "link");
                      }}
                    >
                      {t("engineAdmin.addLink")}
                    </qui-button>
                  </div>
                </div>
              </qui-accordion-content>
            </qui-accordion-item>
          ))}
        </qui-accordion>
      </div>

      {mode !== "edit" ? (
        <div class={styles.panel}>
          <h2 class={styles.sectionTitle}>{t("engineAdmin.initialTicketTypes")}</h2>
          <div class={styles.form}>
            {ticketStates.map((ticket, index) => (
              <TicketTypeFields
                key={ticket.id}
                draft={ticket.draft}
                removable={ticketStates.length > 1}
                onChange={(next) => {
                  updateTicket(index, next);
                }}
                onRemove={() => {
                  setTicketStates((current) =>
                    current.filter((_, itemIndex) => itemIndex !== index),
                  );
                }}
              />
            ))}
          </div>
          <div class={styles.actions}>
            <qui-button
              variant="outlined"
              size="sm"
              onClick={() => {
                setTicketStates((current) => [...current, newTicket(emptyTicketDraft())]);
              }}
            >
              {t("engineAdmin.addTicketType")}
            </qui-button>
          </div>
        </div>
      ) : null}

      <div class={styles.actions}>
        <qui-button type="submit" variant="filled" disabled={saving}>
          {saving ? t("shared.saving") : submitLabel}
        </qui-button>
        <qui-button href={detailHref} variant="outlined">
          {t("shared.cancel")}
        </qui-button>
      </div>
    </form>
  );
}

export function EventForm({ mode }: { mode: "create" | "edit" | "clone" }): JSX.Element | null {
  const t = useT();
  const [eventId, setEventId] = useState<string | null>(null);
  const [queryReady, setQueryReady] = useState(false);

  useEffect(() => {
    setEventId(new URLSearchParams(globalThis.location.search).get("event"));
    setQueryReady(true);
  }, []);

  const needsEvent = mode !== "create";
  const { data, error, loading } = useQuery(
    eventId === null || !needsEvent ? null : adminQueries.event(eventId),
  );
  const event = data?.event ?? null;

  if (!needsEvent) {
    return <EventFormBody mode={mode} event={null} />;
  }

  if (!queryReady || loading) {
    return null;
  }

  if (error !== null || event === null) {
    return (
      <p class={styles.notice} data-tone="error" role="alert">
        {t("engineAdmin.loadFailed")}
      </p>
    );
  }

  return <EventFormBody mode={mode} event={event} />;
}

export default EventForm;
