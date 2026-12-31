// @boundary server
import type { DrizzleD1Database } from "drizzle-orm/d1";

import { FORM_VERSION_STATUS } from "~/features/events/domain/constants";
import type {
  CheckinRecord,
  EventDetail,
  FormVersionRecord,
  PaymentRecord,
  RegistrationRecord,
  StaffEvent,
} from "~/features/events/domain/types";
import { findEvent } from "~/features/events/server/events/store";
import { findForm } from "~/features/events/server/forms/store";
import { findPayment } from "~/features/events/server/payments/store";
import {
  answerFieldsFromSchema,
  type AnswerFieldView,
} from "~/features/events/server/services/registration-answer-fields";

import { findRegistration, type RegistrationRow } from "./store";

export const isPaid = (row: RegistrationRow) => row.paidMinor >= row.amountDueMinor;

/** Only a paid registration that still stands gets a check-in code. */
export const canCheckIn = ({ paid, registration }: RegistrationView) =>
  paid && registration.state !== "cancelled";

export const toCheckin = (row: RegistrationRow): CheckinRecord | null =>
  row.checkedInAt === null
    ? null
    : { registrationId: row.id, checkedInAt: row.checkedInAt.toISOString() };

/** Everything the staff and attendee pages show about one registration. */
export interface RegistrationView {
  event: StaffEvent<EventDetail>;
  registration: RegistrationRecord;
  payment: PaymentRecord | null;
  checkin: Pick<CheckinRecord, "checkedInAt"> | null;
  answerFields: readonly AnswerFieldView[];
  amountDue: number;
  currency: string;
  paid: boolean;
}

/** A draft can still change, so only the other versions have a stable cache key. */
const answerFields = ({ eventId, schema, status, version }: FormVersionRecord) =>
  answerFieldsFromSchema(
    schema,
    status === FORM_VERSION_STATUS.draft ? undefined : `${eventId}:${version}`,
  );

export async function loadRegistrationView(
  db: DrizzleD1Database,
  eventId: string,
  registrationId: string,
): Promise<RegistrationView | "event_not_found" | "registration_not_found"> {
  const [event, found, payment] = await Promise.all([
    findEvent(db, eventId),
    findRegistration(db, eventId, registrationId),
    findPayment(db, registrationId),
  ]);

  if (event === null) {
    return "event_not_found";
  }

  if (found === null) {
    return "registration_not_found";
  }

  const { registration, row } = found;
  const form = row.formVersion === null ? null : await findForm(db, eventId, row.formVersion);
  const checkin = toCheckin(row);

  return {
    event,
    registration,
    payment,
    checkin: checkin === null ? null : { checkedInAt: checkin.checkedInAt },
    answerFields: form === null ? [] : answerFields(form),
    amountDue: row.amountDueMinor,
    currency: row.currency,
    paid: isPaid(row),
  };
}
