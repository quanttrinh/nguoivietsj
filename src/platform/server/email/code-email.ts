// @boundary server
import type { Locale } from "~/generated/i18n/locales";
import { CODE_POLICY } from "~/platform/server/access/codes";

import type { EmailContent } from "./index";

const MINUTES = CODE_POLICY.ttlMs / 60_000;

const TEXT: Record<Locale, { heading: string; expires: string }> = {
  en: {
    heading: "Your verification code",
    expires: `This code expires in ${MINUTES} minutes. If you did not ask for it, you can ignore this email.`,
  },
  fr: {
    heading: "Votre code de vérification",
    expires: `Ce code expire dans ${MINUTES} minutes. Si vous ne l'avez pas demandé, vous pouvez ignorer ce courriel.`,
  },
  vi: {
    heading: "Mã xác minh của bạn",
    expires: `Mã này hết hạn sau ${MINUTES} phút. Nếu bạn không yêu cầu mã này, bạn có thể bỏ qua email này.`,
  },
};

/** An email with a one-time code. */
export function codeEmail(locale: Locale, code: string): EmailContent {
  const { expires, heading } = TEXT[locale];

  return { locale, subject: `${heading}: ${code}`, heading, code, paragraphs: [expires] };
}
