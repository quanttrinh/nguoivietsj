// @boundary server
import { defineCodes, defineSessions } from "~/platform/server/access/tables";
import { user } from "~/platform/server/db/user";

export const staffCodes = defineCodes("staff_codes", () => user.id);
export const staffSessions = defineSessions("staff_sessions", () => user.id);
