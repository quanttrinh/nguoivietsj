import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: ["./src/platform/server/db/user.ts", "./src/features/*/server/db/*.ts"],
  out: "./drizzle/main",
});
