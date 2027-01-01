import { isRecord } from "~/platform/utils/records";

export interface RegistrationSuccess {
  id: string;
  statusUrl: string;
  emailQueued: boolean;
}

function storageKey(staff: boolean, eventId: string) {
  return `engine-registration-success:${staff ? "staff" : "public"}:${eventId}`;
}

/** Read a completed registration from this tab, or null when there is none. */
export function readRegistrationSuccess(
  staff: boolean,
  eventId: string,
): RegistrationSuccess | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(storageKey(staff, eventId)) ?? "null");

    return isRecord(value) &&
      typeof value.id === "string" &&
      typeof value.statusUrl === "string" &&
      typeof value.emailQueued === "boolean"
      ? { id: value.id, statusUrl: value.statusUrl, emailQueued: value.emailQueued }
      : null;
  } catch {
    // Private browsing can turn storage off.
    return null;
  }
}

/** Keep the confirmation on screen after a reload, and mark the address as completed. */
export function saveRegistrationSuccess(
  staff: boolean,
  eventId: string,
  success: RegistrationSuccess,
): void {
  try {
    sessionStorage.setItem(storageKey(staff, eventId), JSON.stringify(success));
  } catch (error) {
    console.warn("The confirmation will be lost on reload", error);
  }

  const url = new URL(location.href);
  url.searchParams.set("registered", "1");
  history.replaceState(history.state, "", url);
}
