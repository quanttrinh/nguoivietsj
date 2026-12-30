import { eq } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { staffCodes, staffSessions } from "~/features/auth/server/db/access";
import { CODE_POLICY, issueCode, verifyCode } from "~/platform/server/access/codes";
import {
  createSession,
  findSession,
  revokeSession,
  revokeSessions,
} from "~/platform/server/access/sessions";
import { user } from "~/platform/server/db/user";

import { applyMigrations } from "../helpers/d1";

const MIGRATIONS = import.meta.glob<string>("../../../drizzle/main/*/migration.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});
const SECRET = "test-secret";
const STAFF = "staff-1";
const DAY_MS = 24 * 60 * 60_000;
const START = new Date("2027-01-01T00:00:00Z");
const POLICY = { ttlMs: 7 * DAY_MS, renewEveryMs: DAY_MS };

let mf: Miniflare;
let db: DrizzleD1Database;

const issue = () => issueCode(db, staffCodes, SECRET, STAFF);
const verify = (code: string) => verifyCode(db, staffCodes, SECRET, STAFF, code);
const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

async function issued(): Promise<string> {
  const code = await issue();

  if (code === null) {
    throw new Error("Expected a code");
  }

  return code;
}

/** Return distinct six-digit codes that differ from the right one. */
function wrongCodes(code: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) =>
    String((Number(code) + index + 1) % 1_000_000).padStart(6, "0"),
  );
}

beforeAll(async () => {
  mf = new Miniflare({
    modules: true,
    script: "export default {}",
    compatibilityDate: "2026-08-06",
    d1Databases: ["DB"],
  });
  const d1 = await mf.getD1Database("DB");
  await applyMigrations(d1, MIGRATIONS);
  db = drizzle(d1);
});

afterAll(() => mf.dispose());

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: START });
  await db.delete(user);
  await db.insert(user).values({ id: STAFF, name: "Staff", email: "staff@example.com" });

  return () => vi.useRealTimers();
});

describe("emailed codes", () => {
  it("accepts the right code once", async () => {
    const code = await issued();

    expect(code).toMatch(/^\d{6}$/u);
    expect(await verify(code)).toBe("ok");
    expect(await verify(code)).toBe("unavailable");
  });

  it("stores a hash that depends on the secret", async () => {
    const code = await issued();
    const [row] = await db.select().from(staffCodes);

    expect(row?.codeHash).toMatch(/^[0-9a-f]{64}$/u);
    expect(await verifyCode(db, staffCodes, "other-secret", STAFF, code)).toBe("invalid");
  });

  it("locks the code after five wrong guesses", async () => {
    const code = await issued();
    const results: string[] = [];

    for (const guess of wrongCodes(code, CODE_POLICY.maxAttempts)) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- the order of guesses matters.
      results.push(await verify(guess));
    }

    expect(results).toEqual(["invalid", "invalid", "invalid", "invalid", "locked"]);
    expect(await verify(code)).toBe("unavailable");
  });

  it("checks at most five of many simultaneous guesses", async () => {
    const code = await issued();
    const results = await Promise.all(wrongCodes(code, 50).map((guess) => verify(guess)));

    expect(results.filter((result) => result !== "unavailable")).toHaveLength(5);
    expect(await verify(code)).toBe("unavailable");
  });

  it("accepts a code once when it is sent twice at the same time", async () => {
    const code = await issued();
    const results = await Promise.all([verify(code), verify(code)]);

    expect(results.toSorted()).toEqual(["ok", "unavailable"]);
  });

  it("expires after ten minutes", async () => {
    const code = await issued();
    wait(CODE_POLICY.ttlMs);

    expect(await verify(code)).toBe("unavailable");
  });

  it("limits resends, even when requested at the same time", async () => {
    const codes = await Promise.all([issue(), issue(), issue()]);
    expect(codes.filter((code) => code !== null)).toHaveLength(1);

    wait(CODE_POLICY.resendMs);
    expect(await issue()).not.toBeNull();
  });

  it("stops accepting an older code after a resend", async () => {
    const first = await issued();
    wait(CODE_POLICY.resendMs);
    const second = await issued();

    expect(second).not.toBe(first);
    expect(await verify(first)).toBe("invalid");
    expect(await verify(second)).toBe("ok");
  });

  it("limits codes per day", async () => {
    for (let count = 0; count < CODE_POLICY.dailyMax; count += 1) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- each code depends on the one before.
      expect(await issue()).not.toBeNull();
      wait(CODE_POLICY.resendMs);
    }

    expect(await issue()).toBeNull();
    wait(DAY_MS);
    expect(await issue()).not.toBeNull();
  });
});

describe("sessions", () => {
  it("finds a session by its token and stores only the hash", async () => {
    const { token } = await createSession(db, staffSessions, POLICY, STAFF);
    const [row] = await db.select().from(staffSessions);

    expect(row?.tokenHash).not.toBe(token);
    expect(await findSession(db, staffSessions, POLICY, token)).toMatchObject({ subjectId: STAFF });
    expect(await findSession(db, staffSessions, POLICY, `${token}x`)).toBeNull();
  });

  it("extends a session in use, at most once a day", async () => {
    const { token, expiresAt } = await createSession(db, staffSessions, POLICY, STAFF);
    wait(DAY_MS - 1);
    const early = await findSession(db, staffSessions, POLICY, token);
    expect(early?.expiresAt).toEqual(expiresAt);

    wait(1);
    await findSession(db, staffSessions, POLICY, token);
    wait(POLICY.ttlMs - 1);
    expect(await findSession(db, staffSessions, POLICY, token)).not.toBeNull();
  });

  it("expires a session with a fixed lifetime", async () => {
    const fixed = { ttlMs: DAY_MS };
    const { token } = await createSession(db, staffSessions, fixed, STAFF);
    wait(DAY_MS - 1);
    expect(await findSession(db, staffSessions, fixed, token)).not.toBeNull();

    wait(1);
    expect(await findSession(db, staffSessions, fixed, token)).toBeNull();
  });

  it("signs out one device or all of them", async () => {
    const [first, second, third] = await Promise.all([
      createSession(db, staffSessions, POLICY, STAFF),
      createSession(db, staffSessions, POLICY, STAFF),
      createSession(db, staffSessions, POLICY, STAFF),
    ]);
    await revokeSession(db, staffSessions, first.token);
    expect(await findSession(db, staffSessions, POLICY, first.token)).toBeNull();
    expect(await findSession(db, staffSessions, POLICY, second.token)).not.toBeNull();

    await revokeSessions(db, staffSessions, STAFF);
    expect(await findSession(db, staffSessions, POLICY, third.token)).toBeNull();
  });

  it("ends with the account", async () => {
    const { token } = await createSession(db, staffSessions, POLICY, STAFF);
    await issue();
    await db.delete(user).where(eq(user.id, STAFF));

    expect(await findSession(db, staffSessions, POLICY, token)).toBeNull();
    expect(await db.select().from(staffCodes)).toEqual([]);
  });
});
