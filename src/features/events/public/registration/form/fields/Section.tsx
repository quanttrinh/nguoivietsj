import type { JSX } from "preact";
import { css, cx } from "styled-system/css";

import type { Form, Question } from "~/features/events/domain/forms/form";
import type { PublicForm } from "~/features/events/domain/forms/public-form";
import { localized } from "~/features/events/domain/localized";
import type { LocalizedText } from "~/features/events/domain/types";
import { layout, text as textStyles } from "~/platform/ui/recipes";

import type { FieldErrors } from "./question-props";
import { QuestionField } from "./QuestionField";

interface SectionProps {
  section: Form["sections"][number];
  publicForm: PublicForm;
  visible: ReadonlySet<Question>;
  errors: FieldErrors;
}

const styles = {
  divided: css({
    paddingBlockStart: "5",
    borderBlockStartWidth: "thin",
    borderBlockStartStyle: "solid",
    borderBlockStartColor: "outlineVariant",
  }),
};

/** One section, with only the questions that apply. */
export function Section({
  section,
  publicForm,
  visible,
  errors,
}: SectionProps): JSX.Element | null {
  const { event, locale, tickets } = publicForm;
  function text(value: LocalizedText | undefined) {
    return localized(value, locale, "", event.defaultLocale) || undefined;
  }
  const title = text(section.title);
  const description = text(section.description);
  const shown = section.questions.some((question) => visible.has(question));

  if (!shown) {
    return null;
  }

  const hasHeader = title !== undefined || description !== undefined;

  return (
    <section class={cx(layout.stack, hasHeader && styles.divided)}>
      {hasHeader ? (
        <div>
          {title === undefined ? null : <h3 class={textStyles.subtitle}>{title}</h3>}
          {description === undefined ? null : <p class={textStyles.muted}>{description}</p>}
        </div>
      ) : null}
      <div class={layout.fields}>
        {section.questions.map((question, index) =>
          visible.has(question) ? (
            <div
              key={"key" in question ? question.key : `${question.type}-${index}`}
              class={"width" in question && question.width === "half" ? undefined : layout.full}
            >
              <QuestionField question={question} errors={errors} text={text} tickets={tickets} />
            </div>
          ) : null,
        )}
      </div>
    </section>
  );
}
