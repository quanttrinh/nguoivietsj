// @boundary shared
/** Digits in a code emailed for the status page. */
export const STATUS_CODE_LENGTH = 6;

/** Codes emailed to attendees each day. Mailtrap's daily limit is shared with other emails. */
export const STATUS_CODE_DAILY_MAX = 30;

/** How long the status page stays open after entering a code. */
export const STATUS_SESSION_TTL_MS = 10 * 60_000;

/** How long an emailed status link works. */
export const STATUS_LINK_TTL_MS = 90 * 24 * 60 * 60_000;
