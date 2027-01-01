import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { css } from "styled-system/css";

import type { FormProblem } from "~/features/events/domain/forms/check-form";
import {
  availableTypes,
  copyQuestion,
  isBuiltIn,
  isFull,
  moveQuestion,
  moved,
  newQuestion,
  type QuestionType,
  replaceSection,
  type Section,
  textOrNone,
  withSetting,
} from "~/features/events/domain/forms/edit-form";
import { type Form, isCustom, type Question } from "~/features/events/domain/forms/form";
import { LIMITS } from "~/features/events/domain/limits";
import { localized } from "~/features/events/domain/localized";
import { useStaffT } from "~/platform/i18n/preact";
import { ActionMenu } from "~/platform/ui/ActionMenu";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { badge, layout } from "~/platform/ui/recipes";

import { Field } from "../Field";
import { AddByName } from "./AddByName";
import { useTypeLabels } from "./labels";
import { QuestionSettings } from "./QuestionSettings";
import type { RuleSources } from "./RulesSetting";
import { TextSetting } from "./TextSetting";

interface Props {
  form: Form;
  tickets: RuleSources["tickets"];
  problems: readonly FormProblem[];
  language: string;
  onChange: (form: Form) => void;
}

const styles = {
  addBox: css({
    bgColor: "surfaceContainerLow",
    rounded: "lg",
    p: "3",
  }),
};

/** Follows a question when it moves, so it stays open. */
const questionId = (question: Question, position: string) => {
  if ("key" in question) {
    return `custom-${question.key}`;
  }

  return question.type === "info" ? `info-${position}` : question.type;
};

function BuilderActionMenu({
  isFirst,
  isLast,
  onMove,
  onCopy,
  onRemove,
}: {
  isFirst: boolean;
  isLast: boolean;
  onMove: (by: -1 | 1) => void;
  onCopy?: (() => void) | undefined;
  onRemove?: (() => void) | undefined;
}) {
  const t = useStaffT();

  return (
    <ActionMenu label={t("engineAdmin.actions")}>
      <qui-menu-item
        disabled={isFirst}
        onClick={() => {
          onMove(-1);
        }}
      >
        {t("engineAdmin.moveUp")}
      </qui-menu-item>
      <qui-menu-item
        disabled={isLast}
        onClick={() => {
          onMove(1);
        }}
      >
        {t("engineAdmin.moveDown")}
      </qui-menu-item>
      {onCopy === undefined ? null : (
        <qui-menu-item onClick={onCopy}>{t("engineAdmin.copy")}</qui-menu-item>
      )}
      {onRemove === undefined ? null : (
        <>
          <hr />
          <qui-menu-item destructive onClick={onRemove}>
            {t("shared.remove")}
          </qui-menu-item>
        </>
      )}
    </ActionMenu>
  );
}

function AddQuestion({
  form,
  language,
  onAdd,
}: Pick<Props, "form" | "language"> & { onAdd: (question: Question) => void }) {
  const t = useStaffT();
  const labels = useTypeLabels();
  const types = availableTypes(form);
  const [chosen, setChosen] = useState<QuestionType>("text");
  const type = types.includes(chosen) ? chosen : "text";

  return (
    <div class={styles.addBox}>
      <div class={layout.fields}>
        <Field label={t("engineAdmin.questionType")}>
          <qui-select
            value={[type]}
            items={types.map((value) => ({ value, label: labels[value], disabled: false }))}
            onvaluechange={(event) => {
              setChosen(types.find((item) => item === event.detail.value[0]) ?? "text");
            }}
          />
        </Field>
        <AddByName
          label={type === "info" ? labels.info : t("engineAdmin.questionLabel")}
          button={t("engineAdmin.questionAdd")}
          optional={isBuiltIn(type)}
          onAdd={(label) => {
            onAdd(newQuestion(form, type, { label, locale: language }));
          }}
        />
      </div>
    </div>
  );
}

function SectionEditor({
  form,
  index,
  section,
  tickets,
  problems,
  language,
  onChange,
  onMove,
  onRemove,
}: Props & {
  index: number;
  section: Section;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const t = useStaffT();
  const labels = useTypeLabels();
  const before = form.sections.slice(0, index).flatMap(({ questions }) => questions);
  const update = (next: Section) => {
    onChange(replaceSection(form, index, next));
  };

  return (
    <Panel
      title={`${t("engineAdmin.section")} ${index + 1}`}
      action={
        <BuilderActionMenu
          isFirst={index === 0}
          isLast={index === form.sections.length - 1}
          onMove={onMove}
          onRemove={
            section.questions.length === 0 && form.sections.length > 1 ? onRemove : undefined
          }
        />
      }
    >
      <div class={layout.fields}>
        {(["title", "description"] as const).map((key) => (
          <TextSetting
            key={key}
            label={
              key === "title" ? t("engineAdmin.sectionTitle") : t("engineAdmin.sectionDescription")
            }
            value={section[key]}
            language={language}
            onChange={(value) => {
              update(withSetting(section, key, textOrNone(value)));
            }}
          />
        ))}
      </div>
      <qui-accordion multiple>
        {section.questions.map((question, position) => {
          const path = `sections[${index}].questions[${position}]`;
          const own = problems.filter((problem) => problem.path.startsWith(path));
          const id = questionId(question, `${index}-${position}`);
          const title = localized(
            question.type === "info" ? question.text : question.label,
            language,
            labels[question.type],
          );

          return (
            <qui-accordion-item key={id} value={id}>
              <qui-accordion-trigger>
                <span class={layout.row}>
                  {title}
                  {title === labels[question.type] ? null : (
                    <span class={badge()}>{labels[question.type]}</span>
                  )}
                  {"required" in question && question.required ? (
                    <span class={badge()}>{t("engineAdmin.questionRequired")}</span>
                  ) : null}
                  {own.length === 0 ? null : (
                    <span class={badge({ tone: "accent" })}>{t("engineAdmin.needsFixing")}</span>
                  )}
                </span>
              </qui-accordion-trigger>
              <qui-accordion-content>
                <div class={layout.stack}>
                  {own.length === 0 ? null : (
                    <Notice tone="warning">
                      {own.map(({ message }) => (
                        <p key={message}>{message}</p>
                      ))}
                    </Notice>
                  )}
                  <QuestionSettings
                    question={question}
                    language={language}
                    sources={{
                      tickets,
                      questions: [...before, ...section.questions.slice(0, position)],
                    }}
                    onChange={(next) => {
                      update({ ...section, questions: section.questions.with(position, next) });
                    }}
                  />
                  <div class={layout.row}>
                    <BuilderActionMenu
                      isFirst={index === 0 && position === 0}
                      isLast={
                        index === form.sections.length - 1 &&
                        position === section.questions.length - 1
                      }
                      onMove={(by) => {
                        onChange(moveQuestion(form, index, position, by));
                      }}
                      onCopy={
                        isCustom(question) && !isFull(section)
                          ? () => {
                              const copy = copyQuestion(form, question);
                              const questions = section.questions.toSpliced(position + 1, 0, copy);
                              update({ ...section, questions });
                            }
                          : undefined
                      }
                      onRemove={() => {
                        update({ ...section, questions: section.questions.toSpliced(position, 1) });
                      }}
                    />
                  </div>
                </div>
              </qui-accordion-content>
            </qui-accordion-item>
          );
        })}
      </qui-accordion>
      {isFull(section) ? null : (
        <AddQuestion
          form={form}
          language={language}
          onAdd={(question) => {
            update({ ...section, questions: [...section.questions, question] });
          }}
        />
      )}
    </Panel>
  );
}

/** Edit a form without writing JSON. */
export function FormBuilder(props: Props): JSX.Element {
  const t = useStaffT();
  const { form, problems, onChange } = props;
  // Sections have no name of their own, so these follow them when they move.
  const [ids, setIds] = useState(() => form.sections.map(() => crypto.randomUUID()));
  const general = problems.filter(({ path }) => !path.startsWith("sections["));

  function changeSections(sections: Section[], nextIds: typeof ids) {
    setIds(nextIds);
    onChange({ ...form, sections });
  }

  return (
    <div class={layout.stack}>
      {general.length === 0 ? null : (
        <Notice tone="warning">
          {general.map(({ message }) => (
            <p key={message}>{message}</p>
          ))}
        </Notice>
      )}
      {form.sections.map((section, index) => (
        <SectionEditor
          key={ids[index]}
          {...props}
          index={index}
          section={section}
          onMove={(by) => {
            changeSections(moved(form.sections, index, by), moved(ids, index, by));
          }}
          onRemove={() => {
            changeSections(form.sections.toSpliced(index, 1), ids.toSpliced(index, 1));
          }}
        />
      ))}
      {form.sections.length < LIMITS.form.sections ? (
        <div>
          <qui-button
            variant="outlined"
            onClick={() => {
              changeSections([...form.sections, { questions: [] }], [...ids, crypto.randomUUID()]);
            }}
          >
            {t("engineAdmin.sectionAdd")}
          </qui-button>
        </div>
      ) : null}
    </div>
  );
}
