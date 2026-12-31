import type { QuestionType } from "~/features/events/domain/forms/edit-form";
import { useStaffT } from "~/platform/i18n/preact";

/** What each question type is called. */
export function useTypeLabels(): Record<QuestionType, string> {
  const t = useStaffT();

  return {
    name: t("engineAdmin.questionName"),
    email: t("shared.email"),
    phone: t("shared.phone"),
    address: t("engineAdmin.questionAddress"),
    tickets: t("shared.tickets"),
    consent: t("engineAdmin.questionConsent"),
    info: t("engineAdmin.questionInfo"),
    text: t("engineAdmin.questionText"),
    textarea: t("engineAdmin.questionTextarea"),
    number: t("engineAdmin.questionNumber"),
    select: t("engineAdmin.questionSelect"),
    radio: t("engineAdmin.questionRadio"),
    checkboxes: t("engineAdmin.questionCheckboxes"),
    checkbox: t("engineAdmin.questionCheckbox"),
  };
}
