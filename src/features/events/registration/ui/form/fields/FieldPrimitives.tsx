// @boundary client
import type { ComponentChildren, JSX } from "preact";

import { useT } from "~/platform/i18n/preact";

interface FieldFrameProps {
  fieldRef: string;
  /** Leave out when the control has its own label. */
  label?: string | undefined;
  required: boolean;
  help?: string | null | undefined;
  error?: string | undefined;
  children: ComponentChildren;
}

/** Label, help and error around one control. */
export function FieldFrame({
  fieldRef,
  label,
  required,
  help,
  error,
  children,
}: FieldFrameProps): JSX.Element {
  const t = useT();

  return (
    <qui-field data-field-ref={fieldRef} required={required} invalid={error !== undefined}>
      {label === undefined ? null : (
        <qui-field-label>
          {label}
          {required ? <qui-field-required-indicator /> : null}
        </qui-field-label>
      )}
      {children}
      {help ? <qui-field-helper-text>{help}</qui-field-helper-text> : null}
      <qui-field-error-text>
        {error ?? t("engineRegistration.errors.required")}
      </qui-field-error-text>
    </qui-field>
  );
}
