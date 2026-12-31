// @boundary shared
export type CsvCell = string | number | null;

const PLAIN_NUMBER = /^[+-]?\d+(?:\.\d+)?$/u;

function toCell(value: CsvCell): string {
  const text = value === null ? "" : String(value);
  // Spreadsheets run text that starts like this as a formula.
  const isFormula = /^[=+\-@\t\r]/u.test(text) && !PLAIN_NUMBER.test(text);
  const safe = isFormula ? `'${text}` : text;

  return /[",\r\n]/u.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Build a CSV file. The mark at the start makes Excel read accents correctly. */
export const toCsv = (rows: readonly (readonly CsvCell[])[]): string =>
  `\uFEFF${rows.map((row) => row.map((cell) => toCell(cell)).join(",")).join("\r\n")}\r\n`;
