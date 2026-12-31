import type { ComponentChildren, JSX } from "preact";

import { layout } from "~/platform/ui/recipes";

/** Label, control and optional help. Qui reads `required` from the field, not the control. */
export function Field({
  label,
  help,
  required = false,
  full = false,
  children,
}: {
  label: ComponentChildren;
  help?: string | undefined;
  required?: boolean;
  full?: boolean | undefined;
  children: ComponentChildren;
}): JSX.Element {
  return (
    <qui-field required={required} class={full ? layout.full : undefined}>
      <qui-field-label>{label}</qui-field-label>
      {children}
      {help === undefined ? null : <qui-field-helper-text>{help}</qui-field-helper-text>}
    </qui-field>
  );
}
