import { parseArgs } from "node:util";

import { createUser } from "./create-user";
import { type D1Target, openDatabase } from "./database";
import { seed } from "./seed";

interface Command {
  usage: string;
  run: (database: D1Target, options: { email: string; role: string }) => Promise<void>;
}

const commands = new Map<string, Command>(
  Object.entries({
    migrate: {
      usage: "migrate                      Apply new migrations. A dry run lists them",
      run: async (database) => database.migrate(),
    },
    seed: {
      usage: "seed                         Recreate the example data. Local only",
      run: seed,
    },
    optimize: {
      usage: "optimize                     Run PRAGMA optimize",
      run: async (database) => database.execute("PRAGMA optimize"),
    },
    "create-user": {
      usage: "create-user <email> [--role] Add staff, or change their role: event_staff or admin",
      run: createUser,
    },
  } satisfies Record<string, Command>),
);

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    target: { type: "string", default: "local" },
    "dry-run": { type: "boolean", default: false },
    role: { type: "string", default: "event_staff" },
  },
});
const [name = "", email = ""] = positionals;
const command = commands.get(name);

if (command === undefined) {
  console.log(`mise run db <command> [--target local|staging|production] [--dry-run]\n`);
  console.log([...commands.values()].map(({ usage }) => `  ${usage}`).join("\n"));
  process.exitCode = 2;
} else {
  await command.run(await openDatabase(values.target, values["dry-run"]), {
    email,
    role: values.role,
  });
}
