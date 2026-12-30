// @boundary server
const MAX_CAUSES = 4;

/** Join an error with its causes, because D1 reports the failed rule in one of them. */
function messageOf(error: unknown): string {
  const messages: string[] = [];
  let current = error;

  while (current instanceof Error && messages.length < MAX_CAUSES) {
    messages.push(current.message);
    current = current.cause;
  }

  return messages.join(" | ");
}

const RULES = {
  duplicate_registration: "UNIQUE constraint failed: registrations.event_id",
  event_capacity_reached: "event_capacity_reached",
  ticket_type_capacity_reached: "ticket_type_capacity_reached",
  unique: "UNIQUE constraint failed",
  foreign_key: "FOREIGN KEY constraint failed",
} as const;

export type DatabaseRule = keyof typeof RULES;

/** Name the database rule that refused a write, or null for any other failure. */
export function brokenRule(error: unknown): DatabaseRule | null {
  const message = messageOf(error);

  for (const [rule, text] of Object.entries(RULES)) {
    if (message.includes(text)) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.entries widens the keys of a const object.
      return rule as DatabaseRule;
    }
  }

  return null;
}
