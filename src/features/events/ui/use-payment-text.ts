import type { RegistrationState } from "~/features/events/domain/registration-state";
import type { RegistrationRecord } from "~/features/events/domain/types";
import { useT } from "~/platform/i18n/preact";

export function registrationStateTone(state: RegistrationState): "neutral" | "success" | "warning" {
  if (state === "cancelled") {
    return "neutral";
  }

  return state === "confirmed" || state === "checked_in" ? "success" : "warning";
}

/** Return what a registration's payment looks like now, in words. */
export function usePaymentText(): (
  registration: Pick<RegistrationRecord, "state" | "amountDue">,
) => string {
  const t = useT();

  const labels: Partial<Record<RegistrationState, string>> = {
    cancelled: t("shared.registrationCancelled"),
    awaiting_payment: t("shared.paymentPending"),
    partly_paid: t("shared.partlyPaid"),
  };
  const settled = { free: t("shared.noPaymentRequired"), paid: t("shared.paymentConfirmed") };

  return ({ amountDue, state }) => labels[state] ?? (amountDue === 0 ? settled.free : settled.paid);
}
