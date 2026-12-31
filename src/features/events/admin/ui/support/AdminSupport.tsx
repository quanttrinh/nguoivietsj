// @boundary client
import { navigate } from "astro:transitions/client";
import type { InferResponseType } from "hono/client";
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

import PaymentForm, { type PaymentResult } from "~/features/events/admin/ui/payments/PaymentForm";
import {
  adminQueries,
  type AdminCheckinFilter,
  type AdminPaymentFilter,
  type AdminSupportFilters,
} from "~/features/events/admin/ui/shared/queries";
import { adminEventUrl } from "~/features/events/admin/ui/shared/routes";
import { PAYMENT_FILTERS } from "~/features/events/domain/constants";
import { MAX_REGISTRATION_SEARCH_QUERY_LENGTH } from "~/features/events/domain/limits";
import { localized } from "~/features/events/domain/localized";
import {
  contactDisplay,
  indexByRegistrationId,
  ticketSummary,
} from "~/features/events/domain/presentation";
import type { CheckinRecord, PaymentRecord } from "~/features/events/domain/types";
import { usePaymentText } from "~/features/events/registration/ui/shared/use-payment-text";
import { apiClient, apiErrorMessage } from "~/platform/client/api/client";
import { useQuery } from "~/platform/client/query/use-query";
import { useLocale, useT } from "~/platform/i18n/preact";
import "~/platform/ui/define-form-controls";
import { DataTable } from "~/platform/ui/DataTable";
import { Dialog } from "~/platform/ui/Dialog";
import { Notice } from "~/platform/ui/Notice";
import { layout, text } from "~/platform/ui/recipes";
import { dateTimeFormatter, moneyFormatter } from "~/platform/utils/format";

const getSupport = apiClient.api.admin.events[":eventId"].support.$get;
type SupportResponse = InferResponseType<typeof getSupport, 200>;
type SupportData = SupportResponse["data"];
type SupportKeyset = NonNullable<SupportResponse["meta"]["keyset"]>;

function paymentFilter(value: string | null): AdminPaymentFilter {
  return PAYMENT_FILTERS.find((filter) => filter === value) ?? "";
}

function checkinFilter(value: string | null): AdminCheckinFilter {
  return value === "checked_in" || value === "not_checked_in" ? value : "";
}

function parseFilters(): AdminSupportFilters {
  const params = new URLSearchParams(globalThis.location.search);

  return {
    query: (params.get("q") ?? "").trim().slice(0, MAX_REGISTRATION_SEARCH_QUERY_LENGTH),
    payment: paymentFilter(params.get("payment")),
    checkin: checkinFilter(params.get("checkin")),
    before: params.get("before") ?? "",
    after: params.get("after") ?? "",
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
  const t = useT();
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
        href={adminEventUrl(locale, {
          view: "support",
          eventId: data.event.id,
          params: previousParams,
        })}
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
        href={adminEventUrl(locale, {
          view: "support",
          eventId: data.event.id,
          params: nextParams,
        })}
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
  const t = useT();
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

  const registrationUrl = (view: "registration" | "qr", id: string) =>
    adminEventUrl(locale, { view, eventId, params: new URLSearchParams({ registration: id }) });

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
                <a class={text.link} href={registrationUrl("registration", id)}>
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
            render: ({ contacts }) =>
              contacts.map((contact) => <div key={contact.id}>{contactDisplay(contact)}</div>),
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
              <a class={text.link} href={registrationUrl("qr", id)}>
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

export default function AdminSupport(): JSX.Element {
  const t = useT();
  const locale = useLocale();
  const [eventId, setEventId] = useState<string | null | undefined>();
  const [filters, setFilters] = useState<AdminSupportFilters | null>(null);
  const [queryValue, setQueryValue] = useState("");
  const [paymentValue, setPaymentValue] = useState<AdminPaymentFilter>("");
  const [checkinValue, setCheckinValue] = useState<AdminCheckinFilter>("");

  useEffect(() => {
    setEventId(new URLSearchParams(globalThis.location.search).get("event"));
    setFilters(parseFilters());
  }, []);

  useEffect(() => {
    if (filters === null) {
      return;
    }

    setQueryValue(filters.query);
    setPaymentValue(filters.payment);
    setCheckinValue(filters.checkin);
  }, [filters]);

  const { data, error, loading } = useQuery(
    eventId == null || filters === null ? null : adminQueries.support(eventId, filters),
  );
  const payload = data?.data ?? null;
  const keyset = data?.meta.keyset ?? null;

  useEffect(() => {
    if (eventId == null) {
      return;
    }

    for (const link of document.querySelectorAll<HTMLElement>("[data-event-link]")) {
      const view = link.dataset.eventLink ?? "";
      link.setAttribute("href", adminEventUrl(locale, { view, eventId }));
    }
  }, [eventId, locale]);

  useEffect(() => {
    if (payload === null) {
      return;
    }

    const title = localized(payload.event.title, locale, "");

    document.title = `${t("shared.registrationSupport")}: ${title}`;
  }, [payload, locale, t]);

  if (eventId === null) {
    return <Notice tone="error">{t("engineAdmin.eventNotFound")}</Notice>;
  }

  if (eventId === undefined || filters === null || loading) {
    return <p class={text.caption}>…</p>;
  }

  function search(event?: Event): void {
    event?.preventDefault();

    const next: AdminSupportFilters = {
      query: queryValue.trim().slice(0, MAX_REGISTRATION_SEARCH_QUERY_LENGTH),
      payment: paymentValue,
      checkin: checkinValue,
      before: "",
      after: "",
    };
    const params = filterParams(next);
    const url = new URL(globalThis.location.href);
    params.set("event", eventId ?? "");
    url.search = params.toString();
    void navigate(url.toString());
  }

  function clearFilters(): void {
    const url = new URL(globalThis.location.href);
    url.search = new URLSearchParams({ event: eventId ?? "" }).toString();
    void navigate(url.toString());
  }

  const money = payload === null ? null : moneyFormatter(locale, payload.event.limits.currency);
  const dateTime = payload === null ? null : dateTimeFormatter(locale, payload.event.timezone);
  const view =
    payload !== null && keyset !== null && money !== null && dateTime !== null
      ? { payload, keyset, money, dateTime }
      : null;

  return (
    <div class={layout.stack}>
      <form class={layout.filters} method="get" onSubmit={search}>
        <input type="hidden" name="event" value={eventId} />
        <qui-field>
          <qui-field-label>{t("engineAdmin.search")}</qui-field-label>
          <qui-input
            id="engine-support-query"
            name="q"
            maxLength={MAX_REGISTRATION_SEARCH_QUERY_LENGTH}
            placeholder={t("engineAdmin.searchPlaceholder")}
            defaultValue={filters.query}
            onvaluechange={(event) => {
              setQueryValue(event.detail.value);
            }}
          />
        </qui-field>
        <qui-field>
          <qui-field-label>{t("shared.payment")}</qui-field-label>
          <qui-select
            id="engine-support-payment"
            name="payment"
            defaultValue={[filters.payment]}
            onvaluechange={(event) => {
              setPaymentValue(paymentFilter(event.detail.value[0] ?? ""));
            }}
          >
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
          <qui-select
            id="engine-support-checkin"
            name="checkin"
            defaultValue={[filters.checkin]}
            onvaluechange={(event) => {
              setCheckinValue(checkinFilter(event.detail.value[0] ?? ""));
            }}
          >
            <qui-option value="">{t("engineAdmin.all")}</qui-option>
            <qui-option value="checked_in">{t("shared.checkedIn")}</qui-option>
            <qui-option value="not_checked_in">{t("shared.notCheckedIn")}</qui-option>
          </qui-select>
        </qui-field>
        <div class={layout.row}>
          <qui-button type="button" variant="filled" onClick={search}>
            {t("engineAdmin.searchAction")}
          </qui-button>
          <qui-button type="button" variant="outlined" onClick={clearFilters}>
            {t("shared.clear")}
          </qui-button>
        </div>
      </form>

      <p class={text.caption}>
        {t("engineAdmin.results")}: {payload?.registrations.length ?? 0}
        {keyset?.hasNext === true ? "+" : ""}
      </p>

      {error !== null && payload === null ? (
        <Notice tone="error">{apiErrorMessage(error, t("engineAdmin.loadFailed"))}</Notice>
      ) : null}

      {view === null ? null : (
        <RegistrationResults
          data={view.payload}
          keyset={view.keyset}
          money={view.money}
          dateTime={view.dateTime}
          eventId={eventId}
        />
      )}
    </div>
  );
}
