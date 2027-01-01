import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { css, cx } from "styled-system/css";
import { grid } from "styled-system/patterns";

import type { PublicForm } from "~/features/events/domain/forms/public-form";
import { useLocale, useT } from "~/platform/i18n/preact";
import { Notice } from "~/platform/ui/Notice";
import { Panel } from "~/platform/ui/Panel";
import { layout } from "~/platform/ui/recipes";
import { eventTimeFormatter } from "~/platform/utils/format";

import { readRegistrationSuccess } from "../form/registration-success-storage";
import { RegistrationForm } from "../form/RegistrationForm";
import { RegistrationInfo } from "./RegistrationInfo";

const styles = {
  page: grid({
    gridTemplateColumns: { base: "minmax(0, 1fr)", lg: "minmax(0, 2fr) minmax(0, 3fr)" },
    columnGap: "16",
    rowGap: { base: "8", md: "10" },
    alignItems: "start",
  }),
  /** The border image carries the color to both edges of the window. */
  header: css({
    display: "grid",
    gap: "4",
    gridColumn: "1 / -1",
    py: { base: "8", md: "14" },
    borderImage: "conic-gradient({colors.primary} 0 0) fill 0 / 0 / 0 100vmax",
    color: "onPrimary",
  }),
  title: css({ textStyle: "display", maxW: "4xl", textWrap: "balance" }),
  when: css({ textStyle: "subtitle" }),
  summary: css({ textStyle: "lead", maxW: "2xl" }),
  info: css({
    lg: {
      pos: "sticky",
      insetBlockStart: "6",
      maxBlockSize: "calc(100dvh - 3rem)",
      overflowY: "auto",
    },
  }),
  form: css({ scrollMarginBlockStart: "4" }),
};

function EventHeader({ event }: { event: PublicForm["event"] }) {
  const locale = useLocale();
  const { endsAt, startsAt, summary, timezone, title } = event;

  return (
    <header class={styles.header}>
      <h1 class={styles.title}>{title}</h1>
      {startsAt === null ? null : (
        <p class={styles.when}>
          {eventTimeFormatter(locale, timezone).formatRange(
            new Date(startsAt),
            new Date(endsAt ?? startsAt),
          )}
        </p>
      )}
      {summary.length > 0 ? <p class={styles.summary}>{summary}</p> : null}
    </header>
  );
}

export function Page({
  form,
  preview = false,
  staff = false,
}: {
  form: PublicForm;
  preview?: boolean | undefined;
  staff?: boolean | undefined;
}): JSX.Element {
  const t = useT();
  const storedSuccess =
    !("location" in globalThis) ||
    new URLSearchParams(globalThis.location.search).get("registered") !== "1"
      ? null
      : readRegistrationSuccess(staff, form.event.id);
  const [completed, setCompleted] = useState(storedSuccess !== null);
  const isOpen = form.event.registrationOpen || staff;
  const heading = {
    title: staff ? t("engineRegistration.form.staffTitle") : t("shared.register"),
    description: staff
      ? t("engineRegistration.form.staffDescription")
      : t("engineRegistration.form.description"),
  };

  if (completed) {
    heading.title = staff
      ? t("engineRegistration.success.staffTitle")
      : t("engineRegistration.success.title");
    heading.description = staff
      ? t("engineRegistration.success.staffBody")
      : t("engineRegistration.success.body");
  }

  return (
    <div class={styles.page}>
      <EventHeader event={form.event} />
      <div class={styles.info}>
        <RegistrationInfo form={form} />
      </div>
      <div id="registration" class={cx(layout.stack, styles.form)}>
        <Panel title={heading.title} description={heading.description}>
          {isOpen || completed ? (
            <RegistrationForm
              form={form}
              preview={preview}
              staff={staff}
              initialSuccess={storedSuccess}
              onSuccess={() => {
                setCompleted(true);
              }}
            />
          ) : (
            <Notice>
              <strong>{t("engineRegistration.event.registrationClosed")}</strong>
              <p>{t("engineRegistration.event.registrationClosedBody")}</p>
            </Notice>
          )}
        </Panel>
      </div>
    </div>
  );
}
