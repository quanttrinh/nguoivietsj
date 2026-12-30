// @boundary server
import { and, eq, gt } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import {
  STATUS_CODE_DAILY_MAX,
  STATUS_LINK_TTL_MS,
  STATUS_SESSION_TTL_MS,
} from "~/features/events/domain/status";
import { registrations } from "~/features/events/server/db/registrations";
import { statusCodes, statusSessions } from "~/features/events/server/db/status";
import {
  CODE_POLICY,
  issueCode,
  verifyCode,
  type CodeResult,
} from "~/platform/server/access/codes";
import {
  createSession,
  findSession,
  type NewSession,
  type SessionPolicy,
} from "~/platform/server/access/sessions";

/** Emailed links last long enough to cover most events. */
export const STATUS_LINK_POLICY: SessionPolicy = { ttlMs: STATUS_LINK_TTL_MS };
const CODE_SESSION_POLICY: SessionPolicy = { ttlMs: STATUS_SESSION_TTL_MS };

/** Make a code when the email matches the registration and the limits allow it. */
export async function issueStatusCode(
  env: Env,
  db: DrizzleD1Database,
  { email, registrationId }: { email: string; registrationId: string },
): Promise<string | null> {
  const dayAgo = new Date(Date.now() - CODE_POLICY.dailyWindowMs);
  const isMatch = and(eq(registrations.id, registrationId), eq(registrations.email, email));
  const [matches, issued] = await Promise.all([
    db.$count(registrations, isMatch),
    db.$count(statusCodes, gt(statusCodes.createdAt, dayAgo)),
  ]);

  return matches === 0 || issued >= STATUS_CODE_DAILY_MAX
    ? null
    : issueCode(db, statusCodes, env.AUTH_SECRET, registrationId);
}

export async function openStatusWithCode(
  env: Env,
  db: DrizzleD1Database,
  { code, registrationId }: { code: string; registrationId: string },
): Promise<{ result: CodeResult; session: NewSession | null }> {
  const result = await verifyCode(db, statusCodes, env.AUTH_SECRET, registrationId, code);

  return {
    result,
    session:
      result === "ok"
        ? await createSession(db, statusSessions, CODE_SESSION_POLICY, registrationId)
        : null,
  };
}

/** Find which registration a status link or cookie opens. */
export async function findStatusAccess(
  db: DrizzleD1Database,
  token: string,
): Promise<{ registrationId: string; eventId: string; expiresAt: Date } | null> {
  const session = await findSession(db, statusSessions, STATUS_LINK_POLICY, token);

  if (session === null) {
    return null;
  }

  const [registration] = await db
    .select({ registrationId: registrations.id, eventId: registrations.eventId })
    .from(registrations)
    .where(eq(registrations.id, session.subjectId));

  return registration === undefined ? null : { ...registration, expiresAt: session.expiresAt };
}
