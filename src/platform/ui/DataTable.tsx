// @boundary client
import type { ComponentChildren, JSX } from "preact";

import { css } from "styled-system/css";

export interface Column<Row> {
  label: string;
  render: (row: Row) => ComponentChildren;
}

const styles = {
  container: css({ containerType: "inline-size", w: "full" }),
  table: css({
    w: "full",
    borderCollapse: "collapse",
    textStyle: "body",
    "@container (width < 48rem)": { display: "block" },
  }),
  head: css({ "@container (width < 48rem)": { srOnly: true } }),
  body: css({ "@container (width < 48rem)": { display: "grid", gap: "3" } }),
  row: css({
    breakInside: "avoid",
    "@container (width < 48rem)": {
      display: "grid",
      gap: "2",
      rounded: "lg",
      borderWidth: "thin",
      borderStyle: "solid",
      borderColor: "outlineVariant",
      p: "4",
    },
  }),
  heading: css({
    textAlign: "start",
    textStyle: "bodyStrong",
    color: "onSurfaceVariant",
    py: "2",
    pe: "3",
    borderBlockEndWidth: "thin",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: "outlineVariant",
  }),
  cell: css({
    verticalAlign: "top",
    wordBreak: "break-word",
    "@container (width >= 48rem)": {
      py: "2.5",
      pe: "3",
      borderBlockEndWidth: "thin",
      borderBlockEndStyle: "solid",
      borderBlockEndColor: "outlineVariant",
    },
    "@container (width < 48rem)": {
      display: "grid",
      gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr)",
      columnGap: "3",
      "&:first-child": { display: "block", fontWeight: "semibold" },
      "&:not(:first-child)::before": {
        content: "attr(data-label)",
        color: "onSurfaceVariant",
      },
    },
  }),
};

/** Table that becomes a list of cards when its container is narrow. The first column is each card's title. */
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
}: {
  columns: Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
}): JSX.Element {
  return (
    <div class={styles.container}>
      <table class={styles.table}>
        <thead class={styles.head}>
          <tr>
            {columns.map(({ label }) => (
              <th key={label} class={styles.heading} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody class={styles.body}>
          {rows.map((row) => (
            <tr key={rowKey(row)} class={styles.row}>
              {columns.map(({ label, render }) => (
                <td key={label} class={styles.cell} data-label={label}>
                  <div>{render(row)}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
