// @boundary client
import { createAuthClient } from "better-auth/client";
import { emailOTPClient } from "better-auth/client/plugins";

import { BETTER_AUTH_BASE_PATH } from "~/features/auth/constants";

// Better Auth client for browser code; plugins mirror server/config.ts.
export const authClient = createAuthClient({
  basePath: BETTER_AUTH_BASE_PATH,
  plugins: [emailOTPClient()],
});
