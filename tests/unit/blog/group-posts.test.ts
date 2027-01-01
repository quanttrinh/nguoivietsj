import { expect, test } from "vitest";

import { groupPosts, inLanguage } from "~/features/blog/group-posts";

function post(id: string, day: number, changes: { author?: string; draft?: boolean } = {}) {
  return {
    id,
    data: {
      date: new Date(Date.UTC(2027, 0, day)),
      author: "Author",
      category: "news" as const,
      cover: { src: "/cover.jpg" },
      draft: false,
      ...changes,
    },
  };
}

test("translations share one post, newest first", () => {
  const posts = groupPosts([post("en/old", 1), post("vi/new", 2), post("en/new", 2)]);

  expect(posts.map(({ slug, translations }) => [slug, [...translations.keys()]])).toEqual([
    ["new", ["vi", "en"]],
    ["old", ["en"]],
  ]);
});

test("translations with different details are refused", () => {
  expect(() => groupPosts([post("en/tet", 1), post("vi/tet", 1, { author: "Other" })])).toThrow(
    'Blog post "tet": author differs in en/tet and vi/tet',
  );
});

test("translations can have different draft settings", () => {
  const posts = groupPosts([
    post("vi/tet", 1, { draft: false }),
    post("en/tet", 1, { draft: true }),
  ]);

  expect(posts.map(({ slug, translations }) => [slug, [...translations.keys()]])).toEqual([
    ["tet", ["vi", "en"]],
  ]);
});

test("a missing translation falls back to English, then to any language", () => {
  const translated = new Map([
    ["vi", "Xin chào"],
    ["en", "Hello"],
  ] as const);

  expect(inLanguage(translated, "vi")).toEqual({ language: "vi", post: "Xin chào" });
  expect(inLanguage(translated, "fr")).toEqual({ language: "en", post: "Hello" });
  expect(inLanguage(new Map([["vi", "Xin chào"]] as const), "fr").language).toBe("vi");
});
