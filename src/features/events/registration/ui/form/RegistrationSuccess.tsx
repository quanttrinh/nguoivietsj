// @boundary client
import type { JSX } from "preact";

import { useT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { text } from "~/platform/ui/recipes";

import type { RegistrationSuccess as RegistrationSuccessState } from "./registration-success-storage";

export function RegistrationSuccess({
  success,
  staff: staffProp,
}: {
  success: RegistrationSuccessState;
  staff?: boolean | undefined;
}): JSX.Element {
  const t = useT();
  const staff = staffProp === true;

  function warningTitle(code: string) {
    if (code === "event_registration_email_not_queued") {
      return staff
        ? t("engineRegistration.success.staffEmailFailedTitle")
        : t("engineRegistration.success.emailFailedTitle");
    }

    return t("engineRegistration.errors.warningTitle");
  }

  function warningMessage(warning: { code: string; message?: string | undefined }) {
    if (warning.message !== undefined && warning.message.length > 0) {
      return warning.message;
    }

    if (warning.code === "event_registration_email_not_queued") {
      return staff
        ? t("engineRegistration.success.staffEmailFailed")
        : t("engineRegistration.success.emailFailed");
    }

    return warning.code;
  }

  return (
    <>
      {success.warnings.map((warning) => (
        <Notice
          key={`${warning.code}:${warning.ref ?? warning.path ?? warning.message ?? "warning"}`}
          tone="warning"
        >
          <strong>{warningTitle(warning.code)}</strong>
          <p>{warningMessage(warning)}</p>
        </Notice>
      ))}
      <p class={text.body}>
        {t("engineRegistration.success.reference")}: <code class={text.code}>{success.id}</code>
      </p>
      {success.statusUrl && (
        <a class={text.link} href={success.statusUrl}>
          {t("engineRegistration.success.statusLink")}
        </a>
      )}
    </>
  );
}
