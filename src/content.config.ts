import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection } from "astro:content";

import { CATEGORIES } from "~/features/blog/group-posts";

// Astro only accepts Zod here. It runs during the build, so none of it reaches the site or the Worker.
/** One file per language, such as `vi/tet-2027-recap.md`. `.pages.yml` has the same fields. */
const blog = defineCollection({
  loader: glob({ base: "src/content/blog", pattern: "{en,fr,vi}/*.md" }),
  schema: ({ image }) =>
    z.strictObject({
      title: z.string().min(1).max(120),
      summary: z.string().min(1).max(300),
      coverAlt: z.string().min(1).max(300),
      // The same in every language.
      date: z.coerce.date(),
      author: z.string().min(1),
      category: z.enum(CATEGORIES),
      cover: image(),
      // The editor saves an empty field as empty text.
      event: z
        .string()
        .trim()
        .optional()
        .transform((event) => (event === "" ? undefined : event))
        .pipe(
          z
            .string()
            .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
            .optional(),
        ),
      draft: z.boolean().default(false),
    }),
});

export const collections = { blog };
