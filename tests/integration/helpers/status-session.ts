import { expect } from "vitest";

import type { ApiHarness } from "../api/harness";
import type { D1 } from "./d1";

const COOKIE_NAME = "status_session";

/** The full `Set-Cookie` header for a status session, or an empty string. */
export function statusSessionSetCookie(response: Response): string {
  return response.headers.getSetCookie().find((value) => value.startsWith(`${COOKIE_NAME}=`)) ?? "";
}

/** The `name=value` pair for a status session, suitable for a Cookie header. */
export function statusSessionCookie(response: Response): string {
  return statusSessionSetCookie(response).split(";")[0] ?? "";
}

/** The raw status token from a session cookie. */
export function statusSessionToken(response: Response): string {
  return statusSessionCookie(response).slice(`${COOKIE_NAME}=`.length);
}

/** A seeded registration, in the order of the seed file. */
export async function seededRegistration(
  db: D1,
  offset = 0,
): Promise<{ registrationId: string; email: string }> {
  const row = await db
    .prepare("SELECT id AS registrationId, email FROM registrations ORDER BY id LIMIT 1 OFFSET ?")
    .bind(offset)
    .first<{ registrationId: string; email: string }>();
  expect.assert(row !== null, "expected a seeded registration");

  return row;
}

/** Ask for a status code and read it from the email that was sent. */
export async function requestStatusCode(
  api: ApiHarness,
  input: { registrationId: string; email: string },
): Promise<string> {
  const sentBefore = api.sentEmails.length;
  await api.request("/api/events/status/request", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  await api.settle();

  const code = /"code":"(?<code>\d{6})"/u.exec(api.sentEmails.slice(sentBefore).join(""))?.groups
    ?.code;
  expect.assert(code !== undefined, "expected a status code email");

  return code;
}
