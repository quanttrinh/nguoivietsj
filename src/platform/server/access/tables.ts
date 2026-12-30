// @boundary server
import { index, integer, text, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";

import { createdAt, defineTable, instant } from "~/platform/server/db/columns";

/** Emailed codes for one kind of subject, removed with the subject. */
export const defineCodes = (name: string, subject: () => AnySQLiteColumn) =>
  defineTable(
    name,
    {
      id: text().primaryKey(),
      subjectId: text().notNull().references(subject, { onDelete: "cascade" }),
      codeHash: text().notNull(),
      attempts: integer().notNull().default(0),
      expiresAt: instant().notNull(),
      consumedAt: instant(),
      createdAt: createdAt(),
    },
    (table) => [index(`${name}_subject`).on(table.subjectId, table.createdAt)],
  );

/** Signed-in sessions for one kind of subject, removed with the subject. */
export const defineSessions = (name: string, subject: () => AnySQLiteColumn) =>
  defineTable(
    name,
    {
      tokenHash: text().primaryKey(),
      subjectId: text().notNull().references(subject, { onDelete: "cascade" }),
      expiresAt: instant().notNull(),
      createdAt: createdAt(),
    },
    (table) => [index(`${name}_subject`).on(table.subjectId)],
  );

export type CodesTable = ReturnType<typeof defineCodes>;
export type SessionsTable = ReturnType<typeof defineSessions>;
