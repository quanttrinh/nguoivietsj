import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useRef, useState } from "preact/hooks";

import { LIMITS } from "~/features/events/domain/limits";
import { refreshEvent, staffQueries } from "~/features/events/staff/shared/queries";
import { apiClient, readApiJson, retryIdempotent } from "~/platform/client/api/client";
import { readFormValue } from "~/platform/client/form-controls";
import { useQuery } from "~/platform/client/query/use-query";
import { useAction } from "~/platform/client/use-action";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { layout, text } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";
import { dateTimeFormatter } from "~/platform/utils/format";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";
import { useLiveEvent } from "../shared/use-live-event";
import "~/platform/ui/define-form-controls";

const api = apiClient.api.admin.events[":eventId"].messages;
type MessagesData = InferResponseType<typeof api.$get, 200>["data"];
type Audience = keyof MessagesData["audience"];

const AUDIENCES = ["all", "paid", "unpaid"] as const satisfies readonly Audience[];

function MessageForm({
  audience: people,
  eventId,
  perDay,
}: Pick<MessagesData, "audience" | "perDay"> & { eventId: string }) {
  const t = useStaffT();
  const [dialog, confirm] = useConfirm();
  const [audience, setAudience] = useState<Audience>("all");
  const idempotencyKeyRef = useRef(crypto.randomUUID());
  const { notice, pending, run } = useAction();
  const labels: Record<Audience, string> = {
    all: t("engineAdmin.messageAll"),
    paid: t("engineAdmin.messagePaid"),
    unpaid: t("engineAdmin.messageUnpaid"),
  };
  const total = people[audience];
  const days = Math.ceil(total / perDay);

  async function send(form: HTMLFormElement) {
    const json = {
      audience,
      subject: readFormValue(form, "subject"),
      body: readFormValue(form, "body"),
    };
    const isSure = await confirm({
      title: t("engineAdmin.messageSend"),
      message: `${t("engineAdmin.messageConfirm")} ${labels[audience]} (${total}).`,
    });

    if (isSure) {
      await run(
        async () => {
          await readApiJson(
            await retryIdempotent(
              (headers) => api.$post({ param: { eventId }, json }, { headers }),
              idempotencyKeyRef.current,
            ),
          );
          form.reset();
          idempotencyKeyRef.current = crypto.randomUUID();
          refreshEvent(eventId);
        },
        { done: t("engineAdmin.messageQueued"), failed: t("engineAdmin.actionFailed") },
      );
    }
  }

  return (
    <Panel title={t("engineAdmin.messageNew")}>
      <form
        class={layout.stack}
        onInput={() => {
          idempotencyKeyRef.current = crypto.randomUUID();
        }}
        onSubmit={(event) => {
          event.preventDefault();
          void send(event.currentTarget);
        }}
      >
        <qui-field required>
          <qui-field-label>{t("engineAdmin.messageAudience")}</qui-field-label>
          <qui-select
            value={[audience]}
            onvaluechange={({ detail }) => {
              idempotencyKeyRef.current = crypto.randomUUID();
              setAudience(AUDIENCES.find((value) => value === detail.value[0]) ?? "all");
            }}
          >
            {AUDIENCES.map((value) => (
              <qui-option key={value} value={value}>
                {`${labels[value]} (${people[value]})`}
              </qui-option>
            ))}
          </qui-select>
        </qui-field>
        <qui-field required>
          <qui-field-label>{t("engineAdmin.messageSubject")}</qui-field-label>
          <qui-input name="subject" maxLength={LIMITS.message.subject} />
        </qui-field>
        <qui-field required>
          <qui-field-label>{t("engineAdmin.messageBody")}</qui-field-label>
          <qui-textarea name="body" rows={8} maxLength={LIMITS.message.body} />
          <qui-field-helper-text>{t("engineAdmin.messageBodyHelp")}</qui-field-helper-text>
        </qui-field>
        {days > 1 ? (
          <Notice tone="warning">
            {t("engineAdmin.messageDays")} {days}
          </Notice>
        ) : null}
        {notice === null ? null : (
          <Notice tone={notice.tone} focusOn={notice}>
            {notice.message}
          </Notice>
        )}
        <div class={layout.row}>
          <qui-button type="submit" variant="filled" disabled={pending || total === 0}>
            {t("engineAdmin.messageSend")}
          </qui-button>
        </div>
      </form>
      {dialog}
    </Panel>
  );
}

/** Write to an event's attendees, and see how far each message got. */
export default function AdminMessages({ eventId }: { eventId: string }): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const query = useQuery(staffQueries.messages(eventId));
  useLiveEvent(eventId);

  return (
    <Screen
      eventId={eventId}
      title={t("engineAdmin.messages")}
      intro={t("engineAdmin.messagesIntro")}
    >
      <Loaded query={query}>
        {({ audience, messages, perDay, timezone }) => {
          const dateTime = dateTimeFormatter(locale, timezone);

          return (
            <>
              <MessageForm eventId={eventId} audience={audience} perDay={perDay} />
              {messages.map(({ body, createdAt, failed, id, sent, subject, waiting }) => (
                <Panel key={id} title={subject}>
                  <p class={text.caption}>
                    {[
                      dateTime.format(new Date(createdAt)),
                      `${t("engineAdmin.emailSent")}: ${sent}`,
                      ...(waiting === 0 ? [] : [`${t("engineAdmin.emailWaiting")}: ${waiting}`]),
                      ...(failed === 0 ? [] : [`${t("engineAdmin.emailFailed")}: ${failed}`]),
                    ].join(" · ")}
                  </p>
                  <p class={text.multiline}>{body}</p>
                </Panel>
              ))}
            </>
          );
        }}
      </Loaded>
    </Screen>
  );
}
