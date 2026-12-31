import { defineConfig } from "oxfmt";

export default defineConfig({
  sortImports: true,
  // Written by other tools. Files in .gitignore are already skipped.
  ignorePatterns: [".*/", "apm.lock.yaml", "drizzle/", "src/generated/"],
});
