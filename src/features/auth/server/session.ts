import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { CookieOptions } from "hono/utils/cookie";

import { abilityFor, type StaffAbility } from "~/features/auth/server/ability";
import { staffSessions } from "~/features/auth/server/db/access";
import { user } from "~/features/auth/server/db/user";
import {
  createSession,
  isSession,
  renewSession,
  revokeSession,
  type NewSession,
  type SessionPolicy,
} from "~/platform/server/access/sessions";

const DAY_MS = 24 * 60 * 60_000;

export const STAFF_SESSION_POLICY: SessionPolicy = { ttlMs: 7 * DAY_MS, renewEveryMs: DAY_MS };

export interface Staff {
  id: string;
  name: string;
  email: string;
}

export interface StaffSession {
  staff: Staff;
  ability: StaffAbility;
  session: NewSession;
}

/** The `__Host-` prefix needs HTTPS, so plain HTTP development uses another name. */
function cookieSettings(ctx: Context): { name: string; options: CookieOptions } {
  const secure = URL.parse(ctx.req.url)?.protocol !== "http:";

  return {
    name: secure ? "__Host-staff_session" : "staff_session",
    options: { httpOnly: true, sameSite: "Strict", path: "/", secure },
  };
}

export function saveSessionCookie(ctx: Context, { token, expiresAt }: NewSession): void {
  const { name, options } = cookieSettings(ctx);
  setCookie(ctx, name, token, { ...options, expires: expiresAt });
}

export async function startStaffSession(ctx: Context<HonoEnv>, staffId: string): Promise<void> {
  const db = drizzle(ctx.env.DB);
  saveSessionCookie(ctx, await createSession(db, staffSessions, STAFF_SESSION_POLICY, staffId));
}

export async function endStaffSession(ctx: Context<HonoEnv>): Promise<void> {
  const { name, options } = cookieSettings(ctx);
  const token = getCookie(ctx, name);

  if (token !== undefined) {
    await revokeSession(drizzle(ctx.env.DB), staffSessions, token);
  }

  deleteCookie(ctx, name, options);
}

/** Read the signed-in staff member from the database, so permission changes apply at once. */
export async function currentStaff<TEnv extends HonoEnv>(
  ctx: Context<TEnv>,
): Promise<StaffSession | null> {
  const token = getCookie(ctx, cookieSettings(ctx).name);

  if (token === undefined) {
    return null;
  }

  const db = drizzle(ctx.env.DB);
  const [account] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      permissions: user.permissions,
      expiresAt: staffSessions.expiresAt,
    })
    .from(staffSessions)
    .innerJoin(user, eq(user.id, staffSessions.subjectId))
    .where(await isSession(staffSessions, token));

  if (account === undefined) {
    return null;
  }

  const { expiresAt, permissions, ...staff } = account;
  const session = { token, expiresAt };

  return {
    staff,
    ability: abilityFor(permissions),
    session: {
      token,
      expiresAt: await renewSession(db, staffSessions, STAFF_SESSION_POLICY, session),
    },
  };
}
