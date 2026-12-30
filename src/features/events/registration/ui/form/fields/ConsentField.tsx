// @boundary client
import type { JSX } from "preact";

import { FORM_REF_PREFIX } from "~/features/events/domain/form-schema/constants";
import type { ResolvedConsentField } from "~/features/events/domain/form-schema/resolve/resolve";
import { useT } from "~/platform/i18n/preact";
import "~/platform/ui/define-form-controls";

import { FieldFrame } from "./FieldPrimitives";

interface ConsentFieldProps {
  field: ResolvedConsentField;
  error?: string | undefined;
}

export function ConsentField({ field, error }: ConsentFieldProps): JSX.Element {
  const t = useT();
  return (
    <FieldFrame
      fieldRef={field.ref}
      label={null}
      required={field.required}
      help={field.help ?? t("engineRegistration.fields.consent.help")}
      error={error}
      fallbackError={t("engineRegistration.errors.required")}
    >
      <qui-checkbox name={FORM_REF_PREFIX.consent} required={field.required}>
        {field.label ?? t("engineRegistration.fields.consent.label")}
      </qui-checkbox>
    </FieldFrame>
  );
}
