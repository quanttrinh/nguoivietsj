export const DEFAULT_TIMEZONE = "UTC";
export const DEFAULT_CURRENCY = "CAD";

/** `Intl` formats any three letters, so check for real currencies here. */
export const SUPPORTED_CURRENCY_CODES: ReadonlySet<string> = new Set(
  Intl.supportedValuesOf("currency"),
);

export const DEFAULT_COUNTRY = "CA";
