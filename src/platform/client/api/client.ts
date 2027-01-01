import { hc } from "hono/client";

import type { ApiMeta, ApiPagination } from "~/platform/contracts/response";
import { resolveBrowserLocale } from "~/platform/i18n";
import { isRecord } from "~/platform/utils/records";

let unauthorizedHandler: (() => void) | null = null;

/** Register a callback that runs when an API request returns 401. */
export function setUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler;
}

async function fetchWithUnauthorizedReset(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await globalThis.fetch(input, init);

  if (response.status === 401) {
    unauthorizedHandler?.();
  }

  return response;
}

/** Typed Hono RPC client for same-origin API requests. */
export const apiClient = hc<ApiAppType>("/", {
  headers: () => ({ "x-locale": resolveBrowserLocale() }),
  fetch: fetchWithUnauthorizedReset,
  init: { credentials: "same-origin" },
});

interface SuccessJsonResponse<TData> {
  ok: true;
  json: () => Promise<TData>;
}

interface ErrorJsonResponse {
  ok: false;
  status: number;
  json: () => Promise<unknown>;
}

/** An API failure, with the body the server sent when it was JSON. */
export class ApiRequestError extends Error {
  override readonly name = "ApiRequestError";
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    super(String(status));
    this.status = status;
    this.body = body;
  }
}

/** Read a successful typed RPC response, or throw an `ApiRequestError`. */
export async function readApiJson<TData>(
  response: SuccessJsonResponse<TData> | ErrorJsonResponse,
): Promise<TData> {
  if (!response.ok) {
    throw new ApiRequestError(response.status, await response.json().catch(() => null));
  }

  return response.json();
}

/** The data of a successful response, for callers that don't need its `meta`. */
export async function readApiData<TData>(
  response: SuccessJsonResponse<{ data: TData }> | ErrorJsonResponse,
): Promise<TData> {
  return (await readApiJson(response)).data;
}

/** Read the exact pagination block from a paginated endpoint's server meta. */
export function requirePagination(meta: ApiMeta): ApiPagination {
  const pagination = meta.pagination;

  if (pagination === undefined) {
    throw new Error("Paginated API response is missing pagination metadata");
  }

  return pagination;
}

function errorDetails(error: unknown): Record<string, unknown> {
  const body = error instanceof ApiRequestError ? error.body : null;

  return isRecord(body) && isRecord(body.error) ? body.error : {};
}

/** The server's localized message, or the fallback when it sent none. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const { message } = errorDetails(error);

  return typeof message === "string" && message !== "" ? message : fallback;
}

const TRANSIENT_STATUSES = new Set([502, 503, 504]);
const RETRY_DELAY_MS = 400;

/** Retry an idempotent mutation once on a network drop or transient gateway error. */
export async function retryIdempotent<TResponse extends { status: number }>(
  send: (headers: Record<string, string>) => Promise<TResponse>,
  key: string,
): Promise<TResponse> {
  const headers = { "idempotency-key": key };

  try {
    const response = await send(headers);

    if (!TRANSIENT_STATUSES.has(response.status)) {
      return response;
    }
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
  }

  await new Promise((resolve) => {
    setTimeout(resolve, RETRY_DELAY_MS);
  });

  return send(headers);
}

/** Like `apiErrorMessage`, with the names of the fields the server rejected. */
export function apiFieldsMessage(error: unknown, fallback: string): string {
  const { fields } = errorDetails(error);
  const message = apiErrorMessage(error, fallback);

  return Array.isArray(fields) && fields.length > 0 ? `${message} (${fields.join(", ")})` : message;
}
