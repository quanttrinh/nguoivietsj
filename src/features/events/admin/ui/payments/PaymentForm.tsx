// @boundary client
import type { JSX } from "preact";
import { useState } from "preact/hooks";

import { adminRefresh } from "~/features/events/admin/ui/shared/queries";
import { MAX_PAYMENT_NOTE_LENGTH } from "~/features/events/domain/limits";
import type { PaymentRecord } from "~/features/events/domain/types";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { readFormValue } from "~/platform/client/form-controls";
import { clientLogger } from "~/platform/client/logger";
import { useT } from "~/platform/i18n/preact";
import { layout } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";
import "~/platform/ui/define-form-controls";

export type PaymentResultKind = "saved" | "removed" | "email_failed" | "failed";

export interface PaymentResult {
  kind: PaymentResultKind;
  message: string;
  tone: "success" | "error";
}

const updatePayment =
  apiClient.api.admin.events[":eventId"].registrations[":registrationId"].payment.$post;
const removePaymentRecord =
  apiClient.api.admin.events[":eventId"].registrations[":registrationId"].payment.$delete;

export default function PaymentForm({
  eventId,
  registrationId,
  payment,
  onResult,
}: {
  eventId: string;
  registrationId: string;
  payment: PaymentRecord | null;
  onResult?: (result: PaymentResult) => void;
}): JSX.Element {
  const t = useT();
  const [method, setMethod] = useState<"cash" | "etransfer" | "other">(payment?.method ?? "cash");
  const [pending, setPending] = useState(false);
  const [confirmDialog, confirm] = useConfirm();

  function report(kind: PaymentResultKind, message: string, tone: PaymentResult["tone"]) {
    onResult?.({ kind, message, tone });
  }

  async function save(event: Event) {
    event.preventDefault();
    const form = event.currentTarget;

    if (!(form instanceof HTMLFormElement) || pending) {
      report("failed", t("engineAdmin.paymentFailed"), "error");
      return;
    }

    const nextMethod = readFormValue(form, "method").trim();
    const note = readFormValue(form, "note").trim();

    if (nextMethod !== "cash" && nextMethod !== "etransfer" && nextMethod !== "other") {
      report("failed", t("engineAdmin.paymentFailed"), "error");
      return;
    }
    if (nextMethod === "other" && note.length === 0) {
      report("failed", t("engineAdmin.paymentNoteRequired"), "error");
      return;
    }

    setPending(true);
    try {
      const body = await readApiJson(
        await updatePayment({
          param: { eventId, registrationId },
          json: { method: nextMethod, note: note || null },
        }),
      );

      adminRefresh.afterPaymentWrite(eventId);

      if (body.data.created && !body.data.emailQueued) {
        report("email_failed", t("engineAdmin.paymentEmailFailed"), "error");
      } else {
        report("saved", t("engineAdmin.paymentSaved"), "success");
      }
    } catch (error) {
      clientLogger.error(error);
      report("failed", apiErrorMessage(error, t("engineAdmin.paymentFailed")), "error");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (
      pending ||
      !(await confirm({
        title: t("engineAdmin.removePayment"),
        message: t("engineAdmin.removePaymentConfirm"),
      }))
    ) {
      return;
    }

    setPending(true);
    try {
      await readApiJson(await removePaymentRecord({ param: { eventId, registrationId } }));

      adminRefresh.afterPaymentWrite(eventId);
      report("removed", t("engineAdmin.paymentRemoved"), "success");
    } catch (error) {
      clientLogger.error(error);
      report("failed", apiErrorMessage(error, t("engineAdmin.paymentFailed")), "error");
    } finally {
      setPending(false);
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
          void save(event);
        }}
      >
        <qui-field>
          <qui-field-label>{t("engineAdmin.paymentMethod")}</qui-field-label>
          <qui-select
            name="method"
            defaultValue={[method]}
            onvaluechange={(event) => {
              const next = event.detail.value[0];
              setMethod(
                next === "cash" || next === "etransfer" || next === "other" ? next : "cash",
              );
            }}
          >
            <qui-option value="cash">{t("shared.cash")}</qui-option>
            <qui-option value="etransfer">{t("shared.eTransfer")}</qui-option>
            <qui-option value="other">{t("shared.other")}</qui-option>
          </qui-select>
        </qui-field>
        <qui-field>
          <qui-field-label>{t("engineAdmin.paymentNote")}</qui-field-label>
          <qui-input
            name="note"
            maxLength={MAX_PAYMENT_NOTE_LENGTH}
            required={method === "other"}
            defaultValue={payment?.note ?? ""}
          />
          {method === "other" ? (
            <qui-field-helper-text>{t("engineAdmin.otherPaymentNoteHelp")}</qui-field-helper-text>
          ) : null}
        </qui-field>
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
