// @boundary client
import { apiClient, readApiJson, setUnauthorizedHandler } from "~/platform/client/api/client";
import { invalidateKeys } from "~/platform/client/query/client";
import { isRecord } from "~/platform/utils/records";

export interface SharedSessionUser {
  role?: string | null;
  [key: string]: unknown;
}

export interface SharedSessionResult {
  data: { user: SharedSessionUser } | null;
  error: { message?: string } | null;
}

const SESSION_TTL_MS = 5 * 60_000;
const SESSION_HINT_KEY = "admin-session-hint";

let cached: { result: SharedSessionResult; at: number } | null = null;
let pending: Promise<SharedSessionResult> | null = null;

function clearSessionHint() {
  try {
    globalThis.sessionStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Storage can be unavailable in private or restricted contexts.
  }
}

function rememberSession(user: SharedSessionUser) {
  try {
    globalThis.sessionStorage.setItem(SESSION_HINT_KEY, JSON.stringify({ at: Date.now(), user }));
  } catch {
    // Storage can be unavailable in private or restricted contexts.
  }
}

interface StoredSession {
  at: number;
  user: SharedSessionUser;
}

function readStoredSession(): StoredSession | null {
  try {
    const raw = globalThis.sessionStorage.getItem(SESSION_HINT_KEY);

    if (raw === null) {
      return null;
    }

    const parsed: unknown = JSON.parse(raw);

    if (
      !isRecord(parsed) ||
      typeof parsed.at !== "number" ||
      !isRecord(parsed.user) ||
      Date.now() - parsed.at >= SESSION_TTL_MS
    ) {
      return null;
    }

    return { at: parsed.at, user: parsed.user };
  } catch {
    return null;
  }
}

/** Whether this tab recently confirmed an authenticated session. */
export function hasRecentSessionHint(): boolean {
  return readStoredSession() !== null;
}

/** Share one session fetch across admin islands and navigations. */
export async function getSharedSession(): Promise<SharedSessionResult> {
  if (cached !== null && Date.now() - cached.at < SESSION_TTL_MS) {
    return cached.result;
  }

  const stored = readStoredSession();

  if (stored !== null) {
    const result: SharedSessionResult = { data: { user: stored.user }, error: null };
    cached = { result, at: stored.at };
    return result;
  }

  if (pending !== null) {
    return pending;
  }

  const request = (async (): Promise<SharedSessionResult> => {
    let result: SharedSessionResult;

    try {
      const { data } = await readApiJson(await apiClient.api.auth.session.$get());
      result = { data: data.user === null ? null : { user: { ...data.user } }, error: null };
    } catch {
      return { data: null, error: { message: "Unable to get session" } };
    }

    cached = { result, at: Date.now() };

    if (result.data === null) {
      clearSessionHint();
    } else {
      rememberSession(result.data.user);
    }

    return result;
  })();

  pending = request;

  try {
    return await request;
  } finally {
    pending = null;
  }
}

/** Drop the shared session after sign-in or sign-out. */
function clearSharedSession(): void {
  cached = null;
  pending = null;
  clearSessionHint();
}

/** Reset everything tied to the previous identity after an auth transition. */
export function resetSharedSession(): void {
  clearSharedSession();
  invalidateKeys(() => true);
}

// Keep queries on 401 to avoid refetch loops; transitions use resetSharedSession().
setUnauthorizedHandler(clearSharedSession);
