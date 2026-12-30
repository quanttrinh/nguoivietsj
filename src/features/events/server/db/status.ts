// @boundary server
import { defineCodes, defineSessions } from "~/platform/server/access/tables";

import { registrations } from "./registrations";

export const statusCodes = defineCodes("status_codes", () => registrations.id);
export const statusSessions = defineSessions("status_sessions", () => registrations.id);
