// @boundary server
import { coalesceString } from "~/platform/utils/string";

import { EmailError, type EmailEnv, type EmailMessage, type EmailProvider } from "./types";

const MAILTRAP_TIMEOUT_MS = 8000;
const LOCALHOST = "localhost";

/** Public hostname of the active Worker, derived from the injected origin. */
function workerHostname() {
  try {
    return URL.parse(__WORKER_ORIGIN__)?.hostname ?? LOCALHOST;
  } catch {
    return LOCALHOST;
  }
}

/**
 * Domain appended to sender local parts. Environments share one verified
 * Mailtrap sending domain, so this must not follow the Worker's own hostname
 * (a staging subdomain is not authorized to send).
 */
function fromDomain(env: EmailEnv) {
  const configured = coalesceString(env.MAILTRAP_FROM_DOMAIN);
  return configured.length > 0 ? configured : workerHostname();
}

class MailtrapError extends EmailError {
  constructor(message: string, status: number, retryable: boolean) {
    super(message, status, retryable);
    this.name = "MailtrapError";
  }
}

function isConfigured(env: EmailEnv) {
  return (
    coalesceString(env.MAILTRAP_API_TOKEN).length > 0 &&
    coalesceString(env.MAILTRAP_API_URL).length > 0
  );
}

async function send(env: EmailEnv, message: EmailMessage) {
  const apiUrl = coalesceString(env.MAILTRAP_API_URL);
  const apiToken = coalesceString(env.MAILTRAP_API_TOKEN);
  if (apiUrl.length === 0 || apiToken.length === 0) {
    throw new MailtrapError("mailtrap_not_configured", 0, false);
  }

  const domain = fromDomain(env);
  const common = {
    from: {
      email: `${message.from.email}@${domain}`,
      name: coalesceString(message.from.name, "Event registration"),
    },
    to: message.to.map((recipient) => ({ email: recipient.email })),
    ...(message.attachments === undefined ? {} : { attachments: message.attachments }),
  };

  const payload =
    message.type === "template"
      ? {
          ...common,
          template_uuid: message.templateId,
          template_variables: message.variables,
        }
      : {
          ...common,
          subject: message.subject,
          html: message.html,
          ...(message.text === undefined ? {} : { text: message.text }),
        };

  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(MAILTRAP_TIMEOUT_MS),
    });

    if (response.ok) {
      return;
    }

    throw new MailtrapError(
      `Mailtrap rejected the email (${response.status})`,
      response.status,
      response.status === 429 || response.status >= 500,
    );
  } catch (error) {
    if (error instanceof EmailError) {
      throw error;
    }

    throw new MailtrapError(
      error instanceof Error ? error.message : "Mailtrap request failed",
      0,
      true,
    );
  }
}

/** Mailtrap's template + direct sending API. */
export const mailtrapProvider: EmailProvider = {
  name: "mailtrap",
  capabilities: { templates: true, direct: true, attachments: true },
  isConfigured,
  send,
};
