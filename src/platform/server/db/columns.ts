// @boundary server
import { sql } from "drizzle-orm";
import { integer, snakeCase, text } from "drizzle-orm/sqlite-core";

/** Tables derive physical column names from camelCase properties. */
export const defineTable = snakeCase.table;

/** A UTC instant stored as epoch milliseconds, matching the auth tables. */
export const instant = () => integer({ mode: "timestamp_ms" });

export const createdAt = () =>
  instant()
    .notNull()
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`);

export const updatedAt = () => createdAt().$onUpdate(() => new Date());

export const flag = () => integer({ mode: "boolean" }).notNull().default(false);

export const json = <Value>() => text({ mode: "json" }).$type<Value>();
