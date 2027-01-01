import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { TEXT_ENCODER } from "~/platform/utils/text-coding";
import { newId } from "~/platform/utils/uuid";

import type { CodesTable } from "./tables";

const MINUTE_MS = 60_000;
const CODE_LENGTH = 6;

export const CODE_POLICY = {
  ttlMs: 10 * MINUTE_MS,
  resendMs: MINUTE_MS,
  dailyWindowMs: 24 * 60 * MINUTE_MS,
  dailyMax: 10,
  maxAttempts: 5,
} as const;

/** `unavailable` means there is no usable code, so a new one is needed. */
export type CodeResult = "ok" | "invalid" | "locked" | "unavailable";

const HMAC_ALGORITHM = { name: "HMAC", hash: "SHA-256" } as const;
const hmacKeys = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  const cached = hmacKeys.get(secret);

  if (cached !== undefined) {
    return cached;
  }

  const imported = crypto.subtle
    .importKey("raw", TEXT_ENCODER.encode(secret), HMAC_ALGORITHM, false, ["sign"])
    .catch((error: unknown) => {
      hmacKeys.delete(secret);
      throw error;
    });
  hmacKeys.set(secret, imported);

  return imported;
}

/** A keyed hash, because a plain hash of six digits is quick to reverse. */
async function hashCode(secret: string, subjectId: string, code: string): Promise<string> {
  const key = await hmacKey(secret);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    TEXT_ENCODER.encode(`${subjectId}:${code}`),
  );

  return new Uint8Array(signature).toHex();
}

function randomCode(): string {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));

  return String(value % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, "0");
}

/** Save a new code and return it, or null when the subject must wait. */
export async function issueCode(
  db: DrizzleD1Database,
  codes: CodesTable,
  secret: string,
  subjectId: string,
): Promise<string | null> {
  const code = randomCode();
  const codeHash = await hashCode(secret, subjectId, code);
  const now = Date.now();
  const inserted = await db.all(sql`
    INSERT INTO ${codes} (id, subject_id, code_hash, expires_at, created_at)
    SELECT ${newId()}, ${subjectId}, ${codeHash}, ${now + CODE_POLICY.ttlMs}, ${now}
    WHERE NOT EXISTS (
      SELECT 1 FROM ${codes}
      WHERE subject_id = ${subjectId} AND consumed_at IS NULL
        AND created_at > ${now - CODE_POLICY.resendMs}
    ) AND (
      SELECT count(*) FROM ${codes}
      WHERE subject_id = ${subjectId} AND created_at > ${now - CODE_POLICY.dailyWindowMs}
    ) < ${CODE_POLICY.dailyMax}
    RETURNING id
  `);

  return inserted.length === 1 ? code : null;
}

/** Count the attempt and check the code in one statement, so parallel guesses can't skip the limit. */
export async function verifyCode(
  db: DrizzleD1Database,
  codes: CodesTable,
  secret: string,
  subjectId: string,
  code: string,
): Promise<CodeResult> {
  const codeHash = await hashCode(secret, subjectId, code);
  const now = new Date();
  const latest = db
    .select({ id: codes.id })
    .from(codes)
    .where(eq(codes.subjectId, subjectId))
    .orderBy(desc(codes.createdAt), desc(codes.id))
    .limit(1);
  const [attempt] = await db
    .update(codes)
    .set({
      attempts: sql`${codes.attempts} + 1`,
      consumedAt: sql`CASE WHEN ${codes.codeHash} = ${codeHash} THEN ${now.getTime()} END`,
    })
    .where(
      and(
        eq(codes.id, latest),
        isNull(codes.consumedAt),
        lt(codes.attempts, CODE_POLICY.maxAttempts),
        gt(codes.expiresAt, now),
      ),
    )
    .returning({ attempts: codes.attempts, consumedAt: codes.consumedAt });

  if (attempt === undefined) {
    return "unavailable";
  }

  if (attempt.consumedAt !== null) {
    return "ok";
  }

  return attempt.attempts >= CODE_POLICY.maxAttempts ? "locked" : "invalid";
}
