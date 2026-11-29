// @boundary shared
import { defineFeaturePermissions } from "~/features/auth/feature-permissions";

/** Event-engine permissions and the routes they protect. */
export const eventsPermissions = defineFeaturePermissions("event")({
  statement: {
    event: ["list", "read", "create", "update"],
    eventActivity: ["read"],
    eventForm: ["read", "write"],
    eventSupport: ["read"],
    eventCheckin: ["read", "write"],
    eventPayment: ["read", "write"],
    eventRegistration: ["read", "create", "manual"],
    eventQr: ["read"],
    eventTicket: ["read", "write"],
  },
  roles: {
    admin: {
      event: ["list", "read", "create", "update"],
      eventActivity: ["read"],
      eventForm: ["read", "write"],
      eventSupport: ["read"],
      eventCheckin: ["read", "write"],
      eventPayment: ["read", "write"],
      eventRegistration: ["read", "create", "manual"],
      eventQr: ["read"],
      eventTicket: ["read", "write"],
    },
    event_staff: {
      event: ["list", "read"],
      eventActivity: ["read"],
      eventSupport: ["read"],
      eventCheckin: ["read", "write"],
      eventPayment: ["read", "write"],
      eventRegistration: ["read", "manual"],
      eventQr: ["read"],
    },
    event_checkin: {
      eventCheckin: ["read", "write"],
    },
  },
});
