import type { JSX } from "preact";
import { useRef, useState } from "preact/hooks";

import { useCan } from "~/features/auth/client/session";
import {
  DEFAULT_PAYMENT_HOLD_DAYS,
  LIMITS,
  MAX_PAYMENT_HOLD_DAYS,
} from "~/features/events/domain/limits";
import type { RegistrationRecord } from "~/features/events/domain/types";
import { refreshEvent } from "~/features/events/staff/shared/queries";
import { apiClient, readApiJson, retryIdempotent } from "~/platform/client/api/client";
import { readFormValue } from "~/platform/client/form-controls";
import { useAction } from "~/platform/client/use-action";
import { useStaffT } from "~/platform/i18n/preact";
import { Dialog } from "~/platform/ui/Dialog";
import { Notice } from "~/platform/ui/Notice";
import { layout, text } from "~/platform/ui/recipes";
import "~/platform/ui/define-form-controls";

const api = apiClient.api.admin.events[":eventId"].registrations[":registrationId"];

type Action = "cancel" | "email" | "extend" | "refund" | "restore";

/** Cancel, restore, email, give more time to pay, or record a refund. */
export default function RegistrationActions({
  registration,
  money,
}: {
  registration: Pick<
    RegistrationRecord,
    | "id"
    | "eventId"
    | "fullName"
    | "email"
    | "state"
    | "paymentDueAt"
    | "amountDue"
    | "amountPaid"
    | "refundDue"
  >;
  money: Intl.NumberFormat;
}): JSX.Element {
  const t = useStaffT();
  const [action, setAction] = useState<Action | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const idempotencyKeyRef = useRef(crypto.randomUUID());
  const { notice, pending, run, setNotice } = useAction();
  const { amountDue, amountPaid, email, eventId, fullName, id, paymentDueAt, refundDue, state } =
    registration;
  const can = useCan();
  const isCancelled = state === "cancelled";
  const canExtend =
    can("payments") && !isCancelled && paymentDueAt !== null && amountPaid < amountDue;
  const canEmail = can("messages") && email !== null;

  const available: Action[] = [
    ...(canEmail ? (["email"] as const) : []),
    ...(canExtend ? (["extend"] as const) : []),
    ...(can("refunds") && refundDue > 0 ? (["refund"] as const) : []),
    ...(can("refunds") && isCancelled ? (["restore"] as const) : []),
    ...(can("refunds") && !isCancelled && state !== "checked_in" ? (["cancel"] as const) : []),
  ];
  const labels: Record<Action, string> = {
    cancel: t("engineAdmin.cancelRegistration"),
    email: t("engineAdmin.registrationEmailSend"),
    extend: t("engineAdmin.extendPayment"),
    refund: t("engineAdmin.recordRefund"),
    restore: t("engineAdmin.restoreRegistration"),
  };
  const help: Record<Action, string> = {
    cancel: t("engineAdmin.cancelRegistrationHelp"),
    email: t("engineAdmin.registrationEmailHelp"),
    extend: t("engineAdmin.extendPaymentHelp"),
    refund: `${t("engineAdmin.recordRefundHelp")} ${money.format(refundDue / 100)}`,
    restore: t("engineAdmin.restoreRegistrationHelp"),
  };

  function open(next: Action) {
    idempotencyKeyRef.current = crypto.randomUUID();
    setNotice(null);
    setFeedback(null);
    setAction(next);
  }

  async function submit(chosen: Action, form: HTMLFormElement) {
    const days = Number(readFormValue(form, "days"));
    const subject = readFormValue(form, "subject");
    const body = readFormValue(form, "body");
    const param = { eventId, registrationId: id };
    const key = idempotencyKeyRef.current;
    const send = {
      cancel: async () => readApiJson(await api.cancel.$post({ param })),
      email: async () =>
        readApiJson(
          await retryIdempotent(
            (headers) => api.email.$post({ param, json: { subject, body } }, { headers }),
            key,
          ),
        ),
      extend: async () =>
        readApiJson(
          await retryIdempotent(
            (headers) => api.extend.$post({ param, json: { days } }, { headers }),
            key,
          ),
        ),
      refund: async () => readApiJson(await api.refund.$post({ param })),
      restore: async () => readApiJson(await api.restore.$post({ param })),
    };

    await run(
      async () => {
        await send[chosen]();
        refreshEvent(eventId);
        setAction(null);

        if (chosen === "email") {
          setFeedback(t("engineAdmin.registrationEmailQueued"));
        }
      },
      { failed: t("engineAdmin.actionFailed") },
    );
  }

  return (
    <>
      <div class={layout.row}>
        {available.map((item) => (
          <qui-button
            key={item}
            type="button"
            variant="outlined"
            onClick={() => {
              open(item);
            }}
          >
            {labels[item]}
          </qui-button>
        ))}
      </div>
      {feedback === null ? null : <Notice tone="success">{feedback}</Notice>}
      <Dialog
        open={action !== null}
        title={action === null ? "" : labels[action]}
        onClose={() => {
          setAction(null);
        }}
      >
        {action === null ? null : (
          <form
            class={layout.stack}
            onInput={() => {
              idempotencyKeyRef.current = crypto.randomUUID();
            }}
            onSubmit={(event) => {
              event.preventDefault();
              void submit(action, event.currentTarget);
            }}
          >
            {action === "email" ? (
              <p class={text.muted}>
                {t("engineAdmin.registrationEmailRecipient")}: <strong>{fullName}</strong> ({email})
              </p>
            ) : null}
            <p>{help[action]}</p>
            {action === "email" ? (
              <>
                <qui-field required>
                  <qui-field-label>{t("engineAdmin.messageSubject")}</qui-field-label>
                  <qui-input name="subject" maxLength={LIMITS.message.subject} />
                </qui-field>
                <qui-field required>
                  <qui-field-label>{t("engineAdmin.messageBody")}</qui-field-label>
                  <qui-textarea name="body" rows={6} maxLength={LIMITS.message.body} />
                </qui-field>
              </>
            ) : null}
            {action === "extend" ? (
              <qui-field required>
                <qui-field-label>{t("engineAdmin.extendDays")}</qui-field-label>
                <qui-number-input
                  name="days"
                  integer
                  min={1}
                  max={MAX_PAYMENT_HOLD_DAYS}
                  step={1}
                  defaultValue={String(DEFAULT_PAYMENT_HOLD_DAYS)}
                />
              </qui-field>
            ) : null}
            {notice === null ? null : <Notice tone={notice.tone}>{notice.message}</Notice>}
            <qui-button type="submit" variant="filled" disabled={pending}>
              {pending ? t("shared.saving") : labels[action]}
            </qui-button>
          </form>
        )}
      </Dialog>
    </>
  );
}
