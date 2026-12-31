import { USER_ROLE, type UserRole } from "~/features/auth/roles";
import type { TranslationKey } from "~/platform/i18n/keys";
import type { Translator } from "~/platform/i18n/translate";

export const USER_ROLES: readonly UserRole[] = Object.values(USER_ROLE);

export function toUserRole(value: string): UserRole | undefined {
  return USER_ROLES.find((role) => role === value);
}

export function roleLabel(role: UserRole, t: Translator<TranslationKey>): string {
  const labels: Record<UserRole, string> = {
    [USER_ROLE.user]: t("engineAdmin.roleUser"),
    [USER_ROLE.admin]: t("engineAdmin.roleAdmin"),
    [USER_ROLE.event_staff]: t("engineAdmin.roleEventStaff"),
    [USER_ROLE.event_checkin]: t("engineAdmin.roleEventCheckin"),
  };

  return labels[role];
}
