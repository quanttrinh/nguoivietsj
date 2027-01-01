import { desc, eq, sql, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import type { AUDIT_ACTION } from "~/features/events/domain/constants";
import { auditLog, registrations } from "~/features/events/server/db/registrations";
import { newId } from "~/platform/utils/uuid";

type AuditAction = (typeof AUDIT_ACTION)[keyof typeof AUDIT_ACTION];

interface AuditEntry {
  eventId: string;
  registrationId?: string;
  /** Null when an attendee made the change. */
  actorId: string | null;
  action: AuditAction;
  details?: Record<string, unknown>;
}

/** Record a change that always happens. Use it in the same batch as the change. */
export function auditEntry(db: DrizzleD1Database, entry: AuditEntry) {
  return db.insert(auditLog).values({ id: newId(), ...entry });
}

/** Record a change only when the registration matches, so a change that is refused leaves no entry. */
export function auditRegistrationWhen(
  db: DrizzleD1Database,
  { actorId, action, details }: Omit<AuditEntry, "eventId">,
  condition: SQL | undefined,
) {
  return db.run(sql`
    INSERT INTO ${auditLog} (id, event_id, registration_id, actor_id, action, details, created_at)
    SELECT ${newId()}, ${registrations.eventId}, ${registrations.id}, ${actorId}, ${action},
      ${details === undefined ? null : JSON.stringify(details)}, ${Date.now()}
    FROM ${registrations} WHERE ${condition}
  `);
}

/** Record a form change only while the form can still be changed. */
export function auditFormWhen(
  db: DrizzleD1Database,
  { actorId, action, details, eventId }: AuditEntry,
  condition: SQL,
) {
  return db.run(sql`
    INSERT INTO ${auditLog} (id, event_id, actor_id, action, details, created_at)
    SELECT ${newId()}, ${eventId}, ${actorId}, ${action}, ${JSON.stringify(details ?? null)}, ${Date.now()}
    WHERE ${condition}
  `);
}

export async function listAudit(db: DrizzleD1Database, eventId: string, limit: number) {
  const rows = await db
    .select()
    .from(auditLog)
    .where(eq(auditLog.eventId, eventId))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(limit);

  return rows.map((row) => ({
    createdAt: row.createdAt.toISOString(),
    action: row.action,
    actorUserId: row.actorId,
    targetId: row.registrationId,
    metadata: row.details,
  }));
}
