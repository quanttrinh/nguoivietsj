// @boundary server
import { drizzle } from "drizzle-orm/d1";
import type { Context } from "hono";

import { statusPageUrl } from "~/features/events/domain/status-paths";
import type { RegistrationResult } from "~/features/events/domain/types";
import { sendEventEmails } from "~/features/events/server/emails/messages";
import { LOCALE_VARY } from "~/platform/server/api/headers";
import { messageFor } from "~/platform/server/api/helpers/responses/api-error-factory";
import { apiSuccess } from "~/platform/server/api/helpers/responses/api-response";
import { isEmailConfigured } from "~/platform/server/email";

/** Shared 201 response for every registration-creation route. */
export function registrationCreatedResponse<TEnv extends HonoEnv>(
  ctx: Context<TEnv>,
  input: {
    /** Whether there is an address to send the confirmation to. */
    hasEmail: boolean;
    locale: string;
    registration: RegistrationResult;
  },
) {
  const { origin } = new URL(ctx.req.url);
  const statusUrl = statusPageUrl(origin, input.locale, input.registration.statusToken);
  const emailQueued = input.hasEmail && isEmailConfigured(ctx.env);

  if (emailQueued) {
    ctx.executionCtx.waitUntil(
      sendEventEmails(ctx.env, drizzle(ctx.env.DB), origin, {
        registrationId: input.registration.id,
      }),
    );
  }

  return apiSuccess(
    ctx,
    { registration: { id: input.registration.id, statusUrl }, emailQueued },
    {
      status: 201,
      ...(emailQueued
        ? {}
        : {
            meta: {
              warnings: [
                {
                  code: "event_registration_email_not_queued",
                  message: messageFor("event_registration_email_not_queued", input.locale),
                },
              ],
            },
            headers: LOCALE_VARY,
          }),
    },
  );
}
