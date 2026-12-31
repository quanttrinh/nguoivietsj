import { parseAbsolute, parseDateTime, toCalendarDateTime, toZoned } from "@internationalized/date";

export interface LocalDateTime {
  /** `yyyy-mm-dd`, or empty. */
  date: string;
  /** `HH:mm`, or empty. */
  time: string;
}

/** The date and time on the clock in the event's time zone. */
export function toEventLocal(value: string | null, timeZone: string): LocalDateTime {
  if (value === null) {
    return { date: "", time: "" };
  }

  const [date = "", time = ""] = toCalendarDateTime(parseAbsolute(value, timeZone))
    .toString()
    .split("T");

  return { date, time: time.slice(0, 5) };
}

/** The UTC timestamp for a time on the clock in the event's time zone. Throws on an unknown zone. */
export function fromEventLocal({ date, time }: LocalDateTime, timeZone: string): string | null {
  return date === "" || time === ""
    ? null
    : toZoned(parseDateTime(`${date}T${time}`), timeZone).toAbsoluteString();
}
