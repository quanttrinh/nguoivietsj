// @boundary server
import { and, asc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { AUDIT_ACTION, FORM_VERSION_STATUS } from "~/features/events/domain/constants";
import { registrationState } from "~/features/events/domain/registration-state";
import type { AnswerFieldView, AttendeeListFormat } from "~/features/events/domain/types";
import { auditEntry } from "~/features/events/server/db/audit";
import { formVersions } from "~/features/events/server/db/events";
import {
  payments,
  registrations,
  registrationTickets,
} from "~/features/events/server/db/registrations";
import { answerFieldsFromSchema } from "~/features/events/server/services/registration-answer-fields";

/** Everyone registered for an event, by name. Reading the list is recorded. */
export async function listAttendees(
  db: DrizzleD1Database,
  { actorId, eventId, format }: { actorId: string; eventId: string; format: AttendeeListFormat },
) {
  const inThisEvent = eq(registrations.eventId, eventId);
  const ids = db.select({ id: registrations.id }).from(registrations).where(inThisEvent);
  const usedVersions = db
    .select({ version: registrations.formVersion })
    .from(registrations)
    .where(and(inThisEvent, isNotNull(registrations.formVersion)));
  const isPaidHere = and(eq(payments.status, "completed"), inArray(payments.registrationId, ids));
  // Drafts can change, so they have no stable cache key.
  const isUsedForm = and(
    eq(formVersions.eventId, eventId),
    ne(formVersions.status, FORM_VERSION_STATUS.draft),
    inArray(formVersions.version, usedVersions),
  );
  const [, rows, tickets, paid, forms] = await db.batch([
    auditEntry(db, {
      eventId,
      actorId,
      action: AUDIT_ACTION.attendeesExport,
      details: { format },
    }),
    db.select().from(registrations).where(inThisEvent).orderBy(asc(registrations.nameNormalized)),
    db
      .select({
        registrationId: registrationTickets.registrationId,
        key: registrationTickets.ticketTypeKey,
        quantity: registrationTickets.quantity,
      })
      .from(registrationTickets)
      .where(eq(registrationTickets.eventId, eventId)),
    db
      .select({ registrationId: payments.registrationId, method: payments.method })
      .from(payments)
      .where(isPaidHere)
      .orderBy(asc(payments.createdAt)),
    db
      .select({ schema: formVersions.schema, version: formVersions.version })
      .from(formVersions)
      .where(isUsedForm)
      .orderBy(asc(formVersions.version)),
  ]);
  const ticketsById = Map.groupBy(tickets, (ticket) => ticket.registrationId);
  const methods = new Map(paid.map(({ method, registrationId }) => [registrationId, method]));
  const answerFields = new Map<string, AnswerFieldView>();

  // Later versions win, so a renamed question uses its newest label.
  for (const { schema, version } of forms) {
    for (const field of answerFieldsFromSchema(schema, `${eventId}:${version}`)) {
      answerFields.set(field.key, field);
    }
  }

  return {
    answerFields: [...answerFields.values()],
    attendees: rows.map((row) => ({
      id: row.id,
      fullName: row.fullName,
      email: row.email,
      phone: row.phone,
      address: row.address,
      state: registrationState(row),
      amountDue: row.amountDueMinor,
      amountPaid: row.paidMinor,
      paymentMethod: methods.get(row.id) ?? null,
      createdAt: row.createdAt.toISOString(),
      checkedInAt: row.checkedInAt?.toISOString() ?? null,
      tickets: Object.fromEntries(
        (ticketsById.get(row.id) ?? []).map(({ key, quantity }) => [key, quantity]),
      ),
      answers: row.answers,
    })),
  };
}
