// @boundary client
import type { JSX } from "preact";

import { FORM_CUSTOM_FIELD_TYPE } from "~/features/events/domain/form-schema/constants";
import { customRef } from "~/features/events/domain/form-schema/refs";
import type { ResolvedCustomField } from "~/features/events/domain/form-schema/resolve/resolve";
import { defaultValueText } from "~/features/events/domain/presentation";
import { stripNulishProps } from "~/platform/client/strip-props";
import { useT } from "~/platform/i18n/preact";
import "~/platform/ui/define-form-controls";

import type { FieldProps } from "./field-types";
import { FieldFrame } from "./FieldPrimitives";

type CustomFieldProps = FieldProps<ResolvedCustomField>;

interface CustomControlProps {
  field: ResolvedCustomField;
  name: string;
  defaultValue: string | undefined;
  required: boolean;
}

function CustomCheckbox({
  field,
  name,
  required,
}: {
  field: ResolvedCustomField;
  name: string;
  required: boolean;
}) {
  return (
    <qui-checkbox name={name} required={required} defaultChecked={field.defaultValue === true}>
      {field.label}
      {required ? <qui-field-required-indicator /> : null}
    </qui-checkbox>
  );
}

function CustomControl({
  field,
  name,
  defaultValue,
  required,
}: CustomControlProps): JSX.Element | null {
  if (field.type === FORM_CUSTOM_FIELD_TYPE.text) {
    return (
      <qui-input
        name={name}
        placeholder={field.placeholder ?? ""}
        defaultValue={defaultValue ?? ""}
        required={required}
        {...stripNulishProps({
          minLength: field.minLength,
          maxLength: field.maxLength,
        })}
      />
    );
  }

  if (field.type === FORM_CUSTOM_FIELD_TYPE.textarea) {
    return (
      <qui-textarea
        name={name}
        placeholder={field.placeholder ?? ""}
        maxLength={field.maxLength ?? 4000}
        rows={field.rows ?? 4}
        defaultValue={defaultValue ?? ""}
        required={required}
      />
    );
  }

  if (field.type === FORM_CUSTOM_FIELD_TYPE.number) {
    return (
      <qui-number-input
        name={name}
        integer={field.step === null || Number.isInteger(field.step)}
        defaultValue={defaultValue ?? ""}
        required={required}
        {...stripNulishProps({
          min: field.min,
          max: field.max,
          step: field.step,
        })}
      />
    );
  }

  if (field.type === FORM_CUSTOM_FIELD_TYPE.select) {
    return (
      <qui-select
        name={name}
        required={required}
        defaultValue={defaultValue === undefined ? [] : [defaultValue]}
      >
        {field.placeholder ? <span slot="placeholder">{field.placeholder}</span> : null}
        {field.options.map((option) => (
          <qui-option key={option.value} value={option.value}>
            {option.label}
          </qui-option>
        ))}
      </qui-select>
    );
  }

  if (field.type === FORM_CUSTOM_FIELD_TYPE.radio) {
    return (
      <qui-radio-group name={name} required={required} defaultValue={defaultValue ?? ""}>
        {field.options.map((option) => (
          <qui-radio key={option.value} value={option.value}>
            {option.label}
          </qui-radio>
        ))}
      </qui-radio-group>
    );
  }

  return null;
}

export function CustomField({ field, required, error }: CustomFieldProps): JSX.Element {
  const t = useT();
  const name = customRef(field.key);
  const defaultValue =
    field.defaultValue == null ? undefined : defaultValueText(field.defaultValue);
  const checkbox = field.type === FORM_CUSTOM_FIELD_TYPE.checkbox;

  return (
    <FieldFrame
      fieldRef={field.ref}
      label={checkbox ? null : field.label}
      required={required}
      help={field.help}
      error={error}
      fallbackError={t("engineRegistration.errors.required")}
      customType={field.type}
    >
      {checkbox ? (
        <CustomCheckbox field={field} name={name} required={required} />
      ) : (
        <CustomControl field={field} name={name} defaultValue={defaultValue} required={required} />
      )}
    </FieldFrame>
  );
}
