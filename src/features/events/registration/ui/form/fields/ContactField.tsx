// @boundary client
import type { JSX } from "preact";

import { contactFieldName } from "~/features/events/domain/form-schema/refs";
import type { ResolvedContactField } from "~/features/events/domain/form-schema/resolve/resolve";
import { MAX_PHONE_NUMBER_LENGTH } from "~/features/events/domain/limits";
import {
  EMAIL_PATTERN,
  PHONE_MASK,
} from "~/features/events/registration/ui/shared/contact-patterns";
import { stripNulishProps } from "~/platform/client/strip-props";
import { useT } from "~/platform/i18n/preact";
import "~/platform/ui/define-form-controls";
import { MAX_EMAIL_ADDRESS_LENGTH } from "~/platform/utils/email";

import type { FieldProps } from "./field-types";
import { FieldFrame } from "./FieldPrimitives";

type ContactFieldProps = FieldProps<ResolvedContactField>;

export function ContactField({ field, required, error }: ContactFieldProps): JSX.Element {
  const t = useT();
  const phone = field.contact === "phone";

  return (
    <FieldFrame
      fieldRef={field.ref}
      label={field.label}
      required={required}
      help={field.help}
      error={error}
      fallbackError={t("engineRegistration.errors.required")}
    >
      <qui-input
        name={contactFieldName(field.contact)}
        inputType={phone ? "tel" : "text"}
        inputModeHint={phone ? "tel" : "email"}
        autocomplete={phone ? "tel" : "email"}
        maxLength={phone ? MAX_PHONE_NUMBER_LENGTH : MAX_EMAIL_ADDRESS_LENGTH}
        required={required}
        {...stripNulishProps({
          mask: phone ? PHONE_MASK : undefined,
          inputPattern: phone ? undefined : EMAIL_PATTERN,
          placeholder: field.placeholder,
        })}
      />
    </FieldFrame>
  );
}
