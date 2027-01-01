import { drizzle } from "drizzle-orm/d1";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { findEventPreview } from "~/features/events/server/events/store";
import { eventPage, previewDescription } from "~/features/events/server/pages/event-page";

import { startSeededDatabase, type D1 } from "../helpers/d1";

const ORIGIN = "https://example.com";
let db: D1;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await startSeededDatabase());
  await db
    .prepare(
      "INSERT INTO event_slugs (slug, event_id, is_primary) SELECT 'old-picnic', event_id, 0 FROM event_slugs WHERE slug = 'summer-picnic-2027'",
    )
    .run();
});

afterAll(async () => {
  await dispose();
});

function open(path: string): Promise<Response | null> {
  return eventPage({
    url: new URL(path, ORIGIN),
    db: drizzle(db),
    origin: ORIGIN,
    loadPage: () => Promise.resolve(new Response("page", { headers: { etag: "old" } })),
  });
}

describe("event pages", () => {
  test.for([
    ["/fr/events/old-picnic?from=mail", 302, "/fr/events/summer-picnic-2027?from=mail"],
    ["/fr/events/registration?slug=old-picnic", 301, "/fr/events/old-picnic"],
    ["/fr/events/registration/", 301, "/fr/events"],
  ] as const)("%s redirects", async ([path, status, location]) => {
    const response = await open(path);

    expect(response?.status).toBe(status);
    expect(response?.headers.get("location")).toBe(location);
  });

  test("caches a found event page briefly without its shell etag", async () => {
    vi.stubGlobal(
      "HTMLRewriter",
      class {
        on() {
          return this;
        }
        transform(page: Response) {
          return page;
        }
      },
    );
    const response = await open("/en/events/summer-picnic-2027");

    expect(response?.status).toBe(200);
    expect(response?.headers.has("etag")).toBe(false);
    expect(response?.headers.get("cache-control")).toBe("public, max-age=10, s-maxage=30");
  });

  test("an unknown event shows the page as not found", async () => {
    const response = await open("/en/events/no-such-event");

    expect(response?.status).toBe(404);
    expect(response?.headers.has("etag")).toBe(false);
    expect(response?.headers.get("cache-control")).toBe("no-cache");
  });

  test.for([
    "/en/events",
    "/en/events/status",
    "/en/admin/events",
    "/xx/events/summer-picnic-2027",
  ])("%s is left to the static site", async (path) => {
    expect(await open(path)).toBeNull();
  });

  test("the preview shows the date, place and summary", async () => {
    const event = await findEventPreview(drizzle(db), "old-picnic", new Date(0));

    expect(event?.slug).toBe("summer-picnic-2027");
    expect(event === null ? "" : previewDescription(event, "en")).toMatch(/2027.* · .+/u);
  });
});
