// @boundary client
/* oxlint-disable eslint/max-lines-per-function, typescript/prefer-nullish-coalescing, unicorn/max-nested-calls -- The editor keeps loading, schema, save, and JSON editing state in one component. */
import { navigate } from "astro:transitions/client";
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { css } from "styled-system/css";
import { adminQueries, adminRefresh } from "~/features/events/admin/ui/shared/queries";
import { adminCatalogUrl, adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { FORM_VERSION_STATUS } from "~/features/events/domain/constants";
import { EXAMPLE_FORM, STARTER_FORM } from "~/features/events/domain/forms/starter";
import { MAX_FORM_SCHEMA_BYTES } from "~/features/events/domain/limits";
import { localized } from "~/features/events/domain/localized";
import { apiClient, apiErrorMessage, apiResponseMessage } from "~/platform/client/api/client";
import { clientLogger } from "~/platform/client/logger";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { badge, layout, text } from "~/platform/ui/recipes";
import { isRecord } from "~/platform/utils/records";
import "~/platform/ui/define-form-controls";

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

export function FormEditor(): JSX.Element | null {
  const t = useT();
  const locale = useLocale();
  const [query, setQuery] = useState<{ eventId: string | null; version: string | null }>({
    eventId: null,
    version: null,
  });
  const [queryReady, setQueryReady] = useState(false);
  const [schemaText, setSchemaText] = useState("");
  const [notice, setNotice] = useState<EditorNotice | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState<"draft" | "published" | null>(null);
  const [editsDraft, setEditsDraft] = useState(false);
  const [nextVersion, setNextVersion] = useState(1);
  const [sourceVersion, setSourceVersion] = useState<number | null>(null);
  const baseTitleRef = useRef<string | null>(null);

  useEffect(() => {
    baseTitleRef.current = document.title;
    const params = new URLSearchParams(globalThis.location.search);
    setQuery({ eventId: params.get("event"), version: params.get("version") });
    setQueryReady(true);
  }, []);

  const eventId = query.eventId;
  const { data, error, loading } = useQuery(
    eventId === null ? null : adminQueries.formVersions(eventId),
  );
  const payload = data ?? null;

  useEffect(() => {
    if (payload === null) {
      return;
    }

    let latestVersion = 0;

    for (const version of payload.formVersions) {
      latestVersion = Math.max(latestVersion, version.version);
    }

    const requestedVersion = query.version === null ? null : Number(query.version);
    const source =
      requestedVersion === null
        ? (payload.formVersions[0] ?? null)
        : (payload.formVersions.find((version) => version.version === requestedVersion) ?? null);

    if (requestedVersion !== null && source === null) {
      setLoadFailed(true);
      setNotice({ message: t("engineAdmin.loadFailed"), tone: "error" });
      return;
    }

    setLoadFailed(false);

    const schema = source?.schema ?? STARTER_FORM;
    const isDraft = source?.status === FORM_VERSION_STATUS.draft;

    setEditsDraft(isDraft);
    setNextVersion(isDraft ? source.version : latestVersion + 1);
    setSourceVersion(source?.version ?? null);
    setSchemaText(JSON.stringify(schema, null, 2));

    const baseTitle = baseTitleRef.current ?? document.title;
    document.title = `${baseTitle}: ${localized(payload.event.title, locale, "")}`;
  }, [payload, query.version, locale, t]);

  const activeTickets = payload?.event.ticketTypes.filter((ticket) => ticket.active).length ?? 0;
  const detailUrl =
    query.eventId === null
      ? adminCatalogUrl(locale)
      : adminEventUrl(locale, { eventId: query.eventId });

  if (!queryReady) {
    return null;
  }

  if (query.eventId === null) {
    return <Notice tone="error">{t("engineAdmin.loadFailed")}</Notice>;
  }

  if (loading) {
    return null;
  }

  if (error !== null || payload === null || loadFailed) {
    return (
      <Notice tone="error">
        {error === null
          ? t("engineAdmin.loadFailed")
          : apiErrorMessage(error, t("engineAdmin.loadFailed"))}
      </Notice>
    );
  }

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

    if (!Number.isInteger(nextVersion) || nextVersion < 1) {
      setNotice({ message: t("engineAdmin.saveFailed"), tone: "error" });
      return;
    }

    setSaving(status);

    void (async (): Promise<void> => {
      try {
        const param = { eventId: query.eventId ?? "" };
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
        adminRefresh.afterFormVersionWrite(query.eventId ?? "");
        await navigate(
          adminEventUrl(locale, {
            eventId: query.eventId ?? "",
            view: "preview",
            params: new URLSearchParams({ version: String(version) }),
          }),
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
            {t("engineAdmin.sourceVersion")}:{" "}
            <span>{sourceVersion === null ? "—" : sourceVersion}</span>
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

        <qui-field>
          <qui-field-label>{t("engineAdmin.formSchema")}</qui-field-label>
          <qui-textarea
            id="engine-form-schema"
            value={schemaText}
            rows={20}
            resize="vertical"
            maxLength={MAX_FORM_SCHEMA_BYTES}
            required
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

export default FormEditor;
