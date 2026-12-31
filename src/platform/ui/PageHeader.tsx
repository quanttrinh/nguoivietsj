// @boundary client
import type { ComponentChildren, JSX } from "preact";

import { layout, text } from "./recipes";

/** Page title, introduction and main actions. */
export function PageHeader({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children?: ComponentChildren;
}): JSX.Element {
  return (
    <header class={layout.stack}>
      <h1 class={text.display}>{title}</h1>
      {intro === undefined ? null : <p class={text.intro}>{intro}</p>}
      {children}
    </header>
  );
}
