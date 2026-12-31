import type { UserRole } from "~/features/auth/roles";
import type { PaymentFilter } from "~/features/events/domain/constants";
import { asPublicForm } from "~/features/events/ui/public-form";
import { apiClient, readApiJson, requirePagination } from "~/platform/client/api/client";
import { revalidateKeys } from "~/platform/client/query/client";
import { queryStore } from "~/platform/client/query/registry";

export type AdminPaymentFilter = "" | PaymentFilter;
export type AdminCheckinFilter = "" | "checked_in" | "not_checked_in";

export interface AdminSupportFilters {
  query: string;
  payment: AdminPaymentFilter;
  checkin: AdminCheckinFilter;
  before: string;
  after: string;
}

export type AdminUserSearchField = "email" | "name";

export interface AdminUsersFilters {
  query: string;
  field: AdminUserSearchField;
  role: "" | UserRole;
  page: number;
}

const getEvents = apiClient.api.admin.events.$get;
const getEvent = apiClient.api.admin.events[":eventId"].$get;
const getEventTitle = apiClient.api.admin.events[":eventId"].title.$get;
const getOverview = apiClient.api.admin.events[":eventId"].overview.$get;
const getCheckIns = apiClient.api.admin.events[":eventId"]["check-ins"].$get;
const getPreview = apiClient.api.admin.events[":eventId"].preview.$get;
const getActivity = apiClient.api.admin.events[":eventId"].activity.$get;
const getMessages = apiClient.api.admin.events[":eventId"].messages.$get;
const getSupport = apiClient.api.admin.events[":eventId"].support.$get;
const getFormVersions = apiClient.api.admin.events[":eventId"]["form-versions"].$get;
const getRegistration =
  apiClient.api.admin.events[":eventId"].registrations[":registrationId"].$get;
const getRegistrationQr =
  apiClient.api.admin.events[":eventId"].registrations[":registrationId"].qr.$get;
const getUsers = apiClient.api.admin.users.$get;

/** Everything the staff screens load. Keys hold the event ID, so `refreshEvent` finds them. */
export const staffQueries = {
  events: (page: number) =>
    queryStore(`events:${page}`, async () => {
      const payload = await readApiJson(await getEvents({ query: { page: String(page) } }));
      const data = { ...payload.data, ...requirePagination(payload.meta) };

      return data;
    }),

  eventTitle: (eventId: string) =>
    queryStore(`event-title:${eventId}`, async () => {
      const payload = await readApiJson(await getEventTitle({ param: { eventId } }));

      return payload.data;
    }),

  event: (eventId: string) =>
    queryStore(`event:${eventId}`, async () => {
      const payload = await readApiJson(await getEvent({ param: { eventId } }));

      return payload.data;
    }),

  overview: (eventId: string) =>
    queryStore(`overview:${eventId}`, async () => {
      const payload = await readApiJson(await getOverview({ param: { eventId } }));

      return payload.data;
    }),

  /** People matching the search, or the last ones checked in. */
  checkIns: (eventId: string, query: string) =>
    queryStore(`check-ins:${eventId}:${query}`, async () => {
      const { data } = await readApiJson(
        await getCheckIns({ param: { eventId }, query: query === "" ? {} : { q: query } }),
      );
      return data;
    }),

  preview: (eventId: string, locale: string, version: string | undefined) =>
    queryStore(`preview:${eventId}:${locale}:${version ?? "published"}`, async () => {
      const { data } = await readApiJson(
        await getPreview({
          param: { eventId },
          query: { locale, ...(version === undefined ? {} : { version }) },
        }),
      );
      return asPublicForm(data.form);
    }),

  activity: (eventId: string) =>
    queryStore(`activity:${eventId}`, async () => {
      const payload = await readApiJson(await getActivity({ param: { eventId } }));

      return payload.data;
    }),

  messages: (eventId: string) =>
    queryStore(`messages:${eventId}`, async () => {
      const { data } = await readApiJson(await getMessages({ param: { eventId } }));

      return data;
    }),

  // Unlike the other factories, `registration` and `support` keep the full
  // envelope: their screens read `meta` (notably keyset cursors) as well as
  // `data`. Consumers must use `payload.data` / `payload.meta` for these two.
  registration: (eventId: string, registrationId: string) =>
    queryStore(`registration:${eventId}:${registrationId}`, async () => {
      const payload = await readApiJson(
        await getRegistration({
          param: { eventId, registrationId },
        }),
      );

      return payload;
    }),

  support: (eventId: string, filters: AdminSupportFilters) =>
    queryStore(`support:${eventId}:${JSON.stringify(filters)}`, async () => {
      const payload = await readApiJson(
        await getSupport({
          param: { eventId },
          query: {
            q: filters.query,
            ...(filters.payment === "" ? {} : { payment: filters.payment }),
            ...(filters.checkin === "" ? {} : { checkin: filters.checkin }),
            ...(filters.before === "" ? {} : { before: filters.before }),
            ...(filters.after === "" ? {} : { after: filters.after }),
          },
        }),
      );

      return payload;
    }),

  formVersions: (eventId: string) =>
    queryStore(`form-versions:${eventId}`, async () => {
      const payload = await readApiJson(await getFormVersions({ param: { eventId } }));

      return payload.data;
    }),

  users: (filters: AdminUsersFilters) =>
    queryStore(
      `users:${filters.page}:${filters.field}:${filters.role}:${filters.query}`,
      async () => {
        const payload = await readApiJson(
          await getUsers({
            query: {
              page: String(filters.page),
              ...(filters.query.length === 0 ? {} : { q: filters.query, field: filters.field }),
              ...(filters.role === "" ? {} : { role: filters.role }),
            },
          }),
        );
        return { ...payload.data, ...requirePagination(payload.meta) };
      },
    ),

  registrationQr: (eventId: string, registrationId: string) =>
    queryStore(`qr:${eventId}:${registrationId}`, async () => {
      const payload = await readApiJson(
        await getRegistrationQr({
          param: { eventId, registrationId },
        }),
      );

      return payload.data;
    }),
};

/** Load everything about an event again after a change to it. What is on screen stays until then. */
export function refreshEvent(eventId: string): void {
  revalidateKeys((key) => key.startsWith("events:") || key.split(":").includes(eventId));
}

export function refreshUsers(): void {
  revalidateKeys((key) => key.startsWith("users:"));
}
