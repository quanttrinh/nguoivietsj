// @boundary server
import { and, eq, gt } from "drizzle-orm";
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

export interface Session {
  subjectId: string;
  expiresAt: Date;
}

/** A plain hash is enough here, because the token is 256 random bits. */
async function hashToken(token: string): Promise<string> {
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

/** Return the session for a token, extending it when the policy allows. */
export async function findSession(
  db: DrizzleD1Database,
  sessions: SessionsTable,
  policy: SessionPolicy,
  token: string,
): Promise<Session | null> {
  const now = Date.now();
  const active = and(
    eq(sessions.tokenHash, await hashToken(token)),
    gt(sessions.expiresAt, new Date(now)),
  );
  const [session] = await db
    .select({ subjectId: sessions.subjectId, expiresAt: sessions.expiresAt })
    .from(sessions)
    .where(active);

  if (session === undefined) {
    return null;
  }

  const renewed = new Date(now + policy.ttlMs);
  const elapsed = renewed.getTime() - session.expiresAt.getTime();

  if (policy.renewEveryMs === undefined || elapsed < policy.renewEveryMs) {
    return session;
  }

  await db.update(sessions).set({ expiresAt: renewed }).where(active);

  return { ...session, expiresAt: renewed };
}

export async function revokeSession(
  db: DrizzleD1Database,
  sessions: SessionsTable,
  token: string,
): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, await hashToken(token)));
}

/** Sign one subject out everywhere. */
export async function revokeSessions(
  db: DrizzleD1Database,
  sessions: SessionsTable,
  subjectId: string,
): Promise<void> {
  await db.delete(sessions).where(eq(sessions.subjectId, subjectId));
}
