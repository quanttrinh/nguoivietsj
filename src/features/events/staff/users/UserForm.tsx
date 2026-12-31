import type { JSX } from "preact";
import { css } from "styled-system/css";

import { PERMISSIONS, type Permission } from "~/features/auth/permissions";
import { readFormChecked, readFormValue } from "~/platform/client/form-controls";
import { useStaffT } from "~/platform/i18n/preact";
import { layout, text } from "~/platform/ui/recipes";
import "~/platform/ui/define-form-controls";

export interface UserDraft {
  name: string;
  email: string;
  permissions: Permission[];
}

const styles = {
  option: css({ display: "grid" }),
};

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
  const t = useStaffT();

  return (
    <form
      class={layout.stack}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        onSubmit({
          name: readFormValue(form, "name").trim(),
          email: readFormValue(form, "email").trim(),
          permissions: PERMISSIONS.filter((name) => readFormChecked(form, name)),
        });
      }}
    >
      <div class={layout.halves}>
        <qui-field required>
          <qui-field-label>{t("shared.name")}</qui-field-label>
          <qui-input name="name" defaultValue={user?.name ?? ""} />
        </qui-field>
        <qui-field required>
          <qui-field-label>{t("shared.email")}</qui-field-label>
          <qui-input
            name="email"

            inputType="text"
            inputModeHint="email"
            defaultValue={user?.email ?? ""}
          />
        </qui-field>
      </div>
      <fieldset class={layout.stack}>
        <legend class={text.strong}>{t("engineAdmin.permissions")}</legend>
        {PERMISSIONS.map((name) => (
          <qui-checkbox
            key={name}
            name={name}
            defaultChecked={user?.permissions.includes(name) ?? false}
          >
            <span class={styles.option}>
              {t(`engineAdmin.permission.${name}`)}
              <span class={text.caption}>{t(`engineAdmin.permissionHelp.${name}`)}</span>
            </span>
          </qui-checkbox>
        ))}
      </fieldset>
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
