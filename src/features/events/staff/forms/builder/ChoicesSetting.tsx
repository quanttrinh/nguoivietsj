import type { JSX } from "preact";

import { newChoice } from "~/features/events/domain/forms/edit-form";
import type { Question } from "~/features/events/domain/forms/form";
import { LIMITS } from "~/features/events/domain/limits";
import { useStaffT } from "~/platform/i18n/preact";
import { layout, text } from "~/platform/ui/recipes";

import { AddByName } from "./AddByName";
import { TextSetting } from "./TextSetting";

type Choices = Extract<Question, { options: unknown }>["options"];

/** The choices of a dropdown, radio or "choose several" question. */
export function ChoicesSetting({
  choices,
  language,
  onChange,
}: {
  choices: Choices;
  language: string;
  onChange: (choices: Choices) => void;
}): JSX.Element {
  const t = useStaffT();

  return (
    <fieldset class={layout.group}>
      <legend class={text.strong}>{t("engineAdmin.choices")}</legend>
      {choices.map((choice, index) => (
        <div key={choice.value} class={layout.withAction}>
          <TextSetting
            full={false}
            label={`${t("engineAdmin.choice")} ${index + 1}`}
            value={choice.label}
            language={language}
            onChange={(label) => {
              onChange(choices.with(index, { ...choice, label }));
            }}
          />
          <qui-button
            variant="text"
            size="sm"
            disabled={choices.length === 1}
            onClick={() => {
              onChange(choices.toSpliced(index, 1));
            }}
          >
            {t("shared.remove")}
          </qui-button>
        </div>
      ))}
      {choices.length < LIMITS.form.options ? (
        <AddByName
          label={t("engineAdmin.choiceNew")}
          button={t("engineAdmin.choiceAdd")}
          onAdd={(name) => {
            onChange([...choices, newChoice(name, language, choices)]);
          }}
        />
      ) : null}
    </fieldset>
  );
}
