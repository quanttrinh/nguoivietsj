import { and, desc, eq, type SQL, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION, FORM_VERSION_STATUS } from "~/features/events/domain/constants";
import type { FormVersionInput, FormVersionRecord } from "~/features/events/domain/types";
import { auditEntry, auditFormWhen } from "~/features/events/server/db/audit";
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

export function publishedForm(eventId: string | SQL) {
  return and(
    eq(formVersions.eventId, eventId),
    eq(formVersions.status, FORM_VERSION_STATUS.published),
  );
}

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

/** Change a draft, and publish it if asked. A version already published never changes. */
export async function updateDraft(
  db: DrizzleD1Database,
  eventId: string,
  { schema, status, version }: FormVersionInput,
  actorId: string,
): Promise<FormVersionRecord | null> {
  const published = status === FORM_VERSION_STATUS.published;
  const draft = and(
    eq(formVersions.eventId, eventId),
    eq(formVersions.version, version),
    eq(formVersions.status, FORM_VERSION_STATUS.draft),
  );
  const isDraft = sql`EXISTS (SELECT 1 FROM ${formVersions} AS f WHERE f.event_id = ${eventId} AND f.version = ${version} AND f.status = 'draft')`;
  const replaced = and(publishedForm(eventId), sql`${published}`, isDraft);
  const results = await db.batch([
    auditFormWhen(
      db,
      {
        eventId,
        actorId,
        action: published ? AUDIT_ACTION.formPublish : AUDIT_ACTION.formSave,
        details: { version },
      },
      isDraft,
    ),
    db.update(formVersions).set({ status: FORM_VERSION_STATUS.archived }).where(replaced),
    db
      .update(formVersions)
      .set({ schema, status, publishedAt: published ? new Date() : null })
      .where(draft)
      .returning(),
  ]);

  const [row] = results[2];

  return row === undefined ? null : toFormVersion(row);
}
