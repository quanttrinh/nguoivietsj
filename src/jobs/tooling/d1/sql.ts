// @boundary server
import type { SQL } from "drizzle-orm";
import { SQLiteDialect } from "drizzle-orm/sqlite-core";

const dialect = new SQLiteDialect();

/**
 * Serialize a Drizzle SQL object for the Cloudflare CLI, which runs a script of
 * several statements only without parameters. Author SQL with Drizzle; this only inlines params.
 */
export function toSqlStatement(query: SQL): string {
  return `${dialect.sqlToQuery(query.inlineParams()).sql};`;
}
