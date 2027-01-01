import { type } from "arktype";

const TIMEOUT_MS = 8000;

export interface EmailSettings {
  MAILTRAP_API_URL: string;
  MAILTRAP_API_TOKEN: string;
  MAILTRAP_FROM_DOMAIN: string;
  /** Every email uses this one template, filled with an `EmailContent`. */
  MAILTRAP_TEMPLATE: string;
}

interface EmailAttachment {
  content: string;
  filename: string;
  type: string;
  disposition: "attachment" | "inline";
  content_id: string;
}

/** Text for the shared template in `infra/mailtrap/templates`. Parts left out aren't shown. */
export interface EmailContent {
  locale: string;
  subject: string;
  heading: string;
  greeting?: string;
  paragraphs: string[];
  code?: string;
  rows?: { label: string; value: string }[];
  note?: { title: string; text: string };
  qr?: { content_id: string; title: string; help: string };
  button?: { label: string; url: string };
  footer?: string;
}

export interface EmailMessage {
  /** The part before the @. Every environment shares one verified sending domain. */
  from: { local: string; name: string };
  to: string;
  content: EmailContent;
  attachments?: EmailAttachment[];
}

export function isEmailConfigured(env: EmailSettings): boolean {
  return Boolean(
    env.MAILTRAP_API_URL &&
    env.MAILTRAP_API_TOKEN &&
    env.MAILTRAP_FROM_DOMAIN &&
    env.MAILTRAP_TEMPLATE,
  );
}

function toPayload(env: EmailSettings, { from, to, content, attachments }: EmailMessage) {
  return {
    from: { email: `${from.local}@${env.MAILTRAP_FROM_DOMAIN}`, name: from.name },
    to: [{ email: to }],
    template_uuid: env.MAILTRAP_TEMPLATE,
    template_variables: content,
    ...(attachments === undefined ? {} : { attachments }),
  };
}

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
  const url = env.MAILTRAP_API_URL.endsWith("/send")
    ? `${env.MAILTRAP_API_URL.slice(0, -5)}/batch`
    : env.MAILTRAP_API_URL;
  const result = batchResponseSchema(
    await post(env, url, { requests: messages.map((message) => toPayload(env, message)) }),
  );

  if (result instanceof type.errors || result.responses.length !== messages.length) {
    throw new Error("Mailtrap returned an unexpected batch response");
  }

  return result.responses.map((response) => response.success);
}
