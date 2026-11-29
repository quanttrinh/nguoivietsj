/* oxlint-disable typescript/no-unsafe-type-assertion -- API bodies are parsed and asserted in tests. */
import { describe, expect, onTestFinished } from "vitest";

import { JSON_HEADERS, PASSWORD } from "../helpers/constants";
import { expectRow, parseJson } from "../helpers/http";
import { test, type ApiHarness } from "./harness";

type Role = "user" | "admin" | "event_staff" | "event_checkin";

interface UserDto {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: string;
}

interface ListBody {
  data?: { users?: UserDto[] };
}

interface CreateBody {
  data?: { user?: UserDto };
}

interface AppUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  created_at: number;
}

interface AccountRow {
  id: string;
  user_id: string;
  provider_id: string;
  password: string;
}

interface SessionRecord {
  session: { userId: string; token: string };
  user: { email: string; role: string };
}

async function sessionKeysForEmail(api: ApiHarness, email: string): Promise<string[]> {
  const rows = await api.db.app
    .prepare("SELECT s.token FROM session s JOIN user u ON u.id = s.user_id WHERE u.email = ?")
    .bind(email)
    .all<{ token: string }>();

  return rows.results.map((row) => row.token);
}

async function sessionRecordFor(api: ApiHarness, token: string): Promise<SessionRecord | null> {
  const row = await api.db.app
    .prepare(
      "SELECT s.token, s.user_id, u.email, u.role FROM session s JOIN user u ON u.id = s.user_id WHERE s.token = ?",
    )
    .bind(token)
    .first<{ token: string; user_id: string; email: string; role: string }>();

  return row === null
    ? null
    : {
        session: { userId: row.user_id, token: row.token },
        user: { email: row.email, role: row.role },
      };
}

async function userIdFor(api: ApiHarness, email: string) {
  const row = await api.db.app
    .prepare("SELECT id FROM user WHERE email = ?")
    .bind(email)
    .first<{ id: string }>();

  return expectRow(row).id;
}

async function userRowFor(api: ApiHarness, id: string): Promise<AppUserRow> {
  return expectRow(
    await api.db.app
      .prepare("SELECT id, name, email, role, created_at FROM user WHERE id = ?")
      .bind(id)
      .first<AppUserRow>(),
  );
}

async function createUser(
  api: ApiHarness,
  details: { email: string; name: string; role: Role },
): Promise<UserDto> {
  const response = await api.request("/api/admin/users", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ ...details, password: PASSWORD }),
  });

  expect(response.status).toBe(201);
  const body = await parseJson<CreateBody>(response);
  return expectRow(body.data?.user);
}

/** Delete a provisioned user while the acting admin session is still installed. */
function deleteOnTestFinished(api: ApiHarness, id: string) {
  onTestFinished(async () => {
    await api.request(`/api/admin/users/${id}`, { method: "DELETE" });
  });
}

test.beforeAll(async ({ api }) => {
  await api.signIn("admin@example.com");
});

describe("admin user management writes through to the app database", () => {
  test.for([
    { role: "user", name: "Plain User" },
    { role: "event_staff", name: "Staff Member" },
    { role: "event_checkin", name: "Check-in Clerk" },
  ] as const)(
    "persists a $role user row and a hashed credential account",
    async (roleCase, { api }) => {
      const email = `db-create-${roleCase.role}-${Date.now()}@example.com`;
      const dto = await createUser(api, { email, name: roleCase.name, role: roleCase.role });
      deleteOnTestFinished(api, dto.id);

      expect(dto).toMatchObject({ name: roleCase.name, email, role: roleCase.role });
      expect(await userRowFor(api, dto.id)).toMatchObject({
        id: dto.id,
        name: roleCase.name,
        email,
        role: roleCase.role,
      });

      const account = expectRow(
        await api.db.app
          .prepare("SELECT id, user_id, provider_id, password FROM account WHERE user_id = ?")
          .bind(dto.id)
          .first<AccountRow>(),
      );

      expect(account).toMatchObject({ user_id: dto.id, provider_id: "credential" });
      expect(account.password).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/u);
      expect(account.password).not.toContain(PASSWORD);
    },
  );

  test("searching a created email returns a DTO that matches its D1 row", async ({ api }) => {
    const email = `db-search-${Date.now()}@example.com`;
    const dto = await createUser(api, { email, name: "Searchable", role: "user" });
    deleteOnTestFinished(api, dto.id);

    const response = await api.request(`/api/admin/users?q=${encodeURIComponent(email)}`);
    expect(response.status).toBe(200);
    const body = await parseJson<ListBody>(response);

    expect(body.data?.users).toHaveLength(1);
    const listed = expectRow(body.data?.users?.[0]);
    expect(listed).toMatchObject(dto);

    const row = await userRowFor(api, dto.id);
    expect(listed).toMatchObject({
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      createdAt: new Date(row.created_at).toISOString(),
    });
  });

  test("patching a name and role changes D1 and the next admin list shows the new values", async ({
    api,
  }) => {
    const email = `db-patch-${Date.now()}@example.com`;
    const dto = await createUser(api, { email, name: "Before", role: "user" });
    deleteOnTestFinished(api, dto.id);

    const response = await api.request(`/api/admin/users/${dto.id}`, {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ name: "After", role: "event_checkin" }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ data: { updated: true } });
    expect(await userRowFor(api, dto.id)).toMatchObject({
      name: "After",
      role: "event_checkin",
      email,
    });

    const list = await parseJson<ListBody>(
      await api.request("/api/admin/users?role=event_checkin"),
    );

    expect(list.data?.users?.map((user) => user.id)).toContain(dto.id);
    expect(expectRow(list.data?.users?.find((user) => user.id === dto.id))).toMatchObject({
      name: "After",
      role: "event_checkin",
    });
  });
});

describe("seeded admin session is stored in D1", () => {
  test("the seeded admin enrollment and session are stored in D1", async ({ api }) => {
    const adminId = await userIdFor(api, "admin@example.com");
    const adminRow = await userRowFor(api, adminId);
    expect(adminRow.role).toBe("admin");

    const keys = await sessionKeysForEmail(api, "admin@example.com");
    expect(keys.length).toBeGreaterThan(0);
    expect(await sessionRecordFor(api, expectRow(keys[0]))).toMatchObject({
      session: { userId: adminId },
      user: { email: "admin@example.com", role: "admin" },
    });

    const response = await api.request("/api/admin/users");
    expect(response.status).toBe(200);
  });
});

describe("session lifecycle is persisted in the D1 session table", () => {
  test("signing out removes the D1 session and later requests see no session", async ({ api }) => {
    onTestFinished(() => {
      api.clearSession();
    });

    const email = "staff@example.com";
    await api.signIn(email);

    const staffId = await userIdFor(api, email);
    const staffRow = await userRowFor(api, staffId);
    expect(staffRow.role).toBe("event_staff");

    const keys = await sessionKeysForEmail(api, email);
    expect(keys).toHaveLength(1);
    const sessionKey = expectRow(keys[0]);
    const record = await sessionRecordFor(api, sessionKey);
    expect(record).toMatchObject({
      session: { userId: staffId, token: sessionKey },
      user: { email, role: "event_staff" },
    });

    const signOut = await api.request("/api/auth/sign-out", { method: "POST" });
    expect(signOut.status).toBe(200);
    await expect(signOut.json()).resolves.toMatchObject({ success: true });

    expect(await sessionRecordFor(api, sessionKey)).toBeNull();
    expect(await sessionKeysForEmail(api, email)).toHaveLength(0);

    // The harness still holds the signed-out cookie; the API must reject it.
    const afterSignOut = await api.request("/api/admin/users");
    expect(afterSignOut.status).toBe(401);
    await expect(afterSignOut.json()).resolves.toMatchObject({
      error: { code: "unauthorized" },
    });
  });
});
