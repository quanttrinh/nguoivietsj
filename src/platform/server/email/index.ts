// @boundary server
import { type } from "arktype";

const TIMEOUT_MS = 8000;

export interface EmailSettings {
  MAILTRAP_API_URL: string;
  MAILTRAP_API_TOKEN: string;
  MAILTRAP_FROM_DOMAIN: string;
}

export interface EmailAttachment {
  content: string;
  filename: string;
  type: string;
  disposition: "attachment" | "inline";
  content_id: string;
}

/** An email made from a Mailtrap template. */
export interface EmailMessage {
  /** The part before the @. Every environment shares one verified sending domain. */
  from: { local: string; name: string };
  to: string;
  templateId: string;
  variables: Record<string, string | number>;
  attachments?: EmailAttachment[];
}

export function isEmailConfigured(env: EmailSettings): boolean {
  return Boolean(env.MAILTRAP_API_URL && env.MAILTRAP_API_TOKEN && env.MAILTRAP_FROM_DOMAIN);
}

const toPayload = (env: EmailSettings, { from, to, templateId, ...message }: EmailMessage) => ({
  from: { email: `${from.local}@${env.MAILTRAP_FROM_DOMAIN}`, name: from.name },
  to: [{ email: to }],
  template_uuid: templateId,
  template_variables: message.variables,
  ...(message.attachments === undefined ? {} : { attachments: message.attachments }),
});

async function post(env: EmailSettings, url: string, body: unknown): Promise<unknown> {
  if (!isEmailConfigured(env)) {
    throw new Error("Email is not configured");
  }

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.MAILTRAP_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Mailtrap rejected the request (${response.status})`);
  }

  return response.json();
}

export async function sendEmail(env: EmailSettings, message: EmailMessage): Promise<void> {
  await post(env, env.MAILTRAP_API_URL, toPayload(env, message));
}

const batchResponseSchema = type({ responses: type({ success: "boolean" }).array() });

/** Send many emails in one request. Returns whether each was accepted, in order. */
export async function sendEmails(
  env: EmailSettings,
  messages: readonly EmailMessage[],
): Promise<boolean[]> {
  const url = env.MAILTRAP_API_URL.replace(/\/send$/u, "/batch");
  const result = batchResponseSchema(
    await post(env, url, { requests: messages.map((message) => toPayload(env, message)) }),
  );

  if (result instanceof type.errors || result.responses.length !== messages.length) {
    throw new Error("Mailtrap returned an unexpected batch response");
  }

  return result.responses.map((response) => response.success);
}
