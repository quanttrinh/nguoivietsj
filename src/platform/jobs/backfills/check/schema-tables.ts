// @boundary server
import type { SQLiteTable } from "drizzle-orm/sqlite-core";

import { staffCodes, staffSessions } from "~/features/auth/server/db/access";
import {
  eventSlugs,
  events as mainEvents,
  formVersions,
  ticketTypes,
} from "~/features/events/server/db/events";
import {
  auditLog,
  emails,
  payments as mainPayments,
  registrationTickets as mainRegistrationTickets,
  registrations as mainRegistrations,
} from "~/features/events/server/db/registrations";
import { statusCodes, statusSessions } from "~/features/events/server/db/status";
import {
  auditEvents,
  checkins,
  emailDeliveries,
  eventAliases,
  eventFormVersions,
  eventSlugClaims,
  eventTicketLimits,
  eventTicketTypes,
  events,
  payments,
  registrationContacts,
  registrationFieldValues,
  registrationPhoneClaims,
  registrationStats,
  registrationStatusOtps,
  registrationStatusSessions,
  registrationTickets,
  registrations,
  ticketTypeStats,
} from "~/platform/server/db/events/schemas";
import { user } from "~/platform/server/db/user";

export const MAIN_TABLES: SQLiteTable[] = [
  user,
  staffCodes,
  staffSessions,
  mainEvents,
  eventSlugs,
  ticketTypes,
  formVersions,
  mainRegistrations,
  mainRegistrationTickets,
  mainPayments,
  emails,
  auditLog,
  statusCodes,
  statusSessions,
];

export const EVENT_TABLES: SQLiteTable[] = [
  events,
  eventAliases,
  eventSlugClaims,
  registrationStats,
  eventTicketLimits,
  eventTicketTypes,
  ticketTypeStats,
  eventFormVersions,
  registrations,
  registrationContacts,
  registrationPhoneClaims,
  registrationTickets,
  registrationFieldValues,
  checkins,
  payments,
  registrationStatusOtps,
  registrationStatusSessions,
  auditEvents,
  emailDeliveries,
];
