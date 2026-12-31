import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useLocation } from "preact-iso";
import { useState } from "preact/hooks";

import { PAYMENT_FILTERS } from "~/features/events/domain/constants";
import { MAX_REGISTRATION_SEARCH_QUERY_LENGTH } from "~/features/events/domain/limits";
import { indexByRegistrationId, ticketSummary } from "~/features/events/domain/presentation";
import type { CheckinRecord, PaymentRecord } from "~/features/events/domain/types";
import PaymentForm, { type PaymentResult } from "~/features/events/staff/payments/PaymentForm";
import {
  staffQueries,
  type AdminCheckinFilter,
  type AdminPaymentFilter,
  type AdminSupportFilters,
} from "~/features/events/staff/shared/queries";
import { eventUrl } from "~/features/events/staff/shared/routes";
import { useLiveEvent } from "~/features/events/staff/shared/use-live-event";
import { usePaymentText } from "~/features/events/ui/use-payment-text";
import type { apiClient } from "~/platform/client/api/client";
import { readFormValue } from "~/platform/client/form-controls";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useStaffT } from "~/platform/i18n/preact";
import "~/platform/ui/define-form-controls";
import { DataTable } from "~/platform/ui/DataTable";
import { Dialog } from "~/platform/ui/Dialog";
import { Notice } from "~/platform/ui/Notice";
import { layout, text } from "~/platform/ui/recipes";
import { dateTimeFormatter, moneyFormatter } from "~/platform/utils/format";

import { Loaded } from "../shared/Loaded";
import { Screen } from "../shared/Screen";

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
    query: (query.q ?? "").trim().slice(0, MAX_REGISTRATION_SEARCH_QUERY_LENGTH),
    payment: paymentFilter(query.payment),
    checkin: checkinFilter(query.checkin),
    before: query.before ?? "",
    after: query.after ?? "",
  };
}

function filterParams(filters: AdminSupportFilters): URLSearchParams {
  const params = new URLSearchParams();

  if (filters.query.length > 0) {
    params.set("q", filters.query);
  }
  if (filters.payment.length > 0) {
    params.set("payment", filters.payment);
  }
  if (filters.checkin.length > 0) {
    params.set("checkin", filters.checkin);
  }
  if (filters.before.length > 0) {
    params.set("before", filters.before);
  }
  if (filters.after.length > 0) {
    params.set("after", filters.after);
  }

  return params;
}

function SupportPager({ data, keyset }: { data: SupportData; keyset: SupportKeyset }) {
  const t = useStaffT();
  const locale = useLocale();
  const base = filterParams({
    query: data.filters.query,
    payment: data.filters.payment ?? "",
    checkin: data.filters.checkin ?? "",
    before: "",
    after: "",
  });
  let previous: JSX.Element | null = null;
  let next: JSX.Element | null = null;

  if (keyset.hasPrev && keyset.prevCursor !== null) {
    const previousParams = new URLSearchParams(base);
    previousParams.set("before", keyset.prevCursor);
    previous = (
      <qui-button
        variant="outlined"
        size="sm"
        href={eventUrl(locale, data.event.id, "registrations", previousParams)}
      >
        {t("shared.previousPage")}
      </qui-button>
    );
  }

  if (keyset.hasNext && keyset.nextCursor !== null) {
    const nextParams = new URLSearchParams(base);
    nextParams.set("after", keyset.nextCursor);
    next = (
      <qui-button
        variant="outlined"
        size="sm"
        href={eventUrl(locale, data.event.id, "registrations", nextParams)}
      >
        {t("shared.nextPage")}
      </qui-button>
    );
  }

  return (
    <div class={layout.row}>
      {previous}
      {next}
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

  const paymentText = usePaymentText();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<PaymentResult | null>(null);
  if (data.registrations.length === 0) {
    return <p class={text.muted}>{t("engineAdmin.noResults")}</p>;
  }

  const paymentsById = indexByRegistrationId<PaymentRecord>(data.payments);
  const checkinsById = indexByRegistrationId<CheckinRecord>(data.checkins);
  const editingRegistration = data.registrations.find((item) => item.id === editingId) ?? null;
  const editingPayment =
    editingRegistration === null ? null : (paymentsById.get(editingRegistration.id) ?? null);

  function onResult(result: PaymentResult) {
    setNotice(result);

    if (result.kind !== "failed") {
      setEditingId(null);
    }
  }

  const registrationUrl = (id: string) => eventUrl(locale, eventId, `registrations/${id}`);

  function paymentCell(registration: SupportData["registrations"][number]) {
    const hasPayment = paymentsById.has(registration.id);

    return (
      <>
        {paymentText(registration)}
        {registration.refundDue === 0 ? null : (
          <p class={text.caption}>
            {t("shared.refundDue")}: {money.format(registration.refundDue / 100)}
          </p>
        )}
        {registration.amountDue === 0 && !hasPayment ? null : (
          <p>
            <button
              type="button"
              class={text.link}
              onClick={() => {
                setEditingId(registration.id);
              }}
            >
              {hasPayment ? t("engineAdmin.updatePayment") : t("engineAdmin.confirmPayment")}
            </button>
          </p>
        )}
      </>
    );
  }

  return (
    <>
      {notice === null ? null : <Notice tone={notice.tone}>{notice.message}</Notice>}

      <DataTable
        columns={[
          {
            label: t("shared.name"),
            render: ({ fullName, id }) => (
              <>
                <a class={text.link} href={registrationUrl(id)}>
                  {fullName}
                </a>
                <p class={text.caption}>
                  <code class={text.code}>{id}</code>
                </p>
              </>
            ),
          },
          {
            label: t("engineAdmin.contact"),
            render: ({ address, email, phone }) => (
              <>
                {email === null ? null : <div>{email}</div>}
                {phone === null ? null : <div>{phone}</div>}
                {address === null ? null : (
                  <div>
                    {address.city}, {address.province}
                  </div>
                )}
              </>
            ),
          },
          {
            label: t("engineAdmin.ticketsTotal"),
            render: ({ tickets }) => ticketSummary(tickets),
          },
          {
            label: t("shared.amountDue"),
            render: ({ amountDue }) => money.format(amountDue / 100),
          },
          { label: t("shared.payment"), render: paymentCell },
          {
            label: t("engineAdmin.checkinFilter"),
            render: ({ id }) => {
              const checkin = checkinsById.get(id);

              return checkin === undefined
                ? t("engineAdmin.notAvailable")
                : dateTime.format(new Date(checkin.checkedInAt));
            },
          },
          {
            label: t("shared.created"),
            render: ({ createdAt }) => dateTime.format(new Date(createdAt)),
          },
          {
            label: t("shared.qRCode"),
            render: ({ id }) => (
              <a class={text.link} href={`${registrationUrl(id)}/qr`}>
                {t("shared.qRCode")}
              </a>
            ),
          },
        ]}
        rows={data.registrations}
        rowKey={({ id }) => id}
      />

      <SupportPager data={data} keyset={keyset} />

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
            onResult={onResult}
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
      <form key={JSON.stringify(filters)} class={layout.filters} onSubmit={submit}>
        <qui-field>
          <qui-field-label>{t("engineAdmin.search")}</qui-field-label>
          <qui-input
            name="q"
            maxLength={MAX_REGISTRATION_SEARCH_QUERY_LENGTH}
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
            <qui-option value="to_confirm">{t("engineAdmin.toConfirm")}</qui-option>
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
          <>
            <p class={text.caption}>
              {t("engineAdmin.results")}: {data.registrations.length}
              {keyset.hasNext ? "+" : ""}
            </p>
            <RegistrationResults
              data={data}
              keyset={keyset}
              money={moneyFormatter(locale, data.event.limits.currency)}
              dateTime={dateTimeFormatter(locale, data.event.timezone)}
              eventId={eventId}
            />
          </>
        )}
      </Loaded>
    </Screen>
  );
}
