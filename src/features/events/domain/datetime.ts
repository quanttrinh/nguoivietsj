/**
 * Normalize an accepted timestamp to a UTC ISO 8601 string.
 *
 * Unparseable values are returned unchanged so callers can reject them with a
 * field error.
 */
export function toUtcTimestamp(value: string | null | undefined): string | null {
  if (value == null) {
    return null;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}
