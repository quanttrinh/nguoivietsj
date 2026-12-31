import rss from "@astrojs/rss";
import type { APIContext, InferGetStaticParamsType } from "astro";

import { getPosts } from "~/features/blog/posts";
import { type Locale, locales } from "~/platform/i18n";
import { getT } from "~/platform/i18n/catalogs";

export function getStaticPaths(): { params: { locale: Locale } }[] {
  return locales.map((locale) => ({ params: { locale } }));
}

type Context = APIContext<Record<string, never>, InferGetStaticParamsType<typeof getStaticPaths>>;

export async function GET({ params: { locale }, site, url }: Context): Promise<Response> {
  const t = getT(locale);
  const posts = await getPosts(locale);

  return rss({
    title: `${t("blog.title")} · ${t("site.brand")}`,
    description: t("blog.intro"),
    site: site ?? url.origin,
    items: posts.map(({ href, post: { data } }) => ({
      title: data.title,
      description: data.summary,
      pubDate: data.date,
      link: href,
    })),
    customData: `<language>${locale}</language>`,
  });
}
