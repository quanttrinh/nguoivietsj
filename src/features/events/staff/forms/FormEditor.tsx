import type { JSX } from "preact";
import { useLocation } from "preact-iso";
import { useMemo, useState } from "preact/hooks";
import { css } from "styled-system/css";

import { FORM_VERSION_STATUS } from "~/features/events/domain/constants";
import { checkForm, type FormProblem, parseForm } from "~/features/events/domain/forms/check-form";
import { publicForm } from "~/features/events/domain/forms/public-form";
import { EXAMPLE_FORM, STARTER_FORM } from "~/features/events/domain/forms/starter";
import { MAX_FORM_SCHEMA_BYTES } from "~/features/events/domain/limits";
import { RegistrationForm } from "~/features/events/public/registration/form/RegistrationForm";
import { staffQueries, refreshEvent } from "~/features/events/staff/shared/queries";
import { eventUrl } from "~/features/events/staff/shared/routes";
import { apiClient, apiErrorMessage, apiResponseMessage } from "~/platform/client/api/client";
import { clientLogger } from "~/platform/client/logger";
import { useQuery } from "~/platform/client/query/use-query";
import { locales } from "~/platform/i18n";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { badge, layout, text } from "~/platform/ui/recipes";
import "~/platform/ui/define-form-controls";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";
import { FormBuilder } from "./builder/FormBuilder";
import { Field } from "./Field";

const formVersionsApi = apiClient.api.admin.events[":eventId"]["form-versions"];
const createFormVersion = formVersionsApi.$post;
const updateFormDraft = formVersionsApi[":version"].$put;

const styles = {
  issues: css({ ps: "5", listStyleType: "disc" }),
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

interface EditorNotice {
  message: string;
  tone: "success" | "error";
  problems?: FormProblem[];
}

const toJson = (value: unknown) => JSON.stringify(value, null, 2);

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
  const [notice, setNotice] = useState<EditorNotice | null>(null);
  const [saving, setSaving] = useState<"draft" | "published" | null>(null);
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
  const detailUrl = eventUrl(locale, eventId);

  const submit = (status: "draft" | "published"): void => {
    if (saving !== null) {
      return;
    }

    if (read === null) {
      setNotice({ message: t("engineAdmin.formatFailed"), tone: "error" });
      return;
    }

    // A draft can be incomplete, but it has to be a form.
    if (form === null || (status === "published" && problems.length > 0)) {
      setNotice({ message: t("engineAdmin.formValidationFailed"), tone: "error", problems });
      return;
    }

    setNotice(null);
    setSaving(status);

    void (async (): Promise<void> => {
      try {
        const param = { eventId };
        const response = editsDraft
          ? await updateFormDraft({
              param: { ...param, version: String(nextVersion) },
              json: { schema: form, status },
            })
          : await createFormVersion({
              param,
              json: { version: nextVersion, schema: form, status },
            });
        if (!response.ok) {
          const body = await response.json();
          setNotice({
            message: apiResponseMessage(body, t("engineAdmin.saveFailed")),
            tone: "error",
          });
          return;
        }

        const body = await response.json();
        const version = body.data.formVersion.version;
        setNotice({
          message:
            status === FORM_VERSION_STATUS.published
              ? t("engineAdmin.formSavedPublished")
              : t("engineAdmin.formSavedDraft"),
          tone: "success",
        });
        refreshEvent(eventId);
        route(
          eventUrl(locale, eventId, "preview", new URLSearchParams({ version: String(version) })),
        );
      } catch (error_) {
        clientLogger.error(error_);
        setNotice({
          message: apiErrorMessage(error_, t("engineAdmin.saveFailed")),
          tone: "error",
        });
      } finally {
        setSaving(null);
      }
    })();
  };

  const unreadable =
    form === null ? <Notice tone="error">{t("engineAdmin.jsonUnreadable")}</Notice> : null;

  return (
    <div id="engine-form-editor" class={layout.stack}>
      {notice === null ? null : (
        <Notice tone={notice.tone} focusOn={notice}>
          <strong>{notice.message}</strong>
          {notice.problems === undefined ? null : (
            <ul class={styles.issues}>
              {notice.problems.map((problem) => (
                <li key={`${problem.path}-${problem.message}`}>
                  {problem.path}: {problem.message}
                </li>
              ))}
            </ul>
          )}
        </Notice>
      )}

      <Panel title={t("engineAdmin.form")} description={t("engineAdmin.formEditorCopyNotice")}>
        <div class={layout.row}>
          <span class={badge()}>
            {t("engineAdmin.sourceVersion")}: <span>{source?.version ?? "—"}</span>
          </span>
          <span class={badge()}>
            {editsDraft ? t("engineAdmin.editingDraft") : t("engineAdmin.newVersion")}:{" "}
            <span>{nextVersion}</span>
          </span>
          <span class={badge()}>
            {t("shared.active")}: <span>{tickets.length}</span>
          </span>
        </div>
        {tickets.length === 0 ? (
          <Notice tone="error">{t("engineAdmin.noTicketTypesForForm")}</Notice>
        ) : null}

        <div class={layout.fields}>
          <Field label={t("engineAdmin.language")} help={t("engineAdmin.languageHelp")}>
            <qui-select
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
          </Field>
        </div>
        <div class={layout.row}>
          <qui-button
            type="button"
            variant="outlined"
            disabled={saving !== null}
            onClick={() => {
              submit(FORM_VERSION_STATUS.draft);
            }}
          >
            {saving === "draft" ? t("shared.saving") : t("engineAdmin.saveDraft")}
          </qui-button>
          <qui-button
            type="button"
            variant="filled"
            disabled={saving !== null}
            onClick={() => {
              submit(FORM_VERSION_STATUS.published);
            }}
          >
            {saving === "published" ? t("shared.saving") : t("engineAdmin.publishForm")}
          </qui-button>
          <qui-button href={detailUrl} variant="outlined">
            {t("shared.cancel")}
          </qui-button>
        </div>
      </Panel>

      <qui-tabs
        value={tab}
        ontabchange={(change) => {
          setTab(change.detail.value ?? tab);
        }}
      >
        <qui-tab-list>
          <qui-tab-trigger value="builder">{t("engineAdmin.builder")}</qui-tab-trigger>
          <qui-tab-trigger value="json">JSON</qui-tab-trigger>
          <qui-tab-trigger value="preview">{t("engineAdmin.previewForm")}</qui-tab-trigger>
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
                maxLength={MAX_FORM_SCHEMA_BYTES}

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
  const versions = useQuery(staffQueries.formVersions(eventId));

  return (
    <Screen
      eventId={eventId}
      title={t("engineAdmin.formEditor")}
      intro={t("engineAdmin.formEditorIntro")}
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
