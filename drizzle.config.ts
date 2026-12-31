import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/features/*/server/db/*.ts",
  out: "./drizzle/main",
});
