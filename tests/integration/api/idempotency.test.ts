import { describe, expect } from "vitest";

import { runEventMaintenance } from "~/features/events/server/maintenance";

import { JSON_HEADERS } from "../helpers/constants";
import { eventIdBySlug } from "../helpers/events";
import { expectRow, parseJson } from "../helpers/http";
import { test } from "./harness";

function postWithKey(key: string, body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { ...JSON_HEADERS, "idempotency-key": key },
    body: JSON.stringify(body),
  };
}

describe("idempotency middleware", () => {
  test.beforeAll(async ({ api }) => {
    await api.signIn("admin@example.com");
  });

  test("replays messages, individual email, extend, and manual registration without duplicating work", async ({
    api,
  }) => {
    const reg = expectRow(
      await api.db
        .prepare(
          "SELECT id, event_id, payment_due_at FROM registrations WHERE full_name = 'Dorothy Vaughan'",
        )
        .first<{ id: string; event_id: string; payment_due_at: number | null }>(),
    );
    const eventId = reg.event_id;

    // 1. Event-wide message broadcast
    const msgPath = `/api/admin/events/${eventId}/messages`;
    const msgBody = { audience: "all", subject: "Idempotent broadcast", body: "Hello once." };
    const msg1 = await api.request(msgPath, postWithKey("msg-key-1", msgBody));
    const msg2 = await api.request(msgPath, postWithKey("msg-key-1", msgBody));

    expect(msg1.status).toBe(201);
    expect(msg2.status).toBe(201);
    expect(msg2.headers.get("idempotency-replayed")).toBe("true");
    const msgCount = await api.db
      .prepare("SELECT count(*) AS total FROM messages WHERE subject = 'Idempotent broadcast'")
      .first<{ total: number }>();
    expect(msgCount?.total).toBe(1);

    // 2. Individual registration no-reply email
    const emailPath = `/api/admin/events/${eventId}/registrations/${reg.id}/email`;
    const emailBody = { subject: "Idempotent direct", body: "One email only." };
    const email1 = await api.request(emailPath, postWithKey("email-key-1", emailBody));
    const email2 = await api.request(emailPath, postWithKey("email-key-1", emailBody));

    expect(email1.status).toBe(201);
    expect(email2.status).toBe(201);
    expect(email2.headers.get("idempotency-replayed")).toBe("true");
    const emailCount = await api.db
      .prepare("SELECT count(*) AS total FROM messages WHERE subject = 'Idempotent direct'")
      .first<{ total: number }>();
    expect(emailCount?.total).toBe(1);

    // 3. Extend payment deadline
    await api.db
      .prepare("UPDATE registrations SET payment_due_at = ? WHERE id = ?")
      .bind(Date.now() + 86_400_000, reg.id)
      .run();
    const extendPath = `/api/admin/events/${eventId}/registrations/${reg.id}/extend`;
    const extend1 = await api.request(extendPath, postWithKey("extend-key-1", { days: 3 }));
    const afterFirst = expectRow(
      await api.db
        .prepare("SELECT payment_due_at FROM registrations WHERE id = ?")
        .bind(reg.id)
        .first<{ payment_due_at: number | null }>(),
    );
    const extend2 = await api.request(extendPath, postWithKey("extend-key-1", { days: 3 }));
    const afterSecond = expectRow(
      await api.db
        .prepare("SELECT payment_due_at FROM registrations WHERE id = ?")
        .bind(reg.id)
        .first<{ payment_due_at: number | null }>(),
    );

    expect(extend1.status).toBe(200);
    expect(extend2.status).toBe(200);
    expect(extend2.headers.get("idempotency-replayed")).toBe("true");
    expect(afterSecond.payment_due_at).toBe(afterFirst.payment_due_at);

    // 4. Staff manual registration
    const manualPath = `/api/admin/events/${eventId}/registrations/manual`;
    const manualBody = {
      fullName: "Idempotent Walkin",
      email: "walkin-idemp@example.com",
      tickets: [{ key: "general", quantity: 1 }],
      consent: true,
    };
    const reg1 = await api.request(manualPath, postWithKey("manual-key-1", manualBody));
    const reg2 = await api.request(manualPath, postWithKey("manual-key-1", manualBody));
    const reg1Body = await parseJson<{ data: { registration: { id: string } } }>(reg1);
    const reg2Body = await parseJson<{ data: { registration: { id: string } } }>(reg2);

    expect(reg1.status).toBe(201);
    expect(reg2.status).toBe(201);
    expect(reg2.headers.get("idempotency-replayed")).toBe("true");
    expect(reg2Body.data.registration.id).toBe(reg1Body.data.registration.id);
    const regCount = await api.db
      .prepare(
        "SELECT count(*) AS total FROM registrations WHERE email = 'walkin-idemp@example.com'",
      )
      .first<{ total: number }>();
    expect(regCount?.total).toBe(1);
  });

  test("rejects key reuse with a different payload, rejects invalid keys, and releases 400s", async ({
    api,
  }) => {
    const eventId = await eventIdBySlug(api.db, "summer-picnic-2027");
    const path = `/api/admin/events/${eventId}/messages`;

    // Invalid key rejected
    const badKey = await api.request(
      path,
      postWithKey("has space", { audience: "all", subject: "A", body: "B" }),
    );
    expect(badKey.status).toBe(400);

    // 400 validation failure does not lock the key
    const invalid = await api.request(
      path,
      postWithKey("retry-after-400", { audience: "all", subject: " ", body: "B" }),
    );
    expect(invalid.status).toBe(400);
    const fixed = await api.request(
      path,
      postWithKey("retry-after-400", { audience: "all", subject: "Fixed", body: "B" }),
    );
    expect(fixed.status).toBe(201);

    // Reusing key with different body returns 409 conflict
    const conflict = await api.request(
      path,
      postWithKey("retry-after-400", { audience: "all", subject: "Different", body: "B" }),
    );
    const conflictBody = await parseJson<{ error: { code: string } }>(conflict);
    expect(conflict.status).toBe(409);
    expect(conflictBody.error.code).toBe("idempotency_key_conflict");
  });

  test("cleans up expired idempotency keys during daily maintenance", async ({ api }) => {
    const past = Date.now() - 1000;
    const future = Date.now() + 60_000;

    await api.db
      .prepare(
        "INSERT INTO idempotency_keys (scope_key, request_hash, status, response_body, expires_at) VALUES (?, 'h', 200, '{}', ?), (?, 'h', 200, '{}', ?)",
      )
      .bind("expired-key", past, "live-key", future)
      .run();

    await runEventMaintenance(api.db, new Date());

    const remaining = await api.db
      .prepare(
        "SELECT scope_key FROM idempotency_keys WHERE scope_key IN ('expired-key', 'live-key')",
      )
      .all<{ scope_key: string }>();

    expect(remaining.results.map((row) => row.scope_key)).toEqual(["live-key"]);
  });
});
