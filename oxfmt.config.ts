import { defineConfig } from "oxfmt";

export default defineConfig({
  astro: true,
  printWidth: 100,
  tabWidth: 2,
  useTabs: false,
  semi: true,
  singleQuote: false,
  trailingComma: "all",
  bracketSpacing: true,
  arrowParens: "always",
  sortImports: {
    internalPattern: ["~/", "@/", "styled-system/"],
    groups: [
      "builtin",
      "external",
      "astro",
      ["internal", "subpath"],
      ["parent", "sibling", "index"],
      "style",
      "unknown",
    ],
    customGroups: [{ groupName: "astro", elementNamePattern: ["astro:**", "virtual:**"] }],
    newlinesBetween: true,
  },
  sortPackageJson: {
    sortScripts: false,
  },
  ignorePatterns: [
    "dist/",
    "styled-system/",
    ".*/**",
    "*{.,-}lock.*",
    "node_modules/",
    "src/generated/",
    "coverage/",
    "reports/",
    "test-results/",
    "playwright-report/",
    "worker-configuration.d.ts",
    "wrangler.json",
    "pnpm-lock.yaml",
    // Drizzle Kit generates these files; formatting them causes churn.
    "drizzle/**",
  ],
});
