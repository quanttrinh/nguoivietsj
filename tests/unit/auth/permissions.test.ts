import { describe, expect, test } from "vitest";

import { type Access, type Permission, PERMISSIONS } from "~/features/auth/permissions";
import { abilityFor, allowedActions } from "~/features/auth/server/ability";

/** Everything each permission allows. A change here is a change to who can do what. */
const ALLOWED: Record<Permission, Access[]> = {
  checkIn: ["checkIn", "viewEvents"],
  registrations: ["registrations", "viewEvents", "viewUnpublished"],
  payments: ["registrations", "payments", "viewEvents", "viewUnpublished"],
  refunds: ["registrations", "refunds", "viewEvents", "viewUnpublished"],
  events: ["events", "viewEvents", "viewUnpublished"],
  messages: ["messages", "viewEvents", "viewUnpublished"],
  attendeeExport: ["registrations", "attendeeExport", "viewEvents", "viewUnpublished"],
  blog: ["blog"],
  staff: ["staff"],
};

describe("permissions", () => {
  test.each(PERMISSIONS)("%s allows only what it lists", (permission) => {
    expect(allowedActions(abilityFor([permission]))).toEqual(ALLOWED[permission]);
  });

  test("add up", () => {
    expect(allowedActions(abilityFor(["blog", "checkIn"]))).toEqual([
      "checkIn",
      "blog",
      "viewEvents",
    ]);
  });

  test("allow nothing when there are none", () => {
    expect(allowedActions(abilityFor([]))).toEqual([]);
  });
});
