import { Ability, createAliasResolver } from "@casl/ability";

import { ACCESS, type Access, type Permission } from "~/features/auth/permissions";

export type StaffAbility = Ability<Access>;

/** What each permission also allows. */
const resolveAction = createAliasResolver({
  checkIn: "viewEvents",
  registrations: ["viewEvents", "viewUnpublished"],
  payments: "registrations",
  refunds: "registrations",
  attendeeExport: "registrations",
  events: ["viewEvents", "viewUnpublished"],
  messages: ["viewEvents", "viewUnpublished"],
});

export const abilityFor = (permissions: readonly Permission[]): StaffAbility =>
  new Ability<Access>(
    permissions.map((action) => ({ action })),
    { resolveAction },
  );

/** The full list, for screens. */
export const allowedActions = (ability: StaffAbility): Access[] =>
  ACCESS.filter((access) => ability.can(access));
