// @boundary client
import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";

import { adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { apiClient } from "~/platform/client/api/client";
import { useLocale, useT } from "~/platform/i18n/preact";
import { DataTable } from "~/platform/ui/DataTable";
import { Panel } from "~/platform/ui/Panel";
import { badge, text } from "~/platform/ui/recipes";
import { formatMoney } from "~/platform/utils/format";

const getOverview = apiClient.api.admin.events[":eventId"].overview.$get;
type EventDetail = InferResponseType<typeof getOverview, 200>["data"]["event"];

const orUnlimited = (value: number | null) => value ?? "∞";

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
    <Panel
      title={t("engineAdmin.ticketTypes")}
      action={
        <qui-button
          href={adminEventUrl(locale, { view: "ticket-type/new", eventId: current.id })}
          variant="outlined"
          size="sm"
        >
          {t("engineAdmin.addTicketType")}
        </qui-button>
      }
    >
      {current.ticketTypes.length === 0 ? (
        <p class={text.muted}>{t("engineAdmin.noTicketTypes")}</p>
      ) : (
        <DataTable
          columns={[
            { label: t("engineAdmin.ticketKey"), render: ({ key }) => key },
            {
              label: t("engineAdmin.status"),
              render: ({ active }) => (
                <span class={badge({ tone: active ? "success" : "neutral" })}>
                  {active ? t("shared.active") : t("shared.archived")}
                </span>
              ),
            },
            {
              label: t("shared.price"),
              render: ({ priceMinor }) => formatMoney(priceMinor, locale, current.limits.currency),
            },
            {
              label: t("engineAdmin.minMax"),
              render: ({ minPerRegistration, maxPerRegistration }) =>
                `${minPerRegistration} / ${orUnlimited(maxPerRegistration)}`,
            },
            { label: t("engineAdmin.capacity"), render: ({ capacity }) => orUnlimited(capacity) },
            {
              label: t("engineAdmin.remaining"),
              render: ({ capacity, ticketsSold }) =>
                orUnlimited(capacity === null ? null : Math.max(capacity - ticketsSold, 0)),
            },
            {
              label: t("shared.edit"),
              render: ({ key }) => (
                <a class={text.link} href={editHref(key)}>
                  {t("shared.edit")}
                </a>
              ),
            },
          ]}
          rows={current.ticketTypes}
          rowKey={({ key }) => key}
        />
      )}
    </Panel>
  );
}
