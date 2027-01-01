import type { JSX } from "preact";
import { css } from "styled-system/css";

import { useT } from "~/platform/i18n/preact";
import { CopyButton } from "~/platform/ui/CopyButton";
import { Notice } from "~/platform/ui/Notice";
import { layout, text } from "~/platform/ui/recipes";

import type { RegistrationSuccess as Success } from "./registration-success-storage";

const styles = {
  reference: css({
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "3",
    rounded: "lg",
    borderWidth: "thin",
    borderStyle: "solid",
    borderColor: "outlineVariant",
    bgColor: "surfaceContainerLow",
    px: "4",
    py: "3",
  }),
  action: css({ display: "block", "&::part(button)": { w: "full" } }),
};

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
      <div class={styles.reference}>
        <div class={layout.tight}>
          <span class={text.caption}>{t("engineRegistration.success.reference")}</span>
          <code class={text.code}>{id}</code>
        </div>
        <CopyButton value={id} />
      </div>
      <qui-button class={styles.action} variant="filled" href={statusUrl}>
        {t("engineRegistration.success.statusLink")}
      </qui-button>
    </>
  );
}
