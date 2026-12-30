// @boundary shared
const DAY_MS = 24 * 60 * 60_000;

export type RegistrationState =
  | "awaiting_payment"
  | "payment_reported"
  | "partly_paid"
  | "confirmed"
  | "checked_in"
  | "cancelled";

export interface RegistrationFacts {
  amountDueMinor: number;
  paymentReportedAt: Date | null;
  paidMinor: number;
  cancelledAt: Date | null;
  checkedInAt: Date | null;
}

/** Work out the state from what happened, so no stored status can disagree. */
export function registrationState(facts: RegistrationFacts): RegistrationState {
  if (facts.cancelledAt !== null) {
    return "cancelled";
  }

  if (facts.checkedInAt !== null) {
    return "checked_in";
  }

  if (facts.paidMinor >= facts.amountDueMinor) {
    return "confirmed";
  }

  if (facts.paidMinor > 0) {
    return "partly_paid";
  }

  return facts.paymentReportedAt === null ? "awaiting_payment" : "payment_reported";
}

/** Money to give back, such as a payment that arrived after cancellation. */
export function refundDueMinor(
  facts: Pick<RegistrationFacts, "amountDueMinor" | "cancelledAt" | "paidMinor">,
): number {
  return Math.max(facts.paidMinor - (facts.cancelledAt === null ? facts.amountDueMinor : 0), 0);
}

export interface PaymentDeadlineInput {
  amountDueMinor: number;
  holdDays: number | null;
  startsAt: Date | null;
  now: Date;
}

/** Return the pay-by date, at least a day before the event, or null for no deadline. */
export function paymentDeadline(input: PaymentDeadlineInput): Date | null {
  if (input.amountDueMinor === 0 || input.holdDays === null) {
    return null;
  }

  const now = input.now.getTime();
  const holdEnd = now + input.holdDays * DAY_MS;
  const dayBefore = input.startsAt === null ? holdEnd : input.startsAt.getTime() - DAY_MS;

  return dayBefore <= now ? null : new Date(Math.min(holdEnd, dayBefore));
}
