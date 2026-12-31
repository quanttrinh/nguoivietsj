import type { JSX } from "preact";

import type { TicketTypeInput, TicketTypeRecord } from "~/features/events/domain/types";
import { locales, defaultLocale } from "~/platform/i18n";
import { useStaffT } from "~/platform/i18n/preact";
import { layout, panel, text } from "~/platform/ui/recipes";
import "~/platform/ui/define-form-controls";

type NumberField =
  | "priceMinor"
  | "minPerRegistration"
  | "maxPerRegistration"
  | "defaultQuantity"
  | "capacity"
  | "sortOrder";

export interface TicketTypeDraft extends Record<NumberField, string> {
  key: string;
  label: Record<string, string>;
  description: Record<string, string>;
  active: boolean;
}

export function emptyTicketDraft(): TicketTypeDraft {
  return {
    key: "",
    label: {},
    description: {},
    priceMinor: "0",
    minPerRegistration: "0",
    maxPerRegistration: "",
    defaultQuantity: "0",
    capacity: "",
    sortOrder: "0",
    active: true,
  };
}

export function ticketDraft(record: TicketTypeRecord): TicketTypeDraft {
  return {
    key: record.key,
    label: { ...record.label },
    description: { ...record.description },
    priceMinor: String(record.priceMinor),
    minPerRegistration: String(record.minPerRegistration),
    maxPerRegistration: String(record.maxPerRegistration ?? ""),
    defaultQuantity: String(record.defaultQuantity),
    capacity: String(record.capacity ?? ""),
    sortOrder: String(record.sortOrder),
    active: record.active,
  };
}

/** Null when empty, and undefined when it isn't a whole number from zero. */
function integer(value: string) {
  const digits = value.trim();

  return digits === "" ? null : /^\d+$/u.test(digits) ? Number(digits) : undefined;
}

function localized(value: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(value).filter((entry) => entry[1].trim().length > 0));
}

export function ticketInput(draft: TicketTypeDraft, includeKey: boolean): TicketTypeInput | null {
  const key = draft.key.trim();
  const priceMinor = integer(draft.priceMinor);
  const minPerRegistration = integer(draft.minPerRegistration);
  const maxPerRegistration = integer(draft.maxPerRegistration);
  const defaultQuantity = integer(draft.defaultQuantity);
  const capacity = integer(draft.capacity);
  const sortOrder = integer(draft.sortOrder);
  const label = localized(draft.label);
  const description = localized(draft.description);

  if (
    (includeKey && key === "") ||
    Object.keys(label).length === 0 ||
    priceMinor == null ||
    minPerRegistration == null ||
    maxPerRegistration === undefined ||
    defaultQuantity == null ||
    capacity === undefined ||
    sortOrder == null
  ) {
    return null;
  }

  return {
    key,
    label,
    description: Object.keys(description).length > 0 ? description : null,
    priceMinor,
    minPerRegistration,
    maxPerRegistration,
    defaultQuantity,
    capacity,
    active: draft.active,
    sortOrder,
  };
}

export function TicketTypeFields({
  draft,
  removable,
  keyReadOnly,
  onChange,
  onRemove,
}: {
  draft: TicketTypeDraft;
  removable?: boolean;
  keyReadOnly?: boolean;
  onChange: (next: TicketTypeDraft) => void;
  onRemove?: () => void;
}): JSX.Element {
  const t = useStaffT();
  const update = (patch: Partial<TicketTypeDraft>): void => {
    onChange({ ...draft, ...patch });
  };

  const number = (
    field: NumberField,
    label: string,
    options: { help?: string; optional?: boolean } = {},
  ) => (
    <qui-field required={options.optional !== true}>
      <qui-field-label>{label}</qui-field-label>
      <qui-number-input
        value={draft[field]}
        integer
        step={1}
        min={0}
        onvaluechange={(event) => {
          update({ [field]: event.detail.value });
        }}
      />
      {options.help === undefined ? null : (
        <qui-field-helper-text>{options.help}</qui-field-helper-text>
      )}
    </qui-field>
  );
  const translated = (field: "label" | "description", label: string) =>
    locales.map((language) => (
      <qui-field key={language} required={field === "label" && language === defaultLocale}>
        <qui-field-label>
          {label} · {language}
        </qui-field-label>
        <qui-input
          value={draft[field][language] ?? ""}
          onvaluechange={(event) => {
            update({ [field]: { ...draft[field], [language]: event.detail.value } });
          }}
        />
      </qui-field>
    ));
  const noLimit = { help: t("engineAdmin.noLimit"), optional: true };

  return (
    <div class={panel({ size: "sm" })} data-ticket>
      <div class={layout.between}>
        <h3 class={text.subtitle}>{t("engineAdmin.ticketTypes")}</h3>
        {removable === true ? (
          <qui-button variant="text" size="sm" onClick={onRemove}>
            {t("shared.remove")}
          </qui-button>
        ) : null}
      </div>

      <div class={layout.halves}>
        <qui-field readOnly={keyReadOnly === true} required>
          <qui-field-label>{t("engineAdmin.ticketKey")}</qui-field-label>
          <qui-input
            value={draft.key}
            inputPattern="[a-z][a-z0-9_]{0,63}"

            onvaluechange={(event) => {
              update({ key: event.detail.value });
            }}
          />
          <qui-field-helper-text>a-z, 0-9, _</qui-field-helper-text>
        </qui-field>

        {number("priceMinor", t("engineAdmin.priceMinor"), {
          help: t("engineAdmin.priceMinorHelp"),
        })}
        {translated("label", t("engineAdmin.ticketLabel"))}
        {translated("description", t("engineAdmin.ticketDescription"))}
      </div>

      <div class={layout.halves}>
        {number("minPerRegistration", t("engineAdmin.minPerRegistration"))}
        {number("maxPerRegistration", t("engineAdmin.maxPerRegistration"), noLimit)}
        {number("defaultQuantity", t("engineAdmin.defaultQuantity"))}
        {number("capacity", t("engineAdmin.capacity"), noLimit)}
        {number("sortOrder", t("engineAdmin.sortOrder"))}

        <qui-checkbox
          checked={draft.active}
          oncheckedchange={(event) => {
            update({ active: event.detail.checked });
          }}
        >
          {t("shared.active")}
        </qui-checkbox>
      </div>
    </div>
  );
}
