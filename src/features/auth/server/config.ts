// @boundary server
import type { BetterAuthOptions } from "better-auth";
import { admin } from "better-auth/plugins";
import { emailOTP, type EmailOTPOptions } from "better-auth/plugins/email-otp";

import { ac, roles } from "~/features/auth/permissions";
import { USER_ROLE } from "~/features/auth/roles";

// The Worker supplies the OTP sender; the CLI only needs the schema.
export function authPlugins(
  sendVerificationOTP?: EmailOTPOptions["sendVerificationOTP"],
  generateOTP?: EmailOTPOptions["generateOTP"],
) {
  const adminPlugin = admin({
    ac,
    defaultRole: USER_ROLE.user,
    adminRoles: [USER_ROLE.admin],
    roles,
  });
  const emailOtpPlugin = emailOTP({
    sendVerificationOTP: sendVerificationOTP ?? (() => Promise.resolve()),
    storeOTP: "hashed",
    expiresIn: 10 * 60,
    disableSignUp: true,
    ...(generateOTP === undefined ? {} : { generateOTP }),
  });
  // Tuple preserves each plugin's inferred API/session fields.
  const plugins: [typeof adminPlugin, typeof emailOtpPlugin] = [adminPlugin, emailOtpPlugin];

  return plugins;
}

export const baseAuthConfig = {
  session: {
    storeSessionInDatabase: true,
    cookieCache: { enabled: true, maxAge: 60, strategy: "compact", version: "1" },
  },

  verification: {
    storeInDatabase: true,
  },

  rateLimit: {
    enabled: false,
  },

  advanced: {
    ipAddress: {
      // Cloudflare supplies the authoritative client address here.
      ipAddressHeaders: ["cf-connecting-ip"],
    },
  },

  user: {
    additionalFields: {
      role: {
        type: Object.values(USER_ROLE),
        required: false,
        input: false,
        defaultValue: USER_ROLE.user,
      },
    },
  },

  plugins: authPlugins(),
} satisfies BetterAuthOptions;
