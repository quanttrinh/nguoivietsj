import { sValidator } from "@hono/standard-validator";
import { type } from "arktype";
import { Hono } from "hono";
import { expect, test } from "vitest";

import { onInvalid } from "~/platform/server/api/on-invalid";
import { apiError, apiSuccess, rateLimited } from "~/platform/server/api/responses";

const app = new Hono()
  .get("/success", (ctx) => apiSuccess(ctx, { value: 1 }))
  .get("/created", (ctx) =>
    apiSuccess(ctx, { value: 2 }, { status: 201, meta: { warnings: [] }, headers: { "x-a": "b" } }),
  )
  .get("/error", (ctx) =>
    apiError(ctx, "event_invalid_payload", 400, { fields: ["name"], issues: [{ code: "row" }] }),
  )
  .get("/limited", (ctx) => rateLimited(ctx))
  .post("/validate", sValidator("json", type({ person: { age: "number" } }), onInvalid), (ctx) =>
    apiSuccess(ctx, ctx.req.valid("json").person.age),
  );

function send(body: unknown) {
  return app.request("/validate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("answers with data that isn't cached", async () => {
  const response = await app.request("/success");

  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    status: "success",
    data: { value: 1 },
    error: null,
    meta: {},
  });
});

test("can set the status, meta and headers", async () => {
  const response = await app.request("/created");

  expect(response.status).toBe(201);
  expect(response.headers.get("x-a")).toBe("b");
  expect(await response.json()).toMatchObject({ meta: { warnings: [] } });
});

test("answers with errors in the reader's language", async () => {
  const response = await app.request("/error", { headers: { "x-locale": "fr" } });

  expect(response.status).toBe(400);
  expect(response.headers.get("vary")).toContain("X-Locale");
  expect(await response.json()).toEqual({
    status: "error",
    data: null,
    error: {
      code: "event_invalid_payload",
      message: "Certains champs sont invalides.",
      fields: ["name"],
      issues: [{ code: "row" }],
    },
    meta: {},
  });
});

test("says when to try again", async () => {
  expect((await app.request("/limited")).headers.get("retry-after")).toBe("60");
});

test("names the fields that are wrong", async () => {
  expect((await send({ person: { age: 3 } })).status).toBe(200);
  expect(await (await send({ person: { age: "3" } })).json()).toMatchObject({
    error: { code: "bad_request", fields: ["person.age"] },
  });
});
