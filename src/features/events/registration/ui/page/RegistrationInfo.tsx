// @boundary client
import type { ComponentChildren, JSX } from "preact";

import type { ResolvedRegistrationForm } from "~/features/events/domain/form-schema/resolve/resolve";
import { safeExternalUrl } from "~/features/events/domain/url";
import { useLocale, useT } from "~/platform/i18n/preact";
import { dateTimeFormatter, formatMoney } from "~/platform/utils/format";

import { styles } from "../shared/registration-styles";

export function InfoRow({
  term,
  children,
}: {
  term: string;
  children: ComponentChildren;
}): JSX.Element {
  return (
    <div class={styles.infoRow}>
      <dt class={styles.infoTerm}>{term}</dt>
      <dd class={styles.infoValue}>{children}</dd>
    </div>
  );
}
export function InfoBlock({ form }: { form: ResolvedRegistrationForm }): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const [remainingBefore = "", remainingAfter = ""] = t.list(
    "engineRegistration.event.remainingParts",
  );
  const formatter = dateTimeFormatter(locale, form.event.timezone);
  const startsAt =
    form.event.startsAt === null ? null : formatter.format(new Date(form.event.startsAt));
  const endsAt = form.event.endsAt === null ? null : formatter.format(new Date(form.event.endsAt));
  let when: string | null = null;

  if (startsAt !== null) {
    when = endsAt === null || endsAt === startsAt ? startsAt : `${startsAt} – ${endsAt}`;
  }

  const payment = form.event.payments;
  const missingPaymentMethod = !(payment.etransfer.enabled || payment.cash.enabled);

  return (
    <qui-accordion multiple class={styles.accordion}>
      <qui-accordion-item value="details">
        <qui-accordion-trigger>{t("engineRegistration.info.details")}</qui-accordion-trigger>
        <qui-accordion-content>
          <dl class={styles.infoRows}>
            {when && <InfoRow term={t("engineRegistration.event.when")}>{when}</InfoRow>}
            <InfoRow term={t("shared.location")}>
              {form.event.location.name.length > 0 || form.event.location.address.length > 0 ? (
                <>
                  {form.event.location.name.length > 0 ? (
                    <div>{form.event.location.name}</div>
                  ) : null}
                  {form.event.location.address.length > 0 ? (
                    <div>{form.event.location.address}</div>
                  ) : null}
                </>
              ) : (
                <span class={styles.infoMuted}>{t("engineRegistration.info.venueTba")}</span>
              )}
            </InfoRow>
          </dl>
        </qui-accordion-content>
      </qui-accordion-item>

      {form.tickets.length > 0 ? (
        <qui-accordion-item value="pricing">
          <qui-accordion-trigger>{t("engineRegistration.info.pricing")}</qui-accordion-trigger>
          <qui-accordion-content>
            <div class={styles.ticketList}>
              {form.tickets.map((ticket) => (
                <div key={ticket.key} class={styles.ticketRow}>
                  <div>
                    <p class={styles.ticketName}>{ticket.label}</p>
                    {ticket.remaining === null ? null : (
                      <p class={styles.ticketMeta}>
                        {ticket.remaining === 0
                          ? t("engineRegistration.event.soldOut")
                          : `${remainingBefore}${ticket.remaining}${remainingAfter}`}
                      </p>
                    )}
                  </div>
                  <p class={styles.ticketPrice}>
                    {ticket.priceMinor === 0
                      ? t("engineRegistration.event.free")
                      : formatMoney(ticket.priceMinor, locale, ticket.currency)}
                  </p>
                </div>
              ))}
            </div>
          </qui-accordion-content>
        </qui-accordion-item>
      ) : null}

      <qui-accordion-item value="payment">
        <qui-accordion-trigger>{t("shared.payment")}</qui-accordion-trigger>
        <qui-accordion-content>
          <div class={styles.chips}>
            {form.event.payments.etransfer.enabled ? (
              <span class={styles.chip}>{t("shared.eTransfer")}</span>
            ) : null}
            {form.event.payments.cash.enabled ? (
              <span class={styles.chip}>{t("shared.cash")}</span>
            ) : null}
            {missingPaymentMethod ? (
              <span class={styles.infoMuted}>
                {t("engineRegistration.info.paymentNotConfigured")}
              </span>
            ) : null}
          </div>
        </qui-accordion-content>
      </qui-accordion-item>

      {form.event.notes.length > 0 ? (
        <qui-accordion-item value="notes">
          <qui-accordion-trigger>{t("engineRegistration.info.notes")}</qui-accordion-trigger>
          <qui-accordion-content>
            <div class={styles.info}>
              {form.event.notes.map((note) => {
                if (note.type === "paragraph") {
                  return (
                    <p key={`paragraph-${note.text}`} class={styles.infoValue}>
                      {note.text}
                    </p>
                  );
                }

                if (note.type === "bullets") {
                  return (
                    <ul key={`bullets-${note.items.join("|")}`} class={styles.noteList}>
                      {note.items.map((item) => (
                        <li key={item} class={styles.noteItem}>
                          {item}
                        </li>
                      ))}
                    </ul>
                  );
                }

                const href = safeExternalUrl(note.href);

                return href === null ? (
                  <span key={`link-${note.href}`} class={styles.infoValue}>
                    {note.label}
                  </span>
                ) : (
                  <a
                    key={`link-${note.href}`}
                    class={styles.statusLink}
                    href={href}
                    rel="noopener noreferrer"
                  >
                    {note.label}
                  </a>
                );
              })}
            </div>
          </qui-accordion-content>
        </qui-accordion-item>
      ) : null}
    </qui-accordion>
  );
}
