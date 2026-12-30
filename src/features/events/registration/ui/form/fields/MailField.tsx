// @boundary client
import type { InputTextCase } from "@quanttrinh/qui";
import type { JSX } from "preact";

import {
  FORM_DEFAULT_MAIL_COUNTRY,
  FORM_MAIL_SUBFIELD,
} from "~/features/events/domain/form-schema/constants";
import { mailFieldName } from "~/features/events/domain/form-schema/refs";
import type { ResolvedMailField } from "~/features/events/domain/form-schema/resolve/resolve";
import {
  MAX_ADDRESS_LINE_LENGTH,
  MAX_CITY_LENGTH,
  MAX_POSTAL_CODE_LENGTH,
} from "~/features/events/domain/limits";
import { stripNulishProps } from "~/platform/client/strip-props";
import { useT } from "~/platform/i18n/preact";
import "~/platform/ui/define-form-controls";

import { styles } from "../../shared/registration-styles";
import type { FieldErrors, FieldProps } from "./field-types";
import { FieldFrame } from "./FieldPrimitives";

interface MailFieldProps extends Omit<FieldProps<ResolvedMailField>, "error"> {
  errors: FieldErrors;
}

interface MailSubfieldDefinition {
  name: string;
  label: string;
  autocomplete: string;
  placeholder: string;
  maxLength: number;
  required: boolean;
  textCase?: InputTextCase | undefined;
  mask?: string | undefined;
  defaultValue?: string | undefined;
}

function MailSubfield({
  subfield,
  error,
  fallbackError,
}: {
  subfield: MailSubfieldDefinition;
  error: string | undefined;
  fallbackError: string;
}) {
  const name = mailFieldName(subfield.name);

  return (
    <FieldFrame
      fieldRef={name}
      label={subfield.label}
      required={subfield.required}
      class={styles.full}
      error={error}
      fallbackError={fallbackError}
    >
      <qui-input
        name={name}
        autocomplete={subfield.autocomplete}
        placeholder={subfield.placeholder}
        maxLength={subfield.maxLength}
        required={subfield.required}
        {...stripNulishProps({
          textCase: subfield.textCase,
          mask: subfield.mask,
          defaultValue: subfield.defaultValue,
        })}
      />
    </FieldFrame>
  );
}

export function MailField({ field, required, errors }: MailFieldProps): JSX.Element {
  const t = useT();

  const mailSubfields: MailSubfieldDefinition[] = [
    {
      name: FORM_MAIL_SUBFIELD.addressLine1,
      label: t("engineRegistration.mail.addressLine1"),
      autocomplete: "address-line1",
      placeholder: t("engineRegistration.mail.addressLine1Placeholder"),
      maxLength: MAX_ADDRESS_LINE_LENGTH,
      required,
    },
    {
      name: FORM_MAIL_SUBFIELD.addressLine2,
      label: t("engineRegistration.mail.addressLine2"),
      autocomplete: "address-line2",
      placeholder: t("engineRegistration.mail.addressLine2Placeholder"),
      maxLength: MAX_ADDRESS_LINE_LENGTH,
      // Address line 2 is optional even for a required mail contact.
      required: false,
    },
    {
      name: FORM_MAIL_SUBFIELD.city,
      label: t("shared.city"),
      autocomplete: "address-level2",
      placeholder: t("engineRegistration.mail.cityPlaceholder"),
      maxLength: MAX_CITY_LENGTH,
      required,
    },
    {
      name: FORM_MAIL_SUBFIELD.province,
      label: t("engineRegistration.mail.province"),
      autocomplete: "address-level1",
      placeholder: t("engineRegistration.mail.provincePlaceholder"),
      maxLength: 2,
      required,
      textCase: "uppercase",
    },
    {
      name: FORM_MAIL_SUBFIELD.postalCode,
      label: t("engineRegistration.mail.postalCode"),
      autocomplete: "postal-code",
      placeholder: t("engineRegistration.mail.postalCodePlaceholder"),
      maxLength: MAX_POSTAL_CODE_LENGTH,
      required,
      textCase: "uppercase",
      mask: "A#A #A#",
    },
    {
      name: FORM_MAIL_SUBFIELD.country,
      label: t("shared.country"),
      autocomplete: "country",
      placeholder: t("engineRegistration.mail.countryPlaceholder"),
      maxLength: 2,
      required,
      textCase: "uppercase",
      ...(required ? {} : { defaultValue: FORM_DEFAULT_MAIL_COUNTRY }),
    },
  ];

  return (
    <fieldset class={styles.group} data-mail-field>
      <legend class={styles.legend}>{field.label}</legend>
      {field.help && <p class={styles.sectionDescription}>{field.help}</p>}
      <div class={styles.fields}>
        {mailSubfields.map((subfield) => (
          <MailSubfield
            key={subfield.name}
            subfield={subfield}
            error={errors[mailFieldName(subfield.name)]}
            fallbackError={t("engineRegistration.errors.required")}
          />
        ))}
      </div>
      {errors[field.ref] && <p class={styles.error}>{errors[field.ref]}</p>}
    </fieldset>
  );
}
