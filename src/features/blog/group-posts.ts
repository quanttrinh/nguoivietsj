import { defaultLocale, isLocale, type Locale } from "~/platform/i18n";

export const CATEGORIES = ["news", "recap", "culture"] as const;

/** What a post has once, no matter how many languages it is written in. */
interface Shared {
  date: Date;
  author: string;
  category: (typeof CATEGORIES)[number];
  cover: { src: string };
  event?: string | undefined;
  draft: boolean;
}

interface Entry {
  /** Language and address, such as `vi/tet-2027-recap`. */
  id: string;
  data: Shared;
}

const SHARED = ["date", "author", "category", "cover", "event", "draft"] as const;

/** Group the translations of each post, newest post first. Fails when they disagree. */
export function groupPosts<Post extends Entry>(entries: readonly Post[]) {
  const posts = new Map<string, Map<Locale, Post>>();

  for (const entry of entries) {
    const [locale = "", slug = ""] = entry.id.split("/");

    if (isLocale(locale)) {
      const translations = posts.getOrInsertComputed(slug, () => new Map<Locale, Post>());
      const [other] = translations.values();
      const different = SHARED.find(
        (field) =>
          other !== undefined &&
          JSON.stringify(other.data[field]) !== JSON.stringify(entry.data[field]),
      );

      if (other !== undefined && different !== undefined) {
        throw new Error(`Blog post "${slug}": ${different} differs in ${other.id} and ${entry.id}`);
      }

      translations.set(locale, entry);
    }
  }

  return [...posts]
    .map(([slug, translations]) => ({ slug, translations }))
    .toSorted((left, right) => dateOf(right.translations) - dateOf(left.translations));
}

const dateOf = (translations: ReadonlyMap<Locale, Entry>) =>
  Math.max(...[...translations.values()].map(({ data }) => data.date.getTime()));

/** The post in this language, or in another one when it isn't translated. */
export function inLanguage<Post>(translations: ReadonlyMap<Locale, Post>, locale: Locale) {
  for (const language of [locale, defaultLocale, ...translations.keys()]) {
    const post = translations.get(language);

    if (post !== undefined) {
      return { language, post };
    }
  }

  throw new Error("A post needs at least one language");
}
