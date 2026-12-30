// @boundary server
import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { logger } from "hono/logger";
import { methodNotAllowed } from "hono/method-not-allowed";
import { secureHeaders } from "hono/secure-headers";

import { BETTER_AUTH_BASE_PATH } from "~/features/auth/constants";
import { adminUsers } from "~/features/auth/server/api/admin-users";
import { authRoutes } from "~/features/auth/server/api/auth";
import { adminEvents } from "~/features/events/server/api/admin";
import { publicEvents } from "~/features/events/server/api/public";
import { eventStatus } from "~/features/events/server/api/status";
import { CSP_HEADER_DIRECTIVES } from "~/platform/constants/csp";
import { serverLogger } from "~/platform/server/logger";

import { handleApiError } from "./server/api/error-handler";
import { apiError } from "./server/api/helpers/responses/api-error-factory";
import { notFound as apiNotFound } from "./server/api/helpers/responses/common-responses";
import { health } from "./server/health";
import { apiBodyLimit } from "./server/middleware/body-limit";

const isDev = import.meta.env.DEV;

const API_CSP_DIRECTIVES = {
  ...CSP_HEADER_DIRECTIVES,
  defaultSrc: ["'none'"],
  scriptSrc: ["'none'"],
  styleSrc: ["'none'"],
};

export const api = new Hono<HonoEnv>();

api.onError(handleApiError);

api.use(
  secureHeaders({
    contentSecurityPolicy: isDev
      ? { ...API_CSP_DIRECTIVES, frameAncestors: ["*"] }
      : API_CSP_DIRECTIVES,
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
    origin: (origin, ctx) => {
      if (ctx.req.header("sec-fetch-site") === "cross-site") {
        return false;
      }

      const requestUrl = URL.parse(ctx.req.url);

      if (requestUrl === null) {
        return false;
      }

      return origin === requestUrl.origin;
    },
  }),
);
if (isDev) {
  api.use(
    logger((str) => {
      serverLogger.debug(str);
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
  .route(BETTER_AUTH_BASE_PATH, authRoutes)
  .route("/api/admin/users", adminUsers)
  .route("/api/admin/events", adminEvents)
  .route("/api/events/status", eventStatus)
  .route("/api/events", publicEvents);

export type AppType = typeof routes;

api.route("/", routes);

api.all("/api", (ctx) => apiNotFound(ctx));
api.all("/api/*", (ctx) => apiNotFound(ctx));
