// @boundary client

import { TURNSTILE_SITE_KEY } from "astro:env/client";
/* oxlint-disable eslint/max-lines-per-function -- registration form owns hydration, validation, submission, and success state. */
import type { JSX } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { css, cx } from "styled-system/css";
import { vstack } from "styled-system/patterns";
import type { PublicForm } from "~/features/events/domain/forms/public-form";
import { visibleQuestions } from "~/features/events/domain/forms/visibility";
import { REGISTRATION_TURNSTILE_ACTION } from "~/features/events/domain/registration";
import type { ApiIssue } from "~/platform/contracts/response";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { layout, text } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";
import { formatMoney } from "~/platform/utils/format";

import { Section } from "./fields/Section";
import {
  buildPayload,
  focusRegistrationField,
  initialAnswers,
  readAnswers,
  type RegistrationPayload,
} from "./registration-form-state";
import { useTurnstileWidget } from "./registration-hooks";
import { postRegistration, postStaffRegistration } from "./registration-submit";
import {
  markRegistrationCompleteUrl,
  type RegistrationSuccess,
  writeRegistrationSuccess,
} from "./registration-success-storage";
import { RegistrationSuccess as RegistrationSuccessPanel } from "./RegistrationSuccess";

const styles = {
  form: vstack({ alignItems: "stretch", gap: "6" }),
  turnstile: css({ display: "flex", justifyContent: "center", _empty: { display: "none" } }),
  success: css({ outlineStyle: "none" }),
  submit: css({ display: "block", "&::part(button)": { w: "full" } }),
  price: css({ textStyle: "heading" }),
};

interface FormNotice {
  message: string;
  issues?: ApiIssue[] | undefined;
}

export function RegistrationForm({
  form,
  preview,
  staff,
  initialSuccess,
  onSuccess,
}: {
  form: PublicForm;
  preview: boolean;
  staff: boolean;
  initialSuccess?: RegistrationSuccess | null | undefined;
  onSuccess?: (() => void) | undefined;
}): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const [confirmDialog, confirm] = useConfirm();
  const formRef = useRef<HTMLFormElement | null>(null);
  const successRef = useRef<HTMLDivElement | null>(null);
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const [answers, setAnswers] = useState(() => initialAnswers(form));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<FormNotice | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<RegistrationSuccess | null>(initialSuccess ?? null);
  const showTurnstile = !preview && !staff && TURNSTILE_SITE_KEY.length > 0;
  const quantity = (key: string) =>
    answers.tickets.find((ticket) => ticket.key === key)?.quantity ?? 0;
  const count = form.tickets.reduce((sum, { key }) => sum + quantity(key), 0);
  const total = form.tickets.reduce(
    (sum, { key, priceMinor }) => sum + quantity(key) * priceMinor,
    0,
  );
  const currency = form.tickets[0]?.currency ?? "CAD";
  const visible = useMemo(() => visibleQuestions(form.form, answers), [form, answers]);

  useEffect((): (() => void) | undefined => {
    const formElement = formRef.current;

    if (formElement === null) {
      return undefined;
    }

    let frame: number | null = null;

    const sync = (): void => {
      if (frame !== null) {
        return;
      }

      frame = requestAnimationFrame(() => {
        frame = null;
        setAnswers(readAnswers(form, new FormData(formElement)));
        setErrors((current) => (Object.keys(current).length === 0 ? current : {}));
      });
    };

    formElement.addEventListener("input", sync);
    formElement.addEventListener("change", sync);
    formElement.addEventListener("valuechange", sync);
    formElement.addEventListener("checkedchange", sync);

    return (): void => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
      }

      formElement.removeEventListener("input", sync);
      formElement.removeEventListener("change", sync);
      formElement.removeEventListener("valuechange", sync);
      formElement.removeEventListener("checkedchange", sync);
    };
  }, [form]);

  useTurnstileWidget(turnstileRef);

  useEffect(() => {
    if (success !== null) {
      successRef.current?.focus();
    }
  }, [success]);

  const submit = async (
    formElement: HTMLFormElement,
    payload: RegistrationPayload,
  ): Promise<void> => {
    setSubmitting(true);
    const result = staff
      ? await postStaffRegistration(form.event.id, payload, t)
      : await postRegistration(form.event.slug, payload, t);

    if (result.status === "success") {
      writeRegistrationSuccess(staff, form.event.id, result.success);
      markRegistrationCompleteUrl();
      setSuccess(result.success);
      onSuccess?.();
    } else {
      if (result.status === "issues") {
        setErrors(result.errors);
        requestAnimationFrame(() => {
          focusRegistrationField(formElement, result.first.ref);
        });
      }

      setNotice({
        message: result.message,
        ...(result.status === "issues" ? { issues: result.issues } : {}),
      });
      const reset = async (): Promise<void> => {
        const { resetTurnstile } = await import("~/platform/client/turnstile");
        resetTurnstile(formElement);
      };

      void reset();
    }

    setSubmitting(false);
  };

  const onSubmit = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    const formElement = formRef.current;

    if (formElement === null || submitting) {
      return;
    }

    const payload = buildPayload(form, new FormData(formElement));
    setErrors({});
    setNotice(null);

    if (staff) {
      if (
        !(await confirm({
          title: t("shared.register"),
          message: t("engineRegistration.errors.staffConfirm"),
        }))
      ) {
        return;
      }
    } else {
      if (!formElement.reportValidity()) {
        return;
      }

      if (turnstileRef.current !== null && payload.turnstileToken === "") {
        setNotice({ message: t("engineRegistration.errors.turnstile") });
        return;
      }
    }

    if (!staff && !payload.tickets.some((ticket) => ticket.quantity > 0)) {
      setNotice({ message: t("engineRegistration.errors.atLeastOneTicket") });
      return;
    }

    await submit(formElement, payload);
  };

  const submitLabel = () => {
    const [before = "", after = ""] = t.list("engineRegistration.form.registerManyParts");

    if (count === 0) {
      return t("shared.register");
    }

    return count === 1 ? t("engineRegistration.form.registerOne") : `${before}${count}${after}`;
  };

  const onReset = (): void => {
    setErrors({});
    setNotice(null);
    requestAnimationFrame(() => {
      const formElement = formRef.current;

      if (formElement !== null) {
        setAnswers(readAnswers(form, new FormData(formElement)));
      }
    });
  };

  if (success !== null) {
    return (
      <div
        id="engine-registration-success"
        class={cx(layout.stack, styles.success)}
        role="status"
        tabIndex={-1}
        ref={successRef}
      >
        <RegistrationSuccessPanel success={success} staff={staff} />
      </div>
    );
  }

  return (
    <>
      {preview ? <Notice>{t("shared.previewOnlySubmissionIsDisabled")}</Notice> : null}

      {staff ? <Notice tone="warning">{t("engineRegistration.errors.staffWarning")}</Notice> : null}

      <form
        id="engine-registration-form"
        ref={formRef}
        class={styles.form}
        method="post"
        aria-labelledby="engine-registration-heading"
        data-form-version={form.formVersion}
        novalidate
        onSubmit={(event) => {
          void onSubmit(event);
        }}
        onReset={onReset}
      >
        {notice === null ? null : (
          <Notice tone="error" focusOn={notice}>
            <strong>{t("engineRegistration.errors.errorTitle")}</strong>
            <p>{notice.message}</p>
            {notice.issues?.slice(1).map((issue) => (
              <p key={`${issue.code}:${issue.ref ?? issue.path ?? issue.message ?? "issue"}`}>
                {issue.message ?? issue.code}
              </p>
            ))}
          </Notice>
        )}
        <noscript>
          <p class={text.body}>{t("engineRegistration.form.noscript")}</p>
        </noscript>

        {form.form.sections.map((section) => (
          <Section
            key={JSON.stringify(section)}
            section={section}
            publicForm={form}
            visible={visible}
            errors={errors}
          />
        ))}

        {showTurnstile ? (
          <div
            ref={turnstileRef}
            class={styles.turnstile}
            data-turnstile
            data-sitekey={TURNSTILE_SITE_KEY}
            data-action={REGISTRATION_TURNSTILE_ACTION}
          />
        ) : null}

        <div class={layout.stack}>
          <div class={layout.between}>
            <span class={text.body}>{t("engineRegistration.form.total")}</span>
            <output class={styles.price}>{formatMoney(total, locale, currency)}</output>
          </div>
          {preview ? null : (
            <qui-button
              id="engine-registration-submit"
              class={styles.submit}
              type="submit"
              variant="filled"
              size="lg"
              disabled={submitting}
            >
              {submitting ? t("engineRegistration.form.submitting") : submitLabel()}
            </qui-button>
          )}
          {total > 0 && !staff ? (
            <p class={text.muted}>{t("engineRegistration.info.payLater")}</p>
          ) : null}
        </div>
      </form>
      {confirmDialog}
    </>
  );
}
