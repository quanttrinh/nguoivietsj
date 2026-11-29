// @boundary shared
import { defaultStatements } from "better-auth/plugins/admin/access";

import { defineBasePermissions } from "~/features/auth/feature-permissions";

/** User-management permissions; ban and phone actions are not granted. */
export const usersPermissions = defineBasePermissions({
  statement: defaultStatements,
  roles: {
    admin: {
      user: ["create", "list", "set-role", "delete", "set-password", "set-email", "get", "update"],
      session: ["list", "revoke", "delete"],
    },
  },
});
