// @boundary server
import { eq } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";

import { staffCodes } from "~/features/auth/server/db/access";
import { CODE_POLICY, issueCode, verifyCode } from "~/platform/server/access/codes";
import { user } from "~/platform/server/db/user";
import { createEmailSender } from "~/platform/server/email";

const FROM = { local: "no-reply", name: "Người Việt SJ" } as const;

async function staffIdFor(db: DrizzleD1Database, email: string): Promise<string | null> {
  const [staff] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));

  return staff?.id ?? null;
}

/** Email a code when the address belongs to staff and they aren't asking too often. */
export async function sendSignInCode(env: Env, email: string): Promise<void> {
  const db = drizzle(env.DB);
  const staffId = await staffIdFor(db, email);

  if (staffId === null) {
    return;
  }

  const code = await issueCode(db, staffCodes, env.AUTH_SECRET, staffId);

  if (code === null) {
    return;
  }

  const sender = createEmailSender(env, { signInCode: env.MAILTRAP_TEMPLATE_SIGN_IN_CODE }, FROM);
  await sender.sendTemplate("signInCode", email, {
    code,
    expires_minutes: CODE_POLICY.ttlMs / 60_000,
  });
}

/** Return the staff ID for a correct code. Every failure looks the same to the caller. */
export async function checkSignInCode(
  env: Env,
  email: string,
  code: string,
): Promise<string | null> {
  const db = drizzle(env.DB);
  const staffId = await staffIdFor(db, email);

  if (staffId === null) {
    return null;
  }

  const result = await verifyCode(db, staffCodes, env.AUTH_SECRET, staffId, code);

  return result === "ok" ? staffId : null;
}
