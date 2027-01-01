/** Creating a formatter is slow, so keep one for each locale and time zone or currency. */
function remembered<Formatter>(create: (locale: string, detail?: string) => Formatter) {
  const formatters = new Map<string, Formatter>();

  return (locale: string, detail?: string): Formatter => {
    const key = `${locale} ${detail ?? ""}`;
    const cached = formatters.get(key);

    if (cached !== undefined) {
      return cached;
    }

    const formatter = create(locale, detail);
    formatters.set(key, formatter);

    return formatter;
  };
}

function dates(options: Intl.DateTimeFormatOptions) {
  return remembered(
    (locale, timeZone) => new Intl.DateTimeFormat(locale, { ...options, timeZone }),
  );
}

export const dateFormatter = dates({ dateStyle: "medium" });
export const timeFormatter = dates({ timeStyle: "short" });
export const dateTimeFormatter = dates({ dateStyle: "medium", timeStyle: "short" });
/** Weekday, date and time, for showing when an event starts and ends. */
export const eventTimeFormatter = dates({
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export const moneyFormatter = remembered(
  (locale, currency) => new Intl.NumberFormat(locale, { style: "currency", currency }),
);

export function formatMoney(amountMinor: number, locale: string, currency: string): string {
  return moneyFormatter(locale, currency).format(amountMinor / 100);
}

export const disjunctionFormatter = remembered(
  (locale) => new Intl.ListFormat(locale, { type: "disjunction" }),
);
