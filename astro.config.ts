import { precompile } from "@ark/aot/unplugin";
import cloudflare from "@astrojs/cloudflare";
import preact from "@astrojs/preact";
import { pandacss } from "@pandacss/vite";
import { defineConfig, envField, fontProviders } from "astro/config";

import { i18nConfig } from "./i18n.config";
import { i18nIntegration } from "./plugins/i18n";
import { modulePreloads } from "./plugins/module-preloads";
import { quiSsr } from "./plugins/qui-ssr";
import { security } from "./plugins/security";

export default defineConfig({
  prefetch: { prefetchAll: true, defaultStrategy: "hover" },
  output: "static",
  adapter: cloudflare({ imageService: "compile" }),
  session: false,
  i18n: {
    defaultLocale: i18nConfig.defaultLocale,
    locales: Object.keys(i18nConfig.locales),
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
  integrations: [
    security({ headersFileName: "_headers" }),
    preact(),
    i18nIntegration(i18nConfig),
    quiSsr(),
    modulePreloads({
      global: {
        preload: ["astro:transitions/client", "preact", "~/platform/client/api/client"],
      },
      routes: [{ match: /\/admin\/events\/view\/checkin\/$/u, prefetch: [{ package: "qr" }] }],
      budget: 120_000,
    }),
  ],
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
    plugins: [precompile.vite(), pandacss({ transform: true })],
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
