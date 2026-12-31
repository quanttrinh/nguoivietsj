import type { UserRole } from "~/features/auth/roles";

const PERMISSIONS = [
  "user:manage",
  "blog:write",
  "event:list",
  "event:read",
  "event:create",
  "event:update",
  "eventActivity:read",
  "eventForm:read",
  "eventForm:write",
  "eventSupport:read",
  "eventCheckin:read",
  "eventCheckin:write",
  "eventPayment:write",
  "eventRegistration:read",
  "eventRegistration:manual",
  "eventRegistration:export",
  "eventMessage:send",
  "eventQr:read",
  "eventTicket:read",
  "eventTicket:write",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  user: [],
  admin: PERMISSIONS,
  event_staff: [
    "event:list",
    "event:read",
    "eventActivity:read",
    "eventSupport:read",
    "eventCheckin:read",
    "eventCheckin:write",
    "eventPayment:write",
    "eventRegistration:read",
    "eventRegistration:manual",
    "eventQr:read",
  ],
  event_checkin: ["eventCheckin:read", "eventCheckin:write"],
};

function isUserRole(value: string): value is UserRole {
  return Object.hasOwn(ROLE_PERMISSIONS, value);
}

export function can(role: string | null | undefined, permission: Permission): boolean {
  return role != null && isUserRole(role) && ROLE_PERMISSIONS[role].includes(permission);
}
