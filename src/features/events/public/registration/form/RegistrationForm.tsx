import { TURNSTILE_SITE_KEY } from "astro:env/client";
import type { JSX } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { css, cx } from "styled-system/css";
import { vstack } from "styled-system/patterns";

import type { PublicForm } from "~/features/events/domain/forms/public-form";
import { visibleQuestions } from "~/features/events/domain/forms/visibility";
import { REGISTRATION_TURNSTILE_ACTION } from "~/features/events/domain/registration";
import { useTurnstile } from "~/platform/client/turnstile";
import type { ApiIssue } from "~/platform/contracts/response";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { layout, text } from "~/platform/ui/recipes";
import { useConfirm } from "~/platform/ui/use-confirm";
import { formatMoney, moneyFormatter } from "~/platform/utils/format";

import { Section } from "./fields/Section";
import {
  buildPayload,
  focusRegistrationField,
  initialAnswers,
  readAnswers,
  type RegistrationPayload,
} from "./registration-form-state";
import { postRegistration, postStaffRegistration } from "./registration-submit";
import { type RegistrationSuccess, saveRegistrationSuccess } from "./registration-success-storage";
import { RegistrationSuccess as RegistrationSuccessPanel } from "./RegistrationSuccess";

const styles = {
  form: vstack({ alignItems: "stretch", gap: "6" }),
  turnstile: css({ display: "flex", justifyContent: "center", _empty: { display: "none" } }),
  success: css({ outlineStyle: "none" }),
  submit: css({ display: "block", "&::part(button)": { w: "full" } }),
  price: css({ textStyle: "heading" }),
  stickyBar: css({
    display: { base: "flex", lg: "none" },
    alignItems: "center",
    justifyContent: "space-between",
    gap: "4",
    pos: "fixed",
    insetBlockEnd: "0",
    insetX: "0",
    zIndex: "10",
    px: "5",
    py: "3",
    bgColor: "surfaceContainerLowest",
    borderBlockStartWidth: "thin",
    borderBlockStartStyle: "solid",
    borderColor: "outlineVariant",
    shadow: "md",
  }),
};

interface FormNotice {
  message: string;
  issues?: ApiIssue[] | undefined;
}

function MobileRegistrationBar({
  currency,
  form,
  formBelowFold,
  submitLabel,
  submitting,
  total,
}: {
  currency: string;
  form: PublicForm;
  formBelowFold: boolean;
  submitLabel: string;
  submitting: boolean;
  total: number;
}): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const prices = form.tickets.map(({ priceMinor }) => priceMinor / 100);
  const priceRange = prices.some((price) => price > 0)
    ? moneyFormatter(locale, currency).formatRange(Math.min(...prices), Math.max(...prices))
    : t("engineRegistration.event.free");

  return (
    <div class={styles.stickyBar}>
      {formBelowFold ? (
        <>
          <span class={cx(text.strong, text.tabular)}>{priceRange}</span>
          <qui-button href="#registration" variant="filled">
            {t("shared.register")}
          </qui-button>
        </>
      ) : (
        <>
          <div class={layout.tight}>
            <span class={text.caption}>{t("engineRegistration.form.total")}</span>
            <output class={cx(text.strong, text.tabular)}>
              {formatMoney(total, locale, currency)}
            </output>
          </div>
          <qui-button type="submit" variant="filled" disabled={submitting}>
            {submitting ? t("engineRegistration.form.submitting") : submitLabel}
          </qui-button>
        </>
      )}
    </div>
  );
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
  const submitRef = useRef<HTMLDivElement | null>(null);
  const successRef = useRef<HTMLDivElement | null>(null);
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const staffIdempotencyKeyRef = useRef<string>(crypto.randomUUID());
  const [answers, setAnswers] = useState(() => initialAnswers(form));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<FormNotice | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formBelowFold, setFormBelowFold] = useState(false);
  const [submitBelowFold, setSubmitBelowFold] = useState(false);
  const [success, setSuccess] = useState<RegistrationSuccess | null>(initialSuccess ?? null);
  const showTurnstile = !preview && !staff && TURNSTILE_SITE_KEY.length > 0;
  function quantity(key: string) {
    return answers.tickets.find((ticket) => ticket.key === key)?.quantity ?? 0;
  }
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

    const closing = new AbortController();
    let frame = 0;

    // Several events can come from one change, so read the form once per frame.
    function sync(): void {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (formRef.current === null) {
          return;
        }
        setAnswers(readAnswers(form, new FormData(formRef.current)));
        setErrors((current) => (Object.keys(current).length === 0 ? current : {}));
        staffIdempotencyKeyRef.current = crypto.randomUUID();
      });
    }

    for (const change of ["input", "change", "valuechange", "checkedchange"]) {
      formElement.addEventListener(change, sync, { signal: closing.signal });
    }

    return (): void => {
      cancelAnimationFrame(frame);
      closing.abort();
    };
  }, [form]);

  const resetTurnstile = useTurnstile(turnstileRef, REGISTRATION_TURNSTILE_ACTION);

  useEffect(() => {
    const formElement = formRef.current;
    const submitElement = submitRef.current;
    let observer: IntersectionObserver | null = null;

    if (!preview && success === null && formElement !== null && submitElement !== null) {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const below = !entry.isIntersecting && entry.boundingClientRect.top > 0;

            if (entry.target === formElement) {
              setFormBelowFold(below);
            } else if (entry.target === submitElement) {
              setSubmitBelowFold(below);
            }
          }
        },
        { threshold: 0 },
      );

      observer.observe(formElement);
      observer.observe(submitElement);
    }

    return () => {
      observer?.disconnect();
    };
  }, [preview, success]);

  useEffect(() => {
    if (success !== null) {
      successRef.current?.focus();
    }
  }, [success]);

  async function submit(formElement: HTMLFormElement, payload: RegistrationPayload): Promise<void> {
    setSubmitting(true);
    const result = staff
      ? await postStaffRegistration(form.event.id, payload, t, staffIdempotencyKeyRef.current)
      : await postRegistration(form.event.slug, payload, t);

    if (result.status === "success") {
      staffIdempotencyKeyRef.current = crypto.randomUUID();
      saveRegistrationSuccess(staff, form.event.id, result.success);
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
      resetTurnstile();
    }

    setSubmitting(false);
  }

  async function onSubmit(event: SubmitEvent): Promise<void> {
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
  }

  function submitLabel() {
    const [before = "", after = ""] = t.list("engineRegistration.form.registerManyParts");

    if (count === 0) {
      return t("shared.register");
    }

    return count === 1 ? t("engineRegistration.form.registerOne") : `${before}${count}${after}`;
  }

  function onReset(): void {
    setErrors({});
    setNotice(null);
    requestAnimationFrame(() => {
      const formElement = formRef.current;

      if (formElement !== null) {
        setAnswers(readAnswers(form, new FormData(formElement)));
      }
    });
  }

  if (success !== null) {
    return (
      <div
        id="engine-registration-success"
        class={cx(layout.stack, styles.success)}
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

        {form.form.sections.map((section, index) => (
          <Section
            key={
              section.questions
                .map((question) => ("key" in question ? question.key : question.type))
                .join(",") || `section-${index}`
            }
            section={section}
            publicForm={form}
            visible={visible}
            errors={errors}
          />
        ))}

        {showTurnstile ? <div ref={turnstileRef} class={styles.turnstile} /> : null}

        <div ref={submitRef} class={layout.stack}>
          <div class={layout.between}>
            <span class={text.body}>{t("engineRegistration.form.total")}</span>
            <output class={cx(styles.price, text.tabular)}>
              {formatMoney(total, locale, currency)}
            </output>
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

        {!preview && (formBelowFold || submitBelowFold) ? (
          <MobileRegistrationBar
            currency={currency}
            form={form}
            formBelowFold={formBelowFold}
            submitLabel={submitLabel()}
            submitting={submitting}
            total={total}
          />
        ) : null}
      </form>
      {confirmDialog}
    </>
  );
}
