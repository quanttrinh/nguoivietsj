import { afterAll, beforeAll, expect } from "vitest";

import { createApiHarness, type ApiHarness } from "../harness";
import {
  apiJsonBody,
  expectApiResponse,
  expectNoWrites,
  fc,
  fcTest,
  fuzzInit,
  FUZZ_PARAMS,
  idSegment,
  locale,
  nastyText,
  query,
  safeHeaderValue,
  seededIdFrom,
  snapshotCounts,
  withQuery,
} from "./toolkit";

let api: ApiHarness;
let eventIdPool: string[] = [];
let registrationIdPool: string[] = [];

beforeAll(async () => {
  api = await createApiHarness();
  const events = await api.db.prepare("SELECT id FROM events").all<{ id: string }>();
  const registrations = await api.db
    .prepare("SELECT id FROM registrations LIMIT 5")
    .all<{ id: string }>();
  eventIdPool = events.results.map((row) => row.id);
  registrationIdPool = registrations.results.map((row) => row.id);
});

afterAll(async () => {
  await api.close();
});

const eventId = fc.oneof(
  seededIdFrom(["01a19000-0000-7000-8000-000000000001"]).chain(() =>
    eventIdPool.length > 0 ? seededIdFrom(eventIdPool) : idSegment,
  ),
  idSegment,
);

const registrationId = fc.oneof(
  seededIdFrom(["01a19000-0000-7000-8000-000000000001"]).chain(() =>
    registrationIdPool.length > 0 ? seededIdFrom(registrationIdPool) : idSegment,
  ),
  idSegment,
);

fcTest.prop([apiJsonBody], FUZZ_PARAMS)(
  "POST /api/auth/code never 500s on random bodies",
  async (body) => {
    const response = await api.request(
      "/api/auth/code",
      fuzzInit({ body, headers: { "x-turnstile-token": "test-token" }, method: "POST" }),
    );

    await expectApiResponse(response);
  },
);

fcTest.prop([apiJsonBody], FUZZ_PARAMS)(
  "POST /api/auth/sign-in never 500s on random bodies",
  async (body) => {
    const response = await api.request("/api/auth/sign-in", fuzzInit({ body, method: "POST" }));

    await expectApiResponse(response);
  },
);

fcTest.prop([nastyText, locale], FUZZ_PARAMS)(
  "GET /api/events/status/link always redirects safely to a localized status path",
  async (rawToken, rawLocale) => {
    const response = await api.request(
      `/api/events/status/link?token=${encodeURIComponent(rawToken)}&locale=${encodeURIComponent(rawLocale)}`,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toMatch(/^\/(?:en|fr|vi)\/events\/status\/view$/u);
  },
);

fcTest.prop([apiJsonBody, nastyText], FUZZ_PARAMS)(
  "PATCH /api/events/status/contact and POST /cancel never 500 on random cookies and bodies",
  async (body, rawToken) => {
    const cookie = `status_session=${encodeURIComponent(safeHeaderValue(rawToken).slice(0, 80))}`;
    const contact = await api.request(
      "/api/events/status/contact",
      fuzzInit({ body, headers: { cookie }, method: "PATCH" }),
    );
    const cancel = await api.request(
      "/api/events/status/cancel",
      fuzzInit({ body, headers: { cookie }, method: "POST" }),
    );

    await expectApiResponse(contact);
    await expectApiResponse(cancel);
  },
);

fcTest.prop([eventId, query], FUZZ_PARAMS)(
  "GET /api/admin/events/:eventId/check-ins tolerates arbitrary ids and queries",
  async (id, rawQuery) => {
    await api.signIn("admin@example.com");
    const response = await api.request(withQuery(`/api/admin/events/${id}/check-ins`, rawQuery));

    await expectApiResponse(response);
  },
);

fcTest.prop([eventId, apiJsonBody], FUZZ_PARAMS)(
  "GET and POST /api/admin/events/:eventId/messages tolerate arbitrary ids and bodies",
  async (id, body) => {
    await api.signIn("admin@example.com");
    const getRes = await api.request(`/api/admin/events/${id}/messages`);
    const postRes = await api.request(
      `/api/admin/events/${id}/messages`,
      fuzzInit({ body, method: "POST" }),
    );

    await expectApiResponse(getRes);
    await expectApiResponse(postRes);
  },
);

fcTest.prop([eventId, apiJsonBody], FUZZ_PARAMS)(
  "POST /api/admin/events/:eventId/attendees never 500s on random bodies",
  async (id, body) => {
    await api.signIn("admin@example.com");
    const response = await api.request(
      `/api/admin/events/${id}/attendees`,
      fuzzInit({ body, method: "POST" }),
    );

    await expectApiResponse(response);
  },
);

const mutationAction = fc.constantFrom("cancel", "restore", "refund", "extend");

fcTest.prop([eventId, registrationId, mutationAction, apiJsonBody], FUZZ_PARAMS)(
  "POST registration mutation routes reject junk without a 500 or partial write",
  async (evId, regId, action, body) => {
    await api.signIn("admin@example.com");
    const before = await snapshotCounts(api.db, ["registrations", "payments"]);
    const response = await api.request(
      `/api/admin/events/${evId}/registrations/${regId}/${action}`,
      fuzzInit({ body, method: "POST" }),
    );

    await expectApiResponse(response);

    if (response.status >= 400) {
      await expectNoWrites(api.db, before, ["registrations", "payments"]);
    }
  },
);
