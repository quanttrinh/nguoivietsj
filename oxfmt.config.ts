import { defineConfig } from "oxfmt";

export default defineConfig({
  // Format .astro templates, including frontmatter, with the Rust Astro compiler.
  // This requires @astrojs/compiler-rs at runtime.
  astro: true,
  // Keep the project on one deterministic formatting style.
  printWidth: 100,
  tabWidth: 2,
  useTabs: false,
  semi: true,
  singleQuote: false,
  trailingComma: "all",
  bracketSpacing: true,
  arrowParens: "always",
  // Sort imports into stable groups.
  // Side-effect imports stay in place so registration/stylesheet order is preserved.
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
  // Keep package.json field ordering stable, but never reorder scripts: the
  // project places each `pre*` hook directly after the task it guards.
  sortPackageJson: {
    sortScripts: false,
  },
  ignorePatterns: [
    "dist/",
    "styled-system/",
    ".astro/",
    ".wrangler/",
    ".devcontainer/",
    "node_modules/",
    "src/generated/",
    // Generated test artifacts: reformatting them after a test run is churn.
    ".vitest/",
    "coverage/",
    "reports/",
    "test-results/",
    "playwright-report/",
    "worker-configuration.d.ts",
    "wrangler.json",
    "pnpm-lock.yaml",
    // Drizzle Kit generates these files; formatting them causes churn.
    "drizzle/**/snapshot.json",
    "drizzle/**/migration.sql",
  ],
});
