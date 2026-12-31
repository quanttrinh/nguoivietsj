import type { JSX } from "preact";

import { EVENT_STATUS } from "~/features/events/domain/constants";
import { DEFAULT_CURRENCY } from "~/features/events/domain/defaults";
import { eventStatusLabel } from "~/features/events/domain/event-status-label";
import {
  DEFAULT_PAYMENT_HOLD_DAYS,
  MAX_CURRENCY_CODE_LENGTH,
  MAX_EVENT_ALIASES_TEXT_LENGTH,
  MAX_EVENT_CASH_ADDRESS_LENGTH,
  MAX_EVENT_LOCATION_ADDRESS_LENGTH,
  MAX_EVENT_SLUG_LENGTH,
  MAX_EVENT_SUMMARY_LENGTH,
  MAX_PAYMENT_HOLD_DAYS,
} from "~/features/events/domain/limits";
import type { EventDetail } from "~/features/events/domain/types";
import { EMAIL_PATTERN } from "~/features/events/ui/contact-patterns";
import { defaultLocale, locales } from "~/platform/i18n";
import { useStaffT } from "~/platform/i18n/preact";
import { Panel } from "~/platform/ui/Panel";
import { layout, text } from "~/platform/ui/recipes";

import { Field } from "./Field";

export type EventFormMode = "create" | "edit" | "clone";

interface Props {
  /** The event being edited or copied. */
  source: EventDetail | null;
}

const EVENT_STATUSES = Object.values(EVENT_STATUS);

export function IdentityPanel({
  source,
  mode,
  intro,
}: Props & { mode: EventFormMode; intro: string }): JSX.Element {
  const t = useStaffT();
  const kept = mode === "clone" ? null : source;

  return (
    <Panel title={t("engineAdmin.eventIdentity")} description={intro}>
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
              maxLength={MAX_EVENT_SLUG_LENGTH}
              defaultValue={source === null ? "" : `${source.slug}-copy`}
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
        <Field label={t("engineAdmin.defaultLocale")} help={t("engineAdmin.defaultLocaleHelp")}>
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
        <div class={layout.full}>
          <qui-checkbox name="registrationOpen" defaultChecked={kept?.registrationOpen ?? false}>
            {t("engineAdmin.registrationOpen")}
          </qui-checkbox>
        </div>
      </div>
    </Panel>
  );
}

export function ContentPanel({ source }: Props): JSX.Element {
  const t = useStaffT();
  const mainLocale = source?.defaultLocale ?? defaultLocale;
  const help = (language: string): string | undefined =>
    language === mainLocale ? undefined : t("engineAdmin.optionalTranslation");

  return (
    <Panel title={t("engineAdmin.localizedContent")}>
      <div class={layout.halves}>
        {locales.map((language) => (
          <Field
            key={`title-${language}`}
            label={`${t("engineAdmin.eventTitle")} · ${language.toUpperCase()}`}
            help={help(language)}
          >
            <qui-input name={`title-${language}`} defaultValue={source?.title[language] ?? ""} />
          </Field>
        ))}
        {locales.map((language) => (
          <Field
            key={`summary-${language}`}
            label={`${t("engineAdmin.summary")} · ${language.toUpperCase()}`}
            help={help(language)}
          >
            <qui-textarea
              name={`summary-${language}`}
              defaultValue={source?.summary[language] ?? ""}
              rows={3}
              maxLength={MAX_EVENT_SUMMARY_LENGTH}
            />
          </Field>
        ))}
      </div>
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
            maxLength={MAX_EVENT_LOCATION_ADDRESS_LENGTH}
            defaultValue={location?.address ?? ""}
          />
        </Field>
        <UrlField
          name="locationMapEmbedUrl"
          label={t("engineAdmin.locationMapEmbedUrl")}
          value={location?.mapEmbedUrl}
          full
        />
      </div>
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
            maxLength={MAX_CURRENCY_CODE_LENGTH}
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
          <qui-checkbox name="etransferEnabled" defaultChecked={etransfer?.enabled ?? false}>
            {t("shared.eTransfer")}
          </qui-checkbox>
        </div>
        <Field label={t("engineAdmin.etransferEmail")}>
          <qui-input
            name="etransferEmail"
            inputType="text"
            inputModeHint="email"
            inputPattern={EMAIL_PATTERN}
            autocomplete="email"
            defaultValue={etransfer?.email ?? ""}
          />
        </Field>
        <div class={layout.full}>
          <qui-checkbox name="cashEnabled" defaultChecked={cash?.enabled ?? false}>
            {t("shared.cash")}
          </qui-checkbox>
        </div>
        <Field label={t("engineAdmin.cashAddress")} full>
          <qui-textarea
            name="cashAddress"
            rows={3}
            maxLength={MAX_EVENT_CASH_ADDRESS_LENGTH}
            defaultValue={cash?.address ?? ""}
          />
        </Field>
        <UrlField name="cashMapUrl" label={t("engineAdmin.cashMapUrl")} value={cash?.mapUrl} />
        <UrlField
          name="cashMapEmbedUrl"
          label={t("engineAdmin.cashMapEmbedUrl")}
          value={cash?.mapEmbedUrl}
        />
      </div>
    </Panel>
  );
}
