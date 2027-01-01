import type { JSX } from "preact";
import { useState } from "preact/hooks";

import { EVENT_STATUS, EXTERNAL_REGISTRATION_MODE } from "~/features/events/domain/constants";
import { DEFAULT_CURRENCY } from "~/features/events/domain/defaults";
import { eventStatusLabel } from "~/features/events/domain/event-status-label";
import {
  DEFAULT_PAYMENT_HOLD_DAYS,
  LIMITS,
  MAX_EVENT_ALIASES_TEXT_LENGTH,
  MAX_PAYMENT_HOLD_DAYS,
} from "~/features/events/domain/limits";
import type { EventDetail, ExternalRegistrationMode } from "~/features/events/domain/types";
import { EMAIL_PATTERN } from "~/features/events/ui/contact-patterns";
import { defaultLocale, locales } from "~/platform/i18n";
import { useStaffT } from "~/platform/i18n/preact";
import { Panel } from "~/platform/ui/Panel";
import { layout, text } from "~/platform/ui/recipes";

import { Field } from "./Field";

export type EventFormMode = "create" | "edit" | "clone";
export type RegistrationModeChoice = "builtin" | ExternalRegistrationMode;

interface Props {
  /** The event being edited or copied. */
  source: EventDetail | null;
}

const EVENT_STATUSES = Object.values(EVENT_STATUS);

export function IdentityPanel({
  source,
  mode,
  slug,
  onSlugChange,
}: Props & {
  mode: EventFormMode;
  slug: string;
  onSlugChange: (slug: string) => void;
}): JSX.Element {
  const t = useStaffT();
  const kept = mode === "clone" ? null : source;

  return (
    <Panel title={t("engineAdmin.eventIdentity")}>
      <div class={layout.halves}>
        {mode === "edit" ? (
          <p class={[text.muted, layout.full].join(" ")}>
            {t("engineAdmin.slug")}: <strong>{source?.slug}</strong>
          </p>
        ) : (
          <Field required label={t("engineAdmin.slug")} help="lowercase-with-hyphens">
            <qui-input
              name="slug"
              inputPattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              maxLength={LIMITS.event.slug}
              value={slug}
              onvaluechange={(event) => {
                onSlugChange(event.detail.value);
              }}
            />
          </Field>
        )}
        <Field label={t("engineAdmin.status")}>
          <qui-select
            name="status"
            defaultValue={[kept?.status ?? EVENT_STATUS.draft]}
            items={EVENT_STATUSES.map((status) => ({
              value: status,
              label: eventStatusLabel(status, t),
              disabled: false,
            }))}
          />
        </Field>
        <div class={layout.full}>
          <qui-checkbox name="registrationOpen" defaultChecked={kept?.registrationOpen ?? false}>
            {t("engineAdmin.registrationOpen")}
          </qui-checkbox>
        </div>
      </div>

      <qui-accordion collapsible>
        <qui-accordion-item value="advanced">
          <qui-accordion-trigger>{t("engineAdmin.advancedOptions")}</qui-accordion-trigger>
          <qui-accordion-content>
            <div class={layout.halves}>
              <Field
                label={t("engineAdmin.defaultLocale")}
                help={t("engineAdmin.defaultLocaleHelp")}
              >
                <qui-select
                  name="defaultLocale"
                  defaultValue={[source?.defaultLocale ?? defaultLocale]}
                  items={locales.map((language) => ({
                    value: language,
                    label: language.toUpperCase(),
                    disabled: false,
                  }))}
                />
              </Field>
              <Field label={t("engineAdmin.aliases")} help={t("engineAdmin.aliasesHelp")}>
                <qui-textarea
                  name="aliases"
                  rows={3}
                  maxLength={MAX_EVENT_ALIASES_TEXT_LENGTH}
                  defaultValue={(kept?.aliases ?? []).join("\n")}
                />
              </Field>
            </div>
          </qui-accordion-content>
        </qui-accordion-item>
      </qui-accordion>
    </Panel>
  );
}

function isRegistrationMode(value: string): value is RegistrationModeChoice {
  return (
    value === "builtin" ||
    value === EXTERNAL_REGISTRATION_MODE.redirect ||
    value === EXTERNAL_REGISTRATION_MODE.embed
  );
}

export function RegistrationModePanel({
  mode,
  url,
  onModeChange,
  onUrlChange,
}: {
  mode: RegistrationModeChoice;
  url: string;
  onModeChange: (mode: RegistrationModeChoice) => void;
  onUrlChange: (url: string) => void;
}): JSX.Element {
  const t = useStaffT();
  const urlHelp =
    mode === EXTERNAL_REGISTRATION_MODE.embed
      ? t("engineAdmin.externalRegistrationEmbedHelp")
      : t("engineAdmin.externalRegistrationRedirectHelp");

  return (
    <Panel title={t("engineAdmin.registrationHandling")}>
      <div class={layout.halves}>
        <Field label={t("engineAdmin.registrationMode")}>
          <qui-select
            name="registrationMode"
            value={[mode]}
            items={[
              {
                value: "builtin",
                label: t("engineAdmin.registrationModeBuiltin"),
                disabled: false,
              },
              {
                value: EXTERNAL_REGISTRATION_MODE.redirect,
                label: t("engineAdmin.registrationModeRedirect"),
                disabled: false,
              },
              {
                value: EXTERNAL_REGISTRATION_MODE.embed,
                label: t("engineAdmin.registrationModeEmbed"),
                disabled: false,
              },
            ]}
            onvaluechange={(event) => {
              const selected = event.detail.value[0];

              if (selected !== undefined && isRegistrationMode(selected)) {
                onModeChange(selected);
              }
            }}
          />
        </Field>
        {mode === "builtin" ? null : (
          <Field required label={t("engineAdmin.externalRegistrationUrl")} help={urlHelp} full>
            <qui-input
              name="externalRegistrationUrl"
              inputModeHint="url"
              placeholder="https://..."
              maxLength={LIMITS.event.url}
              value={url}
              onvaluechange={(event) => {
                onUrlChange(event.detail.value);
              }}
            />
          </Field>
        )}
      </div>
    </Panel>
  );
}

export function ContentPanel({
  source,
  intro,
  onDefaultTitleChange,
}: Props & { intro: string; onDefaultTitleChange?: (title: string) => void }): JSX.Element {
  const t = useStaffT();
  const mainLocale = source?.defaultLocale ?? defaultLocale;
  const [tab, setTab] = useState<string>(mainLocale);
  function help(language: string): string | undefined {
    return language === mainLocale ? undefined : t("engineAdmin.optionalTranslation");
  }

  return (
    <Panel title={t("engineAdmin.localizedContent")} description={intro}>
      <qui-tabs
        value={tab}
        ontabchange={(event) => {
          setTab(event.detail.value ?? tab);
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
            <div class={layout.stack}>
              <Field
                required={language === mainLocale}
                label={t("engineAdmin.eventTitle")}
                help={help(language)}
              >
                <qui-input
                  name={`title-${language}`}
                  defaultValue={source?.title[language] ?? ""}
                  onvaluechange={(event) => {
                    if (language === mainLocale && onDefaultTitleChange !== undefined) {
                      onDefaultTitleChange(event.detail.value);
                    }
                  }}
                />
              </Field>
              <Field label={t("engineAdmin.summary")} help={help(language)}>
                <qui-textarea
                  name={`summary-${language}`}
                  defaultValue={source?.summary[language] ?? ""}
                  rows={3}
                  maxLength={LIMITS.event.summary}
                />
              </Field>
            </div>
          </qui-tab-panel>
        ))}
      </qui-tabs>
    </Panel>
  );
}

function UrlField({
  name,
  label,
  value,
  full,
}: {
  name: string;
  label: string;
  value: string | null | undefined;
  full?: boolean;
}): JSX.Element {
  const t = useStaffT();

  return (
    <Field label={label} help={t("engineAdmin.optionalUrl")} full={full}>
      <qui-input name={name} inputModeHint="url" defaultValue={value ?? ""} />
    </Field>
  );
}

export function LocationPanel({ source }: Props): JSX.Element {
  const t = useStaffT();
  const location = source?.location;

  return (
    <Panel title={t("shared.location")}>
      <div class={layout.halves}>
        <Field label={t("engineAdmin.locationName")}>
          <qui-input name="locationName" defaultValue={location?.name ?? ""} />
        </Field>
        <UrlField
          name="locationMapUrl"
          label={t("engineAdmin.locationMapUrl")}
          value={location?.mapUrl}
        />
        <Field label={t("engineAdmin.locationAddress")} full>
          <qui-textarea
            name="locationAddress"
            rows={3}
            maxLength={LIMITS.event.locationAddress}
            defaultValue={location?.address ?? ""}
          />
        </Field>
      </div>
      <qui-accordion collapsible>
        <qui-accordion-item value="advanced">
          <qui-accordion-trigger>{t("engineAdmin.advancedOptions")}</qui-accordion-trigger>
          <qui-accordion-content>
            <UrlField
              name="locationMapEmbedUrl"
              label={t("engineAdmin.locationMapEmbedUrl")}
              value={location?.mapEmbedUrl}
              full
            />
          </qui-accordion-content>
        </qui-accordion-item>
      </qui-accordion>
    </Panel>
  );
}

export function LimitsPanel({ source }: Props): JSX.Element {
  const t = useStaffT();
  const limits = source?.limits;

  return (
    <Panel title={t("engineAdmin.eventLimits")}>
      <div class={layout.halves}>
        <Field required label={t("engineAdmin.currency")}>
          <qui-input
            name="currency"
            maxLength={LIMITS.text.currency}
            inputPattern="[A-Z]{3}"
            defaultValue={limits?.currency ?? DEFAULT_CURRENCY}
          />
        </Field>
        <Field label={t("engineAdmin.maxTicketsPerRegistration")} help={t("engineAdmin.noLimit")}>
          <qui-number-input
            name="maxTicketsPerRegistration"
            integer
            min={0}
            step={1}
            defaultValue={String(limits?.maxTicketsPerRegistration ?? "")}
          />
        </Field>
        <Field label={t("engineAdmin.maxTotalTickets")} help={t("engineAdmin.noLimit")}>
          <qui-number-input
            name="maxTotalTickets"
            integer
            min={0}
            step={1}
            defaultValue={String(limits?.maxTotalTickets ?? "")}
          />
        </Field>
      </div>
    </Panel>
  );
}

export function PaymentPanel({ source }: Props): JSX.Element {
  const t = useStaffT();
  const etransfer = source?.payments.etransfer;
  const cash = source?.payments.cash;
  const holdDays = source === null ? DEFAULT_PAYMENT_HOLD_DAYS : source.paymentHoldDays;
  const [etransferOn, setEtransferOn] = useState(etransfer?.enabled ?? false);
  const [etransferEmail, setEtransferEmail] = useState(etransfer?.email ?? "");
  const [cashOn, setCashOn] = useState(cash?.enabled ?? false);
  const [cashAddress, setCashAddress] = useState(cash?.address ?? "");
  const [cashMapUrl, setCashMapUrl] = useState(cash?.mapUrl ?? "");
  const [cashMapEmbedUrl, setCashMapEmbedUrl] = useState(cash?.mapEmbedUrl ?? "");

  return (
    <Panel title={t("engineAdmin.paymentMethods")}>
      <div class={layout.halves}>
        <Field label={t("engineAdmin.paymentHoldDays")} help={t("engineAdmin.paymentHoldDaysHelp")}>
          <qui-number-input
            name="paymentHoldDays"
            integer
            min={1}
            max={MAX_PAYMENT_HOLD_DAYS}
            step={1}
            defaultValue={String(holdDays ?? "")}
          />
        </Field>
        <div class={layout.full}>
          <qui-checkbox
            name="etransferEnabled"
            checked={etransferOn}
            oncheckedchange={(event) => {
              setEtransferOn(event.detail.checked);
            }}
          >
            {t("shared.eTransfer")}
          </qui-checkbox>
        </div>
        {etransferOn ? (
          <Field label={t("engineAdmin.etransferEmail")}>
            <qui-input
              name="etransferEmail"
              inputType="text"
              inputModeHint="email"
              inputPattern={EMAIL_PATTERN}
              autocomplete="email"
              value={etransferEmail}
              onvaluechange={(event) => {
                setEtransferEmail(event.detail.value);
              }}
            />
          </Field>
        ) : null}
        <div class={layout.full}>
          <qui-checkbox
            name="cashEnabled"
            checked={cashOn}
            oncheckedchange={(event) => {
              setCashOn(event.detail.checked);
            }}
          >
            {t("shared.cash")}
          </qui-checkbox>
        </div>
        {cashOn ? (
          <>
            <Field label={t("engineAdmin.cashAddress")} full>
              <qui-textarea
                name="cashAddress"
                rows={3}
                maxLength={LIMITS.event.cashAddress}
                value={cashAddress}
                onvaluechange={(event) => {
                  setCashAddress(event.detail.value);
                }}
              />
            </Field>
            <Field label={t("engineAdmin.cashMapUrl")} help={t("engineAdmin.optionalUrl")}>
              <qui-input
                name="cashMapUrl"
                inputModeHint="url"
                value={cashMapUrl}
                onvaluechange={(event) => {
                  setCashMapUrl(event.detail.value);
                }}
              />
            </Field>
            <Field label={t("engineAdmin.cashMapEmbedUrl")} help={t("engineAdmin.optionalUrl")}>
              <qui-input
                name="cashMapEmbedUrl"
                inputModeHint="url"
                value={cashMapEmbedUrl}
                onvaluechange={(event) => {
                  setCashMapEmbedUrl(event.detail.value);
                }}
              />
            </Field>
          </>
        ) : null}
      </div>
    </Panel>
  );
}
