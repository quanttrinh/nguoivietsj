// @boundary client
import type { JSX } from "preact";
import { useState } from "preact/hooks";

import type { ResolvedRegistrationForm } from "~/features/events/domain/form-schema/resolve/resolve";
import { useT } from "~/platform/i18n/preact";

import { readRegistrationSuccess } from "../form/registration-success-storage";
import { RegistrationForm } from "../form/RegistrationForm";
import { styles } from "../shared/registration-styles";
import { InfoBlock } from "./RegistrationInfo";

export function Page({
  form,
  preview,
  staff: staffProp,
}: {
  form: ResolvedRegistrationForm;
  preview?: boolean | undefined;
  staff?: boolean | undefined;
}): JSX.Element {
  const t = useT();
  const staff = staffProp === true;
  const storedSuccess =
    !("location" in globalThis) ||
    new URLSearchParams(globalThis.location.search).get("registered") !== "1"
      ? null
      : readRegistrationSuccess(staff, form.event.id);
  const [completed, setCompleted] = useState(storedSuccess !== null);
  let heading = staff ? t("engineRegistration.form.staffTitle") : t("shared.yourRegistration");
  let description = staff
    ? t("engineRegistration.form.staffDescription")
    : t("engineRegistration.form.description");

  if (completed) {
    heading = staff
      ? t("engineRegistration.success.staffTitle")
      : t("engineRegistration.success.title");
    description = staff
      ? t("engineRegistration.success.staffBody")
      : t("engineRegistration.success.body");
  }

  return (
    <section class={styles.section}>
      <div class={styles.heroSection}>
        <div class={styles.hero}>
          <h1 class={styles.title}>{form.event.title}</h1>
          {form.event.summary.length > 0 ? <p class={styles.lead}>{form.event.summary}</p> : null}
        </div>
        <InfoBlock form={form} />
      </div>

      <div class={styles.panel}>
        <h2 id="engine-registration-heading" class={styles.cardTitle}>
          {heading}
        </h2>
        <p class={styles.cardDescription}>{description}</p>

        {form.event.registrationOpen || staff || completed ? (
          <RegistrationForm
            form={form}
            preview={preview ?? false}
            staff={staff}
            initialSuccess={storedSuccess}
            onSuccess={() => {
              setCompleted(true);
            }}
          />
        ) : (
          <div class={styles.errorBox} role="alert">
            <strong>{t("engineRegistration.event.registrationClosed")}</strong>
            <br />
            {t("engineRegistration.event.registrationClosedBody")}
          </div>
        )}
      </div>
    </section>
  );
}
