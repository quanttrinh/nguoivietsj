import { ACCESS, type Access, type Permission } from "~/features/auth/permissions";

interface Ability<TAction extends string> {
  can(action: TAction): boolean;
}

export type StaffAbility = Ability<Access>;

/** What each permission also allows. */
const IMPLIES: Partial<Record<Access, readonly Access[]>> = {
  checkIn: ["viewEvents"],
  registrations: ["viewEvents", "viewUnpublished"],
  payments: ["registrations"],
  refunds: ["registrations"],
  attendeeExport: ["registrations"],
  events: ["viewEvents", "viewUnpublished"],
  messages: ["viewEvents", "viewUnpublished"],
};

export function abilityFor(permissions: readonly Permission[]): StaffAbility {
  const allowed = new Set<Access>();
  const queue: Access[] = [...permissions];

  while (queue.length > 0) {
    const action = queue.pop();

    if (action !== undefined && !allowed.has(action)) {
      allowed.add(action);
      queue.push(...(IMPLIES[action] ?? []));
    }
  }

  return { can: (access) => allowed.has(access) };
}

/** The full list, for screens. */
export function allowedActions(ability: StaffAbility): Access[] {
  return ACCESS.filter((access) => ability.can(access));
}
