import { precompile } from "@ark/aot/unplugin";
import cloudflare from "@astrojs/cloudflare";
import preact from "@astrojs/preact";
import { pandacss } from "@pandacss/vite";
import type { AstroIntegration } from "astro";
import { defineConfig, envField, fontProviders } from "astro/config";
import type { Plugin } from "vite";

import { quiSsr } from "./plugins/qui-ssr";
import { security } from "./plugins/security";
import { defaultLocale, localeCodes } from "./src/platform/i18n/locales";

/** Opens every staff address with the one staff page in development, as `_redirects` does once built. */
const staffLinks: Plugin = {
  name: "staff-links",
  enforce: "pre",
  configureServer: ({ middlewares }) => {
    middlewares.use((request, _response, next) => {
      request.url = request.url?.replace(/^\/(\w+)\/admin\/[^?]+/u, "/$1/admin/");
      request.originalUrl = request.url;
      next();
    });
  },
};

/** Shows every shared component at `/en/components`, in development only. */
const componentsPage: AstroIntegration = {
  name: "components-page",
  hooks: {
    "astro:config:setup": ({ command, injectRoute }) => {
      if (command === "dev") {
        injectRoute({
          pattern: "/[locale]/components",
          entrypoint: new URL("src/dev/components.astro", import.meta.url),
        });
      }
    },
  },
};

export default defineConfig({
  prefetch: { prefetchAll: true, defaultStrategy: "hover" },
  output: "static",
  adapter: cloudflare({ imageService: "compile" }),
  session: false,
  i18n: {
    defaultLocale,
    locales: [...localeCodes],
    routing: { prefixDefaultLocale: true },
  },
  env: {
    schema: {
      TURNSTILE_SITE_KEY: envField.string({ context: "client", access: "public" }),
      TURNSTILE_SCRIPT_URL: envField.string({ context: "client", access: "public" }),
      PUBLIC_CLOUDFLARE_ANALYTICS_TOKEN: envField.string({
        context: "client",
        access: "public",
        default: "",
      }),
    },
  },
  integrations: [security({ headersFileName: "_headers" }), preact(), quiSsr(), componentsPage],
  markdown: {
    syntaxHighlight: false,
  },
  build: {
    inlineStylesheets: "never",
  },
  fonts: [
    {
      name: "Literata",
      cssVariable: "--font-literata",
      provider: fontProviders.fontsource(),
      weights: ["400 700"],
      styles: ["normal"],
      subsets: ["latin", "latin-ext", "vietnamese"],
      fallbacks: ["Georgia", "serif"],
    },
  ],
  vite: {
    plugins: [staffLinks, precompile.vite(), pandacss({ transform: true })],
    resolve: {
      tsconfigPaths: true,
    },
    // Added while compiling JSX, so Vite would find them late and reload in the middle of a request.
    optimizeDeps: { include: ["preact/devtools", "preact/jsx-dev-runtime"] },
    build: {
      assetsInlineLimit: 0,
    },
  },
});
