// @boundary client
import type { JSX } from "preact";
import { useState } from "preact/hooks";

import { adminRefresh } from "~/features/events/admin/ui/shared/queries";
import { DEFAULT_PAYMENT_HOLD_DAYS, MAX_PAYMENT_HOLD_DAYS } from "~/features/events/domain/limits";
import type { RegistrationRecord } from "~/features/events/domain/types";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { readFormValue } from "~/platform/client/form-controls";
import { clientLogger } from "~/platform/client/logger";
import { useT } from "~/platform/i18n/preact";
import { Dialog } from "~/platform/ui/Dialog";
import { Notice } from "~/platform/ui/Notice";
import { layout } from "~/platform/ui/recipes";
import "~/platform/ui/define-form-controls";

const api = apiClient.api.admin.events[":eventId"].registrations[":registrationId"];

type Action = "cancel" | "extend" | "refund" | "restore";

/** Cancel, restore, give more time to pay, or record a refund. */
export default function RegistrationActions({
  registration,
  money,
}: {
  registration: Pick<
    RegistrationRecord,
    "id" | "eventId" | "state" | "paymentDueAt" | "amountDue" | "amountPaid" | "refundDue"
  >;
  money: Intl.NumberFormat;
}): JSX.Element {
  const t = useT();
  const [action, setAction] = useState<Action | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { amountDue, amountPaid, eventId, id, paymentDueAt, refundDue, state } = registration;
  const isCancelled = state === "cancelled";
  const canExtend = !isCancelled && paymentDueAt !== null && amountPaid < amountDue;

  const available: Action[] = [
    ...(canExtend ? (["extend"] as const) : []),
    ...(refundDue > 0 ? (["refund"] as const) : []),
    ...(isCancelled ? (["restore"] as const) : []),
    ...(isCancelled || state === "checked_in" ? [] : (["cancel"] as const)),
  ];
  const labels: Record<Action, string> = {
    cancel: t("engineAdmin.cancelRegistration"),
    extend: t("engineAdmin.extendPayment"),
    refund: t("engineAdmin.recordRefund"),
    restore: t("engineAdmin.restoreRegistration"),
  };
  const help: Record<Action, string> = {
    cancel: t("engineAdmin.cancelRegistrationHelp"),
    extend: t("engineAdmin.extendPaymentHelp"),
    refund: `${t("engineAdmin.recordRefundHelp")} ${money.format(refundDue / 100)}`,
    restore: t("engineAdmin.restoreRegistrationHelp"),
  };

  function open(next: Action) {
    setError(null);
    setAction(next);
  }

  async function run(event: Event) {
    event.preventDefault();
    const form = event.currentTarget;

    if (action === null || pending || !(form instanceof HTMLFormElement)) {
      return;
    }

    const days = Number(readFormValue(form, "days"));
    const param = { eventId, registrationId: id };
    const send = {
      cancel: async () => readApiJson(await api.cancel.$post({ param })),
      extend: async () => readApiJson(await api.extend.$post({ param, json: { days } })),
      refund: async () => readApiJson(await api.refund.$post({ param })),
      restore: async () => readApiJson(await api.restore.$post({ param })),
    };

    setPending(true);
    setError(null);
    try {
      await send[action]();
      adminRefresh.afterPaymentWrite(eventId);
      setAction(null);
    } catch (error_) {
      clientLogger.error(error_);
      setError(apiErrorMessage(error_, t("engineAdmin.actionFailed")));
    } finally {
      setPending(false);
    }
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
            onSubmit={(event) => {
              void run(event);
            }}
          >
            <p>{help[action]}</p>
            {action === "extend" ? (
              <qui-field>
                <qui-field-label>{t("engineAdmin.extendDays")}</qui-field-label>
                <qui-number-input
                  name="days"
                  required
                  integer
                  min={1}
                  max={MAX_PAYMENT_HOLD_DAYS}
                  step={1}
                  defaultValue={String(DEFAULT_PAYMENT_HOLD_DAYS)}
                />
              </qui-field>
            ) : null}
            {error === null ? null : <Notice tone="error">{error}</Notice>}
            <qui-button type="submit" variant="filled" disabled={pending}>
              {pending ? t("shared.saving") : labels[action]}
            </qui-button>
          </form>
        )}
      </Dialog>
    </>
  );
}
