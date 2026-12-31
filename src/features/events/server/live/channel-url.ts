export const STAFF = "staff";

/** The address of an event's channel, for staff or for one attendee. */
export function channelUrl(registrationId?: string): URL {
  return new URL(registrationId ?? STAFF, "https://channel/");
}
