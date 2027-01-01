import { defineCustomElement as defineInput } from "@quanttrinh/qui/qui-input";
import type { JSX } from "preact";
import { useState } from "preact/hooks";

import { LIMITS } from "~/features/events/domain/limits";
import type { Contact } from "~/features/events/domain/types";
import { EMAIL_PATTERN, phoneMask } from "~/features/events/ui/contact-patterns";
import { apiClient, readApiJson } from "~/platform/client/api/client";
import { readFormValue } from "~/platform/client/form-controls";
import { useAction } from "~/platform/client/use-action";
import { useT } from "~/platform/i18n/preact";
import { Dialog } from "~/platform/ui/Dialog";
import { Notice } from "~/platform/ui/Notice";
import { layout, text } from "~/platform/ui/recipes";
import { MAX_EMAIL_ADDRESS_LENGTH } from "~/platform/utils/email";

// Starting values can only be set on a control that is already defined.
defineInput();

const saveContact = apiClient.api.events.status.contact.$patch;

/** Button and dialog for fixing an email or phone number. */
export function ContactEditor({
  contact: { email, phone },
  onChange,
}: {
  contact: Contact;
  onChange: () => void;
}): JSX.Element {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { notice, pending, run, setNotice } = useAction();

  async function save(form: HTMLFormElement) {
    const json = {
      email: readFormValue(form, "email").trim(),
      ...(phone === null ? {} : { phone: readFormValue(form, "phone").trim() }),
    };

    await run(
      async () => {
        await readApiJson(await saveContact({ json }));
        onChange();
        setOpen(false);
      },
      { failed: t("engineRegistrationStatus.changeFailed") },
    );
  }

  return (
    <>
      <div class={layout.row}>
        <qui-button
          type="button"
          variant="outlined"
          onClick={() => {
            setNotice(null);
            setOpen(true);
          }}
        >
          {t("engineRegistrationStatus.editContact")}
        </qui-button>
      </div>
      <Dialog
        open={open}
        title={t("engineRegistrationStatus.editContact")}
        onClose={() => {
          setOpen(false);
        }}
      >
        <form
          class={layout.stack}
          onSubmit={(event) => {
            event.preventDefault();
            void save(event.currentTarget);
          }}
        >
          <p class={text.body}>{t("engineRegistrationStatus.editContactHelp")}</p>
          <qui-field required>
            <qui-field-label>{t("shared.email")}</qui-field-label>
            <qui-input
              name="email"
              inputModeHint="email"
              inputPattern={EMAIL_PATTERN}
              autocomplete="email"
              maxLength={MAX_EMAIL_ADDRESS_LENGTH}
              defaultValue={email ?? ""}
            />
          </qui-field>
          {phone === null ? null : (
            <qui-field required>
              <qui-field-label>{t("shared.phone")}</qui-field-label>
              <qui-input
                name="phone"
                inputType="tel"
                inputModeHint="tel"
                mask={phoneMask}
                autocomplete="tel"
                maxLength={LIMITS.text.phone}
                defaultValue={phone}
              />
            </qui-field>
          )}
          {notice === null ? null : <Notice tone={notice.tone}>{notice.message}</Notice>}
          <qui-button type="submit" variant="filled" disabled={pending}>
            {pending ? t("shared.saving") : t("engineRegistrationStatus.saveContact")}
          </qui-button>
        </form>
      </Dialog>
    </>
  );
}
