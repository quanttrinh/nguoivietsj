import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useState } from "preact/hooks";

import { USER_ROLE } from "~/features/auth/roles";
import {
  refreshUsers,
  staffQueries,
  type AdminUsersFilters,
} from "~/features/events/staff/shared/queries";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { readFormValue } from "~/platform/client/form-controls";
import { clientLogger } from "~/platform/client/logger";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { DataTable } from "~/platform/ui/DataTable";
import { Dialog } from "~/platform/ui/Dialog";
import { Notice, type Message } from "~/platform/ui/Notice";
import { Pager } from "~/platform/ui/Pager";
import { layout, text } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";
import { MAX_EMAIL_ADDRESS_LENGTH } from "~/platform/utils/email";
import { dateFormatter } from "~/platform/utils/format";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";
import { roleLabel, toUserRole, USER_ROLES } from "./roles";
import { UserForm, type UserDraft } from "./UserForm";
import "~/platform/ui/define-form-controls";

const usersApi = apiClient.api.admin.users;
const userApi = usersApi[":userId"];

type AdminUser = InferResponseType<typeof usersApi.$get, 200>["data"]["users"][number];

const EVERYONE: AdminUsersFilters = { query: "", field: "email", role: "", page: 1 };

export default function AdminUsers(): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const [filters, setFilters] = useState(EVERYONE);
  const [cleared, setCleared] = useState(0);
  const query = useQuery(staffQueries.users(filters));
  const [editing, setEditing] = useState<AdminUser | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDialog, confirm] = useConfirm();
  const [notice, setNotice] = useState<Message | null>(null);

  function search(event: Event): void {
    event.preventDefault();

    if (event.currentTarget instanceof HTMLFormElement) {
      const form = event.currentTarget;
      setFilters({
        query: readFormValue(form, "q").trim().slice(0, MAX_EMAIL_ADDRESS_LENGTH),
        field: readFormValue(form, "field") === "name" ? "name" : "email",
        role: toUserRole(readFormValue(form, "role")) ?? "",
        page: 1,
      });
    }
  }

  /** Send a change, then say how it went. */
  async function run(
    send: () => Promise<unknown>,
    messages: { done: string; failed: string },
  ): Promise<void> {
    setBusy(true);
    setNotice(null);

    try {
      await send();
      setNotice({ message: messages.done, tone: "success" });
      setEditing(null);
      refreshUsers();
    } catch (error) {
      clientLogger.error(error);
      setNotice({ message: apiErrorMessage(error, messages.failed), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function saveUser(json: UserDraft): Promise<void> {
    const failed = t("engineAdmin.userSaveFailed");

    if (json.name === "" || json.email === "") {
      setNotice({ message: t("engineAdmin.userRequired"), tone: "error" });
    } else if (editing === null || editing === "new") {
      await run(async () => readApiJson(await usersApi.$post({ json })), {
        done: t("engineAdmin.userCreated"),
        failed,
      });
    } else {
      const param = { userId: editing.id };
      await run(async () => readApiJson(await userApi.$patch({ param, json })), {
        done: t("engineAdmin.userUpdated"),
        failed,
      });
    }
  }

  async function removeUser({ id: userId, name }: AdminUser): Promise<void> {
    const title = `${t("engineAdmin.userDelete")}: ${name}`;

    if (await confirm({ title, message: t("engineAdmin.deleteUserConfirm") })) {
      await run(async () => readApiJson(await userApi.$delete({ param: { userId } })), {
        done: t("engineAdmin.userDeleted"),
        failed: t("engineAdmin.userDeleteFailed"),
      });
    }
  }

  async function signOutEverywhere({ id: userId, name }: AdminUser): Promise<void> {
    const title = `${t("engineAdmin.userSignOut")}: ${name}`;

    if (await confirm({ title, message: t("engineAdmin.userSignOutConfirm") })) {
      await run(async () => readApiJson(await userApi["sign-out"].$post({ param: { userId } })), {
        done: t("engineAdmin.userSignedOut"),
        failed: t("engineAdmin.userSignOutFailed"),
      });
    }
  }

  return (
    <Screen
      section="users"
      title={t("shared.userManagement")}
      intro={t("engineAdmin.userManagementIntro")}
      actions={
        <qui-button
          variant="filled"
          onClick={() => {
            setEditing("new");
          }}
        >
          {t("engineAdmin.createUser")}
        </qui-button>
      }
    >
      {notice === null ? null : <Notice tone={notice.tone}>{notice.message}</Notice>}

      <form key={cleared} class={layout.filters} onSubmit={search}>
        <qui-field>
          <qui-field-label>{t("engineAdmin.userSearch")}</qui-field-label>
          <qui-input
            name="q"
            maxLength={MAX_EMAIL_ADDRESS_LENGTH}
            placeholder={t("engineAdmin.userSearchPlaceholder")}
          />
        </qui-field>
        <qui-field>
          <qui-field-label>{t("engineAdmin.userSearchField")}</qui-field-label>
          <qui-select name="field" defaultValue={["email"]}>
            <qui-option value="email">{t("shared.email")}</qui-option>
            <qui-option value="name">{t("shared.name")}</qui-option>
          </qui-select>
        </qui-field>
        <qui-field>
          <qui-field-label>{t("engineAdmin.userRole")}</qui-field-label>
          <qui-select name="role" defaultValue={[""]}>
            <qui-option value="">{t("engineAdmin.allRoles")}</qui-option>
            {USER_ROLES.map((role) => (
              <qui-option key={role} value={role}>
                {roleLabel(role, t)}
              </qui-option>
            ))}
          </qui-select>
        </qui-field>
        <div class={layout.row}>
          <qui-button type="submit" variant="filled">
            {t("engineAdmin.userSearchAction")}
          </qui-button>
          <qui-button
            type="button"
            variant="outlined"
            onClick={() => {
              setFilters(EVERYONE);
              setCleared((count) => count + 1);
            }}
          >
            {t("shared.clear")}
          </qui-button>
        </div>
      </form>

      <Dialog
        open={editing !== null}
        title={editing === "new" ? t("engineAdmin.createUser") : t("engineAdmin.editUser")}
        onClose={() => {
          setEditing(null);
        }}
      >
        {editing === null ? null : (
          <UserForm
            user={
              editing === "new"
                ? null
                : { ...editing, role: toUserRole(editing.role) ?? USER_ROLE.user }
            }
            busy={busy}
            onSubmit={(draft) => void saveUser(draft)}
            onCancel={() => {
              setEditing(null);
            }}
          />
        )}
      </Dialog>

      <Loaded query={query}>
        {({ page, totalPages, users }) => (
          <>
            {users.length === 0 ? (
              <p class={text.muted}>{t("engineAdmin.noUsers")}</p>
            ) : (
              <DataTable
                columns={[
                  { label: t("shared.name"), render: ({ name }) => name },
                  { label: t("shared.email"), render: ({ email }) => email },
                  {
                    label: t("engineAdmin.userRole"),
                    render: ({ role }) => roleLabel(toUserRole(role) ?? USER_ROLE.user, t),
                  },
                  {
                    label: t("shared.created"),
                    render: ({ createdAt }) => dateFormatter(locale).format(new Date(createdAt)),
                  },
                  {
                    label: t("engineAdmin.userActions"),
                    render: (user) => (
                      <div class={layout.row}>
                        <qui-button
                          type="button"
                          size="sm"
                          variant="outlined"
                          aria-label={`${t("shared.edit")}: ${user.name}`}
                          disabled={busy}
                          onClick={() => {
                            setEditing(user);
                          }}
                        >
                          {t("shared.edit")}
                        </qui-button>
                        <qui-button
                          type="button"
                          size="sm"
                          variant="text"
                          aria-label={`${t("engineAdmin.userSignOut")}: ${user.name}`}
                          disabled={busy}
                          onClick={() => void signOutEverywhere(user)}
                        >
                          {t("engineAdmin.userSignOut")}
                        </qui-button>
                        <qui-button
                          type="button"
                          size="sm"
                          variant="text"
                          aria-label={`${t("engineAdmin.userDelete")}: ${user.name}`}
                          disabled={busy}
                          onClick={() => void removeUser(user)}
                        >
                          {t("engineAdmin.userDelete")}
                        </qui-button>
                      </div>
                    ),
                  },
                ]}
                rows={users}
                rowKey={({ id }) => id}
              />
            )}
            <Pager
              page={page}
              totalPages={totalPages}
              disabled={query.loading}
              onChange={(next) => {
                setFilters((current) => ({ ...current, page: next }));
              }}
            />
          </>
        )}
      </Loaded>
      {confirmDialog}
    </Screen>
  );
}
