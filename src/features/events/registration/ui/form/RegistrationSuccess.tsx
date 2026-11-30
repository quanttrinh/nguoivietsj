// @boundary client
import type { JSX } from "preact";

import { useT } from "~/platform/i18n/preact";

import { styles } from "../shared/registration-styles";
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
        <div
          key={`${warning.code}:${warning.ref ?? warning.path ?? warning.message ?? "warning"}`}
          class={styles.errorPanel}
          role="alert"
        >
          <strong class={styles.errorTitle}>{warningTitle(warning.code)}</strong>
          <span>{warningMessage(warning)}</span>
        </div>
      ))}
      <span class={styles.reference}>
        {t("engineRegistration.success.reference")}: <code>{success.id}</code>
      </span>
      {success.statusUrl && (
        <a class={styles.statusLink} href={success.statusUrl}>
          {t("engineRegistration.success.statusLink")}
        </a>
      )}
    </>
  );
}
