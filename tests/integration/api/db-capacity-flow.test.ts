/* oxlint-disable typescript/no-unsafe-type-assertion, typescript/no-unsafe-assignment, typescript/no-unsafe-member-access -- API response bodies are asserted here. */
import { describe, expect, onTestFinished } from "vitest";

import type { D1 } from "../helpers/d1";
import { test, type ApiHarness } from "./harness";

const SLUG = "test-event-2027";

async function eventId(db: D1) {
  const row = await db
    .prepare("SELECT event_id AS id FROM event_slugs WHERE slug = ?")
    .bind(SLUG)
    .first<{ id: string }>();

  expect.assert(row !== null, `expected seeded event ${SLUG}`);

  return row.id;
}

async function countRegistrations(db: D1, id: string) {
  const row = await db
    .prepare("SELECT COUNT(*) AS count FROM registrations WHERE event_id = ?")
    .bind(id)
    .first<{ count: number }>();

  expect.assert(row !== null, "expected a registration count");

  return row.count;
}

async function countTickets(db: D1, id: string) {
  const row = await db
    .prepare("SELECT COUNT(*) AS count FROM registration_tickets WHERE event_id = ?")
    .bind(id)
    .first<{ count: number }>();

  expect.assert(row !== null, "expected a registration ticket count");

  return row.count;
}

function registrationBody(email: string, key = "general"): Record<string, unknown> {
  return {
    fullName: "Capacity Flow Person",
    contacts: [{ kind: "email", email, isConfirmation: true }],
    tickets: [{ key, quantity: 1 }],
    consent: true,
    formVersion: 1,
  };
}

function postRegistration(api: ApiHarness, email: string, key = "general"): Promise<Response> {
  return api.request(`/api/events/${SLUG}/registrations`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-turnstile-token": "test-token" },
    body: JSON.stringify(registrationBody(email, key)),
  });
}

async function errorCode(response: Response) {
  const body = (await response.json()) as { error?: { code?: string } };

  return body.error?.code;
}

describe("API and D1 capacity/state flow", () => {
  test("admits exactly one registration when the committed general capacity is one", async ({
    api,
  }) => {
    const id = await eventId(api.db);
    const type = await api.db
      .prepare("SELECT capacity FROM ticket_types WHERE event_id = ? AND key = 'general'")
      .bind(id)
      .first<{ capacity: number | null }>();
    const sold = await api.db
      .prepare(
        "SELECT sold AS tickets_sold FROM ticket_types WHERE event_id = ? AND key = 'general'",
      )
      .bind(id)
      .first<{ tickets_sold: number }>();

    expect.assert(type !== null, "expected the seeded general ticket type");
    expect.assert(sold !== null, "expected general ticket type stats");

    const registrationsBefore = await countRegistrations(api.db, id);
    const ticketsBefore = await countTickets(api.db, id);

    onTestFinished(async () => {
      await api.db
        .prepare("UPDATE ticket_types SET capacity = ? WHERE event_id = ? AND key = 'general'")
        .bind(type.capacity, id)
        .run();
      await api.db
        .prepare("UPDATE ticket_types SET sold = ? WHERE event_id = ? AND key = 'general'")
        .bind(sold.tickets_sold, id)
        .run();
    });

    // The seed already sold one general ticket; reset the materialized counter
    // so a capacity of one admits exactly one additional ticket.
    await api.db
      .prepare("UPDATE ticket_types SET capacity = 1 WHERE event_id = ? AND key = 'general'")
      .bind(id)
      .run();
    await api.db
      .prepare("UPDATE ticket_types SET sold = 0 WHERE event_id = ? AND key = 'general'")
      .bind(id)
      .run();

    const first = await postRegistration(api, "db-capacity-first@example.com");
    const second = await postRegistration(api, "db-capacity-second@example.com");
    const statuses = [first.status, second.status];

    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status >= 400)).toHaveLength(1);

    const rejected = first.status === 201 ? second : first;

    expect(rejected.status).toBe(409);
    expect(await errorCode(rejected)).toBe("event_ticket_type_capacity_reached");
    expect(await countRegistrations(api.db, id)).toBe(registrationsBefore + 1);
    expect(await countTickets(api.db, id)).toBe(ticketsBefore + 1);
  });

  test("rejects a registration once the committed total ticket limit is reached", async ({
    api,
  }) => {
    const id = await eventId(api.db);
    const limit = await api.db
      .prepare("SELECT capacity AS max_total_tickets FROM events WHERE id = ?")
      .bind(id)
      .first<{ max_total_tickets: number | null }>();

    expect.assert(limit !== null, "expected seeded event ticket limits");

    const registrationsBefore = await countRegistrations(api.db, id);

    onTestFinished(async () => {
      await api.db
        .prepare("UPDATE events SET capacity = ? WHERE id = ?")
        .bind(limit.max_total_tickets, id)
        .run();
    });

    await api.db.prepare("UPDATE events SET capacity = ? WHERE id = ?").bind(0, id).run();

    const response = await postRegistration(api, "db-total-limit@example.com");

    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe("event_capacity_reached");
    expect(await countRegistrations(api.db, id)).toBe(registrationsBefore);
  });

  test("rejects a registration when no form is published", async ({ api }) => {
    const id = await eventId(api.db);
    const form = await api.db
      .prepare("SELECT status FROM form_versions WHERE event_id = ? AND version = 1")
      .bind(id)
      .first<{ status: string }>();

    expect.assert(form !== null, "expected the seeded published form version");

    const registrationsBefore = await countRegistrations(api.db, id);

    onTestFinished(async () => {
      await api.db
        .prepare("UPDATE form_versions SET status = ? WHERE event_id = ? AND version = 1")
        .bind(form.status, id)
        .run();
    });

    await api.db
      .prepare("UPDATE form_versions SET status = 'draft' WHERE event_id = ? AND version = 1")
      .bind(id)
      .run();

    const response = await postRegistration(api, "db-draft-form@example.com");

    expect(response.status).toBe(409);
    expect(await errorCode(response)).toBe("event_unavailable");
    expect(await countRegistrations(api.db, id)).toBe(registrationsBefore);
  });

  test.for(["general", "child"] as const)(
    "hides a deactivated %s ticket from detail and rejects registrations for it",
    async (key, { api }) => {
      const id = await eventId(api.db);
      const type = await api.db
        .prepare("SELECT active FROM ticket_types WHERE event_id = ? AND key = ?")
        .bind(id, key)
        .first<{ active: number }>();

      expect.assert(type !== null, "expected the seeded ticket type");

      const registrationsBefore = await countRegistrations(api.db, id);

      onTestFinished(async () => {
        await api.db
          .prepare("UPDATE ticket_types SET active = ? WHERE event_id = ? AND key = ?")
          .bind(type.active, id, key)
          .run();
      });

      await api.db
        .prepare("UPDATE ticket_types SET active = 0 WHERE event_id = ? AND key = ?")
        .bind(id, key)
        .run();

      const detail = await api.request(`/api/events/${SLUG}`);
      const detailBody = (await detail.json()) as {
        data?: { form?: { tickets?: { key: string }[] } | null };
      };
      const visibleKeys = detailBody.data?.form?.tickets?.map((ticket) => ticket.key) ?? [];

      expect(detail.status).toBe(200);
      expect(visibleKeys).not.toContain(key);
      expect(visibleKeys).toContain(key === "general" ? "child" : "general");

      const response = await postRegistration(api, `db-inactive-${key}@example.com`, key);

      expect(response.status).toBe(409);
      expect(await errorCode(response)).toBe("event_ticket_type_unavailable");
      expect(await countRegistrations(api.db, id)).toBe(registrationsBefore);
    },
  );
});
