// @boundary client
import type { JSX } from "preact";

import type { Question } from "~/features/events/domain/forms/form";
import type { PublicTicket } from "~/features/events/domain/forms/public-form";
import { MAX_FULL_NAME_LENGTH, MAX_PHONE_NUMBER_LENGTH } from "~/features/events/domain/limits";
import {
  EMAIL_PATTERN,
  PHONE_MASK,
} from "~/features/events/registration/ui/shared/contact-patterns";
import { useT } from "~/platform/i18n/preact";
import "~/platform/ui/define-form-controls";
import { text as textStyles } from "~/platform/ui/recipes";
import { MAX_EMAIL_ADDRESS_LENGTH } from "~/platform/utils/email";

import { AddressField } from "./AddressField";
import { CustomField } from "./CustomField";
import { FieldFrame } from "./FieldPrimitives";
import type { QuestionProps } from "./question-props";
import { TicketsField } from "./TicketsField";

type QuestionFieldProps = QuestionProps<Question["type"]> & { tickets: readonly PublicTicket[] };

/** The field for one question of any type. */
export function QuestionField({
  question,
  errors,
  text,
  tickets,
}: QuestionFieldProps): JSX.Element {
  const t = useT();

  switch (question.type) {
    case "name": {
      return (
        <FieldFrame
          fieldRef="fullName"
          label={text(question.label) ?? t("engineRegistration.fields.fullName.label")}
          required
          help={text(question.help) ?? t("engineRegistration.fields.fullName.help")}
          error={errors.fullName}
        >
          <qui-input
            name="fullName"
            autocomplete="name"
            maxLength={MAX_FULL_NAME_LENGTH}
            required
          />
        </FieldFrame>
      );
    }
    case "email": {
      return (
        <FieldFrame
          fieldRef="email"
          label={text(question.label) ?? t("shared.email")}
          required
          help={text(question.help) ?? t("engineRegistration.fields.email.help")}
          error={errors.email}
        >
          <qui-input
            name="email"
            inputModeHint="email"
            inputPattern={EMAIL_PATTERN}
            autocomplete="email"
            maxLength={MAX_EMAIL_ADDRESS_LENGTH}
            required
          />
        </FieldFrame>
      );
    }
    case "phone": {
      return (
        <FieldFrame
          fieldRef="phone"
          label={text(question.label) ?? t("engineRegistration.fields.phone.label")}
          required={question.required === true}
          help={text(question.help) ?? t("engineRegistration.fields.phone.help")}
          error={errors.phone}
        >
          <qui-input
            name="phone"
            inputType="tel"
            inputModeHint="tel"
            mask={PHONE_MASK}
            autocomplete="tel"
            maxLength={MAX_PHONE_NUMBER_LENGTH}
            required={question.required === true}
          />
        </FieldFrame>
      );
    }
    case "address": {
      return <AddressField question={question} errors={errors} text={text} />;
    }
    case "tickets": {
      return <TicketsField question={question} errors={errors} text={text} tickets={tickets} />;
    }
    case "consent": {
      return (
        <FieldFrame
          fieldRef="consent"
          required
          help={text(question.help) ?? t("engineRegistration.fields.consent.help")}
          error={errors.consent}
        >
          <qui-checkbox name="consent" required>
            {text(question.label) ?? t("engineRegistration.fields.consent.label")}
          </qui-checkbox>
        </FieldFrame>
      );
    }
    case "info": {
      return <p class={textStyles.body}>{text(question.text)}</p>;
    }
    case "text":
    case "textarea":
    case "number":
    case "select":
    case "radio":
    case "checkbox":
    case "checkboxes": {
      return <CustomField question={question} errors={errors} text={text} />;
    }
    default: {
      return question satisfies never;
    }
  }
}
