import { drizzle } from "drizzle-orm/d1";
import { describe, expect } from "vitest";

import { findStaff, updateStaff } from "~/features/auth/server/staff";

import { JSON_HEADERS } from "../helpers/constants";
import { errorCodeOf, expectRow, parseJson, statusOf } from "../helpers/http";
import { test, type ApiHarness } from "./harness";

const ADMIN = "admin@example.com";
const STAFF = "staff@example.com";

interface Account {
  id: string;
  name: string;
  email: string;
  permissions: string[];
  createdAt: string;
}

interface ListBody {
  data: { users: Account[] };
  meta: { pagination: { page: number; total: number; totalPages: number } };
}

function send(api: ApiHarness, method: string, path = "", body?: unknown): Promise<Response> {
  return api.request(`/api/admin/users${path}`, {
    method,
    ...(body === undefined ? {} : { headers: JSON_HEADERS, body: JSON.stringify(body) }),
  });
}

async function list(api: ApiHarness, query = ""): Promise<ListBody> {
  const response = await send(api, "GET", query);
  expect(response.status).toBe(200);

  return parseJson<ListBody>(response);
}

async function create(api: ApiHarness, details: Partial<Account> = {}): Promise<Account> {
  const response = await send(api, "POST", "", {
    name: "New Person",
    email: `${crypto.randomUUID()}@example.com`,
    permissions: ["registrations"],
    ...details,
  });
  expect(response.status).toBe(201);

  const body = await parseJson<{ data: { user: Account } }>(response);

  return body.data.user;
}

async function find(api: ApiHarness, email: string): Promise<Account> {
  const body = await list(api, `?q=${encodeURIComponent(email)}`);

  return expectRow(body.data.users[0]);
}

async function sessionCount(api: ApiHarness, id: string): Promise<number> {
  const row = await api.db
    .prepare("SELECT count(*) AS total FROM staff_sessions WHERE subject_id = ?")
    .bind(id)
    .first<{ total: number }>();

  return expectRow(row).total;
}

test.beforeEach(async ({ api }) => {
  await api.signIn(ADMIN);
});

describe("staff list", () => {
  test("searches and counts", async ({ api }) => {
    const all = await list(api);
    const byName = await list(api, "?field=name&q=%20ADMIN%20");
    const wildcard = await list(api, "?q=%25");

    expect(all.meta.pagination).toMatchObject({ page: 1, totalPages: 1 });
    expect(all.data.users).toHaveLength(all.meta.pagination.total);
    expect(byName.data.users.map((user) => user.email)).toEqual([ADMIN]);
    expect(wildcard.data.users).toEqual([]);
  });

  test("returns an empty page past the end", async ({ api }) => {
    const body = await list(api, "?page=99");

    expect(body.data.users).toEqual([]);
  });

  test.for(["page=0", "page=abc", "field=phone"])("rejects ?%s", async (query, { api }) => {
    expect(await statusOf(send(api, "GET", `?${query}`))).toBe(400);
  });
});

describe("staff changes", () => {
  test("creates an account with a lowercase email", async ({ api }) => {
    const email = `${crypto.randomUUID()}@Example.com`;
    const account = await create(api, { email, permissions: ["checkIn"] });

    expect(account).toMatchObject({ email: email.toLowerCase(), permissions: ["checkIn"] });
    expect(Date.parse(account.createdAt)).not.toBeNaN();
  });

  test("refuses an email that is already used", async ({ api }) => {
    const { id } = await create(api);
    const created = await send(api, "POST", "", { name: "X", email: STAFF, permissions: [] });
    const updated = await send(api, "PATCH", `/${id}`, { email: STAFF.toUpperCase() });

    expect([created.status, updated.status]).toEqual([409, 409]);
    expect(await errorCodeOf(updated)).toBe("user_exists");
  });

  test("keeps sessions unless the email changes", async ({ api }) => {
    const { id, email } = await create(api);
    const changes = [
      [{ name: "Renamed", email }, 1],
      [{ permissions: ["checkIn"] }, 2],
      [{ email: `${crypto.randomUUID()}@example.com` }, 0],
    ] as const;
    let current = email;

    for (const [change, remaining] of changes) {
      await api.signIn(current);
      await api.signIn(ADMIN);
      const response = await send(api, "PATCH", `/${id}`, change);
      expect(response.status).toBe(200);
      expect(await sessionCount(api, id)).toBe(remaining);
      current = "email" in change ? change.email : current;
    }
  });

  test("changes only what was asked, even from an old copy of the account", async ({ api }) => {
    const db = drizzle(api.db);
    const { id } = await create(api);
    const old = await findStaff(db, id);
    expect.assert(old !== null);
    await send(api, "PATCH", `/${id}`, { permissions: [] });
    await updateStaff(db, old, { name: "Renamed" });

    expect(await findStaff(db, id)).toMatchObject({ name: "Renamed", permissions: [] });
  });

  test("signs someone out everywhere", async ({ api }) => {
    const { id, email } = await create(api);
    await api.signIn(email);
    await api.signIn(email);
    await api.signIn(ADMIN);

    expect(await sessionCount(api, id)).toBe(2);
    expect(await statusOf(send(api, "DELETE", `/${id}/sessions`))).toBe(200);
    expect(await sessionCount(api, id)).toBe(0);
  });

  test("removes an account with its sessions", async ({ api }) => {
    const { id, email } = await create(api);
    await api.signIn(email);
    await api.signIn(ADMIN);

    expect(await statusOf(send(api, "DELETE", `/${id}`))).toBe(200);
    expect(await sessionCount(api, id)).toBe(0);
    expect(await statusOf(send(api, "DELETE", `/${id}`))).toBe(404);
    expect(await statusOf(send(api, "PATCH", `/${id}`, { name: "Gone" }))).toBe(404);
  });

  test("records staff permission changes in staff_audit_log", async ({ api }) => {
    const admin = await find(api, ADMIN);
    const email = `${crypto.randomUUID()}@example.com`;
    const created = await create(api, { email, permissions: ["registrations"] });

    // Duplicate email should not add an audit row.
    expect(await statusOf(send(api, "POST", "", { name: "Dup", email, permissions: [] }))).toBe(
      409,
    );

    // Renaming or keeping the same permission set should not add an audit row.
    expect(await statusOf(send(api, "PATCH", `/${created.id}`, { name: "Renamed" }))).toBe(200);
    expect(
      await statusOf(send(api, "PATCH", `/${created.id}`, { permissions: ["registrations"] })),
    ).toBe(200);

    // Rejected email conflict should not add an audit row.
    expect(
      await statusOf(
        send(api, "PATCH", `/${created.id}`, { email: STAFF, permissions: ["checkIn"] }),
      ),
    ).toBe(409);

    // Permission change should be recorded.
    expect(
      await statusOf(
        send(api, "PATCH", `/${created.id}`, { permissions: ["checkIn", "payments"] }),
      ),
    ).toBe(200);

    // Removing the account should record the final permissions and clear target_id.
    expect(await statusOf(send(api, "DELETE", `/${created.id}`))).toBe(200);
    expect(await statusOf(send(api, "DELETE", `/${created.id}`))).toBe(404);

    const { results } = await api.db
      .prepare(
        "SELECT actor_id, target_id, action, details FROM staff_audit_log WHERE json_extract(details, '$.email') = ? ORDER BY rowid ASC",
      )
      .bind(email)
      .all<{
        actor_id: string | null;
        target_id: string | null;
        action: string;
        details: string;
      }>();

    expect(
      results.map((row) => ({
        actorId: row.actor_id,
        targetId: row.target_id,
        action: row.action,
        details: JSON.parse(row.details) as Record<string, unknown>,
      })),
    ).toEqual([
      {
        actorId: admin.id,
        targetId: null,
        action: "staff_created",
        details: { email, permissions: ["registrations"] },
      },
      {
        actorId: admin.id,
        targetId: null,
        action: "staff_permissions_changed",
        details: { email, before: ["registrations"], after: ["checkIn", "payments"] },
      },
      {
        actorId: admin.id,
        targetId: null,
        action: "staff_removed",
        details: { email, permissions: ["checkIn", "payments"] },
      },
    ]);
  });

  test("lets people rename themselves, but not change their own permissions or delete themselves", async ({
    api,
  }) => {
    const { id, name, permissions } = await find(api, ADMIN);
    const renamed = await send(api, "PATCH", `/${id}`, {
      name,
      email: ADMIN,
      permissions: permissions.toReversed(),
    });
    const demoted = await send(api, "PATCH", `/${id}`, { permissions: ["staff"] });
    const removed = await send(api, "DELETE", `/${id}`);

    expect(renamed.status).toBe(200);
    expect(await errorCodeOf(demoted)).toBe("cannot_change_own_permissions");
    expect(await errorCodeOf(removed)).toBe("cannot_delete_own_account");
  });

  test.for([
    { name: "", email: "x@example.com", permissions: [] },
    { name: "X", permissions: [] },
    { name: "X", email: "bad", permissions: [] },
    { name: "X", email: "x@example.com", permissions: ["everything"] },
    {},
  ])("rejects creating %o", async (body, { api }) => {
    expect(await statusOf(send(api, "POST", "", body))).toBe(400);
  });

  test.for([{}, { name: "x".repeat(201) }, { email: "bad" }, { permissions: ["everything"] }])(
    "rejects updating with %o",
    async (body, { api }) => {
      expect(await statusOf(send(api, "PATCH", "/any", body))).toBe(400);
    },
  );
});

describe("staff permissions", () => {
  const ROUTES = [
    ["GET", ""],
    ["POST", ""],
    ["PATCH", "/any"],
    ["DELETE", "/any/sessions"],
    ["DELETE", "/any"],
  ] as const;

  test.for(ROUTES)("%s %s needs the staff permission", async ([method, path], { api }) => {
    api.clearSession();
    const signedOut = await send(api, method, path);
    await api.signIn(STAFF);
    const staff = await send(api, method, path);

    expect([signedOut.status, staff.status]).toEqual([401, 403]);
  });
});
