// @boundary client
import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";

import { adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { apiClient } from "~/platform/client/api/client";
import { useLocale, useT } from "~/platform/i18n/preact";
import { formatMoney } from "~/platform/utils/format";

import { styles } from "./admin-detail-styles";

const getOverview = apiClient.api.admin.events[":eventId"].overview.$get;
type EventDetail = InferResponseType<typeof getOverview, 200>["data"]["event"];

export function TicketTypesPanel({ current }: { current: EventDetail }): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const editHref = (key: string): string =>
    adminEventUrl(locale, {
      view: "ticket-type/edit",
      eventId: current.id,
      params: new URLSearchParams({ key }),
    });

  return (
    <div class={styles.panel}>
      <div class={styles.panelHeading}>
        <h2 class={styles.cardTitle}>{t("engineAdmin.ticketTypes")}</h2>
        <qui-button
          href={adminEventUrl(locale, {
            view: "ticket-type/new",
            eventId: current.id,
          })}
          variant="outlined"
          size="sm"
        >
          {t("engineAdmin.addTicketType")}
        </qui-button>
      </div>
      {current.ticketTypes.length === 0 ? (
        <p class={styles.empty}>{t("engineAdmin.noTicketTypes")}</p>
      ) : (
        <>
          <table class={styles.table}>
            <thead>
              <tr>
                <th class={styles.th}>Key</th>
                <th class={styles.th}>{t("engineAdmin.status")}</th>
                <th class={styles.th}>{t("shared.price")}</th>
                <th class={styles.th}>{t("engineAdmin.minMax")}</th>
                <th class={styles.th}>{t("engineAdmin.capacity")}</th>
                <th class={styles.th}>{t("engineAdmin.remaining")}</th>
                <th class={styles.th}>{t("shared.edit")}</th>
              </tr>
            </thead>
            <tbody>
              {current.ticketTypes.map((ticket) => (
                <tr key={ticket.key}>
                  <td class={styles.td}>{ticket.key}</td>
                  <td class={styles.td}>
                    <span class={styles.badge}>
                      {ticket.active ? t("shared.active") : t("shared.archived")}
                    </span>
                  </td>
                  <td class={styles.td}>
                    {formatMoney(ticket.priceMinor, locale, current.limits.currency)}
                  </td>
                  <td class={styles.td}>
                    {ticket.minPerRegistration} / {ticket.maxPerRegistration ?? "∞"}
                  </td>
                  <td class={styles.td}>{ticket.capacity ?? "∞"}</td>
                  <td class={styles.td}>
                    {ticket.capacity === null
                      ? "∞"
                      : Math.max(ticket.capacity - ticket.ticketsSold, 0)}
                  </td>
                  <td class={styles.td}>
                    <a class={styles.link} href={editHref(ticket.key)}>
                      {t("shared.edit")}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div class={styles.ticketCards}>
            {current.ticketTypes.map((ticket) => (
              <div class={styles.ticketCard} key={ticket.key}>
                <div class={styles.ticketCardHeader}>
                  <strong class={styles.ticketCardName}>{ticket.key}</strong>
                  <a class={styles.link} href={editHref(ticket.key)}>
                    {t("shared.edit")}
                  </a>
                </div>
                <div class={styles.ticketCardGrid}>
                  <div>
                    <span class={styles.ticketCardLabel}>{t("engineAdmin.status")}</span>
                    <span class={`${styles.ticketCardValue} ${styles.badge}`}>
                      {ticket.active ? t("shared.active") : t("shared.archived")}
                    </span>
                  </div>
                  <div>
                    <span class={styles.ticketCardLabel}>{t("shared.price")}</span>
                    <span class={styles.ticketCardValue}>
                      {formatMoney(ticket.priceMinor, locale, current.limits.currency)}
                    </span>
                  </div>
                  <div>
                    <span class={styles.ticketCardLabel}>{t("engineAdmin.minMax")}</span>
                    <span class={styles.ticketCardValue}>
                      {ticket.minPerRegistration} / {ticket.maxPerRegistration ?? "∞"}
                    </span>
                  </div>
                  <div>
                    <span class={styles.ticketCardLabel}>{t("engineAdmin.capacity")}</span>
                    <span class={styles.ticketCardValue}>{ticket.capacity ?? "∞"}</span>
                  </div>
                  <div>
                    <span class={styles.ticketCardLabel}>{t("engineAdmin.remaining")}</span>
                    <span class={styles.ticketCardValue}>
                      {ticket.capacity === null
                        ? "∞"
                        : Math.max(ticket.capacity - ticket.ticketsSold, 0)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
