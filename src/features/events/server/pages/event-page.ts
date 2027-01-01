import type { DrizzleD1Database } from "drizzle-orm/d1";

import { eventPath, eventSlugFromPath } from "~/features/events/domain/event-paths";
import { localized } from "~/features/events/domain/localized";
import { safeHttpsUrl } from "~/features/events/domain/url";
import { findEventPreview, type EventPreview } from "~/features/events/server/events/store";
import { isLocale, type Locale } from "~/platform/i18n";
import { dateTimeFormatter } from "~/platform/utils/format";

const EVENT_PAGE_CACHE_CONTROL = "public, max-age=10, s-maxage=30";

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

async function loadPreview(
  db: DrizzleD1Database,
  slug: string,
): Promise<EventPreview | null | "error"> {
  try {
    return await findEventPreview(db, slug, new Date());
  } catch (error) {
    // The page still loads and shows its own error if the database stays unavailable.
    console.error("Could not load the event for its page", error);
    return "error";
  }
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

  const [preview, shell] = await Promise.all([
    loadPreview(db, slug),
    loadPage(`/${locale}/events/registration/`),
  ]);
  const event = preview === "error" ? null : preview;

  if (event !== null && event.slug !== slug) {
    await shell.body?.cancel();
    return redirect(eventPath(locale, event.slug), url.searchParams, 302);
  }

  if (event !== null && event.registrationOpen && event.externalRegistration?.mode === "redirect") {
    const target = safeHttpsUrl(event.externalRegistration.url);

    if (target !== null) {
      await shell.body?.cancel();
      return new Response(null, {
        status: 302,
        headers: {
          location: target,
          "cache-control": EVENT_PAGE_CACHE_CONTROL,
          "referrer-policy": "no-referrer",
        },
      });
    }
  }

  const status = preview === null ? 404 : 200;
  const page = event === null ? shell : withEventDetails(shell, event, locale, origin);
  const headers = new Headers(page.headers);
  // The tag describes the page before the event was added.
  headers.delete("etag");
  headers.set("cache-control", event !== null && shell.ok ? EVENT_PAGE_CACHE_CONTROL : "no-cache");

  return new Response(page.body, { status: shell.ok ? status : shell.status, headers });
}
