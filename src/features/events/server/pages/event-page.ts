// @boundary server
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { eventPath, eventSlugFromPath } from "~/features/events/domain/event-paths";
import { localized } from "~/features/events/domain/localized";
import { findEventPreview, type EventPreview } from "~/features/events/server/events/store";
import { isLocale, type Locale } from "~/platform/i18n";
import { serverLogger } from "~/platform/server/logger";
import { dateTimeFormatter } from "~/platform/utils/format";

interface EventPageOptions {
  url: URL;
  db: DrizzleD1Database;
  /** The site's own address, used in links that other sites read. */
  origin: string;
  /** Load a prerendered page by path. */
  loadPage: (path: string) => Promise<Response>;
}

function redirect(path: string, search: URLSearchParams, status: 301 | 302): Response {
  const query = search.toString();

  return new Response(null, {
    status,
    headers: { location: query === "" ? path : `${path}?${query}` },
  });
}

/** What link previews show under the title: date, place and summary. */
export function previewDescription(event: EventPreview, locale: Locale): string {
  const when =
    event.startsAt === null
      ? ""
      : dateTimeFormatter(locale, event.timezone).format(new Date(event.startsAt));
  const summary = localized(event.summary, locale, "", event.defaultLocale);

  return [when, event.location.name, summary].filter((part) => part !== "").join(" · ");
}

/** Set one attribute on each matching element. */
function attribute(name: string, value: string) {
  return {
    element(element: Element) {
      element.setAttribute(name, value);
    },
  };
}

function withEventDetails(
  page: Response,
  event: EventPreview,
  locale: Locale,
  origin: string,
): Response {
  const title = localized(event.title, locale, event.slug, event.defaultLocale);
  const description = previewDescription(event, locale);
  const link = new URL(eventPath(locale, event.slug), origin).href;

  return new HTMLRewriter()
    .on("title", {
      element(element) {
        element.setInnerContent(title);
      },
    })
    .on('meta[name="description"]', attribute("content", description))
    .on('meta[property="og:title"]', attribute("content", title))
    .on('meta[property="og:description"]', attribute("content", description))
    .on('meta[property="og:url"]', attribute("content", link))
    .on('meta[property="og:image"]', {
      element(element) {
        const image = element.getAttribute("content") ?? "";
        element.setAttribute("content", new URL(image, origin).href);
      },
    })
    .on('link[rel="canonical"]', attribute("href", link))
    .on("a[data-language-link]", {
      element(element) {
        const language = element.getAttribute("hreflang");

        if (language !== null) {
          element.setAttribute("href", eventPath(language, event.slug));
        }
      },
    })
    .transform(page);
}

/** Send links from before each event had its own page to the new page. */
function redirectOldLink(url: URL, locale: Locale): Response {
  const search = new URLSearchParams(url.search);
  const slug = search.get("slug") ?? "";
  search.delete("slug");

  return redirect(slug === "" ? `/${locale}/events` : eventPath(locale, slug), search, 301);
}

/** Serve `/vi/events/slug` from the prerendered page, or return null for any other path. */
export async function eventPage(options: EventPageOptions): Promise<Response | null> {
  const { url, db, origin, loadPage } = options;
  const [, locale = "", section, name] = url.pathname.split("/");

  if (!isLocale(locale) || section !== "events") {
    return null;
  }

  if (name === "registration") {
    return redirectOldLink(url, locale);
  }

  const slug = eventSlugFromPath(url.pathname);

  if (slug === null) {
    return null;
  }

  let event: EventPreview | null = null;
  let status = 200;

  try {
    event = await findEventPreview(db, slug, new Date());
    status = event === null ? 404 : 200;
  } catch (error) {
    // The page still loads and shows its own error if the database stays unavailable.
    serverLogger.error(error, "Could not load the event for its page");
  }

  if (event !== null && event.slug !== slug) {
    return redirect(eventPath(locale, event.slug), url.searchParams, 302);
  }

  const shell = await loadPage(`/${locale}/events/registration/`);
  const page = event === null ? shell : withEventDetails(shell, event, locale, origin);
  const headers = new Headers(page.headers);
  // The tag describes the page before the event was added.
  headers.delete("etag");
  headers.set("cache-control", "no-cache");

  return new Response(page.body, { status: shell.ok ? status : shell.status, headers });
}
