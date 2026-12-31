/**
 * Single source of truth for event-engine limits.
 *
 * Grouped by the thing they protect.
 */
/** Days an unpaid registration is held unless the event says otherwise. */
export const DEFAULT_PAYMENT_HOLD_DAYS = 7;
export const MAX_PAYMENT_HOLD_DAYS = 90;

export const LIMITS = {
  list: {
    events: 25,
    activity: 200,
    supportPage: 25,
    checkIns: 8,
    supportMaxPage: 10_000,
  },
  text: {
    fullName: 200,
    phone: 40,
    addressLine: 200,
    city: 100,
    province: 100,
    country: 100,
    postalCode: 7,
    jsonKey: 64,
    currency: 3,
  },
  registration: {
    ticketsPerRegistration: 100,
    answerBytes: 8 * 1024,
    maxFormVersion: 1_000_000,
  },
  event: {
    slug: 80,
    timezone: 64,
    url: 1000,
    summary: 500,
    noteBlocks: 20,
    noteParagraph: 1000,
    noteBullet: 300,
    locationName: 200,
    locationAddress: 500,
    noteLinkLabel: 80,
    aliases: 20,
    alias: 80,
    ticketTypes: 20,
    cashAddress: 40,
  },
  payment: {
    note: 500,
    amountMinor: 100_000_000,
  },
  message: {
    subject: 120,
    body: 4000,
  },
  search: {
    query: 40,
  },
  form: {
    schemaBytes: 64 * 1024,
    sections: 12,
    questions: 50,
    showRules: 5,
    options: 20,
    text: 500,
    optionValue: 100,
    shortText: 200,
    answerText: 2000,
  },
} as const;

// Derived textarea limits.
export const MAX_EVENT_ALIASES_TEXT_LENGTH = LIMITS.event.aliases * (LIMITS.event.alias + 1) - 1;
export const MAX_NOTE_BULLETS_TEXT_LENGTH =
  LIMITS.event.noteBlocks * (LIMITS.event.noteBullet + 1) - 1;

// Derived admin textarea limits.

// Form-schema limits.
