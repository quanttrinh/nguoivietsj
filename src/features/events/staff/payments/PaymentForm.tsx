import type { JSX } from "preact";
import { useState } from "preact/hooks";

import { LIMITS } from "~/features/events/domain/limits";
import type { PaymentRecord } from "~/features/events/domain/types";
import { refreshEvent } from "~/features/events/staff/shared/queries";
import { apiClient, readApiJson } from "~/platform/client/api/client";
import { readFormValue } from "~/platform/client/form-controls";
import { useAction } from "~/platform/client/use-action";
import { useStaffT } from "~/platform/i18n/preact";
import { Notice, type Message } from "~/platform/ui/Notice";
import { layout } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";
import "~/platform/ui/define-form-controls";

const METHODS = ["cash", "etransfer", "other"] as const;

const updatePayment =
  apiClient.api.admin.events[":eventId"].registrations[":registrationId"].payment.$post;
const removePaymentRecord =
  apiClient.api.admin.events[":eventId"].registrations[":registrationId"].payment.$delete;

export default function PaymentForm({
  eventId,
  registrationId,
  payment,
  onDone,
}: {
  eventId: string;
  registrationId: string;
  payment: PaymentRecord | null;
  /** Called once it is saved, with what to tell the person. */
  onDone: (result: Message) => void;
}): JSX.Element {
  const t = useStaffT();
  const [method, setMethod] = useState<(typeof METHODS)[number]>(payment?.method ?? "cash");
  const { notice, pending, run, setNotice } = useAction();
  const [confirmDialog, confirm] = useConfirm();

  async function save(form: HTMLFormElement) {
    const note = readFormValue(form, "note").trim();

    if (method === "other" && note === "") {
      setNotice({ message: t("engineAdmin.paymentNoteRequired"), tone: "error" });
      return;
    }

    await run(
      async () => {
        const { data } = await readApiJson(
          await updatePayment({
            param: { eventId, registrationId },
            json: { method, note: note || null },
          }),
        );

        refreshEvent(eventId);
        onDone(
          data.created && !data.emailQueued
            ? { message: t("engineAdmin.paymentEmailFailed"), tone: "error" }
            : { message: t("engineAdmin.paymentSaved"), tone: "success" },
        );
      },
      { failed: t("engineAdmin.paymentFailed") },
    );
  }

  async function remove() {
    const confirmed = await confirm({
      title: t("engineAdmin.removePayment"),
      message: t("engineAdmin.removePaymentConfirm"),
    });

    if (confirmed) {
      await run(
        async () => {
          await readApiJson(await removePaymentRecord({ param: { eventId, registrationId } }));
          refreshEvent(eventId);
          onDone({ message: t("engineAdmin.paymentRemoved"), tone: "success" });
        },
        { failed: t("engineAdmin.paymentFailed") },
      );
    }
  }

  const submitLabel = (() => {
    if (pending) {
      return t("shared.saving");
    }
    return payment === null ? t("engineAdmin.confirmPayment") : t("engineAdmin.updatePayment");
  })();

  return (
    <>
      <form
        class={layout.stack}
        onSubmit={(event) => {
          event.preventDefault();
          void save(event.currentTarget);
        }}
      >
        <qui-field>
          <qui-field-label>{t("shared.paymentMethod")}</qui-field-label>
          <qui-select
            value={[method]}
            onvaluechange={(event) => {
              setMethod(METHODS.find((value) => value === event.detail.value[0]) ?? "cash");
            }}
          >
            <qui-option value="cash">{t("shared.cash")}</qui-option>
            <qui-option value="etransfer">{t("shared.eTransfer")}</qui-option>
            <qui-option value="other">{t("shared.other")}</qui-option>
          </qui-select>
        </qui-field>
        <qui-field required={method === "other"}>
          <qui-field-label>{t("shared.paymentNote")}</qui-field-label>
          <qui-input
            name="note"
            maxLength={LIMITS.payment.note}

            defaultValue={payment?.note ?? ""}
          />
          {method === "other" ? (
            <qui-field-helper-text>{t("engineAdmin.otherPaymentNoteHelp")}</qui-field-helper-text>
          ) : null}
        </qui-field>
        {notice === null ? null : <Notice tone={notice.tone}>{notice.message}</Notice>}
        <div class={layout.row}>
          <qui-button type="submit" variant="outlined" disabled={pending}>
            {submitLabel}
          </qui-button>
          {payment === null ? null : (
            <qui-button
              type="button"
              variant="text"
              disabled={pending}
              onClick={() => {
                void remove();
              }}
            >
              {t("engineAdmin.removePayment")}
            </qui-button>
          )}
        </div>
      </form>
      {confirmDialog}
    </>
  );
}
