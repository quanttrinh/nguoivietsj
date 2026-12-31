/** What a person can be given. `server/ability.ts` says what else each one allows. */
export const PERMISSIONS = [
  "checkIn",
  "registrations",
  "payments",
  "refunds",
  "events",
  "messages",
  "attendeeExport",
  "blog",
  "staff",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** Everything a route or screen can check. The last two only come with other permissions. */
export const ACCESS = [...PERMISSIONS, "viewEvents", "viewUnpublished"] as const;

export type Access = (typeof ACCESS)[number];
