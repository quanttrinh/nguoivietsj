// @boundary server
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { staffCodes, staffSessions } from "~/features/auth/server/db/access";
import { eventSlugs, events, formVersions, ticketTypes } from "~/features/events/server/db/events";
import {
  auditLog,
  emails,
  payments,
  registrationTickets,
  registrations,
} from "~/features/events/server/db/registrations";
import { statusCodes, statusSessions } from "~/features/events/server/db/status";
import { user } from "~/platform/server/db/user";

export const TABLES: SQLiteTable[] = [
  user,
  staffCodes,
  staffSessions,
  events,
  eventSlugs,
  ticketTypes,
  formVersions,
  registrations,
  registrationTickets,
  payments,
  emails,
  auditLog,
  statusCodes,
  statusSessions,
];
