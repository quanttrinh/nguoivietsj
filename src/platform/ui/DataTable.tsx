import type { ComponentChildren, JSX } from "preact";
import { css, cx } from "styled-system/css";

export interface Column<TRow> {
  label: string;
  align?: "start" | "end";
  nowrap?: boolean;
  render: (row: TRow) => ComponentChildren;
}

const styles = {
  container: css({ containerType: "inline-size", w: "full" }),
  surface: css({
    "@container (width >= 48rem)": {
      bgColor: "surfaceContainerLowest",
      borderWidth: "thin",
      borderStyle: "solid",
      borderColor: "outlineVariant",
      rounded: "xl",
      overflow: "hidden",
    },
    _print: {
      bgColor: "transparent",
      borderWidth: "0",
      rounded: "none",
      overflow: "visible",
    },
  }),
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
    "@container (width >= 48rem)": {
      transition: "background-color 120ms ease",
      borderBlockEndWidth: "thin",
      borderBlockEndStyle: "solid",
      borderBlockEndColor: "outlineVariant",
      _hover: { bgColor: "surfaceContainerLow" },
      _last: { borderBlockEndWidth: "0" },
    },
    "@container (width < 48rem)": {
      display: "grid",
      gap: "2.5",
      bgColor: "surfaceContainerLowest",
      rounded: "xl",
      borderWidth: "thin",
      borderStyle: "solid",
      borderColor: "outlineVariant",
      p: "4",
    },
  }),
  heading: css({
    textStyle: "captionStrong",
    color: "onSurfaceVariant",
    bgColor: "surfaceContainerLow",
    py: "2.5",
    px: "4",
    borderBlockEndWidth: "thin",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: "outlineVariant",
  }),
  cell: css({
    verticalAlign: "middle",
    wordBreak: "break-word",
    "@container (width >= 48rem)": {
      py: "3",
      px: "4",
    },
    "@container (width < 48rem)": {
      display: "grid",
      gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr)",
      alignItems: "center",
      columnGap: "3",
      "&:first-child": {
        display: "block",
        fontWeight: "semibold",
        paddingBlockEnd: "2.5",
        borderBlockEndWidth: "thin",
        borderBlockEndStyle: "solid",
        borderBlockEndColor: "outlineVariant",
      },
      "&:not(:first-child)::before": {
        content: "attr(data-label)",
        textStyle: "caption",
        color: "onSurfaceVariant",
      },
    },
  }),
  alignStart: css({ textAlign: "start" }),
  alignEnd: css({
    "@container (width >= 48rem)": { textAlign: "end" },
  }),
  nowrap: css({
    "@container (width >= 48rem)": { whiteSpace: "nowrap" },
  }),
};

/** Table that becomes a list of cards when its container is narrow. The first column is each card's title. */
export function DataTable<TRow>({
  columns,
  rows,
  rowKey,
}: {
  columns: Column<TRow>[];
  rows: readonly TRow[];
  rowKey: (row: TRow) => string;
}): JSX.Element {
  return (
    <div class={styles.container}>
      <div class={styles.surface}>
        <table class={styles.table}>
          <thead class={styles.head}>
            <tr>
              {columns.map(({ align, label, nowrap }) => (
                <th
                  key={label}
                  class={cx(
                    styles.heading,
                    align === "end" ? styles.alignEnd : styles.alignStart,
                    nowrap === true && styles.nowrap,
                  )}
                  scope="col"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody class={styles.body}>
            {rows.map((row) => (
              <tr key={rowKey(row)} class={styles.row}>
                {columns.map(({ align, label, nowrap, render }) => (
                  <td
                    key={label}
                    class={cx(
                      styles.cell,
                      align === "end" && styles.alignEnd,
                      nowrap === true && styles.nowrap,
                    )}
                    data-label={label}
                  >
                    <div>{render(row)}</div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
