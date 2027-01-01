import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { staffCodes } from "~/features/auth/server/db/access";
import { user } from "~/features/auth/server/db/user";
import type { Locale } from "~/platform/i18n/locales";
import { issueCode, verifyCode } from "~/platform/server/access/codes";
import { dbFor } from "~/platform/server/db/context";
import { sendEmail } from "~/platform/server/email";
import { codeEmail } from "~/platform/server/email/code-email";

const FROM = { local: "no-reply", name: "Người Việt SJ" } as const;

async function staffIdFor(db: DrizzleD1Database, email: string): Promise<string | null> {
  const [staff] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));

  return staff?.id ?? null;
}

/** Email a code when the address belongs to staff and they aren't asking too often. */
export async function sendSignInCode(env: Env, email: string, locale: Locale): Promise<void> {
  const db = dbFor(env.DB);
  const staffId = await staffIdFor(db, email);

  if (staffId === null) {
    return;
  }

  const code = await issueCode(db, staffCodes, env.AUTH_SECRET, staffId);

  if (code === null) {
    return;
  }

  await sendEmail(env, {
    from: FROM,
    to: email,
    content: codeEmail(locale, code),
  });
}

/** Return the staff ID for a correct code. Every failure looks the same to the caller. */
export async function checkSignInCode(
  env: Env,
  email: string,
  code: string,
): Promise<string | null> {
  const db = dbFor(env.DB);
  const staffId = await staffIdFor(db, email);

  if (staffId === null) {
    return null;
  }

  const result = await verifyCode(db, staffCodes, env.AUTH_SECRET, staffId, code);

  return result === "ok" ? staffId : null;
}
