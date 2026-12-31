import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

import { STATUS_CODE_LENGTH } from "~/features/events/domain/status";
import { statusViewPath } from "~/features/events/domain/status-paths";
import { EMAIL_PATTERN } from "~/features/events/ui/contact-patterns";
import { apiClient, apiErrorMessage, readApiJson } from "~/platform/client/api/client";
import { focusControl, readFormValue } from "~/platform/client/form-controls";
import { clientLogger } from "~/platform/client/logger";
import { useLocale, useT, withI18n } from "~/platform/i18n/preact";
import { Notice, type Message } from "~/platform/ui/Notice";
import { layout } from "~/platform/ui/recipes";

function StatusRequest(): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const codeInput = useRef<HTMLQuiOtpInputElement>(null);
  const [notice, setNotice] = useState<Message | null>(null);
  const [registrationId, setRegistrationId] = useState("");

  useEffect(() => {
    if (registrationId !== "") {
      void focusControl(codeInput.current);
    }
  }, [registrationId]);

  async function requestCode(form: HTMLFormElement): Promise<void> {
    const id = readFormValue(form, "registrationId").trim();
    const email = readFormValue(form, "email").trim();

    try {
      await readApiJson(
        await apiClient.api.events.status.request.$post({
          json: { registrationId: id, email },
        }),
      );

      setNotice({ message: t("engineRegistrationStatus.codeSent"), tone: "success" });
      setRegistrationId(id);
    } catch (error) {
      clientLogger.error(error);
      setNotice({
        message: apiErrorMessage(error, t("engineRegistrationStatus.codeUnavailable")),
        tone: "error",
      });
    }
  }

  async function verifyCode(form: HTMLFormElement): Promise<void> {
    const code = readFormValue(form, "code").trim();

    try {
      await readApiJson(
        await apiClient.api.events.status.verify.$post({
          json: { registrationId, code },
        }),
      );

      globalThis.location.assign(statusViewPath(locale));
    } catch (error) {
      clientLogger.error(error);
      setNotice({
        message: apiErrorMessage(error, t("engineRegistrationStatus.codeInvalid")),
        tone: "error",
      });
    }
  }

  return (
    <div class={layout.stack}>
      {notice === null ? null : (
        // After the email is sent, focus goes to the code field instead.
        <Notice tone={notice.tone} focusOn={notice.tone === "error" ? notice : undefined}>
          {notice.message}
        </Notice>
      )}

      <form
        class={layout.stack}
        onSubmit={(event) => {
          event.preventDefault();
          void requestCode(event.currentTarget);
        }}
      >
        <qui-field required>
          <qui-field-label>{t("shared.registrationID")}</qui-field-label>
          {/* Prerendered inputs need attribute names, because hydration does not set properties. */}
          <qui-input id="status-registration-id" name="registrationId" autocomplete="off" />
        </qui-field>
        <qui-field required>
          <qui-field-label>{t("engineRegistrationStatus.emailLabel")}</qui-field-label>
          <qui-input
            id="status-email"
            name="email"
            input-type="text"
            input-mode-hint="email"
            input-pattern={EMAIL_PATTERN}
            autocomplete="email"
          />
        </qui-field>
        <qui-button type="submit" variant="filled">
          {t("engineRegistrationStatus.requestCode")}
        </qui-button>
      </form>

      {registrationId === "" ? null : (
        <form
          class={layout.stack}
          onSubmit={(event) => {
            event.preventDefault();
            void verifyCode(event.currentTarget);
          }}
        >
          <qui-field required>
            <qui-field-label>{t("engineRegistrationStatus.codeLabel")}</qui-field-label>
            <qui-otp-input
              ref={codeInput}
              id="status-code"
              name="code"
              code-length={STATUS_CODE_LENGTH}
            />
          </qui-field>
          <qui-button type="submit" variant="filled">
            {t("engineRegistrationStatus.verifyCode")}
          </qui-button>
        </form>
      )}
    </div>
  );
}

export default withI18n(StatusRequest);
