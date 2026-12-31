import type { JSX } from "preact";

import { USER_ROLE, type UserRole } from "~/features/auth/roles";
import { readFormValue } from "~/platform/client/form-controls";
import { useT } from "~/platform/i18n/preact";
import { layout } from "~/platform/ui/recipes";
import "~/platform/ui/define-form-controls";

import { roleLabel, toUserRole, USER_ROLES } from "./roles";

export interface UserDraft {
  name: string;
  email: string;
  role: UserRole;
}

/** Add someone to the staff, or change their details. */
export function UserForm({
  user,
  busy,
  onSubmit,
  onCancel,
}: {
  user: UserDraft | null;
  busy: boolean;
  onSubmit: (draft: UserDraft) => void;
  onCancel: () => void;
}): JSX.Element {
  const t = useT();

  return (
    <form
      class={layout.stack}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        onSubmit({
          name: readFormValue(form, "name").trim(),
          email: readFormValue(form, "email").trim(),
          role: toUserRole(readFormValue(form, "role")) ?? USER_ROLE.user,
        });
      }}
    >
      <div class={layout.halves}>
        <qui-field>
          <qui-field-label>{t("shared.name")}</qui-field-label>
          <qui-input name="name" required defaultValue={user?.name ?? ""} />
        </qui-field>
        <qui-field>
          <qui-field-label>{t("shared.email")}</qui-field-label>
          <qui-input
            name="email"
            required
            inputType="text"
            inputModeHint="email"
            defaultValue={user?.email ?? ""}
          />
        </qui-field>
        <qui-field>
          <qui-field-label>{t("engineAdmin.userRole")}</qui-field-label>
          <qui-select name="role" defaultValue={[user?.role ?? USER_ROLE.user]}>
            {USER_ROLES.map((role) => (
              <qui-option key={role} value={role}>
                {roleLabel(role, t)}
              </qui-option>
            ))}
          </qui-select>
        </qui-field>
      </div>
      <div class={layout.row}>
        <qui-button type="button" variant="text" disabled={busy} onClick={onCancel}>
          {t("shared.cancel")}
        </qui-button>
        <qui-button type="submit" variant="filled" disabled={busy}>
          {busy ? t("shared.saving") : t("engineAdmin.userSave")}
        </qui-button>
      </div>
    </form>
  );
}
