/** Pages that live next to event links, so no event may use these names. */
const RESERVED_SLUGS = new Set(["registration", "status"]);

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug);
}

/** The public link to an event, for example `/vi/events/tet-2027`. */
export function eventPath(locale: string, slug: string): string {
  return `/${locale}/events/${encodeURIComponent(slug)}`;
}

/** Read the event name from a public link. */
export function eventSlugFromPath(pathname: string): string | null {
  const trimmed = pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const [section, slug = "", ...rest] = trimmed.split("/").slice(2);

  return section === "events" && rest.length === 0 && slug !== "" && !isReservedSlug(slug)
    ? slug
    : null;
}
