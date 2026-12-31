// @boundary client
/* oxlint-disable eslint/max-lines, eslint/max-lines-per-function -- User management keeps filters, form, list, and mutations in one workflow. */
import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import { USER_ROLE, type UserRole } from "~/features/auth/roles";
import {
  adminRefresh,
  adminQueries,
  type AdminUsersFilters,
  type AdminUserSearchField,
} from "~/features/events/admin/ui/shared/queries";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { clientLogger } from "~/platform/client/logger";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import type { Translator } from "~/platform/i18n/translate";
import { DataTable } from "~/platform/ui/DataTable";
import { Dialog } from "~/platform/ui/Dialog";
import { Notice, type Message } from "~/platform/ui/Notice";
import { Pager } from "~/platform/ui/Pager";
import { layout, panel, text } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";
import { MAX_EMAIL_ADDRESS_LENGTH } from "~/platform/utils/email";
import { dateFormatter } from "~/platform/utils/format";
import "~/platform/ui/define-form-controls";

const getUsers = apiClient.api.admin.users.$get;
const createUser = apiClient.api.admin.users.$post;
const updateUser = apiClient.api.admin.users[":userId"].$patch;
const signOutUser = apiClient.api.admin.users[":userId"]["sign-out"].$post;
const deleteUser = apiClient.api.admin.users[":userId"].$delete;

type UsersResponse = InferResponseType<typeof getUsers, 200>["data"];
type AdminUser = UsersResponse["users"][number];

interface UserDraft {
  name: string;
  email: string;
  role: UserRole;
}

function userRole(value: string | undefined): UserRole {
  if (
    value === USER_ROLE.user ||
    value === USER_ROLE.admin ||
    value === USER_ROLE.event_staff ||
    value === USER_ROLE.event_checkin
  ) {
    return value;
  }

  return USER_ROLE.user;
}

function roleLabel(role: string, t: Translator): string {
  switch (role) {
    case USER_ROLE.user: {
      return t("engineAdmin.roleUser");
    }
    case USER_ROLE.admin: {
      return t("engineAdmin.roleAdmin");
    }
    case USER_ROLE.event_staff: {
      return t("engineAdmin.roleEventStaff");
    }
    case USER_ROLE.event_checkin: {
      return t("engineAdmin.roleEventCheckin");
    }
    default: {
      return role;
    }
  }
}

function UserForm({
  user,
  roles,
  busy,
  onSubmit,
  onCancel,
}: {
  user: AdminUser | null;
  roles: UserRole[];
  busy: boolean;
  onSubmit: (draft: UserDraft) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [role, setRole] = useState<UserRole>(userRole(user?.role));

  return (
    <form
      class={layout.stack}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ name, email, role });
      }}
    >
      <div class={layout.halves}>
        <qui-field>
          <qui-field-label>{t("shared.name")}</qui-field-label>
          <qui-input
            required
            aria-label={t("shared.name")}
            defaultValue={name}
            onvaluechange={(event) => {
              setName(event.detail.value);
            }}
          />
        </qui-field>
        <qui-field>
          <qui-field-label>{t("shared.email")}</qui-field-label>
          <qui-input
            required
            aria-label={t("shared.email")}
            inputType="text"
            inputModeHint="email"
            defaultValue={email}
            onvaluechange={(event) => {
              setEmail(event.detail.value);
            }}
          />
        </qui-field>
        <qui-field>
          <qui-field-label>{t("engineAdmin.userRole")}</qui-field-label>
          <qui-select
            aria-label={t("engineAdmin.userRole")}
            defaultValue={[role]}
            onvaluechange={(event) => {
              const value = event.detail.value[0];

              if (
                value === USER_ROLE.user ||
                value === USER_ROLE.admin ||
                value === USER_ROLE.event_staff ||
                value === USER_ROLE.event_checkin
              ) {
                setRole(value);
              }
            }}
          >
            {roles.map((value) => (
              <qui-option key={value} value={value}>
                {roleLabel(value, t)}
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

export default function AdminUsers(): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const [filters, setFilters] = useState<AdminUsersFilters>({
    query: "",
    field: "email",
    role: "",
    page: 1,
  });
  const [queryValue, setQueryValue] = useState("");
  const [fieldValue, setFieldValue] = useState<AdminUserSearchField>("email");
  const [roleValue, setRoleValue] = useState<"" | UserRole>("");
  const [filterKey, setFilterKey] = useState(0);
  const [mounted, setMounted] = useState(false);
  const { data, error, loading } = useQuery(adminQueries.users(filters));
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [formMode, setFormMode] = useState<"create" | "edit" | null>(null);
  const [formKey, setFormKey] = useState(0);
  function openCreate(): void {
    setEditing(null);
    setFormMode("create");
    setFormKey((current) => current + 1);
  }

  function openEdit(user: AdminUser): void {
    setEditing(user);
    setFormMode("edit");
    setFormKey((current) => current + 1);
  }

  function closeForm(): void {
    setFormMode(null);
    setEditing(null);
  }
  const [busy, setBusy] = useState(false);
  const [confirmDialog, confirm] = useConfirm();
  const [notice, setNotice] = useState<Message | null>(null);

  const roles = Object.values(USER_ROLE);
  const totalPages = data?.totalPages ?? 1;
  const currentPage = data?.page ?? filters.page;

  useEffect(() => {
    // Qui select controls fail their form-value sync when mounted during the
    // hydration render, so mount the filter form after the first client render.
    setMounted(true);
  }, []);

  useEffect(() => {
    if (data !== null && filters.page > data.totalPages) {
      setFilters((current) => ({ ...current, page: data.totalPages }));
    }
  }, [data, filters.page]);

  function search(event?: Event): void {
    event?.preventDefault();
    setFilters({
      query: queryValue.trim().slice(0, MAX_EMAIL_ADDRESS_LENGTH),
      field: fieldValue,
      role: roleValue,
      page: 1,
    });
  }

  function clearFilters(): void {
    setQueryValue("");
    setFieldValue("email");
    setRoleValue("");
    setFilters({ query: "", field: "email", role: "", page: 1 });
    setFilterKey((current) => current + 1);
  }

  async function saveUser(draft: UserDraft): Promise<void> {
    const name = draft.name.trim();
    const email = draft.email.trim();

    if (name.length === 0 || email.length === 0) {
      setNotice({ message: t("engineAdmin.userRequired"), tone: "error" });
      return;
    }

    setBusy(true);
    setNotice(null);

    try {
      if (editing === null) {
        await readApiJson(
          await createUser({
            json: {
              name,
              email,
              role: draft.role,
            },
          }),
        );
        setNotice({ message: t("engineAdmin.userCreated"), tone: "success" });
      } else {
        await readApiJson(
          await updateUser({
            param: { userId: editing.id },
            json: {
              name,
              email,
              role: draft.role,
            },
          }),
        );
        setNotice({ message: t("engineAdmin.userUpdated"), tone: "success" });
      }

      adminRefresh.afterUserWrite();
      closeForm();
      setFormKey((current) => current + 1);
    } catch (error_) {
      clientLogger.error(error_);
      setNotice({
        message: apiErrorMessage(error_, t("engineAdmin.userSaveFailed")),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function removeUser(user: AdminUser): Promise<void> {
    if (
      !(await confirm({
        title: `${t("engineAdmin.userDelete")}: ${user.name}`,
        message: t("engineAdmin.deleteUserConfirm"),
      }))
    ) {
      return;
    }

    setBusy(true);
    setNotice(null);

    try {
      await readApiJson(await deleteUser({ param: { userId: user.id } }));
      setNotice({ message: t("engineAdmin.userDeleted"), tone: "success" });
      adminRefresh.afterUserWrite();
    } catch (error_) {
      clientLogger.error(error_);
      setNotice({
        message: apiErrorMessage(error_, t("engineAdmin.userDeleteFailed")),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function signOutEverywhere(user: AdminUser): Promise<void> {
    if (
      !(await confirm({
        title: `${t("engineAdmin.userSignOut")}: ${user.name}`,
        message: t("engineAdmin.userSignOutConfirm"),
      }))
    ) {
      return;
    }

    setBusy(true);
    setNotice(null);

    try {
      await readApiJson(await signOutUser({ param: { userId: user.id } }));
      setNotice({ message: t("engineAdmin.userSignedOut"), tone: "success" });
    } catch (error_) {
      clientLogger.error(error_);
      setNotice({
        message: apiErrorMessage(error_, t("engineAdmin.userSignOutFailed")),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  const users = data?.users ?? [];

  return (
    <div class={layout.page}>
      {notice === null ? null : <Notice tone={notice.tone}>{notice.message}</Notice>}

      <div class={layout.row}>
        <qui-button variant="filled" onClick={openCreate}>
          {t("engineAdmin.createUser")}
        </qui-button>
      </div>

      {mounted ? (
        <form key={filterKey} class={layout.filters} onSubmit={search}>
          <qui-field>
            <qui-field-label>{t("engineAdmin.userSearch")}</qui-field-label>
            <qui-input
              id="engine-users-query"
              name="q"
              maxLength={MAX_EMAIL_ADDRESS_LENGTH}
              placeholder={t("engineAdmin.userSearchPlaceholder")}
              defaultValue={filters.query}
              onvaluechange={(event) => {
                setQueryValue(event.detail.value);
              }}
            />
          </qui-field>
          <qui-field>
            <qui-field-label>{t("engineAdmin.userSearchField")}</qui-field-label>
            <qui-select
              id="engine-users-field"
              name="field"
              defaultValue={[filters.field]}
              onvaluechange={(event) => {
                const value = event.detail.value[0];

                if (value === "email" || value === "name") {
                  setFieldValue(value);
                }
              }}
            >
              <qui-option value="email">{t("shared.email")}</qui-option>
              <qui-option value="name">{t("shared.name")}</qui-option>
            </qui-select>
          </qui-field>
          <qui-field>
            <qui-field-label>{t("engineAdmin.userRole")}</qui-field-label>
            <qui-select
              id="engine-users-role"
              name="role"
              defaultValue={[filters.role]}
              onvaluechange={(event) => {
                const value = event.detail.value[0] ?? "";

                if (
                  value === "" ||
                  value === USER_ROLE.user ||
                  value === USER_ROLE.admin ||
                  value === USER_ROLE.event_staff ||
                  value === USER_ROLE.event_checkin
                ) {
                  setRoleValue(value);
                }
              }}
            >
              <qui-option value="">{t("engineAdmin.allRoles")}</qui-option>
              {roles.map((value) => (
                <qui-option key={value} value={value}>
                  {roleLabel(value, t)}
                </qui-option>
              ))}
            </qui-select>
          </qui-field>
          <div class={layout.row}>
            <qui-button type="submit" variant="filled">
              {t("engineAdmin.userSearchAction")}
            </qui-button>
            <qui-button type="button" variant="outlined" onClick={clearFilters}>
              {t("shared.clear")}
            </qui-button>
          </div>
        </form>
      ) : null}

      <Dialog
        open={formMode !== null}
        title={formMode === "edit" ? t("engineAdmin.editUser") : t("engineAdmin.createUser")}
        onClose={() => {
          closeForm();
        }}
      >
        {formMode === null ? null : (
          <UserForm
            key={`${formMode}:${editing?.id ?? "new"}:${formKey}`}
            user={editing}
            roles={roles}
            busy={busy}
            onSubmit={(draft) => void saveUser(draft)}
            onCancel={closeForm}
          />
        )}
      </Dialog>

      <div class={panel()}>
        {error === null ? null : (
          <Notice tone="error">{apiErrorMessage(error, t("engineAdmin.userLoadFailed"))}</Notice>
        )}
        {!loading && error === null && users.length === 0 ? (
          <p class={text.muted}>{t("engineAdmin.noUsers")}</p>
        ) : null}
        {users.length > 0 ? (
          <DataTable
            columns={[
              { label: t("shared.name"), render: ({ name }) => name },
              { label: t("shared.email"), render: ({ email }) => email },
              { label: t("engineAdmin.userRole"), render: ({ role }) => roleLabel(role, t) },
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
                        openEdit(user);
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
        ) : null}
        <Pager
          page={currentPage}
          totalPages={totalPages}
          disabled={loading}
          onChange={(page) => {
            setFilters((current) => ({ ...current, page }));
          }}
        />
      </div>
      {confirmDialog}
    </div>
  );
}
