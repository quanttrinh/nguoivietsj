// @boundary server

import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth/minimal";
import { waitUntil } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";

import { BETTER_AUTH_BASE_PATH } from "~/features/auth/constants";
import { resolveAuthBaseUrl } from "~/features/auth/server/base-url";
import { authPlugins, baseAuthConfig } from "~/features/auth/server/config";
import { enqueueOtpCodeEmail } from "~/features/auth/server/email/otp";
import {
  account,
  authRelations,
  session,
  user,
  verification,
} from "~/platform/server/db/app/schemas/auth-schema";
import { drizzleLogger } from "~/platform/server/db/logger";

const authSchema = { account, session, user, verification };

const authInstances = new WeakMap<Env, ReturnType<typeof createAuth>>();

function createAuth(env: Env) {
  const db = drizzle(env.APP_DB, { relations: authRelations, logger: drizzleLogger });
  return betterAuth({
    ...baseAuthConfig,

    plugins: authPlugins(
      async ({ email, otp }) => {
        const queued = await enqueueOtpCodeEmail(env, {
          email,
          code: otp,
          expiresMinutes: 10,
        });

        if (!queued) {
          throw new Error("Sign-in code email could not be queued");
        }
      },
      import.meta.env.MODE === "test" ? () => "123456" : undefined,
    ),

    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: authSchema,
    }),

    advanced: {
      ...baseAuthConfig.advanced,
      // Defer OTP email queueing past the response.
      backgroundTasks: { handler: waitUntil },
      database: {
        validateSchema: !import.meta.env.PROD,
      },
    },

    secret: env.BETTER_AUTH_SECRET,
    baseURL: resolveAuthBaseUrl(__WORKER_ORIGIN__),
    basePath: BETTER_AUTH_BASE_PATH,
  });
}

/** Return the per-isolate Better Auth instance for this environment. */
export function auth(env: Env): ReturnType<typeof createAuth> {
  const existing = authInstances.get(env);

  if (existing !== undefined) {
    return existing;
  }

  const instance = createAuth(env);
  authInstances.set(env, instance);

  return instance;
}
