import { sql } from "drizzle-orm";
import { integer, snakeCase, text } from "drizzle-orm/sqlite-core";

/** Tables derive physical column names from camelCase properties. */
export const defineTable = snakeCase.table;

/** A UTC instant stored as epoch milliseconds, matching the auth tables. */
export function instant() {
  return integer({ mode: "timestamp_ms" });
}

export function createdAt() {
  return instant()
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`);
}

export function updatedAt() {
  return createdAt().$onUpdate(() => new Date());
}

export function flag() {
  return integer({ mode: "boolean" }).notNull().default(false);
}

export function json<Value>() {
  return text({ mode: "json" }).$type<Value>();
}
