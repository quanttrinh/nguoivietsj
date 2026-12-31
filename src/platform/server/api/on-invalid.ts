import type { sValidator } from "@hono/standard-validator";
import type { Context } from "hono";

import { apiError } from "./responses";

type Issue = Extract<
  Parameters<NonNullable<Parameters<typeof sValidator>[2]>>[0],
  { success: false }
>["error"][number];

/** Answer an invalid request with the fields that are wrong. Pass it to `sValidator`. */
export function onInvalid(
  result: { success: true } | { success: false; error: readonly Issue[] },
  ctx: Context,
) {
  if (result.success) {
    return undefined;
  }

  const issues = result.error.map((issue) => {
    const path = issue.path
      ?.map((segment) => String(typeof segment === "object" ? segment.key : segment))
      .join(".");
    const code = "code" in issue ? String(issue.code) : "validation_failed";

    return path === undefined || path === "" ? { code } : { code, path };
  });
  const fields = issues.flatMap(({ path }) => path ?? []);

  return apiError(ctx, "bad_request", 400, { fields: [...new Set(fields)], issues });
}
