// @boundary server
import { and, desc, eq, type SQL, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION, FORM_VERSION_STATUS } from "~/features/events/domain/constants";
import type { FormVersionInput, FormVersionRecord } from "~/features/events/domain/types";
import { auditEntry } from "~/features/events/server/db/audit";
import { formVersions } from "~/features/events/server/db/events";

export function toFormVersion(row: typeof formVersions.$inferSelect): FormVersionRecord {
  return {
    eventId: row.eventId,
    version: row.version,
    schema: row.schema,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}

export const publishedForm = (eventId: string | SQL) =>
  and(eq(formVersions.eventId, eventId), eq(formVersions.status, FORM_VERSION_STATUS.published));

export async function listForms(
  db: DrizzleD1Database,
  eventId: string,
): Promise<FormVersionRecord[]> {
  const rows = await db
    .select()
    .from(formVersions)
    .where(eq(formVersions.eventId, eventId))
    .orderBy(desc(formVersions.version));

  return rows.map((row) => toFormVersion(row));
}

/** Find one version of an event's form, or the published one. */
export async function findForm(
  db: DrizzleD1Database,
  eventId: string,
  version: number | null,
): Promise<FormVersionRecord | null> {
  const [row] = await db
    .select()
    .from(formVersions)
    .where(
      version === null
        ? publishedForm(eventId)
        : and(eq(formVersions.eventId, eventId), eq(formVersions.version, version)),
    );

  return row === undefined ? null : toFormVersion(row);
}

/** Save a new version. Publishing one archives the version it replaces. */
export async function createForm(
  db: DrizzleD1Database,
  eventId: string,
  input: FormVersionInput,
  actorId: string,
): Promise<FormVersionRecord> {
  const published = input.status === FORM_VERSION_STATUS.published;
  const insert = db
    .insert(formVersions)
    .values({
      ...input,
      eventId,
      createdBy: actorId,
      publishedAt: published ? new Date() : null,
    })
    .returning();
  const audit = auditEntry(db, {
    eventId,
    actorId,
    action: published ? AUDIT_ACTION.formPublish : AUDIT_ACTION.formSave,
    details: { version: input.version },
  });
  const archive = db
    .update(formVersions)
    .set({ status: FORM_VERSION_STATUS.archived })
    .where(and(publishedForm(eventId), sql`${published}`));
  const [, [row]] = await db.batch([archive, insert, audit]);

  if (row === undefined) {
    throw new Error("The new form version was not saved");
  }

  return toFormVersion(row);
}
