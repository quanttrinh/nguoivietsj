import type { Context } from "hono";

import { statusPageUrl } from "~/features/events/domain/status-paths";
import type { RegistrationResult } from "~/features/events/domain/types";
import { sendEventEmails } from "~/features/events/server/emails/messages";
import { apiSuccess } from "~/platform/server/api/responses";
import { getDb } from "~/platform/server/db/context";
import { isEmailConfigured } from "~/platform/server/email";

/** Shared 201 response for every registration-creation route. */
export function registrationCreatedResponse<TEnv extends HonoEnv>(
  ctx: Context<TEnv>,
  input: {
    /** Whether there is an address to send the confirmation to. */
    hasEmail: boolean;
    registration: RegistrationResult;
  },
) {
  const { origin } = new URL(ctx.req.url);
  const statusUrl = statusPageUrl(
    origin,
    input.registration.locale,
    input.registration.statusToken,
  );
  const emailQueued = input.hasEmail && isEmailConfigured(ctx.env);

  if (emailQueued) {
    ctx.executionCtx.waitUntil(
      sendEventEmails(ctx.env, getDb(ctx), origin, {
        registrationId: input.registration.id,
      }),
    );
  }

  return apiSuccess(
    ctx,
    { registration: { id: input.registration.id, statusUrl }, emailQueued },
    { status: 201 },
  );
}
