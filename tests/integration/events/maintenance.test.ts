import { eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { expect, test } from "vitest";

import { events } from "~/features/events/server/db/events";
import {
  emails,
  payments,
  registrations,
  registrationTickets,
} from "~/features/events/server/db/registrations";
import { statusSessions } from "~/features/events/server/db/status";
import { runEventMaintenance } from "~/features/events/server/maintenance";

import { startSeededDatabase } from "../helpers/d1";
import { eventIdBySlug } from "../helpers/events";

const SLUG = "summer-picnic-2027";

test.for([true, false])(
  "keeps totals, then removes who registered (end time: %s)",
  async (ends) => {
    const { db: database, dispose } = await startSeededDatabase();
    const db = drizzle(database);

    try {
      const id = await eventIdBySlug(database, SLUG);
      const ofEvent = eq(registrations.eventId, id);
      const [count, otherCount] = [
        await db.$count(registrations, ofEvent),
        await db.$count(registrations),
      ];
      const [event] = await db
        .select({ endsAt: ends ? events.endsAt : events.startsAt })
        .from(events)
        .where(eq(events.id, id));
      const endsAt = event?.endsAt;

      if (!ends) {
        await db.update(events).set({ endsAt: null }).where(eq(events.id, id));
      }

      expect.assert(endsAt instanceof Date);

      await runEventMaintenance(database, new Date(endsAt.getTime() + 1));
      expect(await db.$count(registrations, ofEvent)).toBe(count);

      const later = new Date(endsAt);
      later.setUTCMonth(later.getUTCMonth() + 3, later.getUTCDate() + 1);
      await runEventMaintenance(database, later);

      expect(await db.$count(registrations)).toBe(otherCount - count);
      expect(await db.$count(registrationTickets, eq(registrationTickets.eventId, id))).toBe(0);
      // Everything about a removed person goes too.
      for (const table of [payments, emails]) {
        const orphans = await db
          .select({ id: table.id })
          .from(table)
          .leftJoin(registrations, eq(registrations.id, table.registrationId))
          .where(isNull(registrations.id));
        expect(orphans).toEqual([]);
      }
      expect(await db.$count(statusSessions)).toBeLessThan(otherCount);

      const [kept] = await db
        .select({ totals: events.totals })
        .from(events)
        .where(eq(events.id, id));
      expect(kept?.totals).toMatchObject({ registrations: count, cancelled: 0, checkedIn: 3 });
      expect(kept?.totals?.paidMinor).toBeGreaterThan(0);
      expect(kept?.totals?.tickets.general).toBeGreaterThan(0);

      // A second run must not replace the totals with zeros.
      await runEventMaintenance(database, later);
      const [again] = await db
        .select({ totals: events.totals })
        .from(events)
        .where(eq(events.id, id));
      expect(again).toEqual(kept);
    } finally {
      await dispose();
    }
  },
);
