// @boundary client
import type { JSX } from "preact";

import { vstack } from "styled-system/patterns";
import type { Form, Question } from "~/features/events/domain/forms/form";
import type { PublicForm } from "~/features/events/domain/forms/public-form";
import { localized } from "~/features/events/domain/localized";
import type { LocalizedText } from "~/features/events/domain/types";

import { styles } from "../../shared/registration-styles";
import type { FieldErrors } from "./question-props";
import { QuestionField } from "./QuestionField";

interface SectionProps {
  section: Form["sections"][number];
  publicForm: PublicForm;
  visible: ReadonlySet<Question>;
  errors: FieldErrors;
}

/** One section, with only the questions that apply. */
export function Section({
  section,
  publicForm,
  visible,
  errors,
}: SectionProps): JSX.Element | null {
  const { event, locale, tickets } = publicForm;
  const text = (value: LocalizedText | undefined) =>
    localized(value, locale, "", event.defaultLocale) || undefined;
  const title = text(section.title);
  const description = text(section.description);
  const shown = section.questions.some((question) => visible.has(question));

  if (!shown) {
    return null;
  }

  return (
    <section class={styles.formSection}>
      <div class={vstack({ alignItems: "stretch", gap: "1" })}>
        {title === undefined ? null : <h3 class={styles.sectionTitle}>{title}</h3>}
        {description === undefined ? null : <p class={styles.sectionDescription}>{description}</p>}
      </div>
      <div class={styles.fields}>
        {section.questions.map((question, index) =>
          visible.has(question) ? (
            <div
              key={"key" in question ? question.key : `${question.type}-${index}`}
              class={
                "width" in question && question.width === "half"
                  ? styles.field
                  : `${styles.field} ${styles.full}`
              }
            >
              <QuestionField question={question} errors={errors} text={text} tickets={tickets} />
            </div>
          ) : null,
        )}
      </div>
    </section>
  );
}
