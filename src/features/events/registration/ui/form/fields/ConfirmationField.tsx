// @boundary client
import type { JSX } from "preact";

import { FORM_CONFIRMATION_FIELD_NAME } from "~/features/events/domain/form-schema/constants";
import type { ResolvedConfirmationField } from "~/features/events/domain/form-schema/resolve/resolve";
import { useT } from "~/platform/i18n/preact";
import "~/platform/ui/define-form-controls";

import { FieldFrame } from "./FieldPrimitives";

interface ConfirmationFieldProps {
  field: ResolvedConfirmationField;
  error?: string | undefined;
}

export function ConfirmationField({ field, error }: ConfirmationFieldProps): JSX.Element {
  const t = useT();
  const required = field.mode === "required";
  const defaultValue = required ? (field.methods[0]?.kind ?? "") : "";

  return (
    <FieldFrame
      fieldRef={field.ref}
      label={t("engineRegistration.fields.confirmation.label")}
      required={required}
      help={t("engineRegistration.fields.confirmation.help")}
      error={error}
      fallbackError={t("engineRegistration.errors.confirmationRequired")}
    >
      <qui-radio-group
        name={FORM_CONFIRMATION_FIELD_NAME}
        required={required}
        defaultValue={defaultValue}
      >
        {field.mode === "optional" ? (
          <qui-radio value="">{t("engineRegistration.fields.confirmation.none")}</qui-radio>
        ) : null}
        {field.methods.map((method) => (
          <qui-radio key={method.kind} value={method.kind}>
            {method.label}
          </qui-radio>
        ))}
      </qui-radio-group>
    </FieldFrame>
  );
}
