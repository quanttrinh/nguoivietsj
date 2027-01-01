import type { JSX } from "preact";
import { useLocation } from "preact-iso";
import { useMemo, useState } from "preact/hooks";
import { css } from "styled-system/css";

import { FORM_VERSION_STATUS } from "~/features/events/domain/constants";
import { checkForm, type FormProblem, parseForm } from "~/features/events/domain/forms/check-form";
import type { Form } from "~/features/events/domain/forms/form";
import { publicForm } from "~/features/events/domain/forms/public-form";
import { EXAMPLE_FORM, STARTER_FORM } from "~/features/events/domain/forms/starter";
import { LIMITS } from "~/features/events/domain/limits";
import { RegistrationForm } from "~/features/events/public/registration/form/RegistrationForm";
import { staffQueries, refreshEvent } from "~/features/events/staff/shared/queries";
import { eventUrl } from "~/features/events/staff/shared/routes";
import { apiClient, readApiJson } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useAction } from "~/platform/client/use-action";
import { locales } from "~/platform/i18n";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { badge, layout, panel, text } from "~/platform/ui/recipes";
import "~/platform/ui/define-form-controls";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";
import { FormBuilder } from "./builder/FormBuilder";

const formVersionsApi = apiClient.api.admin.events[":eventId"]["form-versions"];
const createFormVersion = formVersionsApi.$post;
const updateFormDraft = formVersionsApi[":version"].$put;

const styles = {
  issues: css({ ps: "5", listStyleType: "disc" }),
  toolbar: css({ display: "grid", gap: "3" }),
  languageSelect: css({ minW: "24" }),
  example: css({
    textStyle: "code",
    overflowX: "auto",
    rounded: "lg",
    borderWidth: "thin",
    borderStyle: "solid",
    borderColor: "outlineVariant",
    bgColor: "surfaceContainerHigh",
    p: "4",
  }),
};

type Status = "draft" | "published";

function toJson(value: unknown) {
  return JSON.stringify(value, null, 2);
}

/** Null when the text isn't JSON at all. */
function readJson(source: string): ReturnType<typeof parseForm> | null {
  try {
    return parseForm(JSON.parse(source));
  } catch {
    return null;
  }
}

type FormVersions = NonNullable<
  ReturnType<ReturnType<typeof staffQueries.formVersions>["get"]>["data"]
>;

function FormEditorBody({
  eventId,
  data: { event, formVersions },
  source,
}: {
  eventId: string;
  data: FormVersions;
  /** The version to start from. Null for the first form of an event. */
  source: FormVersions["formVersions"][number] | null;
}): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const { route } = useLocation();
  const [tab, setTab] = useState("builder");
  const [language, setLanguage] = useState<string>(locale);
  // The builder and the JSON tab edit the same text, so they can't disagree.
  const [json, setJson] = useState(() => toJson(source?.schema ?? STARTER_FORM));
  const read = useMemo(() => readJson(json), [json]);
  const { notice, pending, run, setNotice } = useAction();
  const [target, setTarget] = useState<Status>("draft");
  const [refused, setRefused] = useState<FormProblem[]>([]);
  const editsDraft = source?.status === FORM_VERSION_STATUS.draft;
  const nextVersion = editsDraft
    ? source.version
    : Math.max(0, ...formVersions.map(({ version }) => version)) + 1;
  const tickets = event.ticketTypes.filter(({ active }) => active);
  const form = read !== null && "form" in read ? read.form : null;
  const problems =
    form === null
      ? read !== null && "problems" in read
        ? read.problems
        : []
      : checkForm(
          form,
          tickets.map(({ key }) => key),
        );
  const preview =
    form === null ? null : publicForm(event, { version: nextVersion, schema: form }, language);

  function save(schema: Form, status: Status) {
    return run(
      async () => {
        const { data } = await readApiJson(
          editsDraft
            ? await updateFormDraft({
                param: { eventId, version: String(nextVersion) },
                json: { schema, status },
              })
            : await createFormVersion({
                param: { eventId },
                json: { version: nextVersion, schema, status },
              }),
        );
        const params = new URLSearchParams({ version: String(data.formVersion.version) });

        refreshEvent(eventId);
        route(eventUrl(locale, eventId, "preview", params));
      },
      { failed: t("engineAdmin.saveFailed") },
    );
  }

  function submit(status: Status) {
    setRefused([]);

    if (read === null) {
      setNotice({ message: t("engineAdmin.formatFailed"), tone: "error" });
    } else if (form === null || (status === "published" && problems.length > 0)) {
      // A draft can be incomplete, but it has to be a form.
      setNotice({ message: t("engineAdmin.formValidationFailed"), tone: "error" });
      setRefused(problems);
    } else {
      setTarget(status);
      void save(form, status);
    }
  }

  const unreadable =
    form === null ? <Notice tone="error">{t("engineAdmin.jsonUnreadable")}</Notice> : null;

  return (
    <div id="engine-form-editor" class={layout.stack}>
      {notice === null ? null : (
        <Notice tone={notice.tone} focusOn={notice}>
          <strong>{notice.message}</strong>
          {refused.length === 0 ? null : (
            <ul class={styles.issues}>
              {refused.map((problem) => (
                <li key={`${problem.path}-${problem.message}`}>
                  {problem.path}: {problem.message}
                </li>
              ))}
            </ul>
          )}
        </Notice>
      )}

      <div class={panel({ size: "sm" })}>
        <div class={styles.toolbar}>
          <div class={layout.between}>
            <div class={layout.row}>
              <span class={badge()}>
                {`${editsDraft ? t("engineAdmin.editingDraft") : t("engineAdmin.newVersion")} v${nextVersion}`}
              </span>
              {source === null ? null : (
                <span class={badge()}>
                  {`${t("engineAdmin.sourceVersion")}: v${source.version}`}
                </span>
              )}
              <span class={badge({ tone: tickets.length === 0 ? "warning" : "success" })}>
                {`${t("shared.active")}: ${tickets.length}`}
              </span>
            </div>
            <div class={layout.row}>
              <div class={styles.languageSelect}>
                <qui-select
                  aria-label={t("engineAdmin.language")}
                  value={[language]}
                  items={locales.map((value) => ({
                    value,
                    label: value.toUpperCase(),
                    disabled: false,
                  }))}
                  onvaluechange={(change) => {
                    setLanguage(change.detail.value[0] ?? language);
                  }}
                />
              </div>
              <qui-button
                type="button"
                variant="outlined"
                size="sm"
                disabled={pending}
                onClick={() => {
                  submit(FORM_VERSION_STATUS.draft);
                }}
              >
                {pending && target === "draft" ? t("shared.saving") : t("engineAdmin.saveDraft")}
              </qui-button>
              <qui-button
                type="button"
                variant="filled"
                size="sm"
                disabled={pending}
                onClick={() => {
                  submit(FORM_VERSION_STATUS.published);
                }}
              >
                {pending && target === "published"
                  ? t("shared.saving")
                  : t("engineAdmin.publishForm")}
              </qui-button>
            </div>
          </div>
          {tickets.length === 0 ? (
            <Notice tone="error">{t("engineAdmin.noTicketTypesForForm")}</Notice>
          ) : null}
        </div>
      </div>

      <qui-tabs
        value={tab}
        ontabchange={(change) => {
          setTab(change.detail.value ?? tab);
        }}
      >
        <qui-tab-list>
          <qui-tab-trigger value="builder">{t("engineAdmin.builder")}</qui-tab-trigger>
          <qui-tab-trigger value="preview">{t("engineAdmin.previewForm")}</qui-tab-trigger>
          <qui-tab-trigger value="json">JSON</qui-tab-trigger>
        </qui-tab-list>
        <qui-tab-panel value="builder">
          {tab === "builder" && form !== null ? (
            <FormBuilder
              form={form}
              tickets={tickets}
              problems={problems}
              language={language}
              onChange={(next) => {
                setJson(toJson(next));
              }}
            />
          ) : (
            unreadable
          )}
        </qui-tab-panel>
        <qui-tab-panel value="json">
          <Panel>
            <qui-accordion collapsible>
              <qui-accordion-item value="json-instructions">
                <qui-accordion-trigger>
                  {t("engineAdmin.formSchemaInstructionsTitle")}
                </qui-accordion-trigger>
                <qui-accordion-content>
                  <div class={layout.stack}>
                    <p class={text.muted}>{t("engineAdmin.formSchemaInstructionsIntro")}</p>
                    <p class={text.muted}>{t("engineAdmin.formSchemaInstructionsKeys")}</p>
                    <p class={text.muted}>{t("engineAdmin.formSchemaInstructionsRefs")}</p>
                    <p class={text.muted}>{t("engineAdmin.formSchemaInstructionsConditions")}</p>
                    <div>
                      <p class={text.strong}>{t("engineAdmin.formSchemaInstructionsExample")}</p>
                      <pre class={styles.example}>
                        <code>{toJson(EXAMPLE_FORM)}</code>
                      </pre>
                    </div>
                  </div>
                </qui-accordion-content>
              </qui-accordion-item>
            </qui-accordion>

            <qui-field required>
              <qui-field-label>{t("engineAdmin.formSchema")}</qui-field-label>
              <qui-textarea
                id="engine-form-schema"
                value={json}
                rows={20}
                resize="vertical"
                maxLength={LIMITS.form.schemaBytes}

                onvaluechange={(change) => {
                  setJson(change.detail.value);
                }}
              />
              <qui-field-helper-text>{t("engineAdmin.formSchemaHelp")}</qui-field-helper-text>
            </qui-field>
            <div class={layout.row}>
              <qui-button
                variant="outlined"
                disabled={form === null}
                onClick={() => {
                  if (form !== null) {
                    setJson(toJson(form));
                  }
                }}
              >
                {t("engineAdmin.formatJson")}
              </qui-button>
            </div>
          </Panel>
        </qui-tab-panel>
        <qui-tab-panel value="preview">
          {tab === "preview" && preview !== null ? (
            <Panel>
              <RegistrationForm key={language} form={preview} preview staff={false} />
            </Panel>
          ) : (
            unreadable
          )}
        </qui-tab-panel>
      </qui-tabs>
    </div>
  );
}

interface Props {
  eventId: string;
  query: Record<string, string>;
}

export default function FormEditor({ eventId, query }: Props): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const versions = useQuery(staffQueries.formVersions(eventId));

  return (
    <Screen
      eventId={eventId}
      title={t("engineAdmin.formEditor")}
      intro={t("engineAdmin.formEditorIntro")}
      back={{ href: eventUrl(locale, eventId), label: t("shared.backToEvent") }}
    >
      <Loaded query={versions} fresh>
        {(data) => {
          const source =
            query.version === undefined
              ? (data.formVersions[0] ?? null)
              : data.formVersions.find(({ version }) => String(version) === query.version);

          return source === undefined ? (
            <Notice tone="error">{t("engineAdmin.loadFailed")}</Notice>
          ) : (
            <FormEditorBody eventId={eventId} data={data} source={source} />
          );
        }}
      </Loaded>
    </Screen>
  );
}
