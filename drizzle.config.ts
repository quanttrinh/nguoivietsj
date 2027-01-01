import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: ["./src/platform/server/db/idempotency.ts", "./src/features/*/server/db/*.ts"],
  out: "./drizzle/main",
});
