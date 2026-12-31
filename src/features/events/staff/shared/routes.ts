export type EventView =
  | "activity"
  | "attendees"
  | "check-in"
  | "clone"
  | "edit"
  | "form"
  | "messages"
  | "preview"
  | "register"
  | "registrations"
  | "ticket-types/new"
  | `registrations/${string}`
  | `ticket-types/${string}/edit`;

/** The posts in Pages CMS. People also need an invitation there. */
export const BLOG_EDITOR_URL =
  "https://app.pagescms.org/github/quanttrinh/nguoivietsj/main/collection/blog";

export function staffHomeUrl(locale: string): string {
  return `/${locale}/admin`;
}

export function usersUrl(locale: string): string {
  return `${staffHomeUrl(locale)}/users`;
}

export function eventsUrl(locale: string): string {
  return `${staffHomeUrl(locale)}/events`;
}

export function newEventUrl(locale: string): string {
  return `${eventsUrl(locale)}/new`;
}

/** A staff page of one event, for example `/en/admin/events/<id>/check-in`. */
export function eventUrl(
  locale: string,
  eventId: string,
  view?: EventView,
  params?: URLSearchParams,
): string {
  const path = [eventsUrl(locale), eventId, ...(view === undefined ? [] : [view])].join("/");
  const search = params?.toString() ?? "";

  return search === "" ? path : `${path}?${search}`;
}
