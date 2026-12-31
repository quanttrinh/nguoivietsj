// @boundary client
import { navigate } from "astro:transitions/client";
import type { JSX } from "preact";
import { useRef, useState } from "preact/hooks";

import { vstack } from "styled-system/patterns";
import { STATUS_CODE_LENGTH } from "~/features/events/domain/status";
import { statusViewPath } from "~/features/events/domain/status-paths";
import { EMAIL_PATTERN } from "~/features/events/registration/ui/shared/contact-patterns";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { focusControl, readControlValue } from "~/platform/client/form-controls";
import { clientLogger } from "~/platform/client/logger";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Notice, type Message } from "~/platform/ui/Notice";
import { layout } from "~/platform/ui/recipes";

const styles = {
  codeForm: vstack({ alignItems: "stretch", gap: "4", "&[hidden]": { display: "none" } }),
};

export default function StatusRequest(): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const registrationInput = useRef<HTMLQuiInputElement>(null);
  const emailInput = useRef<HTMLQuiInputElement>(null);
  const codeInput = useRef<HTMLQuiInputElement>(null);
  const [notice, setNotice] = useState<Message | null>(null);
  const [registrationId, setRegistrationId] = useState("");
  const [codeVisible, setCodeVisible] = useState(false);

  async function requestCode(event: Event): Promise<void> {
    event.preventDefault();
    const idValue = await readControlValue(registrationInput.current);
    const emailValue = await readControlValue(emailInput.current);
    const id = idValue.trim();
    const email = emailValue.trim();

    if (id.length === 0 || email.length === 0) {
      setNotice({ message: t("engineRegistrationStatus.codeInvalid"), tone: "error" });
      return;
    }

    try {
      await readApiJson(
        await apiClient.api.events.status.request.$post({
          json: { registrationId: id, email },
        }),
      );

      setNotice({ message: t("engineRegistrationStatus.codeSent"), tone: "success" });
      setRegistrationId(id);
      setCodeVisible(true);
      requestAnimationFrame(() => {
        focusControl(codeInput.current);
      });
    } catch (error) {
      clientLogger.error(error);
      setNotice({
        message: apiErrorMessage(error, t("engineRegistrationStatus.codeUnavailable")),
        tone: "error",
      });
    }
  }

  async function verifyCode(event: Event): Promise<void> {
    event.preventDefault();
    const codeValue = await readControlValue(codeInput.current);
    const code = codeValue.trim();

    if (registrationId.length === 0 || code.length === 0) {
      setNotice({ message: t("engineRegistrationStatus.codeInvalid"), tone: "error" });
      return;
    }

    try {
      await readApiJson(
        await apiClient.api.events.status.verify.$post({
          json: { registrationId, code },
        }),
      );

      await navigate(statusViewPath(locale));
    } catch (error) {
      clientLogger.error(error);
      setNotice({ message: t("engineRegistrationStatus.codeUnavailable"), tone: "error" });
    }
  }

  return (
    <div class={layout.stack}>
      {notice === null ? null : (
        <Notice tone={notice.tone} focusOn={notice}>
          {notice.message}
        </Notice>
      )}

      <form
        class={layout.stack}
        novalidate
        onSubmit={(event) => {
          void requestCode(event);
        }}
      >
        <qui-field>
          <qui-field-label>{t("shared.registrationID")}</qui-field-label>
          {/* Prerendered inputs need attribute names, because hydration does not set properties. */}
          <qui-input
            ref={registrationInput}
            id="status-registration-id"
            name="registrationId"
            autocomplete="off"
            required
          />
        </qui-field>
        <qui-field>
          <qui-field-label>{t("engineRegistrationStatus.emailLabel")}</qui-field-label>
          <qui-input
            ref={emailInput}
            id="status-email"
            name="email"
            input-type="text"
            input-mode-hint="email"
            input-pattern={EMAIL_PATTERN}
            autocomplete="email"
            required
          />
        </qui-field>
        <qui-button type="submit" variant="filled">
          {t("engineRegistrationStatus.requestCode")}
        </qui-button>
      </form>

      <form
        class={styles.codeForm}
        novalidate
        hidden={!codeVisible}
        onSubmit={(event) => {
          void verifyCode(event);
        }}
      >
        <qui-field>
          <qui-field-label>{t("engineRegistrationStatus.codeLabel")}</qui-field-label>
          <qui-input
            ref={codeInput}
            id="status-code"
            name="code"
            input-mode-hint="numeric"
            autocomplete="one-time-code"
            max-length={STATUS_CODE_LENGTH}
            input-pattern={`\\d{${STATUS_CODE_LENGTH}}`}
            required
          />
        </qui-field>
        <qui-button type="submit" variant="filled">
          {t("engineRegistrationStatus.verifyCode")}
        </qui-button>
      </form>
    </div>
  );
}
