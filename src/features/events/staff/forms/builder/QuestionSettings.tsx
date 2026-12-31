import type { JSX } from "preact";

import { textOrNone, withSetting } from "~/features/events/domain/forms/edit-form";
import { isCustom, type Question } from "~/features/events/domain/forms/form";
import { LIMITS } from "~/features/events/domain/limits";
import { useStaffT } from "~/platform/i18n/preact";
import { layout } from "~/platform/ui/recipes";

import { Field } from "../Field";
import { ChoicesSetting } from "./ChoicesSetting";
import { type RuleSources, RulesSetting } from "./RulesSetting";
import { TextSetting } from "./TextSetting";

interface Props {
  question: Question;
  language: string;
  onChange: (question: Question) => void;
}

function CheckSetting({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <qui-checkbox
      checked={checked}
      oncheckedchange={(event) => {
        onChange(event.detail.checked);
      }}
    >
      {label}
    </qui-checkbox>
  );
}

function NumberSetting({
  label,
  value,
  onChange,
  ...limits
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  integer?: boolean;
  min?: number;
  max?: number;
}) {
  return (
    <Field label={label}>
      <qui-number-input
        {...limits}
        value={value === undefined ? "" : String(value)}
        onvaluechange={(event) => {
          const next = event.detail.value;
          onChange(next === "" ? undefined : Number(next));
        }}
      />
    </Field>
  );
}

/** Settings only some types have. */
function TypeSettings({ question, language, onChange }: Props) {
  const t = useStaffT();

  if (question.type === "text" || question.type === "textarea") {
    return (
      <>
        <TextSetting
          label={t("engineAdmin.placeholder")}
          value={question.placeholder}
          language={language}
          onChange={(value) => {
            onChange(withSetting(question, "placeholder", textOrNone(value)));
          }}
        />
        <NumberSetting
          integer
          label={t("engineAdmin.maxLength")}
          value={question.maxLength}
          min={1}
          max={LIMITS.form.answerText}
          onChange={(value) => {
            onChange(withSetting(question, "maxLength", value));
          }}
        />
      </>
    );
  }

  if (question.type === "number") {
    return (
      <>
        {(["min", "max"] as const).map((key) => (
          <NumberSetting
            key={key}
            label={key === "min" ? t("engineAdmin.minimum") : t("engineAdmin.maximum")}
            value={question[key]}
            onChange={(value) => {
              onChange(withSetting(question, key, value));
            }}
          />
        ))}
        <CheckSetting
          label={t("engineAdmin.decimals")}
          checked={question.decimals === true}
          onChange={(checked) => {
            onChange(withSetting(question, "decimals", checked || undefined));
          }}
        />
      </>
    );
  }

  if ("options" in question) {
    return (
      <div class={layout.full}>
        <ChoicesSetting
          choices={question.options}
          language={language}
          onChange={(options) => {
            onChange({ ...question, options });
          }}
        />
      </div>
    );
  }

  return null;
}

/** Everything about one question. */
export function QuestionSettings({
  question,
  language,
  sources,
  onChange,
}: Props & { sources: RuleSources }): JSX.Element {
  const t = useStaffT();
  const { type } = question;
  const canBeOptional = isCustom(question) || type === "phone" || type === "address";
  const hasWidth = isCustom(question) || type === "name" || type === "email" || type === "phone";
  const hasRules = canBeOptional || type === "info";

  return (
    <div class={layout.fields}>
      {type === "info" ? (
        <TextSetting
          multiline
          label={t("engineAdmin.questionInfo")}
          value={question.text}
          language={language}
          onChange={(value) => {
            onChange({ ...question, text: value });
          }}
        />
      ) : (
        <>
          <TextSetting
            label={t("engineAdmin.questionLabel")}
            value={question.label}
            language={language}
            onChange={(value) => {
              // Your own questions need a label. The others have a usual one.
              onChange(
                isCustom(question)
                  ? { ...question, label: value }
                  : withSetting(question, "label", textOrNone(value)),
              );
            }}
          />
          <TextSetting
            label={t("engineAdmin.questionHelp")}
            value={question.help}
            language={language}
            onChange={(value) => {
              onChange(withSetting(question, "help", textOrNone(value)));
            }}
          />
        </>
      )}
      <TypeSettings question={question} language={language} onChange={onChange} />
      {canBeOptional || hasWidth ? (
        <div class={layout.full}>
          <div class={layout.row}>
            {canBeOptional ? (
              <CheckSetting
                label={t("engineAdmin.questionRequired")}
                checked={question.required === true}
                onChange={(checked) => {
                  onChange(withSetting(question, "required", checked || undefined));
                }}
              />
            ) : null}
            {hasWidth ? (
              <CheckSetting
                label={t("engineAdmin.questionHalf")}
                checked={question.width === "half"}
                onChange={(checked) => {
                  onChange(withSetting(question, "width", checked ? "half" : undefined));
                }}
              />
            ) : null}
          </div>
        </div>
      ) : null}
      {hasRules ? (
        <div class={layout.full}>
          <RulesSetting
            rules={question.showWhen ?? []}
            sources={sources}
            language={language}
            onChange={(rules) => {
              onChange(withSetting(question, "showWhen", rules.length === 0 ? undefined : rules));
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
