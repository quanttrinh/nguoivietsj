import type { JSX } from "preact";
import { useLocation } from "preact-iso";
import { useState } from "preact/hooks";
import { css } from "styled-system/css";

import { FORM_VERSION_STATUS } from "~/features/events/domain/constants";
import { EXAMPLE_FORM, STARTER_FORM } from "~/features/events/domain/forms/starter";
import { MAX_FORM_SCHEMA_BYTES } from "~/features/events/domain/limits";
import { staffQueries, refreshEvent } from "~/features/events/staff/shared/queries";
import { eventUrl } from "~/features/events/staff/shared/routes";
import { apiClient, apiErrorMessage, apiResponseMessage } from "~/platform/client/api/client";
import { clientLogger } from "~/platform/client/logger";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { badge, layout, text } from "~/platform/ui/recipes";
import { isRecord } from "~/platform/utils/records";
import "~/platform/ui/define-form-controls";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";

const formVersionsApi = apiClient.api.admin.events[":eventId"]["form-versions"];
const createFormVersion = formVersionsApi.$post;
const updateFormDraft = formVersionsApi[":version"].$put;

type JsonRecord = Record<string, unknown>;

const FORM_EXAMPLE = JSON.stringify(EXAMPLE_FORM, null, 2);

interface FormIssue {
  path: string;
  message: string;
}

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
  issues?: FormIssue[];
}

function formIssues(value: unknown): FormIssue[] {
  return Array.isArray(value)
    ? value.filter(
        (issue): issue is FormIssue =>
          isRecord(issue) && typeof issue.path === "string" && typeof issue.message === "string",
      )
    : [];
}

function parseSchema(source: string): JsonRecord | null {
  try {
    const parsed = JSON.parse(source) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

type FormVersions = NonNullable<
  ReturnType<ReturnType<typeof staffQueries.formVersions>["get"]>["data"]
>;

function FormEditorBody({
  eventId,
  data: {
    event: { ticketTypes },
    formVersions,
  },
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
  const [schemaText, setSchemaText] = useState(() =>
    JSON.stringify(source?.schema ?? STARTER_FORM, null, 2),
  );
  const [notice, setNotice] = useState<EditorNotice | null>(null);
  const [saving, setSaving] = useState<"draft" | "published" | null>(null);
  const editsDraft = source?.status === FORM_VERSION_STATUS.draft;
  const nextVersion = editsDraft
    ? source.version
    : Math.max(0, ...formVersions.map(({ version }) => version)) + 1;
  const activeTickets = ticketTypes.filter(({ active }) => active).length;
  const detailUrl = eventUrl(locale, eventId);

  const submit = (status: "draft" | "published"): void => {
    if (saving !== null) {
      return;
    }

    setNotice(null);
    const parsed = parseSchema(schemaText);

    if (parsed === null) {
      setNotice({ message: t("engineAdmin.formatFailed"), tone: "error" });
      return;
    }

    setSaving(status);

    void (async (): Promise<void> => {
      try {
        const param = { eventId };
        const response = editsDraft
          ? await updateFormDraft({
              param: { ...param, version: String(nextVersion) },
              json: { schema: parsed, status },
            })
          : await createFormVersion({
              param,
              json: { version: nextVersion, schema: parsed, status },
            });
        if (!response.ok) {
          const body = await response.json();
          const errorBody = "error" in body && typeof body.error === "object" ? body.error : null;
          const issues =
            errorBody !== null && "issues" in errorBody ? formIssues(errorBody.issues) : [];

          if (
            errorBody !== null &&
            "code" in errorBody &&
            errorBody.code === "event_invalid_form_schema" &&
            issues.length > 0
          ) {
            setNotice({
              message: apiResponseMessage(body, t("engineAdmin.formValidationFailed")),
              tone: "error",
              issues,
            });
          } else {
            const fallback =
              status === FORM_VERSION_STATUS.published
                ? t("engineAdmin.formValidationFailed")
                : t("engineAdmin.saveFailed");

            setNotice({ message: apiResponseMessage(body, fallback), tone: "error" });
          }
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

  return (
    <form
      id="engine-form-editor"
      class={layout.stack}
      onSubmit={(event) => {
        event.preventDefault();
        submit(FORM_VERSION_STATUS.draft);
      }}
    >
      {notice === null ? null : (
        <Notice tone={notice.tone} focusOn={notice}>
          <strong>{notice.message}</strong>
          {notice.issues === undefined || notice.issues.length === 0 ? null : (
            <ul class={styles.issues}>
              {notice.issues.map((issue) => (
                <li key={`${issue.path}-${issue.message}`}>
                  {issue.path}: {issue.message}
                </li>
              ))}
            </ul>
          )}
        </Notice>
      )}

      <Panel
        title={t("engineAdmin.formSchema")}
        description={t("engineAdmin.formEditorCopyNotice")}
      >
        <div class={layout.row}>
          <span class={badge()}>
            {t("engineAdmin.sourceVersion")}: <span>{source?.version ?? "—"}</span>
          </span>
          <span class={badge()}>
            {editsDraft ? t("engineAdmin.editingDraft") : t("engineAdmin.newVersion")}:{" "}
            <span>{nextVersion}</span>
          </span>
          <span class={badge()}>
            {t("shared.active")}: <span>{activeTickets}</span>
          </span>
        </div>
        {activeTickets === 0 ? (
          <Notice tone="error">{t("engineAdmin.noTicketTypesForForm")}</Notice>
        ) : null}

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
                    <code>{FORM_EXAMPLE}</code>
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
            value={schemaText}
            rows={20}
            resize="vertical"
            maxLength={MAX_FORM_SCHEMA_BYTES}

            onvaluechange={(event) => {
              setSchemaText(event.detail.value);
            }}
          />
          <qui-field-helper-text>{t("engineAdmin.formSchemaHelp")}</qui-field-helper-text>
        </qui-field>

        <div class={layout.row}>
          <qui-button
            variant="outlined"
            onClick={() => {
              const parsed = parseSchema(schemaText);

              if (parsed === null) {
                setNotice({ message: t("engineAdmin.formatFailed"), tone: "error" });
                return;
              }

              setSchemaText(JSON.stringify(parsed, null, 2));
              setNotice(null);
            }}
          >
            {t("engineAdmin.formatJson")}
          </qui-button>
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
    </form>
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
