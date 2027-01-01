import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";

import { eventUrl } from "~/features/events/staff/shared/routes";
import { apiClient } from "~/platform/client/api/client";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import { DataTable } from "~/platform/ui/DataTable";
import { Panel } from "~/platform/ui/Panel";
import { badge, text } from "~/platform/ui/recipes";
import { formatMoney } from "~/platform/utils/format";

const getOverview = apiClient.api.admin.events[":eventId"].overview.$get;
type EventDetail = InferResponseType<typeof getOverview, 200>["data"]["event"];

function orUnlimited(value: number | null) {
  return value ?? "∞";
}

export function TicketTypesPanel({ current }: { current: EventDetail }): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  function editHref(key: string): string {
    return eventUrl(locale, current.id, `ticket-types/${encodeURIComponent(key)}/edit`);
  }

  return (
    <Panel
      title={t("engineAdmin.ticketTypes")}
      action={
        <qui-button
          href={eventUrl(locale, current.id, "ticket-types/new")}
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
              align: "end",
              nowrap: true,
              render: ({ priceMinor }) => (
                <span class={text.tabular}>
                  {formatMoney(priceMinor, locale, current.limits.currency)}
                </span>
              ),
            },
            {
              label: t("engineAdmin.minMax"),
              nowrap: true,
              render: ({ minPerRegistration, maxPerRegistration }) => (
                <span class={text.tabular}>
                  {minPerRegistration} / {orUnlimited(maxPerRegistration)}
                </span>
              ),
            },
            {
              label: t("engineAdmin.capacity"),
              align: "end",
              nowrap: true,
              render: ({ capacity }) => <span class={text.tabular}>{orUnlimited(capacity)}</span>,
            },
            {
              label: t("engineAdmin.remaining"),
              align: "end",
              nowrap: true,
              render: ({ capacity, ticketsSold }) => (
                <span class={text.tabular}>
                  {orUnlimited(capacity === null ? null : Math.max(capacity - ticketsSold, 0))}
                </span>
              ),
            },
            {
              label: t("shared.edit"),
              align: "end",
              nowrap: true,
              render: ({ key }) => (
                <qui-button variant="text" size="sm" href={editHref(key)}>
                  {t("shared.edit")}
                </qui-button>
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
