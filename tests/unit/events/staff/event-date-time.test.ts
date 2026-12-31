import { describe, expect, it } from "vitest";

import { fromEventLocal, toEventLocal } from "~/features/events/staff/forms/event-date-time";

describe("event date and time", () => {
  it.each([
    ["2027-07-17T13:30:00.000Z", "America/Moncton", { date: "2027-07-17", time: "10:30" }],
    ["2027-01-01T02:00:00.000Z", "America/Moncton", { date: "2026-12-31", time: "22:00" }],
    ["2027-07-17T03:00:00.000Z", "Asia/Ho_Chi_Minh", { date: "2027-07-17", time: "10:00" }],
  ])("converts %s in %s both ways", (utc, timeZone, local) => {
    expect(toEventLocal(utc, timeZone)).toStrictEqual(local);
    expect(fromEventLocal(local, timeZone)).toBe(utc);
  });

  it("keeps an unset date unset", () => {
    expect(toEventLocal(null, "UTC")).toStrictEqual({ date: "", time: "" });
    expect(fromEventLocal({ date: "", time: "" }, "UTC")).toBeNull();
  });

  it("throws on an unknown time zone", () => {
    expect(() => fromEventLocal({ date: "2027-07-17", time: "10:00" }, "Mars/Base")).toThrow(
      RangeError,
    );
  });
});
