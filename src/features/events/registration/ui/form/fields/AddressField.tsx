// @boundary client
import type { ComponentProps, JSX } from "preact";

import { addressRef } from "~/features/events/domain/forms/check-registration";
import {
  MAX_ADDRESS_LINE_LENGTH,
  MAX_CITY_LENGTH,
  MAX_POSTAL_CODE_LENGTH,
} from "~/features/events/domain/limits";
import { useT } from "~/platform/i18n/preact";
import { layout, text as textStyles } from "~/platform/ui/recipes";

import { DEFAULT_COUNTRY } from "../registration-form-state";
import { FieldFrame } from "./FieldPrimitives";
import type { QuestionProps } from "./question-props";

interface AddressPart {
  part: string;
  label: string;
  control: Omit<ComponentProps<"qui-input">, "name" | "required">;
}

export function AddressField({ question, errors, text }: QuestionProps<"address">): JSX.Element {
  const t = useT();
  const isRequired = question.required === true;
  const help = text(question.help);
  const parts: AddressPart[] = [
    {
      part: "addressLine1",
      label: t("engineRegistration.mail.addressLine1"),
      control: {
        autocomplete: "address-line1",
        placeholder: t("engineRegistration.mail.addressLine1Placeholder"),
        maxLength: MAX_ADDRESS_LINE_LENGTH,
      },
    },
    {
      part: "addressLine2",
      label: t("engineRegistration.mail.addressLine2"),
      control: {
        autocomplete: "address-line2",
        placeholder: t("engineRegistration.mail.addressLine2Placeholder"),
        maxLength: MAX_ADDRESS_LINE_LENGTH,
      },
    },
    {
      part: "city",
      label: t("shared.city"),
      control: {
        autocomplete: "address-level2",
        placeholder: t("engineRegistration.mail.cityPlaceholder"),
        maxLength: MAX_CITY_LENGTH,
      },
    },
    {
      part: "province",
      label: t("engineRegistration.mail.province"),
      control: {
        autocomplete: "address-level1",
        placeholder: t("engineRegistration.mail.provincePlaceholder"),
        maxLength: 2,
        textCase: "uppercase",
      },
    },
    {
      part: "postalCode",
      label: t("engineRegistration.mail.postalCode"),
      control: {
        autocomplete: "postal-code",
        placeholder: t("engineRegistration.mail.postalCodePlaceholder"),
        maxLength: MAX_POSTAL_CODE_LENGTH,
        textCase: "uppercase",
        mask: "A#A #A#",
      },
    },
    {
      part: "country",
      label: t("shared.country"),
      control: {
        autocomplete: "country",
        placeholder: t("engineRegistration.mail.countryPlaceholder"),
        maxLength: 2,
        textCase: "uppercase",
        defaultValue: DEFAULT_COUNTRY,
      },
    },
  ];

  return (
    <fieldset class={layout.group}>
      <legend class={textStyles.strong}>
        {text(question.label) ?? t("engineRegistration.fields.mail.label")}
      </legend>
      {help === undefined ? null : <p class={textStyles.muted}>{help}</p>}
      <div class={layout.fields}>
        {parts.map(({ control, label, part }) => {
          const name = addressRef(part);
          const isPartRequired = isRequired && part !== "addressLine2";

          return (
            <FieldFrame
              key={part}
              fieldRef={name}
              label={label}
              required={isPartRequired}
              error={errors[name]}
            >
              <qui-input {...control} name={name} required={isPartRequired} />
            </FieldFrame>
          );
        })}
      </div>
    </fieldset>
  );
}
