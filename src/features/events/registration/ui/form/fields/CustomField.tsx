// @boundary client
import type { JSX } from "preact";

import { answerRef, textLimit } from "~/features/events/domain/forms/check-registration";
import type { CustomQuestion } from "~/features/events/domain/forms/form";
import { stripNulishProps } from "~/platform/client/strip-props";

import { styles } from "../../shared/registration-styles";
import { choiceName } from "../registration-form-state";
import { FieldFrame } from "./FieldPrimitives";
import type { QuestionProps } from "./question-props";

type CustomProps = QuestionProps<CustomQuestion["type"]>;

function Control({ question, text }: Omit<CustomProps, "errors">): JSX.Element {
  const name = answerRef(question.key);
  const required = question.required === true;

  switch (question.type) {
    case "text": {
      return (
        <qui-input
          name={name}
          required={required}
          placeholder={text(question.placeholder) ?? ""}
          maxLength={textLimit(question)}
        />
      );
    }
    case "textarea": {
      return (
        <qui-textarea
          name={name}
          required={required}
          placeholder={text(question.placeholder) ?? ""}
          maxLength={textLimit(question)}
          rows={4}
        />
      );
    }
    case "number": {
      return (
        <qui-number-input
          name={name}
          required={required}
          integer={question.decimals !== true}
          {...stripNulishProps({ min: question.min, max: question.max })}
        />
      );
    }
    case "select": {
      return (
        <qui-select name={name} required={required}>
          {question.options.map((option) => (
            <qui-option key={option.value} value={option.value}>
              {text(option.label) ?? option.value}
            </qui-option>
          ))}
        </qui-select>
      );
    }
    case "radio": {
      return (
        <qui-radio-group name={name} required={required}>
          {question.options.map((option) => (
            <qui-radio key={option.value} value={option.value}>
              {text(option.label) ?? option.value}
            </qui-radio>
          ))}
        </qui-radio-group>
      );
    }
    case "checkboxes": {
      return (
        <div class={styles.choices}>
          {question.options.map((option) => (
            <qui-checkbox key={option.value} name={choiceName(question.key, option.value)}>
              {text(option.label) ?? option.value}
            </qui-checkbox>
          ))}
        </div>
      );
    }
    case "checkbox": {
      return (
        <qui-checkbox name={name} required={required}>
          {text(question.label) ?? question.key}
        </qui-checkbox>
      );
    }
    default: {
      return question satisfies never;
    }
  }
}

export function CustomField({ question, errors, text }: CustomProps): JSX.Element {
  const ref = answerRef(question.key);
  const label = text(question.label) ?? question.key;
  const isRequired = question.required === true;
  const isGroup = question.type === "checkboxes";

  return (
    <FieldFrame
      fieldRef={ref}
      label={
        question.type === "checkbox" ? undefined : `${label}${isGroup && isRequired ? " *" : ""}`
      }
      // A required field would mark every checkbox in it as required.
      required={isRequired && !isGroup}
      help={text(question.help)}
      error={errors[ref]}
    >
      <Control question={question} text={text} />
    </FieldFrame>
  );
}
