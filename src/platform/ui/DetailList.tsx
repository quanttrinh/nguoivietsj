// @boundary client
import type { ComponentChildren, JSX } from "preact";

import { css } from "styled-system/css";
import { grid } from "styled-system/patterns";

const styles = {
  row: grid({
    gridTemplateColumns: { base: "1fr", sm: "minmax(0, 2fr) minmax(0, 3fr)" },
    columnGap: "3",
    rowGap: "0",
    py: "2",
    borderBlockEndWidth: "thin",
    borderBlockEndStyle: "solid",
    borderBlockEndColor: "outlineVariant",
    _last: { borderBlockEndWidth: "0", paddingBlockEnd: "0" },
  }),
  term: css({ textStyle: "body", color: "onSurfaceVariant" }),
  value: css({
    textStyle: "body",
    color: "onSurface",
    whiteSpace: "pre-line",
    wordBreak: "break-word",
  }),
};

/** Names and their values, one per line. */
export function DetailList({ children }: { children: ComponentChildren }): JSX.Element {
  return <dl>{children}</dl>;
}

export function Detail({
  term,
  children,
}: {
  term: ComponentChildren;
  children: ComponentChildren;
}): JSX.Element {
  return (
    <div class={styles.row}>
      <dt class={styles.term}>{term}</dt>
      <dd class={styles.value}>{children}</dd>
    </div>
  );
}
