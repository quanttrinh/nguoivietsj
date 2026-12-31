import { precompile } from "@ark/aot/unplugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

/** Vite options shared by every project. */
const shared = {
  plugins: [precompile.vite()],
  resolve: {
    tsconfigPaths: true,
  },
};

/** Preact JSX transform, only needed by component tests. */
const preact = {
  oxc: { jsx: { runtime: "automatic" as const, importSource: "preact" } },
};

export default defineConfig({
  test: {
    restoreMocks: true,
    projects: [
      {
        ...shared,
        ...preact,
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.ts"],
        },
      },
      {
        ...shared,
        test: {
          name: "integration",
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
          setupFiles: ["./tests/integration/api/setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 30_000,
        },
      },
      {
        ...shared,
        ...preact,
        // Found mid-test otherwise, which reloads the page when the cache is empty.
        optimizeDeps: { include: ["preact/jsx-dev-runtime"] },
        test: {
          name: "browser",
          include: ["tests/browser/**/*.test.tsx"],
          testTimeout: 15_000,
          hookTimeout: 15_000,
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
