import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useLocation } from "preact-iso";
import { useState } from "preact/hooks";
import { css, cx } from "styled-system/css";

import { useCan } from "~/features/auth/client/session";
import { PAYMENT_FILTERS } from "~/features/events/domain/constants";
import { LIMITS } from "~/features/events/domain/limits";
import { indexByRegistrationId, ticketSummary } from "~/features/events/domain/presentation";
import type { CheckinRecord, PaymentRecord } from "~/features/events/domain/types";
import PaymentForm from "~/features/events/staff/payments/PaymentForm";
import {
  staffQueries,
  type AdminCheckinFilter,
  type AdminPaymentFilter,
  type AdminSupportFilters,
} from "~/features/events/staff/shared/queries";
import { eventUrl } from "~/features/events/staff/shared/routes";
import { useLiveEvent } from "~/features/events/staff/shared/use-live-event";
import { registrationStateTone, usePaymentText } from "~/features/events/ui/use-payment-text";
import type { apiClient } from "~/platform/client/api/client";
import { readFormValue } from "~/platform/client/form-controls";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import "~/platform/ui/define-form-controls";
import { ActionMenu } from "~/platform/ui/ActionMenu";
import { DataTable } from "~/platform/ui/DataTable";
import { Dialog } from "~/platform/ui/Dialog";
import { Notice, type Message } from "~/platform/ui/Notice";
import { badge, layout, panel, text } from "~/platform/ui/recipes";
import { dateTimeFormatter, moneyFormatter } from "~/platform/utils/format";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";

const styles = {
  attendeeLink: css({
    textStyle: "bodyStrong",
    color: "onSurface",
    textDecoration: "none",
    _hover: { color: "primary", textDecoration: "underline" },
  }),
  stackCell: css({ display: "grid", gap: "0.5" }),
};

type GetSupport = (typeof apiClient.api.admin.events)[":eventId"]["support"]["$get"];
type SupportResponse = InferResponseType<GetSupport, 200>;
type SupportData = SupportResponse["data"];
type SupportKeyset = NonNullable<SupportResponse["meta"]["keyset"]>;

function paymentFilter(value: string | undefined): AdminPaymentFilter {
  return PAYMENT_FILTERS.find((filter) => filter === value) ?? "";
}

function checkinFilter(value: string | undefined): AdminCheckinFilter {
  return value === "checked_in" || value === "not_checked_in" ? value : "";
}

/** The filters in the page's address. */
function parseFilters(query: Record<string, string>): AdminSupportFilters {
  return {
    query: (query.q ?? "").trim().slice(0, LIMITS.search.query),
    payment: paymentFilter(query.payment),
    checkin: checkinFilter(query.checkin),
    before: query.before ?? "",
    after: query.after ?? "",
  };
}

function filterParams({ query: q, ...others }: AdminSupportFilters): URLSearchParams {
  return new URLSearchParams(Object.entries({ q, ...others }).filter(([, value]) => value !== ""));
}

function SupportPager({ data, keyset }: { data: SupportData; keyset: SupportKeyset }) {
  const t = useStaffT();
  const locale = useLocale();
  const { checkin, payment, query } = data.filters;
  const page = (cursors: Pick<AdminSupportFilters, "after" | "before">) =>
    eventUrl(
      locale,
      data.event.id,
      "registrations",
      filterParams({ query, payment: payment ?? "", checkin: checkin ?? "", ...cursors }),
    );

  return (
    <div class={layout.row}>
      {keyset.prevCursor === null ? null : (
        <qui-button
          variant="outlined"
          size="sm"
          href={page({ before: keyset.prevCursor, after: "" })}
        >
          {t("shared.previousPage")}
        </qui-button>
      )}
      {keyset.nextCursor === null ? null : (
        <qui-button
          variant="outlined"
          size="sm"
          href={page({ before: "", after: keyset.nextCursor })}
        >
          {t("shared.nextPage")}
        </qui-button>
      )}
    </div>
  );
}

function RegistrationResults({
  data,
  keyset,
  money,
  dateTime,
  eventId,
}: {
  data: SupportData;
  keyset: SupportKeyset;
  money: Intl.NumberFormat;
  dateTime: Intl.DateTimeFormat;
  eventId: string;
}): JSX.Element {
  const t = useStaffT();
  const locale = useLocale();
  const { route } = useLocation();

  const paymentText = usePaymentText();
  const canTakePayment = useCan()("payments");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Message | null>(null);
  if (data.registrations.length === 0) {
    return <p class={text.muted}>{t("engineAdmin.noResults")}</p>;
  }

  const paymentsById = indexByRegistrationId<PaymentRecord>(data.payments);
  const checkinsById = indexByRegistrationId<CheckinRecord>(data.checkins);
  const editingRegistration = data.registrations.find((item) => item.id === editingId) ?? null;
  const editingPayment =
    editingRegistration === null ? null : (paymentsById.get(editingRegistration.id) ?? null);

  const registrationUrl = (id: string) => eventUrl(locale, eventId, `registrations/${id}`);

  return (
    <>
      {notice === null ? null : <Notice tone={notice.tone}>{notice.message}</Notice>}

      <DataTable
        columns={[
          {
            label: t("shared.name"),
            render: ({ email, fullName, id, phone }) => (
              <div class={styles.stackCell}>
                <a class={styles.attendeeLink} href={registrationUrl(id)}>
                  {fullName}
                </a>
                {email === null ? null : <span class={text.caption}>{email}</span>}
                {phone === null ? null : <span class={text.caption}>{phone}</span>}
              </div>
            ),
          },
          {
            label: t("shared.tickets"),
            render: ({ tickets }) => <span class={text.tabular}>{ticketSummary(tickets)}</span>,
          },
          {
            label: t("shared.amountDue"),
            align: "end",
            nowrap: true,
            render: ({ amountDue, refundDue }) => (
              <div class={styles.stackCell}>
                <span class={cx(text.strong, text.tabular)}>{money.format(amountDue / 100)}</span>
                {refundDue === 0 ? null : (
                  <span class={text.caption}>
                    {t("shared.refundDue")}: {money.format(refundDue / 100)}
                  </span>
                )}
              </div>
            ),
          },
          {
            label: t("shared.payment"),
            nowrap: true,
            render: (registration) => (
              <span class={badge({ tone: registrationStateTone(registration.state) })}>
                {paymentText(registration)}
              </span>
            ),
          },
          {
            label: t("engineAdmin.checkinFilter"),
            nowrap: true,
            render: ({ id }) => {
              const checkin = checkinsById.get(id);

              if (checkin === undefined) {
                return <span class={text.caption}>{t("engineAdmin.notAvailable")}</span>;
              }

              return (
                <div class={styles.stackCell}>
                  <span class={badge({ tone: "success" })}>{t("shared.checkedIn")}</span>
                  <span class={text.caption}>{dateTime.format(new Date(checkin.checkedInAt))}</span>
                </div>
              );
            },
          },
          {
            label: t("engineAdmin.actions"),
            align: "end",
            nowrap: true,
            render: (registration) => {
              const hasPayment = paymentsById.has(registration.id);
              const showPayment = canTakePayment && !(registration.amountDue === 0 && !hasPayment);

              return (
                <ActionMenu label={t("engineAdmin.actions")}>
                  <qui-menu-item
                    onClick={() => {
                      route(registrationUrl(registration.id));
                    }}
                  >
                    {t("engineAdmin.openSection")}
                  </qui-menu-item>
                  {showPayment ? (
                    <qui-menu-item
                      onClick={() => {
                        setEditingId(registration.id);
                      }}
                    >
                      {hasPayment
                        ? t("engineAdmin.updatePayment")
                        : t("engineAdmin.confirmPayment")}
                    </qui-menu-item>
                  ) : null}
                  <qui-menu-item
                    onClick={() => {
                      route(`${registrationUrl(registration.id)}/qr`);
                    }}
                  >
                    {t("shared.qRCode")}
                  </qui-menu-item>
                </ActionMenu>
              );
            },
          },
        ]}
        rows={data.registrations}
        rowKey={({ id }) => id}
      />

      <div class={layout.between}>
        <p class={text.caption}>
          {t("engineAdmin.results")}: {data.registrations.length}
          {keyset.hasNext ? "+" : ""}
        </p>
        <SupportPager data={data} keyset={keyset} />
      </div>

      <Dialog
        open={editingRegistration !== null}
        title={
          editingPayment === null ? t("engineAdmin.confirmPayment") : t("engineAdmin.updatePayment")
        }
        onClose={() => {
          setEditingId(null);
        }}
      >
        {editingRegistration === null ? null : (
          <PaymentForm
            key={editingRegistration.id}
            eventId={eventId}
            registrationId={editingRegistration.id}
            payment={editingPayment}
            onDone={(result) => {
              setNotice(result);
              setEditingId(null);
            }}
          />
        )}
      </Dialog>
    </>
  );
}

interface Props {
  eventId: string;
  query: Record<string, string>;
}

export default function AdminSupport({ eventId, query: search }: Props): JSX.Element {
  useLiveEvent(eventId);
  const t = useStaffT();
  const locale = useLocale();
  const { route } = useLocation();
  const filters = parseFilters(search);
  const query = useQuery(staffQueries.support(eventId, filters));

  function submit(event: Event): void {
    event.preventDefault();

    if (event.currentTarget instanceof HTMLFormElement) {
      const form = event.currentTarget;
      const next = parseFilters({
        q: readFormValue(form, "q"),
        payment: readFormValue(form, "payment"),
        checkin: readFormValue(form, "checkin"),
      });
      route(eventUrl(locale, eventId, "registrations", filterParams(next)));
    }
  }

  function clearFilters(): void {
    route(eventUrl(locale, eventId, "registrations"));
  }

  return (
    <Screen
      eventId={eventId}
      title={t("shared.registrationSupport")}
      intro={t("engineAdmin.supportIntro")}
      actions={
        <>
          <qui-button href={eventUrl(locale, eventId, "register")} variant="filled">
            {t("engineAdmin.createRegistration")}
          </qui-button>
          <qui-button href={eventUrl(locale, eventId, "check-in")} variant="outlined">
            {t("shared.checkIn")}
          </qui-button>
          <qui-button href={eventUrl(locale, eventId, "activity")} variant="outlined">
            {t("shared.activity")}
          </qui-button>
        </>
      }
    >
      <form
        key={JSON.stringify(filters)}
        class={cx(panel({ size: "sm" }), layout.filters)}
        onSubmit={submit}
      >
        <qui-field>
          <qui-field-label>{t("engineAdmin.search")}</qui-field-label>
          <qui-input
            name="q"
            maxLength={LIMITS.search.query}
            placeholder={t("engineAdmin.searchPlaceholder")}
            defaultValue={filters.query}
          />
        </qui-field>
        <qui-field>
          <qui-field-label>{t("shared.payment")}</qui-field-label>
          <qui-select name="payment" defaultValue={[filters.payment]}>
            <qui-option value="">{t("engineAdmin.all")}</qui-option>
            <qui-option value="paid">{t("engineAdmin.paid")}</qui-option>
            <qui-option value="unpaid">{t("engineAdmin.unpaid")}</qui-option>
            <qui-option value="due_soon">{t("engineAdmin.dueSoon")}</qui-option>
            <qui-option value="partly_paid">{t("shared.partlyPaid")}</qui-option>
            <qui-option value="refund_due">{t("shared.refundDue")}</qui-option>
            <qui-option value="cancelled">{t("shared.registrationCancelled")}</qui-option>
          </qui-select>
        </qui-field>
        <qui-field>
          <qui-field-label>{t("engineAdmin.checkinFilter")}</qui-field-label>
          <qui-select name="checkin" defaultValue={[filters.checkin]}>
            <qui-option value="">{t("engineAdmin.all")}</qui-option>
            <qui-option value="checked_in">{t("shared.checkedIn")}</qui-option>
            <qui-option value="not_checked_in">{t("shared.notCheckedIn")}</qui-option>
          </qui-select>
        </qui-field>
        <div class={layout.row}>
          <qui-button type="submit" variant="filled">
            {t("engineAdmin.searchAction")}
          </qui-button>
          <qui-button type="button" variant="outlined" onClick={clearFilters}>
            {t("shared.clear")}
          </qui-button>
        </div>
      </form>

      <Loaded query={query}>
        {({ data, meta: { keyset } }) => (
          <RegistrationResults
            data={data}
            keyset={keyset}
            money={moneyFormatter(locale, data.event.limits.currency)}
            dateTime={dateTimeFormatter(locale, data.event.timezone)}
            eventId={eventId}
          />
        )}
      </Loaded>
    </Screen>
  );
}
