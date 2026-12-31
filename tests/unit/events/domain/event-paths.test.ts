import { describe, expect, test } from "vitest";

import { eventPath, eventSlugFromPath } from "~/features/events/domain/event-paths";

describe("event links", () => {
  test.for([
    [eventPath("vi", "tet-2027"), "tet-2027"],
    ["/vi/events/tet-2027/", "tet-2027"],
    ["/vi/events", null],
    ["/vi/events/", null],
    ["/vi/events/status", null],
    ["/vi/events/registration/", null],
    ["/vi/events/status/view", null],
    ["/vi/admin/events", null],
  ] as const)("%s names %s", ([path, slug]) => {
    expect(eventSlugFromPath(path)).toBe(slug);
  });
});
