import { and, eq, gt, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { TEXT_ENCODER } from "~/platform/utils/text-coding";

import type { SessionsTable } from "./tables";

const TOKEN_BYTES = 32;

export interface SessionPolicy {
  ttlMs: number;
  /** Extend a session in use at most this often. Omit for a fixed lifetime. */
  renewEveryMs?: number;
}

export interface NewSession {
  token: string;
  expiresAt: Date;
}

/** A plain hash is enough here, because the token is 256 random bits. */
export async function hashToken(token: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", TEXT_ENCODER.encode(token));

  return new Uint8Array(hash).toHex();
}

/** Make a session to save, for callers that save it with other changes. */
export async function newSession(
  policy: SessionPolicy,
): Promise<{ session: NewSession; tokenHash: string }> {
  const token = crypto
    .getRandomValues(new Uint8Array(TOKEN_BYTES))
    .toBase64({ alphabet: "base64url", omitPadding: true });
  const expiresAt = new Date(Date.now() + policy.ttlMs);

  return { session: { token, expiresAt }, tokenHash: await hashToken(token) };
}

export async function createSession(
  db: DrizzleD1Database,
  sessions: SessionsTable,
  policy: SessionPolicy,
  subjectId: string,
): Promise<NewSession> {
  const { session, tokenHash } = await newSession(policy);
  await db.insert(sessions).values({ tokenHash, subjectId, expiresAt: session.expiresAt });

  return session;
}

/** Matches the unexpired session for a token. Join it with whoever the session belongs to. */
export async function isSession(sessions: SessionsTable, token: string): Promise<SQL | undefined> {
  return and(eq(sessions.tokenHash, await hashToken(token)), gt(sessions.expiresAt, new Date()));
}

/** Extend a session in use when the policy says it is time. Returns when it now ends. */
export async function renewSession(
  db: DrizzleD1Database,
  sessions: SessionsTable,
  { renewEveryMs = Infinity, ttlMs }: SessionPolicy,
  { expiresAt, token }: NewSession,
): Promise<Date> {
  const renewed = new Date(Date.now() + ttlMs);

  if (renewed.getTime() - expiresAt.getTime() < renewEveryMs) {
    return expiresAt;
  }

  await db
    .update(sessions)
    .set({ expiresAt: renewed })
    .where(await isSession(sessions, token));

  return renewed;
}

export async function revokeSession(
  db: DrizzleD1Database,
  sessions: SessionsTable,
  token: string,
): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, await hashToken(token)));
}
