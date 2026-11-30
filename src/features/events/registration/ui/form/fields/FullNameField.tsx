// @boundary client
import type { JSX } from "preact";

import { FORM_OVERRIDE_KEY } from "~/features/events/domain/form-schema/constants";
import type { ResolvedFullNameField } from "~/features/events/domain/form-schema/resolve/resolve";
import { MAX_FULL_NAME_LENGTH } from "~/features/events/domain/limits";
import { useT } from "~/platform/i18n/preact";

import { TextField } from "./FieldPrimitives";

interface FullNameFieldProps {
  field: ResolvedFullNameField;
  error?: string | undefined;
}

export function FullNameField({ field, error }: FullNameFieldProps): JSX.Element {
  const t = useT();
  return (
    <TextField
      fieldRef={field.ref}
      label={field.label ?? t("engineRegistration.fields.fullName.label")}
      required={field.required}
      name={FORM_OVERRIDE_KEY.fullName}
      autocomplete="name"
      placeholder={field.placeholder ?? t("engineRegistration.fields.fullName.placeholder")}
      help={field.help ?? t("engineRegistration.fields.fullName.help")}
      maxLength={MAX_FULL_NAME_LENGTH}
      error={error}
      fallbackError={t("engineRegistration.errors.required")}
    />
  );
}
