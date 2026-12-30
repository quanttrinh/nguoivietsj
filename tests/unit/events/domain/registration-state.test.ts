import { describe, expect, it } from "vitest";

import { paymentDeadline, registrationState } from "~/features/events/domain/registration-state";

const NOW = new Date("2027-01-01T00:00:00Z");
const OPEN = {
  amountDueMinor: 2000,
  paymentReportedAt: null,
  paidAt: null,
  cancelledAt: null,
  checkedInAt: null,
};

describe("registrationState", () => {
  it.each([
    ["awaiting_payment", {}],
    ["payment_reported", { paymentReportedAt: NOW }],
    ["confirmed", { paymentReportedAt: NOW, paidAt: NOW }],
    ["confirmed", { amountDueMinor: 0 }],
    ["checked_in", { paidAt: NOW, checkedInAt: NOW }],
    ["cancelled", { paidAt: NOW, cancelledAt: NOW }],
  ])("returns %s", (state, facts) => {
    expect(registrationState({ ...OPEN, ...facts })).toBe(state);
  });
});

describe("paymentDeadline", () => {
  const input = { amountDueMinor: 2000, holdDays: 7, startsAt: null, now: NOW };

  it.each([
    ["the full hold", {}, "2027-01-08T00:00:00.000Z"],
    [
      "a day before a near event",
      { startsAt: new Date("2027-01-05T00:00:00Z") },
      "2027-01-04T00:00:00.000Z",
    ],
    ["no deadline on the last day", { startsAt: new Date("2027-01-02T00:00:00Z") }, undefined],
    ["no deadline for a free registration", { amountDueMinor: 0 }, undefined],
    ["no deadline when holds are off", { holdDays: null }, undefined],
  ])("gives %s", (_name, change, expected) => {
    expect(paymentDeadline({ ...input, ...change })?.toISOString()).toBe(expected);
  });
});
