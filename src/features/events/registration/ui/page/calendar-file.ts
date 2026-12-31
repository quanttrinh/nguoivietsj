// @boundary client
import type { PublicForm } from "~/features/events/domain/forms/public-form";

const calendarText = (value: string) =>
  value.replaceAll(/[\\;,]/gu, String.raw`\$&`).replaceAll(/\r?\n/gu, String.raw`\n`);

const calendarTime = (value: string) =>
  new Date(value).toISOString().replaceAll(/[-:]|\.\d+/gu, "");

/** The event as an iCalendar file, which every calendar app opens. */
export function calendarFile(event: PublicForm["event"], startsAt: string, url: string): string {
  const { name, address } = event.location;

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//nguoivietsj.ca//Events//EN",
    "BEGIN:VEVENT",
    `UID:${event.id}@nguoivietsj.ca`,
    `DTSTAMP:${calendarTime(startsAt)}`,
    `DTSTART:${calendarTime(startsAt)}`,
    ...(event.endsAt === null ? [] : [`DTEND:${calendarTime(event.endsAt)}`]),
    `SUMMARY:${calendarText(event.title)}`,
    `LOCATION:${calendarText([name, address].filter(Boolean).join(", "))}`,
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
