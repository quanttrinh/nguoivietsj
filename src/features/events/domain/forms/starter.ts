// @boundary shared
import type { Form } from "./form";

/** A working form to start a new event from. */
export const STARTER_FORM: Form = {
  version: 5,
  sections: [
    {
      title: { en: "Your details", fr: "Vos coordonnées", vi: "Thông tin của bạn" },
      questions: [
        { type: "name" },
        { type: "email" },
        { type: "phone", required: false },
        { type: "tickets" },
        { type: "consent" },
      ],
    },
  ],
};

/** Shown in the editor's instructions, with one of each kind of setting. */
export const EXAMPLE_FORM: Form = {
  version: 5,
  sections: [
    {
      title: { en: "Your details", fr: "Vos coordonnées", vi: "Thông tin của bạn" },
      questions: [
        { type: "name" },
        { type: "email", width: "half" },
        { type: "phone", required: true, width: "half" },
        { type: "tickets" },
        {
          type: "select",
          key: "tshirtSize",
          label: { en: "T-shirt size", fr: "Taille de t-shirt", vi: "Cỡ áo" },
          required: true,
          options: [
            { value: "s", label: { en: "Small", fr: "Petit", vi: "Nhỏ" } },
            { value: "m", label: { en: "Medium", fr: "Moyen", vi: "Vừa" } },
          ],
          showWhen: [{ ticket: "general" }],
        },
        {
          type: "checkbox",
          key: "volunteer",
          label: {
            en: "I can volunteer",
            fr: "Je peux être bénévole",
            vi: "Tôi có thể tình nguyện",
          },
        },
        {
          type: "text",
          key: "skills",
          label: {
            en: "How can you help?",
            fr: "Comment pouvez-vous aider ?",
            vi: "Bạn giúp được gì?",
          },
          showWhen: [{ question: "volunteer", is: [true] }],
        },
        { type: "consent" },
      ],
    },
  ],
};
