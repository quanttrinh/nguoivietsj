// @boundary server
import { eq, ne, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { emailDeliveries } from "~/platform/server/db/events/schemas/email-deliveries";

export interface EmailDeliveryLedger {
  claim: (idempotencyKey: string, jobType: string) => Promise<boolean>;
  markSent: (idempotencyKey: string) => Promise<void>;
  markFailed: (idempotencyKey: string, error: string) => Promise<void>;
}

function createEmailDeliveryLedger(db: D1Database): EmailDeliveryLedger {
  const orm = drizzle(db);

  // The queue consumer is a short-lived invocation with a tight CPU budget:
  // prepare each statement once per binding rather than on every job.
  const claimStatement = orm
    .insert(emailDeliveries)
    .values({
      idempotencyKey: sql.placeholder("key"),
      jobType: sql.placeholder("job"),
      status: "processing",
      attempts: 1,
    })
    .onConflictDoUpdate({
      target: emailDeliveries.idempotencyKey,
      set: {
        status: "processing",
        attempts: sql`${emailDeliveries.attempts} + 1`,
        lastError: null,
      },
      setWhere: ne(emailDeliveries.status, "sent"),
    })
    .returning({ idempotencyKey: emailDeliveries.idempotencyKey })
    .prepare();

  const sentStatement = orm
    .update(emailDeliveries)
    .set({ status: "sent", lastError: null })
    .where(eq(emailDeliveries.idempotencyKey, sql.placeholder("key")))
    .prepare();

  const failedStatement = orm
    .update(emailDeliveries)
    .set({ status: "failed", lastError: sql.placeholder("error") })
    .where(eq(emailDeliveries.idempotencyKey, sql.placeholder("key")))
    .prepare();

  return {
    async claim(idempotencyKey, jobType) {
      const rows = await claimStatement.execute({ key: idempotencyKey, job: jobType });

      return rows.length > 0;
    },

    async markSent(idempotencyKey) {
      await sentStatement.execute({ key: idempotencyKey });
    },

    async markFailed(idempotencyKey, error) {
      await failedStatement.execute({ key: idempotencyKey, error: error.slice(0, 500) });
    },
  };
}

const ledgers = new WeakMap<D1Database, EmailDeliveryLedger>();

/** Shared email-delivery ledger for the application database. */
export function getEmailDeliveryLedger(db: D1Database): EmailDeliveryLedger {
  const existing = ledgers.get(db);

  if (existing !== undefined) {
    return existing;
  }

  const ledger = createEmailDeliveryLedger(db);
  ledgers.set(db, ledger);

  return ledger;
}
