import { getCollection } from "astro:content";

import { getLocalizedUrl, type Locale } from "~/platform/i18n";

import { groupPosts, inLanguage } from "./group-posts";

/** Every post in this language, newest first. Drafts only show in development. */
export async function getPosts(locale: Locale) {
  const entries = await getCollection("blog", ({ data }) => import.meta.env.DEV || !data.draft);

  return groupPosts(entries).map(({ slug, translations }) => {
    const { language, post } = inLanguage(translations, locale);

    return { slug, href: getLocalizedUrl(`/blog/${slug}/`, locale), language, post };
  });
}

export type BlogPost = Awaited<ReturnType<typeof getPosts>>[number];
