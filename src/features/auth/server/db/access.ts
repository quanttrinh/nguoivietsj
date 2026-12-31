import { user } from "~/features/auth/server/db/user";
import { defineCodes, defineSessions } from "~/platform/server/access/tables";

export const staffCodes = defineCodes("staff_codes", () => user.id);
export const staffSessions = defineSessions("staff_sessions", () => user.id);
