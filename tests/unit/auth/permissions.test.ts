import { describe, expect, test } from "vitest";

import { can, type Permission } from "~/features/auth/permissions";

const CASES: [role: string | null, permission: Permission, allowed: boolean][] = [
  ["admin", "user:manage", true],
  ["admin", "blog:write", true],
  ["event_staff", "blog:write", false],
  ["event_checkin", "blog:write", false],
  ["admin", "event:create", true],
  ["admin", "eventTicket:write", true],
  ["event_staff", "event:read", true],
  ["event_staff", "eventCheckin:write", true],
  ["event_staff", "eventPayment:write", true],
  ["admin", "eventRegistration:export", true],
  ["event_staff", "eventRegistration:export", false],
  ["event_staff", "event:create", false],
  ["event_staff", "eventTicket:read", false],
  ["event_staff", "user:manage", false],
  ["event_checkin", "eventCheckin:write", true],
  ["event_checkin", "event:read", false],
  ["event_checkin", "eventPayment:write", false],
  ["user", "event:read", false],
  ["toString", "event:read", false],
  [null, "event:read", false],
];

describe("role permissions", () => {
  test.each(CASES)("%s with %s: %s", (role, permission, allowed) => {
    expect(can(role, permission)).toBe(allowed);
  });
});
