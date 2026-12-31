import type { JSX } from "preact";

import { useT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { text } from "~/platform/ui/recipes";

import type { RegistrationSuccess as Success } from "./registration-success-storage";

export function RegistrationSuccess({
  success: { emailQueued, id, statusUrl },
  staff,
}: {
  success: Success;
  staff: boolean;
}): JSX.Element {
  const t = useT();
  const problem = staff
    ? {
        title: t("engineRegistration.success.staffEmailFailedTitle"),
        message: t("engineRegistration.success.staffEmailFailed"),
      }
    : {
        title: t("engineRegistration.success.emailFailedTitle"),
        message: t("engineRegistration.success.emailFailed"),
      };

  return (
    <>
      {emailQueued ? null : (
        <Notice tone="warning">
          <strong>{problem.title}</strong>
          <p>{problem.message}</p>
        </Notice>
      )}
      <p class={text.body}>
        {t("engineRegistration.success.reference")}: <code class={text.code}>{id}</code>
      </p>
      <a class={text.link} href={statusUrl}>
        {t("engineRegistration.success.statusLink")}
      </a>
    </>
  );
}
