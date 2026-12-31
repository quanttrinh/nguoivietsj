// @boundary client
import type { ComponentChildren, JSX } from "preact";

import { badge, layout, panel, text } from "./recipes";

/** White surface with an optional title, description, count and action. */
export function Panel({
  title,
  description,
  count,
  action,
  size,
  children,
}: {
  title?: string;
  description?: ComponentChildren;
  count?: number;
  action?: ComponentChildren;
  size?: "sm" | "md" | "lg";
  children?: ComponentChildren;
}): JSX.Element {
  return (
    <section class={panel({ size })}>
      {title === undefined ? null : (
        <div>
          <div class={layout.between}>
            <h2 class={text.title}>{title}</h2>
            {count === undefined ? null : <span class={badge()}>{count}</span>}
            {action}
          </div>
          {description === undefined ? null : <p class={text.muted}>{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}
