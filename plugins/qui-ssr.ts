// @boundary shared
import { glob, readFile, writeFile } from "node:fs/promises";

import { renderToString } from "@quanttrinh/qui/ssr";
import { withShadowStylesheet } from "@quanttrinh/qui/ssr-styles";
import type { AstroIntegration } from "astro";

const STYLESHEET = /<link\b(?=[^>]*\bdata-qui-styles\b)[^>]*\bhref="(?<href>[^"]+)"/u;

/** Render the Qui components in one page, so they are styled before JavaScript loads. */
async function renderComponents(html: string): Promise<string> {
  const href = STYLESHEET.exec(html)?.groups?.href;

  if (href === undefined) {
    return html;
  }

  const result = await renderToString(
    html,
    withShadowStylesheet({ href }, { fullDocument: true, reuseWindow: true }),
  );
  const [problem] = result.diagnostics;

  if (problem !== undefined) {
    throw new Error(`Qui could not render a page: ${problem.messageText}`);
  }

  return result.html ?? html;
}

/** Runs on the built files, which keeps the renderer out of the Worker. */
export function quiSsr(): AstroIntegration {
  return {
    name: "qui-ssr",
    hooks: {
      "astro:build:done": async ({ dir, logger }) => {
        const files = await Array.fromAsync(glob("**/*.html", { cwd: dir }));

        // The renderer keeps one window, so pages go one at a time.
        for (const file of files) {
          const url = new URL(file, dir);
          // oxlint-disable-next-line eslint/no-await-in-loop -- the shared window renders one page at a time.
          await writeFile(url, await renderComponents(await readFile(url, "utf8")));
        }

        logger.info(`rendered components in ${files.length} pages`);
      },
    },
  };
}
