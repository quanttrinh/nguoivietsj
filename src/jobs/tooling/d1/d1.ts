// @boundary server
import { spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { text } from "node:stream/consumers";

import { type } from "arktype";

import config from "../../../../infra/environments.json" with { type: "json" };
import { ROOT } from "../root";

const LOCAL_TARGET = "local";

const databaseList = type("string.json.parse").to(type({ uuid: "string", name: "string" }).array());

const queryResults = type("string.json.parse").to(
  type({ results: { columns: "string[]", rows: "unknown[][]" } }).array(),
);

/** Run the project's Cloudflare CLI and return what it prints. */
async function cf(args: string[]): Promise<string> {
  const child = spawn(path.join(ROOT, "node_modules", ".bin", "cf"), args, {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const [stdout, stderr] = await Promise.all([
    text(child.stdout),
    text(child.stderr),
    once(child, "close"),
  ]);

  if (child.exitCode !== 0) {
    // Leave out the arguments, because the SQL can hold personal data.
    throw new Error(`cf ${args.slice(0, 2).join(" ")} failed: ${stderr.trim()}`);
  }

  return stdout;
}

/** The database of one environment. */
export interface D1Target {
  target: string;
  /** Run SQL that changes data. In a dry run it only prints the SQL. */
  execute: (sql: string) => Promise<void>;
  /** Read rows. This also runs in a dry run. */
  query: (sql: string) => Promise<Record<string, unknown>[]>;
  /** Apply every migration that has not run yet. */
  migrate: () => Promise<void>;
}

async function remoteDatabaseId(target: string): Promise<string> {
  const environments = new Map(Object.entries(config.environments));
  const environment = environments.get(target);

  if (environment === undefined) {
    const choices = [LOCAL_TARGET, ...environments.keys()].join(", ");
    throw new Error(`Invalid target: ${target}. Choose one of: ${choices}.`);
  }

  const { database } = environment;
  const found = databaseList.assert(await cf(["d1", "list", "--name", database]));
  // The search also returns names that only contain this one.
  const match = found.find(({ name }) => name === database);

  if (match === undefined) {
    throw new Error(`Cloudflare has no D1 database named ${database}.`);
  }

  return match.uuid;
}

/** Open the database that `--target` names. The default is the local one. */
export async function openDatabase(context: {
  target: string | undefined;
  dryRun: boolean;
  log: (message: string) => void;
}): Promise<D1Target> {
  const { target = LOCAL_TARGET, dryRun, log } = context;
  const local = target === LOCAL_TARGET;
  const id = local ? config.localDatabaseId : await remoteDatabaseId(target);
  const location = local ? ["--local"] : [];

  return {
    target,
    execute: async (sql) => {
      if (dryRun) {
        log(`[dry-run] ${target}:\n${sql}`);
        return;
      }

      await cf(["d1", "raw", id, "--sql", sql, ...location]);
    },
    query: async (sql) => {
      const [result] = queryResults.assert(await cf(["d1", "raw", id, "--sql", sql, ...location]));
      const { columns = [], rows = [] } = result?.results ?? {};

      return rows.map((row) =>
        Object.fromEntries(columns.map((column, index) => [column, row[index]])),
      );
    },
    migrate: async () => {
      const command = dryRun ? "list" : "apply";
      const source = ["--dir", "drizzle/main", "--pattern", "drizzle/main/*/migration.sql"];
      log(await cf(["d1", "migrations", command, id, ...source, ...location]));
    },
  };
}
