import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { logger } from "hono/logger";
import { methodNotAllowed } from "hono/method-not-allowed";
import { secureHeaders } from "hono/secure-headers";

import { adminUsers } from "~/features/auth/server/api/admin-users";
import { authRoutes } from "~/features/auth/server/api/auth";
import { adminEvents } from "~/features/events/server/api/admin/index";
import { publicEvents } from "~/features/events/server/api/public";
import { eventStatus } from "~/features/events/server/api/status";
import { handleApiError } from "~/platform/server/api/error-handler";
import { apiError, notFound } from "~/platform/server/api/responses";
import { health } from "~/platform/server/health";
import { apiBodyLimit } from "~/platform/server/middleware/body-limit";

const isDev = import.meta.env.DEV;

export const api = new Hono<HonoEnv>();

api.onError(handleApiError);

api.use(
  secureHeaders({
    // Answers are data, so they need nothing. Hono's development tools show them in a frame.
    contentSecurityPolicy: {
      defaultSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      frameAncestors: [isDev ? "*" : "'none'"],
    },
    xContentTypeOptions: "nosniff",
    xFrameOptions: isDev ? false : "DENY",
    referrerPolicy: "no-referrer",
    permissionsPolicy: {
      camera: ["self"],
      microphone: ["none"],
      geolocation: ["none"],
    },
  }),
);
api.use(apiBodyLimit());
api.use(
  csrf({
    secFetchSite: ["same-origin", "none"],
    origin: (origin, ctx) =>
      ctx.req.header("sec-fetch-site") !== "cross-site" && origin === new URL(ctx.req.url).origin,
  }),
);
if (isDev) {
  api.use(
    logger((str) => {
      console.debug(str);
    }),
  );
}
api.use(
  methodNotAllowed({
    app: api,
    onMethodNotAllowed: (ctx, methods) =>
      apiError(ctx, "method_not_allowed", 405, { headers: { allow: methods.join(", ") } }),
  }),
);

/** Route chain only — the RPC contract deliberately excludes middleware and 404 catch-alls. */
const routes = new Hono<HonoEnv>()
  .route("/api/health", health)
  .route("/api/auth", authRoutes)
  .route("/api/admin/users", adminUsers)
  .route("/api/admin/events", adminEvents)
  .route("/api/events/status", eventStatus)
  .route("/api/events", publicEvents);

export type AppType = typeof routes;

api.route("/", routes);

api.all("/api", (ctx) => notFound(ctx));
api.all("/api/*", (ctx) => notFound(ctx));
