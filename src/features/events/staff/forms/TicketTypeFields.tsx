import type { JSX } from "preact";
import { useState } from "preact/hooks";

import type { TicketTypeInput, TicketTypeRecord } from "~/features/events/domain/types";
import { locales, defaultLocale } from "~/platform/i18n";
import { useStaffT } from "~/platform/i18n/preact";
import { layout, panel, text } from "~/platform/ui/recipes";
import "~/platform/ui/define-form-controls";

import { toTicketKey } from "./slug";

type IntegerField =
  | "minPerRegistration"
  | "maxPerRegistration"
  | "defaultQuantity"
  | "capacity"
  | "sortOrder";

export interface TicketTypeDraft extends Record<IntegerField, string> {
  key: string;
  label: Record<string, string>;
  description: Record<string, string>;
  price: string;
  active: boolean;
}

function formatPriceMajor(priceMinor: number): string {
  return priceMinor % 100 === 0 ? String(priceMinor / 100) : (priceMinor / 100).toFixed(2);
}

function parsePriceMinor(value: string): number | null {
  const trimmed = value.trim();

  if (trimmed === "" || !/^\d+(?:\.\d{1,2})?$/u.test(trimmed)) {
    return null;
  }

  return Math.round(Number(trimmed) * 100);
}

export function emptyTicketDraft(): TicketTypeDraft {
  return {
    key: "",
    label: {},
    description: {},
    price: "0",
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
    price: formatPriceMajor(record.priceMinor),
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

  if (digits === "") {
    return null;
  }

  const parsed = Number(digits);

  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function localized(value: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(value).filter((entry) => entry[1].trim().length > 0));
}

export function ticketInput(draft: TicketTypeDraft, includeKey: boolean): TicketTypeInput | null {
  const key = draft.key.trim();
  const priceMinor = parsePriceMinor(draft.price);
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
  const [languageTab, setLanguageTab] = useState<string>(defaultLocale);
  const [keyTouched, setKeyTouched] = useState(() => keyReadOnly === true || draft.key !== "");

  function update(patch: Partial<TicketTypeDraft>): void {
    onChange({ ...draft, ...patch });
  }

  function number(
    field: IntegerField,
    label: string,
    options: { help?: string; optional?: boolean } = {},
  ) {
    return (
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
  }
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

      <qui-tabs
        value={languageTab}
        ontabchange={(event) => {
          setLanguageTab(event.detail.value ?? languageTab);
        }}
      >
        <qui-tab-list>
          {locales.map((language) => (
            <qui-tab-trigger key={language} value={language}>
              {language.toUpperCase()}
            </qui-tab-trigger>
          ))}
        </qui-tab-list>
        {locales.map((language) => (
          <qui-tab-panel key={language} value={language}>
            <div class={layout.halves}>
              <qui-field required={language === defaultLocale}>
                <qui-field-label>{t("engineAdmin.ticketLabel")}</qui-field-label>
                <qui-input
                  value={draft.label[language] ?? ""}
                  onvaluechange={(event) => {
                    const nextLabel = event.detail.value;
                    const nextLabels = { ...draft.label, [language]: nextLabel };
                    const keyPatch =
                      !keyTouched && language === defaultLocale
                        ? { key: toTicketKey(nextLabel) }
                        : {};
                    update({ label: nextLabels, ...keyPatch });
                  }}
                />
              </qui-field>
              <qui-field>
                <qui-field-label>{t("engineAdmin.ticketDescription")}</qui-field-label>
                <qui-input
                  value={draft.description[language] ?? ""}
                  onvaluechange={(event) => {
                    update({
                      description: { ...draft.description, [language]: event.detail.value },
                    });
                  }}
                />
              </qui-field>
            </div>
          </qui-tab-panel>
        ))}
      </qui-tabs>

      <div class={layout.halves}>
        <qui-field required>
          <qui-field-label>{t("shared.price")}</qui-field-label>
          <qui-number-input
            value={draft.price}
            step={0.01}
            min={0}
            onvaluechange={(event) => {
              update({ price: event.detail.value });
            }}
          />
          <qui-field-helper-text>{t("engineAdmin.priceHelp")}</qui-field-helper-text>
        </qui-field>

        {number("capacity", t("engineAdmin.capacity"), noLimit)}

        <div class={layout.full}>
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

      <qui-accordion collapsible>
        <qui-accordion-item value="advanced">
          <qui-accordion-trigger>{t("engineAdmin.advancedOptions")}</qui-accordion-trigger>
          <qui-accordion-content>
            <div class={layout.halves}>
              <qui-field readOnly={keyReadOnly === true} required>
                <qui-field-label>{t("engineAdmin.ticketKey")}</qui-field-label>
                <qui-input
                  value={draft.key}
                  inputPattern="[a-z][a-z0-9_]{0,63}"
                  onvaluechange={(event) => {
                    setKeyTouched(true);
                    update({ key: event.detail.value });
                  }}
                />
                <qui-field-helper-text>a-z, 0-9, _</qui-field-helper-text>
              </qui-field>
              {number("minPerRegistration", t("engineAdmin.minPerRegistration"))}
              {number("maxPerRegistration", t("engineAdmin.maxPerRegistration"), noLimit)}
              {number("defaultQuantity", t("engineAdmin.defaultQuantity"))}
              {number("sortOrder", t("engineAdmin.sortOrder"))}
            </div>
          </qui-accordion-content>
        </qui-accordion-item>
      </qui-accordion>
    </div>
  );
}
