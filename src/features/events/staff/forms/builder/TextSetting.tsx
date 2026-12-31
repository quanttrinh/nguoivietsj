import type { JSX } from "preact";

import { withText } from "~/features/events/domain/forms/edit-form";
import { LIMITS } from "~/features/events/domain/limits";
import { localized } from "~/features/events/domain/localized";
import type { LocalizedText } from "~/features/events/domain/types";

import { Field } from "../Field";

/** Text in the language being edited. A missing translation shows the text used instead. */
export function TextSetting({
  label,
  value,
  language,
  multiline = false,
  full = true,
  onChange,
}: {
  label: string;
  value: LocalizedText | undefined;
  language: string;
  multiline?: boolean;
  full?: boolean;
  onChange: (value: LocalizedText) => void;
}): JSX.Element {
  const props = {
    value: value?.[language] ?? "",
    placeholder: localized(value, language, ""),
    maxLength: LIMITS.form.text,
    onvaluechange: (event: { detail: { value: string } }) => {
      if (event.detail.value !== (value?.[language] ?? "")) {
        onChange(withText(value, language, event.detail.value));
      }
    },
  };

  return (
    <Field label={`${label} · ${language.toUpperCase()}`} full={full}>
      {multiline ? <qui-textarea {...props} rows={3} /> : <qui-input {...props} />}
    </Field>
  );
}
